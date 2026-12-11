//! The app's .NET hosts, found or started: the Rust counterpart of Electron Main's backend supervisor
//! (`@mindattic/electron-main` `backend/`), made general from the Orchestrator Tauri app's own. Each of
//! `Options::backends` is reused from its discovery file when its hello answers; otherwise its exe is started detached
//! with a fresh token, so it outlives this app. One that exits is started again with backoff, for as long as the app
//! runs. The discovery files are read again while a host is held and before each relay connect, so a host that takes
//! over while the old one's process lingers is followed. The shell never stops a host, and the token never leaves the
//! Rust side: it is not logged and not part of any message here.

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use base64::Engine;
use futures_util::future::{select, Either};
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Manager, Wry};
use tokio_tungstenite::tungstenite::Message;

pub const PROTOCOL_VERSION: i64 = 1;
/// The client role a host knows this shell by.
pub const ROLE: &str = "tauri";
const CONFIGURATION: &str = "{configuration}";
const CLOSE_PROTOCOL_MISMATCH: u16 = 4426;

const START_TIMEOUT: Duration = Duration::from_secs(15);
const RESTART_WINDOW: Duration = Duration::from_secs(10 * 60);
/// How often the discovery files are read again while a host is held or the next try is waited for.
const RECHECK: Duration = Duration::from_secs(5);
const HELLO_TIMEOUT: Duration = Duration::from_secs(5);
const DISCOVERY_POLL: Duration = Duration::from_millis(200);
const BACKOFF_INITIAL: Duration = Duration::from_millis(500);
const BACKOFF_MAX: Duration = Duration::from_secs(10);
const BACKOFF_JITTER: f64 = 0.3;
#[cfg(not(windows))]
const EXIT_POLL: Duration = Duration::from_secs(2);

/// One .NET host the app talks to, as Electron Main's BackendOptions names it. `Backend::new` fills the defaults
/// MindAttic.Components.Electron.Host uses; the setters change the rest.
#[derive(Debug, Clone, PartialEq, Eq)]
#[non_exhaustive]
pub struct Backend {
    /// The name the app and the relays know it by.
    pub name: String,
    /// Its folder under `%LOCALAPPDATA%\MindAttic` (the host's `AppName`), where its discovery and token files are.
    pub app_folder: String,
    /// Its exe's file name without the extension.
    pub exe_stem: String,
    /// An environment variable naming the exe; when set, it is the only candidate.
    pub exe_env: Option<String>,
    /// An installed host's folder beside the app's: `<app folder>/../<install folder>/<exe>` is searched.
    pub install_folder: Option<String>,
    /// Where the exe is built in a dev checkout, from the Tauri project folder (the one holding src-tauri), searched
    /// only by an exe run from cargo's target folder. `{configuration}` is replaced by Debug and Release in turn, and a
    /// `*` segment matches each folder found there at run time, newest first, so no target framework is written down.
    pub dev_path: Option<String>,
    /// The environment variable the token is handed to the host in.
    pub token_env: String,
    /// The environment variable a port would be in; removed from the host's environment, so it picks its own.
    pub port_env: String,
    pub discovery_file: String,
    pub token_file: String,
    /// The socket path of a host whose discovery file names none.
    pub path: String,
    /// How long a started host has to write its discovery file, as Electron's `discoveryTimeoutMs`; unset, 15 s for
    /// `Backends` and 60 s for an `Endpoint`.
    pub start_timeout: Option<Duration>,
}

impl Backend {
    pub fn new(name: impl Into<String>, app_folder: impl Into<String>, exe_stem: impl Into<String>) -> Self {
        Self {
            name: name.into(),
            app_folder: app_folder.into(),
            exe_stem: exe_stem.into(),
            exe_env: None,
            install_folder: None,
            dev_path: None,
            token_env: "MINDATTIC_UIHOST_TOKEN".into(),
            port_env: "MINDATTIC_UIHOST_PORT".into(),
            discovery_file: "uihost.json".into(),
            token_file: "uihost.token".into(),
            path: "/bridge".into(),
            start_timeout: None,
        }
    }

    pub fn exe_env(mut self, variable: impl Into<String>) -> Self {
        self.exe_env = Some(variable.into());
        self
    }

