//! One instance per user, as Electron Main's singleInstance.ts: a second start hands its command line and working
//! folder to the first, which shows and focuses its window and emits SECOND_INSTANCE_EVENT, and then exits. The lock
//! is named for the app's identifier and the Tauri shell, so an app's Tauri, Electron and MAUI builds do not block
//! each other.

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Wry};

/// The event the first instance emits, to the app and its pages, with a SecondInstance, when another start hands over.
pub const SECOND_INSTANCE_EVENT: &str = "mindattic:second-instance";

/// What a second start handed over: its command line, the program first, and its working folder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SecondInstance {
    pub argv: Vec<String>,
    pub working_directory: String,
}

/// Takes the lock for `app`. In a second instance this hands the command line over and exits the process.
pub fn acquire(app: &AppHandle<Wry>) {
    imp::acquire(app, &format!("MindAttic.Tauri.{}.SingleInstance", app.config().identifier));
}

/// A second start handed over: the main window (or any) is shown and focused, then the event goes out.
#[cfg_attr(not(windows), allow(dead_code))]
fn arrived(app: &AppHandle<Wry>, launch: SecondInstance) {
    if let Some(window) = app.get_webview_window("main").or_else(|| app.webview_windows().into_values().next()) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
    let _ = app.emit(SECOND_INSTANCE_EVENT, launch);
}

#[cfg(windows)]
mod imp {
    use std::{ptr::null, sync::OnceLock, thread, time::Duration};

    use tauri::{AppHandle, Wry};
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS, HWND, LPARAM, LRESULT, WPARAM};
    use windows_sys::Win32::System::DataExchange::COPYDATASTRUCT;
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::System::Threading::CreateMutexW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        AllowSetForegroundWindow, CreateWindowExW, DefWindowProcW, FindWindowExW, GetWindowThreadProcessId, RegisterClassW,
        SendMessageTimeoutW, HWND_MESSAGE, SMTO_ABORTIFHUNG, WM_COPYDATA, WNDCLASSW,
    };

    use super::SecondInstance;

    /// Marks a WM_COPYDATA as the kit's hand-over ("MASI").
    const HANDOFF: usize = 0x4D41_5349;

    /// How long a second start looks for the first's window, which a first start still setting up has not made yet.
    const FIND_ATTEMPTS: u32 = 50;
    const FIND_PAUSE: Duration = Duration::from_millis(100);
    const SEND_TIMEOUT_MS: u32 = 5000;

    static APP: OnceLock<AppHandle<Wry>> = OnceLock::new();

    fn wide(text: &str) -> Vec<u16> {
        text.encode_utf16().chain(std::iter::once(0)).collect()
    }

    pub fn acquire(app: &AppHandle<Wry>, name: &str) {
        let mutex_name = wide(&format!("Local\\{name}"));
        // SAFETY: the name is null-terminated and outlives the call. The handle is never closed: the lock lasts as long as the process.
        let mutex = unsafe { CreateMutexW(null(), 0, mutex_name.as_ptr()) };
        if mutex.is_null() {
            return;
        }
        let class = wide(name);
        // SAFETY: reads this thread's last error, which CreateMutexW just set.
        if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
            hand_over(&class);
            app.cleanup_before_exit();
            std::process::exit(0);
        }
        let _ = APP.set(app.clone());
        listen(&class);
    }

    /// A message-only window on this (the event loop's) thread, which a second start finds by its class and sends the hand-over to.
    fn listen(class: &[u16]) {
        // SAFETY: `class` is null-terminated and outlives both calls (RegisterClassW copies it); every other pointer is null or this module.
        unsafe {
            let instance = GetModuleHandleW(null());
            let window_class = WNDCLASSW { lpfnWndProc: Some(window_proc), hInstance: instance, lpszClassName: class.as_ptr(), ..Default::default() };
            RegisterClassW(&window_class);
            CreateWindowExW(0, class.as_ptr(), null(), 0, 0, 0, 0, 0, HWND_MESSAGE, std::ptr::null_mut(), instance, null());
        }
    }

    /// Sends this start's working folder and command line, each null-terminated, to the first instance's window.
    fn hand_over(class: &[u16]) {
        let mut payload = Vec::new();
        let folder = std::env::current_dir().map(|path| path.to_string_lossy().into_owned()).unwrap_or_default();
        for part in std::iter::once(folder).chain(std::env::args_os().map(|arg| arg.to_string_lossy().into_owned())) {
            payload.extend(wide(&part));
        }
        for _ in 0..FIND_ATTEMPTS {
            // SAFETY: `class` is null-terminated; HWND_MESSAGE searches the message-only windows.
            let window = unsafe { FindWindowExW(HWND_MESSAGE, std::ptr::null_mut(), class.as_ptr(), null()) };
            if !window.is_null() {
                let data = COPYDATASTRUCT { dwData: HANDOFF, cbData: (payload.len() * 2) as u32, lpData: payload.as_mut_ptr().cast() };
                let mut process = 0;
                let mut result = 0;
                // SAFETY: `data` and `payload` outlive the synchronous send; the first instance copies what it keeps.
                unsafe {
                    GetWindowThreadProcessId(window, &mut process);
                    AllowSetForegroundWindow(process);
                    SendMessageTimeoutW(window, WM_COPYDATA, 0, &data as *const COPYDATASTRUCT as LPARAM, SMTO_ABORTIFHUNG, SEND_TIMEOUT_MS, &mut result);
                }
                return;
            }
            thread::sleep(FIND_PAUSE);
        }
    }

    unsafe extern "system" fn window_proc(window: HWND, message: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
        if message == WM_COPYDATA && lparam != 0 {
            // SAFETY: WM_COPYDATA's lparam is a COPYDATASTRUCT valid for the duration of the message.
            let data = unsafe { &*(lparam as *const COPYDATASTRUCT) };
            if data.dwData == HANDOFF {
                if let (Some(app), false) = (APP.get(), data.lpData.is_null()) {
                    // SAFETY: the sender's buffer of cbData bytes, UTF-16, mapped into this process for the message.
                    let units = unsafe { std::slice::from_raw_parts(data.lpData as *const u16, data.cbData as usize / 2) };
                    let mut parts = units.split(|unit| *unit == 0).map(String::from_utf16_lossy);
                    let working_directory = parts.next().unwrap_or_default();
                    let mut argv: Vec<String> = parts.collect();
                    if argv.last().is_some_and(String::is_empty) {
                        argv.pop();
                    }
                    super::arrived(app, SecondInstance { argv, working_directory });
                }
                return 1;
            }
        }
        // SAFETY: the message as Windows gave it.
        unsafe { DefWindowProcW(window, message, wparam, lparam) }
    }
}

#[cfg(not(windows))]
mod imp {
    use tauri::{AppHandle, Wry};

    /// Not yet on this platform: every start runs.
    pub fn acquire(_app: &AppHandle<Wry>, _name: &str) {}
}
