//! In-page window controls for a frameless window through ShellApi.window, as Electron Main's preload window API
//! answers the TitleBar: minimize, maximize or restore, close, whether it is maximized, a drag started from the page,
//! and MAXIMIZED_CHANGED_EVENT to the window whenever that changes. The commands are async, so they run off the main
//! thread: a sync one would maximize on it and wait there for the resize it makes. With `Options.secondary_windows` on,
//! window_open opens an app route in a window of its own, as Electron Main's openWindow does.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{AppHandle, Emitter, EventTarget, Manager, State, WebviewUrl, WebviewWindowBuilder, Window, WindowEvent, Wry};

use crate::window_state::is_maximized;
use crate::Options;

/// Emitted to a window, with whether it is maximized now, each time that changes.
pub const MAXIMIZED_CHANGED_EVENT: &str = "mindattic:maximized-changed";

#[tauri::command]
pub async fn window_minimize(window: Window<Wry>) -> Result<(), String> {
    window.minimize().map_err(|error| error.to_string())
}

/// Maximizes the calling window, or restores it when it is maximized; answers whether it is maximized afterwards.
#[tauri::command]
pub async fn window_toggle_maximize(window: Window<Wry>) -> Result<bool, String> {
    if is_maximized(&window) {
        window.unmaximize().map_err(|error| error.to_string())?;
        Ok(false)
    } else {
        window.maximize().map_err(|error| error.to_string())?;
        Ok(true)
    }
}

/// Asks the calling window to close, as its own close button would, so CloseRequested handlers run.
#[tauri::command]
pub async fn window_close(window: Window<Wry>) -> Result<(), String> {
    window.close().map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn window_is_maximized(window: Window<Wry>) -> bool {
    is_maximized(&window)
}

/// Moves the calling window with the pointer while its primary button is held, as a native title bar does.
#[tauri::command]
pub async fn window_start_drag(window: Window<Wry>) -> Result<(), String> {
    window.start_dragging().map_err(|error| error.to_string())
}

/// The label of every window window_open makes starts with this; the rest is the route's path with each character but a
/// letter or digit made a dash (`/projects/42?tab=log` is `route-projects-42`), so a route opened twice focuses one window.
pub const SECONDARY_WINDOW_PREFIX: &str = "route-";

/// The longest route window_open takes, as the WebView2 host's.
const MAX_ROUTE_LENGTH: usize = 2048;

/// Whether `route` is an app route (`/terminal`, `/projects/42?tab=log`), as the WebView2 host's IsRoute.
fn is_route(route: &str) -> bool {
    !route.is_empty() && route.len() <= MAX_ROUTE_LENGTH && route.starts_with('/') && !route.chars().any(char::is_control)
}

/// The label of the window showing `route`.
fn route_label(route: &str) -> String {
    let path = route.split(['?', '#']).next().unwrap_or(route);
    let key: String = path.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect();
    format!("{SECONDARY_WINDOW_PREFIX}{}", key.trim_matches('-'))
}

/// Opens the app's page on `route` (its hash) in a window of its own, made from the app's first window in
/// tauri.conf.json, or restores, focuses and moves to `route` the one already open there. The new window is not the
/// main one, so closing the main window leaves it open. Refused unless the app turned `Options.secondary_windows` on.
#[tauri::command]
pub async fn window_open(app: AppHandle<Wry>, options: State<'_, Options>, route: String) -> Result<(), String> {
    if !options.secondary_windows {
        return Err("This app has no secondary windows.".into());
    }
    if !is_route(&route) {
        return Err("openWindow: route must be an app route such as /terminal.".into());
    }
    let label = route_label(&route);
    if let Some(open) = app.get_webview_window(&label) {
        let _ = open.unminimize();
        if let Ok(mut url) = open.url() {
            if url.fragment() != Some(route.as_str()) {
                url.set_fragment(Some(&route));
                open.navigate(url).map_err(|error| error.to_string())?;
            }
        }
        return open.set_focus().map_err(|error| error.to_string());
    }
    let mut config = app.config().app.windows.first().cloned().unwrap_or_default();
    config.label = label;
    config.url = WebviewUrl::App(format!("#{route}").into());
    WebviewWindowBuilder::from_config(&app, &config).and_then(|builder| builder.build()).map_err(|error| error.to_string())?;
    Ok(())
}

/// Emits MAXIMIZED_CHANGED_EVENT to `window` when a resize changes whether it is maximized.
pub fn track(window: &Window<Wry>) {
    let last = Arc::new(AtomicBool::new(is_maximized(window)));
    let tracked = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::Resized(_) = event {
            let maximized = is_maximized(&tracked);
            if last.swap(maximized, Ordering::SeqCst) != maximized {
                let _ = tracked.emit_to(EventTarget::window(tracked.label()), MAXIMIZED_CHANGED_EVENT, maximized);
            }
        }
    });
}