    pub fn install_folder(mut self, folder: impl Into<String>) -> Self {
        self.install_folder = Some(folder.into());
        self
    }

    pub fn dev_path(mut self, path: impl Into<String>) -> Self {
        self.dev_path = Some(path.into());
        self
    }

    pub fn token_env(mut self, variable: impl Into<String>) -> Self {
        self.token_env = variable.into();
        self
    }

    pub fn port_env(mut self, variable: impl Into<String>) -> Self {
        self.port_env = variable.into();
        self
    }

    pub fn discovery_file(mut self, name: impl Into<String>) -> Self {
        self.discovery_file = name.into();
        self
    }

    pub fn token_file(mut self, name: impl Into<String>) -> Self {
        self.token_file = name.into();
        self
    }

    pub fn path(mut self, path: impl Into<String>) -> Self {
        self.path = path.into();
        self
    }

    pub fn start_timeout(mut self, timeout: Duration) -> Self {
        self.start_timeout = Some(timeout);
        self
    }
}

/// A host that answered: where it listens and its token. Not `Debug`, so the token can't be printed by accident.
#[derive(Clone)]
pub struct Live {
    pub port: u16,
    pub path: String,
    pub pid: u32,
    /// The discovery file's epoch, which a host restarted under the same pid changes.
    pub epoch: String,
    pub token: String,
}

impl Live {
    pub fn url(&self) -> String {
        format!("ws://127.0.0.1:{}{}", self.port, self.path)
    }
}

struct Slot {
    backend: Backend,
    folder: Option<PathBuf>,
    current: Mutex<Option<Live>>,
    launching: AtomicBool,
    refreshing: tokio::sync::Mutex<()>,
}

impl Slot {
    fn get(&self) -> Option<Live> {
        self.current.lock().ok()?.clone()
    }

    fn set(&self, live: Option<Live>) {
        if let Ok(mut current) = self.current.lock() {
            *current = live;
        }
    }

    fn holds(&self, found: &Live) -> bool {
        self.get().is_some_and(|current| current.pid == found.pid && current.epoch == found.epoch && same_bytes(current.token.as_bytes(), found.token.as_bytes()))
    }

    /// Re-reads the discovery and token files and, when they name a live host other than the one held (another took
    /// over, or none is held), switches to it once its hello answers. Concurrent calls take turns; it does nothing
    /// while a host is being found or started.
    async fn refresh(&self) -> Option<Live> {
        let Some(folder) = &self.folder else { return self.get() };
        let _turn = self.refreshing.lock().await;
        if self.launching.load(Ordering::Acquire) {
            return self.get();
        }
        let Ok(found) = read_discovery(&self.backend, folder, is_process_alive) else { return self.get() };
        if self.holds(&found) {
            return self.get();
        }
        if let Err(Failure::Protocol(why) | Failure::Other(why)) = hello(&found).await {
            log(&self.backend, &format!("Not switching to the host (pid {}): hello failed: {why}.", found.pid));
            return self.get();
        }
        if self.launching.load(Ordering::Acquire) {
            return self.get();
        }
        log(&self.backend, &format!("Switching to the host (pid {}) on port {}, which the discovery file names.", found.pid, found.port));
        self.set(Some(found.clone()));
        Some(found)
    }
}

/// Each backend's live endpoint, managed by the plugin when the app names any; `None` while that host is starting,
/// restarting or down.
pub struct Backends(Vec<Arc<Slot>>);

impl Backends {
    /// The named backend's endpoint.
    pub fn live(&self, name: &str) -> Option<Live> {
        self.0.iter().find(|slot| slot.backend.name == name)?.get()
    }

    /// Whether the app named a backend `name`.
    pub fn has(&self, name: &str) -> bool {
        self.0.iter().any(|slot| slot.backend.name == name)
    }

    /// The first backend's endpoint.
    pub fn default_live(&self) -> Option<Live> {
        self.0.first()?.get()
    }

    /// The named backend's endpoint after reading its discovery files again, switching to a host that took over once
    /// its hello answers. A relay calls it before each connect, so a reconnect reaches the live host with its token.
    pub async fn refresh(&self, name: &str) -> Option<Live> {
        let slot = self.0.iter().find(|slot| slot.backend.name == name)?.clone();
        slot.refresh().await
    }

