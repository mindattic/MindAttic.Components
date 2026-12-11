//! Named stream relays: the Rust counterpart of the Electron kit's `streamRelay` and Electron Main's
//! `createApp({ streams })`, made general from the Orchestrator Tauri app's terminal relay. The page opens a stream the
//! app names in `Options::streams` with stream_open; Rust opens the loopback WebSocket to the stream's path on its
//! backend or endpoint, sends the first frame the stream's function makes from the token and the page's params, then
//! relays the socket's messages both ways unchanged. Output reaches the page as raw bytes, the binary messages already
//! waiting joined into one, a text message as `{ text }`; input leaves as a raw request body. Past `UNREAD_BYTES` the
//! page has not acknowledged the relay stops reading the socket. The page never gets the token, the port or the socket's
//! URL, and neither the token nor a message is logged. A webview's streams end when its page loads again or its window
//! is destroyed.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex};

use futures_util::{FutureExt, SinkExt, StreamExt};
use serde_json::{json, Value};
use tauri::ipc::{Channel, InvokeBody, InvokeResponseBody, Request};
use tauri::{AppHandle, Manager, State, Wry};
use tokio::sync::{mpsc, watch};
use tokio_tungstenite::tungstenite::Message;

use crate::options::Options;
use crate::relay::{closed, find_live, CLOSE_ABNORMAL, CLOSE_NORMAL, CLOSE_NO_STATUS, CLOSE_TOO_BIG, CONNECT_TIMEOUT};

/// The Electron kit's `DEFAULT_MAX_FRAME_BYTES`: a larger message from the page closes the stream with 1009, unless the
/// stream sets its own limit.
const MAX_MESSAGE_BYTES: usize = 4 * 1024 * 1024;
// No setting holds these; they are the relay's limits, in one place.
/// Output messages already waiting on the socket are joined into one for the page, up to this many bytes.
const BATCH_BYTES: usize = 256 * 1024;
/// Bytes handed to the page that it has not acknowledged; past it the relay stops reading the socket, so a page that
/// stopped reading backs up into the host.
const UNREAD_BYTES: u64 = 4 * 1024 * 1024;
/// The header of `stream_input` that carries the stream's id; its body is the input's bytes.
const ID_HEADER: &str = "stream-id";

const UNKNOWN_STREAM: &str = "No stream has that name.";
const NOT_OPENED: &str = "The stream could not be opened.";

/// A message for the socket: what a first frame is, and what the page sends.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StreamFrame {
    Text(String),
    Binary(Vec<u8>),
}

impl From<StreamFrame> for Message {
    fn from(frame: StreamFrame) -> Self {
        match frame {
            StreamFrame::Text(text) => Message::text(text),
            StreamFrame::Binary(bytes) => Message::binary(bytes),
        }
    }
}

/// Makes a stream's first frame from the host's token and the page's params; an error refuses the open with its text.
pub type FirstFrame = Arc<dyn Fn(&str, &Value) -> Result<Option<StreamFrame>, String> + Send + Sync>;

/// One of `Options::streams`: a socket path on a backend or endpoint the page opens by name, as Electron Main's
/// `StreamOptions` are.
#[derive(Clone)]
pub struct Stream {
    pub name: String,
    /// The backend or endpoint the socket connects to. Default: the first backend.
    pub backend: Option<String>,
    /// The socket path on that host, such as `/term`.
    pub path: String,
    /// The largest message the page may send. Default: 4 MiB.
    pub max_message_bytes: usize,
    /// The first frame sent once the socket opens. Default: none.
    pub first_frame: Option<FirstFrame>,
}

impl std::fmt::Debug for Stream {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter
            .debug_struct("Stream")
            .field("name", &self.name)
            .field("backend", &self.backend)
            .field("path", &self.path)
            .field("max_message_bytes", &self.max_message_bytes)
            .field("first_frame", &self.first_frame.is_some())
            .finish()
    }
}

