//! The page's Bridge to a host, relayed by the shell: the Rust counterpart of the Electron kit's `socketRelay`, made
//! general from the Orchestrator Tauri app's own. The page opens a connection to a backend or endpoint by name (the
//! first backend when it names none) with bridge_open and gets the host's frames on a channel; Rust holds the loopback
//! WebSocket and puts the token on the page's `session.hello` on the way out. The page never gets the token, the port
//! or the socket's URL, and neither the token nor a frame is logged. Past `UNREAD_FRAMES` frames the page has not
//! acknowledged the relay stops reading the socket. A webview's relays are dropped when its page loads again or its
//! window is destroyed.

use std::collections::HashMap;
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use tauri::ipc::Channel;
use tauri::{AppHandle, Manager, State, Wry};
use tokio::sync::{mpsc, watch};
use tokio_tungstenite::tungstenite::protocol::CloseFrame;
use tokio_tungstenite::tungstenite::Message;

use crate::backend::{Backends, Live};
use crate::options::Options;

// No setting holds these; they are the relay's limits, in one place.
pub(crate) const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
/// The Electron kit's `DEFAULT_MAX_FRAME_BYTES`.
const MAX_FRAME_BYTES: usize = 4 * 1024 * 1024;
/// Frames handed to the page that it has not acknowledged; past it the relay stops reading the socket, so a page that
/// stopped reading backs up into the host.
const UNREAD_FRAMES: u64 = 1024;

pub(crate) const CLOSE_NORMAL: u16 = 1000;
pub(crate) const CLOSE_NO_STATUS: u16 = 1005;
pub(crate) const CLOSE_ABNORMAL: u16 = 1006;
pub(crate) const CLOSE_TOO_BIG: u16 = 1009;

enum Out {
    Text(String),
    Close(u16, String),
}

struct Open {
    id: u32,
    out: mpsc::UnboundedSender<Out>,
    acked: watch::Sender<u64>,
}

/// Each webview's open connections, one per host name; opening again to the same host replaces it. Always managed by
/// the plugin.
#[derive(Default)]
pub struct Relays {
    next: AtomicU32,
    open: Mutex<HashMap<(String, String), Open>>,
}

impl Relays {
    /// Ends a webview's connections, when its page loads again or its window is gone.
    pub fn drop_for(&self, label: &str) {
        if let Ok(mut open) = self.open.lock() {
            open.retain(|(owner, _), _| owner != label);
        }
    }

    fn with_open(&self, label: &str, id: u32, act: impl FnOnce(&Open)) {
        if let Ok(open) = self.open.lock() {
            if let Some(open) = open.iter().find(|((owner, _), open)| owner == label && open.id == id).map(|(_, open)| open) {
                act(open);
            }
        }
    }
}

/// The live host a relay connects to: the backend named `name`, read again from its discovery files, else the endpoint
/// of that name, found or started; the first backend when no name is given.
pub(crate) async fn find_live(app: &AppHandle<Wry>, name: Option<&str>) -> Result<Live, String> {
    let backends = app.try_state::<Backends>();
    let Some(name) = name else {
        let backends = backends.ok_or("The app names no backend.")?;
        return backends.refresh_default().await.ok_or_else(|| "The host is not running yet.".to_string());
    };
    if let Some(backends) = backends.filter(|backends| backends.has(name)) {
        return backends.refresh(name).await.ok_or_else(|| format!("{name} is not running yet."));
    }
    let endpoint = app.state::<Options>().endpoints.iter().find(|endpoint| endpoint.name() == name).cloned();
    endpoint.ok_or_else(|| format!("The app names no backend {name}."))?.find_or_start().await
}

/// Sets `params.token` on a `session.hello` frame, replacing any the page put there. Any other frame, or text that
/// is not JSON, comes back unchanged.
fn with_hello_token(text: String, token: &str) -> String {
    if !text.contains("session.hello") {
        return text;
    }
    let Ok(mut message) = serde_json::from_str::<Value>(&text) else {
        return text;
    };
    if message.get("method").and_then(Value::as_str) != Some("session.hello") {
        return text;
    }
    match message.get_mut("params").and_then(Value::as_object_mut) {
        Some(params) => {
            params.insert("token".into(), json!(token));
            message.to_string()
        }
        None => text,
    }
}

/// A WebSocket client may close with 1000 or 3000 to 4999 only.
pub(crate) fn client_close_code(code: u16) -> u16 {
    if code == CLOSE_NORMAL || (3000..=4999).contains(&code) {
        code
    } else {
        CLOSE_NORMAL
    }
}

pub(crate) fn closed(code: u16, reason: &str) -> Value {
    json!({ "closed": [code, reason] })
}