    /// `refresh` of the first backend.
    pub async fn refresh_default(&self) -> Option<Live> {
        let slot = self.0.first()?.clone();
        slot.refresh().await
    }
}

#[derive(Debug, PartialEq)]
pub(crate) enum Stale {
    NoDiscovery,
    Malformed,
    Protocol { min: i64, max: i64 },
    PidGone(u32),
    NoToken,
    TokenMismatch,
}

impl std::fmt::Display for Stale {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Stale::NoDiscovery => write!(f, "no readable discovery file"),
            Stale::Malformed => write!(f, "the discovery file is malformed"),
            Stale::Protocol { min, max } => write!(f, "the host speaks protocol {min}-{max}, this app needs {PROTOCOL_VERSION}"),
            Stale::PidGone(pid) => write!(f, "host pid {pid} is not running"),
            Stale::NoToken => write!(f, "no readable token file"),
            Stale::TokenMismatch => write!(f, "the token file does not match tokenHash"),
        }
    }
}

enum Failure {
    /// The host speaks another protocol version: reported, never retried.
    Protocol(String),
    Other(String),
}

/// Manages `Backends` and finds or starts each one in the background, keeping it found.
pub fn start(app: &AppHandle<Wry>, backends: &[Backend]) {
    let slots: Vec<Arc<Slot>> = backends
        .iter()
        .map(|backend| {
            Arc::new(Slot {
                backend: backend.clone(),
                folder: discovery_folder(&backend.app_folder),
                current: Mutex::new(None),
                launching: AtomicBool::new(false),
                refreshing: tokio::sync::Mutex::new(()),
            })
        })
        .collect();
    for slot in &slots {
        tauri::async_runtime::spawn(supervise(slot.clone()));
    }
    app.manage(Backends(slots));
}

fn log(backend: &Backend, message: &str) {
    eprintln!("[backend {}] {message}", backend.name);
}

async fn supervise(slot: Arc<Slot>) {
    let backend = &slot.backend;
    let Some(folder) = slot.folder.clone() else {
        log(backend, "The per-user data folder is unknown; the host can't be found.");
        return;
    };
    let mut failures: Vec<Instant> = Vec::new();
    let mut last = String::new();
    loop {
        let (how, protocol) = if slot.get().is_some() {
            hold(&slot).await;
            ("its process is gone".to_string(), false)
        } else {
            slot.launching.store(true, Ordering::Release);
            let launched = launch(backend, &folder).await;
            slot.launching.store(false, Ordering::Release);
            match launched {
                Ok(live) => {
                    slot.set(Some(live));
                    hold(&slot).await;
                    ("its process is gone".to_string(), false)
                }
                Err(Failure::Protocol(why)) => (why, true),
                Err(Failure::Other(why)) => (why, false),
            }
        };
        let now = Instant::now();
        failures.retain(|at| now.duration_since(*at) < RESTART_WINDOW);
        failures.push(now);
        // Another protocol version is not started over; it is read again at the longest wait, in case a host that
        // speaks this one takes over.
        let delay = if protocol { BACKOFF_MAX } else { backoff_delay(failures.len(), random_unit()) };
        if how != last {
            log(backend, &format!("The host is not available ({how}); trying again in {} ms.", delay.as_millis()));
            last = how;
        }
        wait(&slot, delay).await;
    }
}

/// Keeps the held host until its process is gone and no other live host is named, following any that takes over.
async fn hold(slot: &Slot) {
    while let Some(pid) = slot.get().map(|live| live.pid) {
        let mut exit = Box::pin(wait_for_exit(pid));
        loop {
            if let Either::Left(_) = select(exit.as_mut(), Box::pin(tokio::time::sleep(RECHECK))).await {
                // Gone: unless the files name another live host, the slot is emptied.
                if slot.refresh().await.is_some_and(|live| live.pid == pid) {
                    slot.set(None);
                }
                break;
            }
            if slot.refresh().await.is_none_or(|live| live.pid != pid) {
                break;
            }
        }
    }
}

/// Waits `delay` before the next try, ending early when the discovery files name a live host that answers.
async fn wait(slot: &Slot, delay: Duration) {
    let until = Instant::now() + delay;
    loop {
        let left = until.saturating_duration_since(Instant::now());
        if left.is_zero() {
            return;
        }
        tokio::time::sleep(left.min(RECHECK)).await;
        if slot.refresh().await.is_some() {
            return;
        }
    }
}

