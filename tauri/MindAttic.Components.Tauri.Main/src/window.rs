//! In-page window controls for a frameless window through ShellApi.window, as Electron Main's preload window API
//! answers the TitleBar: minimize, maximize or restore, close, whether it is maximized, a drag started from the page,
//! and MAXIMIZED_CHANGED_EVENT to the window whenever that changes. The commands are async, so they run off the main
//! thread: a sync one would maximize on it and wait there for the resize it makes.

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use tauri::{Emitter, EventTarget, Window, WindowEvent, Wry};

use crate::window_state::is_maximized;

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
