//! A window comes back where it was, as Electron Main's windows\windowState.ts does: its normal (unmaximized) bounds
//! and whether it was maximized are saved per window label and monitor layout in `<app local data>\window-state.json`
//! when it closes, with its zoom factor when the page set one, and put back when it is made; bounds that no screen shows enough of are refused (the window keeps
//! the saved size, no larger than the primary screen, centred), and bounds larger than or partly off the screen they are on are pulled into its work area.

use std::{
    collections::HashMap,
    fs,
    path::PathBuf,
    sync::{Arc, Mutex},
};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Monitor, PhysicalPosition, PhysicalRect, PhysicalSize, Window, WindowEvent, Wry};

use crate::zoom::Zooms;

const FILE: &str = "window-state.json";

/// How much of a saved window a screen must show, across and down, for it to be put back there.
const MIN_VISIBLE: i64 = 64;

/// A window's normal bounds in physical pixels: the outer position and the inner size.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
struct Bounds {
    x: i32,
    y: i32,
    width: u32,
    height: u32,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
struct SavedWindowState {
    bounds: Bounds,
    maximized: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    zoom: Option<f64>,
}

/// The saved states, read once from the file; managed by the plugin while window state is on.
pub struct WindowStates {
    file: Option<PathBuf>,
    states: Mutex<HashMap<String, SavedWindowState>>,
}

impl WindowStates {
    pub fn load(app: &AppHandle<Wry>) -> Self {
        let file = app.path().app_local_data_dir().ok().map(|folder| folder.join(FILE));
        let states = file
            .as_ref()
            .and_then(|path| fs::read(path).ok())
            .and_then(|bytes| serde_json::from_slice::<HashMap<String, serde_json::Value>>(&bytes).ok())
            .map(|raw| raw.into_iter().filter_map(|(key, value)| Some((key, serde_json::from_value(value).ok().filter(usable)?))).collect())
            .unwrap_or_default();
        Self { file, states: Mutex::new(states) }
    }

    fn get(&self, key: &str) -> Option<SavedWindowState> {
        self.states.lock().ok()?.get(key).copied()
    }

    /// The zoom factor `window` was closed at, when the page had set one.
    pub fn zoom(&self, window: &Window<Wry>) -> Option<f64> {
        self.get(&key(window))?.zoom.filter(|zoom| zoom.is_finite())
    }

    /// Records `state` under `key` and writes the file; placement is a convenience, so a write that fails is let go.
    fn put(&self, key: String, state: SavedWindowState) {
        let Ok(mut states) = self.states.lock() else { return };
        states.insert(key, state);
        let (Some(file), Ok(text)) = (&self.file, serde_json::to_vec_pretty(&*states)) else { return };
        let temp = file.with_extension("json.tmp");
        let _ = file.parent().map(fs::create_dir_all).transpose().and_then(|_| fs::write(&temp, text)).and_then(|()| fs::rename(&temp, file));
    }
}

fn usable(state: &SavedWindowState) -> bool {
    state.bounds.width > 0 && state.bounds.height > 0
}

/// The monitors' places and sizes, sorted, so a state saved on one arrangement of screens is not used on another.
fn layout(monitors: &[Monitor]) -> String {
    let mut screens: Vec<String> = monitors.iter().map(|m| format!("{},{},{}x{}", m.position().x, m.position().y, m.size().width, m.size().height)).collect();
    screens.sort();
    screens.join(";")
}

fn key(window: &Window<Wry>) -> String {
    format!("{}@{}", window.label(), layout(&window.available_monitors().unwrap_or_default()))
}

fn visible_on(bounds: Bounds, area: &PhysicalRect<i32, u32>) -> bool {
    let (left, top) = (i64::from(area.position.x), i64::from(area.position.y));
    let (right, bottom) = (left + i64::from(area.size.width), top + i64::from(area.size.height));
    let (x, y) = (i64::from(bounds.x), i64::from(bounds.y));
    let across = (x + i64::from(bounds.width)).min(right) - x.max(left);
    let down = (y + i64::from(bounds.height)).min(bottom) - y.max(top);
    across >= MIN_VISIBLE && down >= MIN_VISIBLE
}

/// `bounds` made to fit `area`: no larger, and moved inside it.
fn clamp(bounds: Bounds, area: &PhysicalRect<i32, u32>) -> Bounds {
    let width = bounds.width.min(area.size.width);
    let height = bounds.height.min(area.size.height);
    let x = bounds.x.max(area.position.x).min(area.position.x + (area.size.width - width) as i32);
    let y = bounds.y.max(area.position.y).min(area.position.y + (area.size.height - height) as i32);
    Bounds { x, y, width, height }
}

fn current_bounds(window: &Window<Wry>) -> Option<Bounds> {
    let position = window.outer_position().ok()?;
    let size = window.inner_size().ok()?;
    Some(Bounds { x: position.x, y: position.y, width: size.width, height: size.height })
}

/// Whether the window shows its normal bounds now (not maximized, minimized or full screen).
fn is_normal(window: &Window<Wry>) -> bool {
    !is_maximized(window) && !window.is_minimized().unwrap_or(true) && !window.is_fullscreen().unwrap_or(true)
}

/// Read from the window itself on Windows, since the runtime's flag changes after the move and resize a maximize makes.
#[cfg(windows)]
pub(crate) fn is_maximized(window: &Window<Wry>) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::IsZoomed;