async fn launch(backend: &Backend, folder: &Path) -> Result<Live, Failure> {
    match read_discovery(backend, folder, is_process_alive) {
        Ok(found) => match hello(&found).await {
            Ok(()) => {
                log(backend, &format!("Reusing the host (pid {}) on port {}.", found.pid, found.port));
                return Ok(found);
            }
            Err(Failure::Other(why)) => log(backend, &format!("Not reusing a backend: hello to port {} failed: {why}.", found.port)),
            Err(mismatch) => return Err(mismatch),
        },
        Err(stale @ Stale::Protocol { .. }) => return Err(Failure::Protocol(stale.to_string())),
        Err(stale) => log(backend, &format!("Not reusing a backend: {stale}.")),
    }
    let given = backend.exe_env.as_deref().and_then(|variable| std::env::var(variable).ok());
    let candidates = exe_candidates(backend, given.as_deref(), &app_folder());
    let exe = candidates.iter().find(|path| path.is_file()).ok_or_else(|| {
        let searched: Vec<String> = candidates.iter().map(|path| path.display().to_string()).collect();
        Failure::Other(format!("The host was not found. Searched: {}", searched.join("; ")))
    })?;
    log(backend, &format!("Starting {}.", exe.display()));
    let token = new_token().map_err(Failure::Other)?;
    let hash = token_hash(&token);
    let mut child = detached(backend, exe, &token).spawn().map_err(|error| Failure::Other(format!("The host could not start: {error}")))?;
    let deadline = Instant::now() + backend.start_timeout.unwrap_or(START_TIMEOUT);
    loop {
        if let Ok(found) = read_discovery(backend, folder, is_process_alive) {
            if found.pid == child.id() && token_hash(&found.token) == hash {
                log(backend, &format!("The host is listening on 127.0.0.1:{} (pid {}).", found.port, found.pid));
                return Ok(found);
            }
        }
        if let Ok(Some(status)) = child.try_wait() {
            return Err(Failure::Other(format!("The host exited before it was ready ({status})")));
        }
        if Instant::now() >= deadline {
            // Only a host this call started and that never became ready is ended here.
            let _ = child.kill();
            return Err(Failure::Other("The host did not write its discovery file in time".into()));
        }
        tokio::time::sleep(DISCOVERY_POLL).await;
    }
}

/// Detached, with no console and no inherited handles, so the host outlives this app. The token goes in the
/// environment, never in an argument.
fn detached(backend: &Backend, exe: &Path, token: &str) -> Command {
    let mut command = detached_command(exe.as_os_str(), exe.parent());
    command.env(&backend.token_env, token).env_remove(&backend.port_env);
    command
}

/// `program` with no console and no inherited handles, in `folder`, in a process group of its own.
pub(crate) fn detached_command(program: &std::ffi::OsStr, folder: Option<&Path>) -> Command {
    let mut command = Command::new(program);
    command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());
    if let Some(folder) = folder {
        command.current_dir(folder);
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_PROCESS_GROUP: u32 = 0x0000_0200;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW);
    }
    command
}

/// The `session.hello` this shell sends for itself, with the token.
fn hello_frame(token: &str) -> String {
    json!({
        "jsonrpc": "2.0",
        "id": 1,
        "method": "session.hello",
        "params": {
            "token": token,
            "protocolVersion": PROTOCOL_VERSION,
            "client": "tauri-shell",
            "clientVersion": env!("CARGO_PKG_VERSION"),
            "capabilities": [],
            "role": ROLE,
        },
    })
    .to_string()
}

