//! What an app gives `builder`, and the app_info command that answers from it.

use serde::Serialize;
use tauri::{AppHandle, State, Wry};

use crate::backend::Backend;
use crate::endpoint::Endpoint;
use crate::streams::Stream;

/// What an app gives `builder`. Each kit module adds its own fields; `Options::default()` leaves every one at its default.
#[derive(Debug, Clone)]
#[non_exhaustive]
pub struct Options {
    /// The name app_info reports. Default: the app's own, from tauri.conf.json.
    pub name: Option<String>,
    /// One instance per user: a second start hands its command line to the first and exits. Default: on.
    pub single_instance: bool,
    /// Each window comes back at the size and place it was closed at, per window label and monitor layout. Default: on.
    pub window_state: bool,
    /// The .NET hosts found or started for the app; the first is the default. Default: none.
    pub backends: Vec<Backend>,
    /// Hosts found or started per connect rather than kept, which a relay opens by name as it does a backend. Default: none.
    pub endpoints: Vec<Endpoint>,
    /// Sockets the page opens by name with `window.mindattic.openStream(name, params)`, as Electron Main's `streams`. Default: none.
    pub streams: Vec<Stream>,
    /// The page may open an app route in a window of its own (window_open, ShellApi.openWindow). Default: off.
    pub secondary_windows: bool,
}

impl Default for Options {
    fn default() -> Self {
        Self { name: None, single_instance: true, window_state: true, backends: Vec::new(), endpoints: Vec::new(), streams: Vec::new(), secondary_windows: false }
    }
}

impl Options {
    pub fn name(mut self, name: impl Into<String>) -> Self {
        self.name = Some(name.into());
        self
    }

    pub fn single_instance(mut self, on: bool) -> Self {
        self.single_instance = on;
        self
    }

    pub fn window_state(mut self, on: bool) -> Self {
        self.window_state = on;
        self
    }

    pub fn secondary_windows(mut self, on: bool) -> Self {
        self.secondary_windows = on;
        self
    }

    /// Adds a host to find or start; the first added is the default.
    pub fn backend(mut self, backend: Backend) -> Self {
        self.backends.push(backend);
        self
    }

    /// Adds a host found or started per connect, opened by its backend's name.
    pub fn endpoint(mut self, endpoint: Endpoint) -> Self {
        self.endpoints.push(endpoint);
        self
    }

    /// Adds a stream the page may open by its name.
    pub fn stream(mut self, stream: Stream) -> Self {
        self.streams.push(stream);
        self
    }
}

/// The page's AppInfo shape.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AppInfo {
    pub name: String,
    pub version: String,
    pub platform: &'static str,
}

/// The platform as Node names it, which is what Electron's app info carries.
fn platform() -> &'static str {
    match std::env::consts::OS {
        "windows" => "win32",
        "macos" => "darwin",
        other => other,
    }
}

/// The app's name, version and platform.
#[tauri::command]
pub fn app_info(app: AppHandle<Wry>, options: State<'_, Options>) -> AppInfo {
    let package = app.package_info();
    AppInfo { name: options.name.clone().unwrap_or_else(|| package.name.clone()), version: package.version.to_string(), platform: platform() }
}