    // SAFETY: the handle is this live window's.
    window.hwnd().map_or(true, |hwnd| unsafe { IsZoomed(hwnd.0) } != 0)
}

#[cfg(not(windows))]
pub(crate) fn is_maximized(window: &Window<Wry>) -> bool {
    window.is_maximized().unwrap_or(true)
}

/// Puts `window` back where it was, then keeps its normal bounds as it moves and saves them when it closes.
pub fn track(window: &Window<Wry>, states: &WindowStates) {
    let restored = restore(window, states);
    let normal = Arc::new(Mutex::new(restored.or_else(|| is_normal(window).then(|| current_bounds(window)).flatten())));
    let tracked = window.clone();
    window.on_window_event(move |event| match event {
        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
            if is_normal(&tracked) {
                if let (Some(bounds), Ok(mut normal)) = (current_bounds(&tracked), normal.lock()) {
                    *normal = Some(bounds);
                }
            }
        }
        WindowEvent::CloseRequested { .. } => {
            let bounds = normal.lock().ok().and_then(|normal| *normal);
            if let (Some(bounds), false) = (bounds, tracked.is_minimized().unwrap_or(true)) {
                let maximized = is_maximized(&tracked);
                let zoom = tracked.try_state::<Zooms>().and_then(|zooms| zooms.get(tracked.label()));
                tracked.state::<WindowStates>().put(key(&tracked), SavedWindowState { bounds, maximized, zoom });
            }
        }
        _ => {}
    });
}

/// The bounds the window was given back, when it had saved ones.
fn restore(window: &Window<Wry>, states: &WindowStates) -> Option<Bounds> {
    let saved = states.get(&key(window))?;
    let monitors = window.available_monitors().unwrap_or_default();
    let area = monitors.iter().map(Monitor::work_area).find(|area| visible_on(saved.bounds, area));
    let bounds = match area {
        Some(area) => {
            let bounds = clamp(saved.bounds, area);
            let _ = window.set_size(PhysicalSize::new(bounds.width, bounds.height));
            let _ = window.set_position(PhysicalPosition::new(bounds.x, bounds.y));
            bounds
        }
        None => {
            let screen = window.primary_monitor().ok().flatten().map(|monitor| monitor.work_area().size);
            let (width, height) = screen.map_or((saved.bounds.width, saved.bounds.height), |size| (saved.bounds.width.min(size.width), saved.bounds.height.min(size.height)));
            let _ = window.set_size(PhysicalSize::new(width, height));
            let _ = window.center();
            current_bounds(window).unwrap_or(saved.bounds)
        }
    };
    if saved.maximized {
        let _ = window.maximize();
    }
    Some(bounds)
}