/// Opens the host's socket, sends hello and closes again. A 4426 close is a protocol mismatch.
async fn hello(live: &Live) -> Result<(), Failure> {
    let answer = async {
        let (mut socket, _) = tokio_tungstenite::connect_async(live.url()).await.map_err(|error| Failure::Other(error.to_string()))?;
        socket.send(Message::text(hello_frame(&live.token))).await.map_err(|error| Failure::Other(error.to_string()))?;
        while let Some(message) = socket.next().await {
            match message.map_err(|error| Failure::Other(error.to_string()))? {
                Message::Text(text) => {
                    let answer: Value = serde_json::from_str(text.as_str()).unwrap_or(Value::Null);
                    if answer.get("id") != Some(&json!(1)) {
                        continue;
                    }
                    let _ = socket.close(None).await;
                    return match answer.get("error") {
                        None => Ok(()),
                        Some(error) => Err(Failure::Other(error.get("message").and_then(Value::as_str).unwrap_or("hello was refused").to_string())),
                    };
                }
                Message::Close(Some(frame)) if u16::from(frame.code) == CLOSE_PROTOCOL_MISMATCH => {
                    return Err(Failure::Protocol(format!("the host speaks another protocol version ({}), this app needs {PROTOCOL_VERSION}", frame.reason.as_str())));
                }
                Message::Close(frame) => {
                    return Err(Failure::Other(format!("closed with code {}", frame.map_or(1005, |frame| u16::from(frame.code)))));
                }
                _ => {}
            }
        }
        Err(Failure::Other("closed before hello was answered".into()))
    };
    tokio::time::timeout(HELLO_TIMEOUT, answer).await.unwrap_or_else(|_| Err(Failure::Other("hello timed out".into())))
}

pub(crate) fn discovery_folder(app_folder: &str) -> Option<PathBuf> {
    let home = || std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from);
    let data = if cfg!(windows) {
        std::env::var_os("LOCALAPPDATA").map(PathBuf::from).or_else(|| Some(home()?.join("AppData").join("Local")))
    } else if cfg!(target_os = "macos") {
        Some(home()?.join("Library").join("Application Support"))
    } else {
        std::env::var_os("XDG_DATA_HOME").map(PathBuf::from).or_else(|| Some(home()?.join(".local").join("share")))
    };
    Some(data?.join("MindAttic").join(app_folder))
}

pub(crate) fn app_folder() -> PathBuf {
    std::env::current_exe().ok().and_then(|exe| exe.parent().map(Path::to_path_buf)).unwrap_or_default()
}

/// The paths searched for the host's exe, in order: the exe variable's value alone when set; else beside the app, the
/// installed folder next to the app's, `resources/backend`, then, for an exe run from cargo's `target` folder, the
/// dev path (Debug first for a debug build, Release first otherwise).
pub(crate) fn exe_candidates(backend: &Backend, given: Option<&str>, app_folder: &Path) -> Vec<PathBuf> {
    if let Some(given) = given.filter(|given| !given.is_empty()) {
        return vec![PathBuf::from(given)];
    }
    let file_name = format!("{}{}", backend.exe_stem, std::env::consts::EXE_SUFFIX);
    let mut candidates = vec![app_folder.join(&file_name)];
    if let Some(install) = &backend.install_folder {
        candidates.push(app_folder.join("..").join(install).join(&file_name));
    }
    candidates.push(app_folder.join("resources").join("backend").join(&file_name));
    let profile = app_folder.file_name().and_then(|name| name.to_str()).unwrap_or_default();
    if let (Some(project), Some(dev_path)) = (dev_project(app_folder), &backend.dev_path) {
        let configurations = if profile == "debug" { ["Debug", "Release"] } else { ["Release", "Debug"] };
        for configuration in configurations {
            candidates.extend(expand_wildcards(&project, &dev_path.replace(CONFIGURATION, configuration)).into_iter().map(|folder| folder.join(&file_name)));
        }
    }
    candidates
}

/// `relative` under `base`, each `*` segment matched against the folders there now, newest first; a path without one is
/// returned as is, and a `*` that matches nothing gives nothing.
fn expand_wildcards(base: &Path, relative: &str) -> Vec<PathBuf> {
    let mut paths = vec![base.to_path_buf()];
    for segment in relative.split(['/', '\\']).filter(|segment| !segment.is_empty()) {
        if segment != "*" {
            paths.iter_mut().for_each(|path| path.push(segment));
            continue;
        }
        paths = paths
            .iter()
            .flat_map(|path| {
                let mut folders: Vec<(std::time::SystemTime, PathBuf)> = std::fs::read_dir(path)
                    .into_iter()
                    .flatten()
                    .flatten()
                    .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
                    .map(|entry| (entry.metadata().and_then(|meta| meta.modified()).unwrap_or(std::time::UNIX_EPOCH), entry.path()))
                    .collect();
                folders.sort_by_key(|folder| std::cmp::Reverse(folder.0));
                folders.into_iter().map(|(_, folder)| folder)
            })
            .collect();
    }
    paths
}