impl Stream {
    /// A stream to `path` on the first backend. Panics, as createApp throws, when `name` is not lower-case letters,
    /// digits and dashes or `path` does not start with `/`.
    pub fn new(name: impl Into<String>, path: impl Into<String>) -> Self {
        let (name, path) = (name.into(), path.into());
        assert!(
            !name.is_empty() && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'),
            "stream name \"{name}\" must be lower-case letters, digits and dashes"
        );
        assert!(path.starts_with('/'), "stream \"{name}\" path must start with \"/\"");
        Self { name, backend: None, path, max_message_bytes: MAX_MESSAGE_BYTES, first_frame: None }
    }

    pub fn backend(mut self, name: impl Into<String>) -> Self {
        self.backend = Some(name.into());
        self
    }

    pub fn max_message_bytes(mut self, bytes: usize) -> Self {
        self.max_message_bytes = bytes;
        self
    }

    pub fn first_frame(mut self, make: impl Fn(&str, &Value) -> Result<Option<StreamFrame>, String> + Send + Sync + 'static) -> Self {
        self.first_frame = Some(Arc::new(make));
        self
    }
}

enum Out {
    Frame(StreamFrame),
    Close,
}

struct Open {
    label: String,
    out: mpsc::UnboundedSender<Out>,
    acked: watch::Sender<u64>,
}

/// Every webview's open streams, by id. Always managed by the plugin.
#[derive(Default)]
pub struct Streams {
    next: AtomicU32,
    open: Mutex<HashMap<u32, Open>>,
}

impl Streams {
    /// Ends a webview's streams, when its page loads again or its window is gone.
    pub fn drop_for(&self, label: &str) {
        if let Ok(mut open) = self.open.lock() {
            open.retain(|_, stream| stream.label != label);
        }
    }

    fn with_open(&self, label: &str, id: u32, act: impl FnOnce(&Open)) {
        if let Ok(open) = self.open.lock() {
            if let Some(stream) = open.get(&id).filter(|stream| stream.label == label) {
                act(stream);
            }
        }
    }

    fn remove(&self, id: u32) {
        if let Ok(mut open) = self.open.lock() {
            open.remove(&id);
        }
    }
}

fn event(value: Value) -> InvokeResponseBody {
    InvokeResponseBody::Json(value.to_string())
}

