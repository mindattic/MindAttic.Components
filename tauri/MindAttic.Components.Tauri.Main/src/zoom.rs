//! A page's zoom factor through ShellApi.zoom, as Electron Main's windows\appWindows.ts answers zoomGet and zoomSet:
//! the factor is kept per window, clamped to 0.25-5, and saved with the window state while that module is on.

use std::{collections::HashMap, sync::Mutex};

use tauri::{Manager, State, Webview, Wry};

const MIN_ZOOM: f64 = 0.25;
const MAX_ZOOM: f64 = 5.0;

/// Each window's zoom factor, by window label; a window not in it is at 1. Always managed by the plugin.
#[derive(Default)]
pub struct Zooms(Mutex<HashMap<String, f64>>);

impl Zooms {
    pub fn get(&self, label: &str) -> Option<f64> {
        self.0.lock().ok()?.get(label).copied()
    }
}

/// Sets `webview`'s zoom to `factor` clamped, records it for its window and answers the factor applied.
pub fn apply(webview: &Webview<Wry>, factor: f64) -> Result<f64, String> {
    let factor = factor.clamp(MIN_ZOOM, MAX_ZOOM);
    webview.set_zoom(factor).map_err(|error| error.to_string())?;
    if let Ok(mut zooms) = webview.state::<Zooms>().0.lock() {
        zooms.insert(webview.window().label().to_owned(), factor);
    }
    Ok(factor)
}

/// The calling window's zoom factor (1 is 100%).
#[tauri::command]
pub fn zoom_get(webview: Webview<Wry>, zooms: State<'_, Zooms>) -> f64 {
    zooms.get(webview.window().label()).unwrap_or(1.0)
}

/// Sets the calling window's zoom factor, clamped to 0.25-5; answers the factor applied.
#[tauri::command]
pub fn zoom_set(webview: Webview<Wry>, factor: f64) -> Result<f64, String> {
    if !factor.is_finite() {
        return Err("setZoom: factor must be a number.".into());
    }
    apply(&webview, factor)
}