/// The Tauri project folder (the one holding src-tauri) of an exe run from cargo's `target` folder; none otherwise.
pub(crate) fn dev_project(app_folder: &Path) -> Option<PathBuf> {
    let under_target = app_folder.parent().and_then(Path::file_name).is_some_and(|name| name == "target");
    // target/<profile> is in src-tauri, which is in the project folder.
    under_target.then(|| app_folder.join("..").join("..").join(".."))
}

/// Reads the discovery and token files. Stale when either is missing or unreadable, the host's protocol range
/// excludes this shell's, its pid is not running, or the token does not hash to `tokenHash`.
pub(crate) fn read_discovery(backend: &Backend, folder: &Path, alive: impl Fn(u32) -> bool) -> Result<Live, Stale> {
    let text = std::fs::read_to_string(folder.join(&backend.discovery_file)).map_err(|_| Stale::NoDiscovery)?;
    let file: Value = serde_json::from_str(&text).map_err(|_| Stale::NoDiscovery)?;
    let int = |key: &str| file.get(key).and_then(Value::as_i64).ok_or(Stale::Malformed);
    let (max, min) = (int("protocolVersion")?, int("minProtocolVersion")?);
    let pid = u32::try_from(int("pid")?).map_err(|_| Stale::Malformed)?;
    let port = u16::try_from(int("port")?).ok().filter(|port| *port > 0).ok_or(Stale::Malformed)?;
    let hash = file.get("tokenHash").and_then(Value::as_str).ok_or(Stale::Malformed)?;
    let epoch = file.get("epoch").and_then(Value::as_str).unwrap_or_default().to_string();
    let path = match file.get("path") {
        None => backend.path.as_str(),
        Some(path) => path.as_str().filter(|path| path.starts_with('/')).ok_or(Stale::Malformed)?,
    };
    if PROTOCOL_VERSION < min || PROTOCOL_VERSION > max {
        return Err(Stale::Protocol { min, max });
    }
    if !alive(pid) {
        return Err(Stale::PidGone(pid));
    }
    let token = std::fs::read_to_string(folder.join(&backend.token_file)).map_err(|_| Stale::NoToken)?;
    if !same_bytes(token_hash(&token).as_bytes(), hash.as_bytes()) {
        return Err(Stale::TokenMismatch);
    }
    Ok(Live { port, path: path.to_string(), pid, epoch, token })
}

/// `sha256:<lowercase hex>` of the token's UTF-8 bytes.
fn token_hash(token: &str) -> String {
    let hex: String = Sha256::digest(token.as_bytes()).iter().map(|byte| format!("{byte:02x}")).collect();
    format!("sha256:{hex}")
}

/// Compares in time that depends on the length only.
fn same_bytes(left: &[u8], right: &[u8]) -> bool {
    left.len() == right.len() && left.iter().zip(right).fold(0u8, |difference, (a, b)| difference | (a ^ b)) == 0
}

/// A per-launch token: 32 bytes from the system's generator, base64url without padding.
fn new_token() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(|error| format!("No random bytes for the token: {error}"))?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes))
}

fn random_unit() -> f64 {
    let mut bytes = [0u8; 4];
    match getrandom::fill(&mut bytes) {
        Ok(()) => f64::from(u32::from_le_bytes(bytes)) / f64::from(u32::MAX),
        Err(_) => 0.5,
    }
}

/// The wait before retry `attempt` (1-based): doubling from the initial delay to the cap, with symmetric jitter.
fn backoff_delay(attempt: usize, random: f64) -> Duration {
    let doublings = u32::try_from(attempt.saturating_sub(1)).unwrap_or(u32::MAX).min(16);
    let base = BACKOFF_INITIAL.saturating_mul(2u32.pow(doublings)).min(BACKOFF_MAX);
    base.mul_f64(1.0 - BACKOFF_JITTER + 2.0 * BACKOFF_JITTER * random.clamp(0.0, 1.0)).min(BACKOFF_MAX)
}