/// Opens this webview's connection to the host `backend` names (the first backend when it names none) and answers its
/// id. Host frames arrive on `on_event` as `{ text }`, the end of the connection as `{ closed: [code, reason] }`.
#[tauri::command]
pub async fn bridge_open(app: AppHandle<Wry>, webview: tauri::Webview, relays: State<'_, Relays>, backend: Option<String>, on_event: Channel<Value>) -> Result<u32, String> {
    let live = find_live(&app, backend.as_deref()).await?;
    let name = backend.unwrap_or_default();
    // The error is not passed on: the page learns nothing about the socket.
    let not_opened = || if name.is_empty() { "The connection to the host could not be opened.".to_string() } else { format!("The connection to {name} could not be opened.") };
    let (socket, _) = tokio::time::timeout(CONNECT_TIMEOUT, tokio_tungstenite::connect_async(live.url()))
        .await
        .map_err(|_| not_opened())?
        .map_err(|_| not_opened())?;
    let id = relays.next.fetch_add(1, Ordering::Relaxed) + 1;
    let (out, mut outbound) = mpsc::unbounded_channel::<Out>();
    let (acked, mut acks) = watch::channel(0u64);
    relays.open.lock().map_err(|_| not_opened())?.insert((webview.label().to_string(), name), Open { id, out, acked });
    let token = live.token;
    tauri::async_runtime::spawn(async move {
        let (mut sink, mut stream) = socket.split();
        let mut delivered = 0u64;
        let (code, reason) = loop {
            let reading = delivered.saturating_sub(*acks.borrow()) < UNREAD_FRAMES;
            tokio::select! {
                frame = outbound.recv() => match frame {
                    Some(Out::Text(text)) if text.len() > MAX_FRAME_BYTES => break (CLOSE_TOO_BIG, "frame too big".to_string()),
                    Some(Out::Text(text)) => {
                        if sink.send(Message::text(with_hello_token(text, &token))).await.is_err() {
                            break (CLOSE_ABNORMAL, "connection lost".to_string());
                        }
                    }
                    Some(Out::Close(code, reason)) => {
                        let _ = sink.send(Message::Close(Some(CloseFrame { code: code.into(), reason: reason.into() }))).await;
                    }
                    // Replaced by a newer connection, or the page is gone: nobody is left to tell.
                    None => {
                        let _ = sink.close().await;
                        return;
                    }
                },
                message = stream.next(), if reading => match message {
                    Some(Ok(Message::Text(text))) => {
                        delivered += 1;
                        if on_event.send(json!({ "text": text.as_str() })).is_err() {
                            let _ = sink.close().await;
                            return;
                        }
                    }
                    Some(Ok(Message::Close(frame))) => break frame.map_or((CLOSE_NO_STATUS, String::new()), |frame| (frame.code.into(), frame.reason.to_string())),
                    Some(Ok(_)) => {}
                    Some(Err(_)) | None => break (CLOSE_ABNORMAL, "connection lost".to_string()),
                },
                changed = acks.changed(), if !reading => {
                    if changed.is_err() {
                        let _ = sink.close().await;
                        return;
                    }
                }
            }
        };
        let _ = sink.close().await;
        let _ = on_event.send(closed(code, &reason));
    });
    Ok(id)
}

/// Queues a frame for the socket in the order the page sent it.
#[tauri::command]
pub fn bridge_send(webview: tauri::Webview, relays: State<'_, Relays>, id: u32, text: String) {
    relays.with_open(webview.label(), id, |open| {
        let _ = open.out.send(Out::Text(text));
    });
}

#[tauri::command]
pub fn bridge_close(webview: tauri::Webview, relays: State<'_, Relays>, id: u32, code: Option<u16>, reason: Option<String>) {
    let reason: String = reason.unwrap_or_else(|| "renderer closed".into()).chars().take(120).collect();
    relays.with_open(webview.label(), id, |open| {
        let _ = open.out.send(Out::Close(client_close_code(code.unwrap_or(CLOSE_NORMAL)), reason));
    });
}

/// The page says how many of this connection's frames it has taken so far.
#[tauri::command]
pub fn bridge_ack(webview: tauri::Webview, relays: State<'_, Relays>, id: u32, count: u64) {
    relays.with_open(webview.label(), id, |open| {
        let _ = open.acked.send(count);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hello_gets_the_shells_token_in_place_of_the_pages() {
        let hello = json!({ "jsonrpc": "2.0", "id": 1, "method": "session.hello", "params": { "token": "page", "role": "tauri" } }).to_string();
        let sent: Value = serde_json::from_str(&with_hello_token(hello, "shell")).unwrap();
        assert_eq!(sent["params"], json!({ "token": "shell", "role": "tauri" }));
        assert_eq!(sent["id"], json!(1));
    }

    #[test]
    fn other_frames_are_untouched() {
        for text in [
            r#"{"jsonrpc":"2.0","id":2,"method":"state.subscribe","params":{"note":"session.hello"}}"#,
            r#"{"jsonrpc":"2.0","id":3,"method":"session.hello"}"#,
            "session.hello but not JSON",
            r#"{"jsonrpc":"2.0","id":4,"method":"cmd.x","params":{}}"#,
        ] {
            assert_eq!(with_hello_token(text.to_string(), "shell"), text);
        }
    }

    #[test]
    fn a_page_may_close_with_normal_or_application_codes_only() {
        assert_eq!(client_close_code(1000), 1000);
        assert_eq!(client_close_code(4001), 4001);
        assert_eq!(client_close_code(1006), 1000);
        assert_eq!(client_close_code(5000), 1000);
    }
}
