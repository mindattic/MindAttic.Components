//! External links leave through the kit: open_external hands an http or https address to the default browser, and the
//! page cannot navigate its own window off the app's origin, as Electron Main's security\navigation.ts does.

use tauri::Url;

/// The refusal open_external answers for anything that is not an http or https address with a host.
pub const NOT_A_WEB_ADDRESS: &str = "Only an http or https address can be opened.";

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
const NO_OPENER: &str = "This platform has no default browser the kit can hand an address to.";

/// `raw` parsed and written back out when it is an http or https address with a host; nothing else is opened outside the app.
fn web_address(raw: &str) -> Option<String> {
    let url = Url::parse(raw).ok()?;
    (matches!(url.scheme(), "http" | "https") && url.has_host()).then(|| url.into())
}

/// Opens an http or https address with the default browser; answers why it couldn't, or null once handed over.
#[tauri::command]
pub fn open_external(url: String) -> Option<String> {
    match web_address(&url) {
        Some(address) => open_address(&address).err(),
        None => Some(NOT_A_WEB_ADDRESS.to_owned()),
    }
}

/// Whether the page may load `url` in its own window: the app's origin (tauri://localhost, or http(s)://tauri.localhost
/// where the webview serves it so) and, in a dev build, the dev server's.
pub fn is_app_url(url: &Url, dev_url: Option<&Url>) -> bool {
    match url.scheme() {
        "tauri" => url.host_str() == Some("localhost"),
        "http" | "https" if url.host_str() == Some("tauri.localhost") => true,
        _ => tauri::is_dev() && dev_url.is_some_and(|dev| dev.origin() == url.origin()),
    }
}

#[cfg(windows)]
fn open_address(address: &str) -> Result<(), String> {
    use windows_sys::Win32::UI::Shell::ShellExecuteW;
    use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

    let wide: Vec<u16> = address.encode_utf16().chain(std::iter::once(0)).collect();
    // SAFETY: `wide` is null-terminated and outlives the call; every other pointer is null.
    let result = unsafe { ShellExecuteW(std::ptr::null_mut(), std::ptr::null(), wide.as_ptr(), std::ptr::null(), std::ptr::null(), SW_SHOWNORMAL) };
    let code = result as usize;
    if code > 32 {
        Ok(())
    } else {
        Err(format!("Windows couldn't open {address} (code {code})."))
    }
}

#[cfg(any(target_os = "macos", target_os = "linux"))]
fn open_address(address: &str) -> Result<(), String> {
    use std::process::{Command, Stdio};

    let opener = if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    Command::new(opener)
        .arg(address)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map(drop)
        .map_err(|error| format!("{opener} couldn't open {address}: {error}"))
}

#[cfg(not(any(windows, target_os = "macos", target_os = "linux")))]
fn open_address(_address: &str) -> Result<(), String> {
    Err(NO_OPENER.to_owned())
}