#[cfg(windows)]
pub(crate) fn is_process_alive(pid: u32) -> bool {
    use windows::Win32::Foundation::{CloseHandle, ERROR_ACCESS_DENIED, STILL_ACTIVE};
    use windows::Win32::System::Threading::{GetExitCodeProcess, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    if pid == 0 {
        return false;
    }
    // SAFETY: the handle is used only here and closed before returning.
    unsafe {
        match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
            Ok(handle) => {
                let mut code = 0u32;
                let running = GetExitCodeProcess(handle, &mut code).is_ok() && code == STILL_ACTIVE.0 as u32;
                let _ = CloseHandle(handle);
                running
            }
            Err(error) => error.code() == ERROR_ACCESS_DENIED.to_hresult(),
        }
    }
}

#[cfg(not(windows))]
pub(crate) fn is_process_alive(pid: u32) -> bool {
    pid != 0 && Command::new("kill").args(["-0", &pid.to_string()]).stderr(Stdio::null()).status().is_ok_and(|status| status.success())
}

/// Returns once the process is gone. On Windows it waits on the process itself, so nothing polls.
#[cfg(windows)]
async fn wait_for_exit(pid: u32) {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Threading::{OpenProcess, WaitForSingleObject, INFINITE, PROCESS_SYNCHRONIZE};
    let _ = tauri::async_runtime::spawn_blocking(move || {
        // SAFETY: the handle is used only on this thread and closed before returning.
        unsafe {
            if let Ok(handle) = OpenProcess(PROCESS_SYNCHRONIZE, false, pid) {
                WaitForSingleObject(handle, INFINITE);
                let _ = CloseHandle(handle);
            }
        }
    })
    .await;
}