/// Opens the stream the app names `name` for this webview and answers its id. Output arrives on `on_event` as raw
/// bytes, the host's text messages as `{ text }` and the end of the stream as `{ closed: [code, reason] }`.
#[tauri::command]
pub async fn stream_open(app: AppHandle<Wry>, webview: tauri::Webview, streams: State<'_, Streams>, name: String, params: Value, on_event: Channel<InvokeResponseBody>) -> Result<u32, String> {
    let stream = app.state::<Options>().streams.iter().find(|stream| stream.name == name).cloned().ok_or(UNKNOWN_STREAM)?;
    let live = find_live(&app, stream.backend.as_deref()).await?;
    let first = match &stream.first_frame {
        Some(make) => make(&live.token, &params)?,
        None => None,
    };
    // The error is not passed on: the page learns nothing about the socket.
    let url = format!("ws://127.0.0.1:{}{}", live.port, stream.path);
    let (mut socket, _) = tokio::time::timeout(CONNECT_TIMEOUT, tokio_tungstenite::connect_async(url)).await.map_err(|_| NOT_OPENED)?.map_err(|_| NOT_OPENED)?;
    if let Some(first) = first {
        socket.send(first.into()).await.map_err(|_| NOT_OPENED)?;
    }
    let id = streams.next.fetch_add(1, Ordering::Relaxed) + 1;
    let (out, mut outbound) = mpsc::unbounded_channel::<Out>();
    let (acked, mut acks) = watch::channel(0u64);
    streams.open.lock().map_err(|_| NOT_OPENED)?.insert(id, Open { label: webview.label().to_string(), out, acked });
    let max_message_bytes = stream.max_message_bytes;
    tauri::async_runtime::spawn(async move {
        let (mut sink, mut socket) = socket.split();
        let mut delivered = 0u64;
        // A message read while joining output that was not output: it is handled next, in its place.
        let mut held = None;
        let (code, reason) = loop {
            let message = match held.take() {
                Some(message) => message,
                None => {
                    let reading = delivered.saturating_sub(*acks.borrow()) < UNREAD_BYTES;
                    tokio::select! {
                        message = outbound.recv() => {
                            let sent = match message {
                                Some(Out::Frame(StreamFrame::Text(text))) if text.len() > max_message_bytes => break (CLOSE_TOO_BIG, "message too big".to_string()),
                                Some(Out::Frame(StreamFrame::Binary(bytes))) if bytes.len() > max_message_bytes => break (CLOSE_TOO_BIG, "message too big".to_string()),
                                Some(Out::Frame(frame)) => sink.send(frame.into()).await,
                                Some(Out::Close) => break (CLOSE_NORMAL, String::new()),
                                // The page loaded again or its window is gone: nobody is left to tell.
                                None => {
                                    let _ = sink.close().await;
                                    return;
                                }
                            };
                            if sent.is_err() {
                                break (CLOSE_ABNORMAL, "connection lost".to_string());
                            }
                            continue;
                        }
                        message = socket.next(), if reading => message,
                        changed = acks.changed(), if !reading => {
                            if changed.is_err() {
                                let _ = sink.close().await;
                                return;
                            }
                            continue;
                        }
                    }
                }
            };
            let body = match message {
                Some(Ok(Message::Binary(bytes))) => {
                    let mut batch = Vec::from(bytes);
                    while batch.len() < BATCH_BYTES {
                        match socket.next().now_or_never() {
                            Some(Some(Ok(Message::Binary(more)))) => batch.extend_from_slice(&more),
                            Some(other) => {
                                held = Some(other);
                                break;
                            }
                            None => break,
                        }
                    }
                    delivered += batch.len() as u64;
                    InvokeResponseBody::Raw(batch)
                }
                Some(Ok(Message::Text(text))) => {
                    delivered += text.len() as u64;
                    event(json!({ "text": text.as_str() }))
                }
                Some(Ok(Message::Close(frame))) => break frame.map_or((CLOSE_NO_STATUS, String::new()), |frame| (frame.code.into(), frame.reason.to_string())),
                Some(Ok(_)) => continue,
                Some(Err(_)) | None => break (CLOSE_ABNORMAL, "connection lost".to_string()),
            };
            if on_event.send(body).is_err() {
                break (CLOSE_ABNORMAL, "connection lost".to_string());
            }
        };
        app.state::<Streams>().remove(id);
        let _ = sink.close().await;
        let _ = on_event.send(event(closed(code, &reason)));
    });
    Ok(id)
}

/// A text message from the page for the stream `id`.
#[tauri::command]
pub fn stream_send(webview: tauri::Webview, streams: State<'_, Streams>, id: u32, text: String) {
    streams.with_open(webview.label(), id, |stream| {
        let _ = stream.out.send(Out::Frame(StreamFrame::Text(text)));
    });
}

/// Bytes from the page: the request's body, for the stream its `stream-id` header names.
#[tauri::command]
pub fn stream_input(webview: tauri::Webview, streams: State<'_, Streams>, request: Request<'_>) -> Result<(), String> {
    let id = request.headers().get(ID_HEADER).and_then(|id| id.to_str().ok()).and_then(|id| id.parse::<u32>().ok()).ok_or("The stream's id is missing.")?;
    let bytes = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        // Where the webview has no binary IPC the bytes arrive as a JSON array.
        InvokeBody::Json(bytes) => serde_json::from_value(bytes.clone()).map_err(|_| "Input is bytes.")?,
    };
    streams.with_open(webview.label(), id, |stream| {
        let _ = stream.out.send(Out::Frame(StreamFrame::Binary(bytes)));
    });
    Ok(())
}

#[tauri::command]
pub fn stream_close(webview: tauri::Webview, streams: State<'_, Streams>, id: u32) {
    streams.with_open(webview.label(), id, |stream| {
        let _ = stream.out.send(Out::Close);
    });
}

/// The page says how many of this stream's bytes it has taken so far.
#[tauri::command]
pub fn stream_ack(webview: tauri::Webview, streams: State<'_, Streams>, id: u32, count: u64) {
    streams.with_open(webview.label(), id, |stream| {
        let _ = stream.acked.send(count);
    });
}