#[cfg(not(windows))]
async fn wait_for_exit(pid: u32) {
    while is_process_alive(pid) {
        tokio::time::sleep(EXIT_POLL).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE_STEM: &str = "MindAttic.Orchestrator.UiHost";
    const DEV_PATH: &str = "../MindAttic.Orchestrator.UiHost/bin/{configuration}/net10.0-windows";

    fn backend() -> Backend {
        Backend::new("uihost", "Orchestrator", EXE_STEM).install_folder("UiHost").dev_path(DEV_PATH)
    }

    fn folder(name: &str) -> PathBuf {
        let folder = std::env::temp_dir().join(format!("mindattic-tauri-backend-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&folder);
        std::fs::create_dir_all(&folder).unwrap();
        folder
    }

    fn discovery(hash: &str) -> Value {
        json!({ "protocolVersion": 1, "minProtocolVersion": 1, "host": "MindAttic.Orchestrator.UiHost", "hostVersion": "1.0.0", "pid": 4242,
            "startedAt": "2026-12-08T00:00:00Z", "port": 50123, "path": "/ui", "epoch": "e", "tokenHash": hash })
    }

    fn write(folder: &Path, file: Option<&Value>, token: Option<&str>) {
        if let Some(file) = file {
            std::fs::write(folder.join(backend().discovery_file), file.to_string()).unwrap();
        }
        if let Some(token) = token {
            std::fs::write(folder.join(backend().token_file), token).unwrap();
        }
    }

    fn stale(folder: &Path, alive: bool) -> Stale {
        read_discovery(&backend(), folder, |_| alive).err().expect("the discovery should be stale")
    }

    #[test]
    fn the_given_exe_is_the_only_candidate() {
        let app = Path::new("C:/repo/src-tauri/target/debug");
        assert_eq!(exe_candidates(&backend(), Some("D:/x/UiHost.exe"), app), vec![PathBuf::from("D:/x/UiHost.exe")]);
        assert!(exe_candidates(&backend(), Some(""), app).len() > 1);
    }

    #[test]
    fn an_installed_app_looks_beside_itself_then_the_uihost_folder_then_resources() {
        let app = Path::new("R:/Apps/MindAttic.Orchestrator/Tauri");
        let name = format!("{EXE_STEM}{}", std::env::consts::EXE_SUFFIX);
        assert_eq!(
            exe_candidates(&backend(), None, app),
            vec![app.join(&name), app.join("..").join("UiHost").join(&name), app.join("resources").join("backend").join(&name)]
        );
    }

    #[test]
    fn a_debug_build_under_target_adds_the_dev_bin_debug_first() {
        let app = Path::new("C:/repo/src/MindAttic.Orchestrator.Tauri/src-tauri/target/debug");
        let candidates = exe_candidates(&backend(), None, app);
        let dev: Vec<String> = candidates[3..].iter().map(|path| path.to_string_lossy().replace('\\', "/")).collect();
        assert_eq!(dev.len(), 2);
        assert!(dev[0].contains("target/debug/../../../../MindAttic.Orchestrator.UiHost/bin/Debug/net10.0-windows/"));
        assert!(dev[1].contains("/bin/Release/net10.0-windows/"));
    }

    #[test]
    fn a_release_build_under_target_tries_release_first() {
        let candidates = exe_candidates(&backend(), None, Path::new("C:/repo/src-tauri/target/release"));
        assert!(candidates[3].to_string_lossy().contains("Release"));
        assert!(candidates[4].to_string_lossy().contains("Debug"));
    }

    #[test]
    fn a_current_discovery_gives_the_port_path_pid_and_token() {
        let folder = folder("current");
        write(&folder, Some(&discovery(&token_hash("secret"))), Some("secret"));
        let live = read_discovery(&backend(), &folder, |pid| pid == 4242).expect("the discovery should be current");
        assert_eq!((live.port, live.path.as_str(), live.pid, live.token.as_str()), (50123, "/ui", 4242, "secret"));
        assert_eq!(live.url(), "ws://127.0.0.1:50123/ui");
    }

    #[test]
    fn a_discovery_without_a_path_is_the_bridge_path() {
        let folder = folder("no-path");
        let mut file = discovery(&token_hash("secret"));
        file.as_object_mut().unwrap().remove("path");
        write(&folder, Some(&file), Some("secret"));
        assert_eq!(read_discovery(&backend(), &folder, |_| true).ok().map(|live| live.path), Some(backend().path));
    }

    #[test]
    fn missing_or_unreadable_files_are_stale() {
        let folder = folder("missing");
        assert_eq!(stale(&folder, true), Stale::NoDiscovery);
        std::fs::write(folder.join(backend().discovery_file), "{ not json").unwrap();
        assert_eq!(stale(&folder, true), Stale::NoDiscovery);
        write(&folder, Some(&discovery(&token_hash("secret"))), None);
        assert_eq!(stale(&folder, true), Stale::NoToken);
    }

    #[test]
    fn a_malformed_discovery_is_stale() {
        let folder = folder("malformed");
        for (key, value) in [("port", json!(0)), ("port", json!(70000)), ("pid", json!("x")), ("path", json!("ui")), ("tokenHash", json!(1))] {
            let mut file = discovery(&token_hash("secret"));
            file[key] = value;
            write(&folder, Some(&file), Some("secret"));
            assert_eq!(stale(&folder, true), Stale::Malformed, "{key}");
        }
    }

    #[test]
    fn a_dead_pid_a_swapped_token_and_another_protocol_are_stale() {
        let folder = folder("stale");
        write(&folder, Some(&discovery(&token_hash("secret"))), Some("secret"));
        assert_eq!(stale(&folder, false), Stale::PidGone(4242));
        write(&folder, None, Some("another"));
        assert_eq!(stale(&folder, true), Stale::TokenMismatch);
        let mut file = discovery(&token_hash("secret"));
        file["protocolVersion"] = json!(3);
        file["minProtocolVersion"] = json!(2);
        write(&folder, Some(&file), Some("secret"));
        assert_eq!(stale(&folder, true), Stale::Protocol { min: 2, max: 3 });
    }

    #[test]
    fn the_token_hash_is_prefixed_lowercase_sha256() {
        assert_eq!(token_hash("abc"), "sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    #[test]
    fn backoff_doubles_to_the_cap_with_jitter() {
        assert_eq!(backoff_delay(1, 0.5), BACKOFF_INITIAL);
        assert_eq!(backoff_delay(2, 0.5), BACKOFF_INITIAL * 2);
        assert_eq!(backoff_delay(1, 0.0), BACKOFF_INITIAL.mul_f64(1.0 - BACKOFF_JITTER));
        assert_eq!(backoff_delay(40, 1.0), BACKOFF_MAX);
    }
}
