//! System notifications through ShellApi.notify, as Electron Main's desktop\notifications.ts shows them: notify takes a
//! title and a body, answers whether the notification was shown, and a click shows, restores and focuses the calling
//! window. On Windows it is a toast under the app's identifier, which is registered for the current user with the
//! product name as its display name, since an app run from its folder has no Start menu entry to name it.

/// Whether this build shows system notifications: the page's notifications flag.
pub const AVAILABLE: bool = cfg!(windows);

const MAX_TITLE_LENGTH: usize = 256;
const MAX_BODY_LENGTH: usize = 4096;

/// Shows a notification with `title` and `body`; answers false where the platform has none.
#[tauri::command]
pub async fn notify(window: tauri::Window, title: String, body: Option<String>) -> Result<bool, String> {
    if title.is_empty() {
        return Err("notify: title must be text.".into());
    }
    let title: String = title.chars().take(MAX_TITLE_LENGTH).collect();
    let body: String = body.unwrap_or_default().chars().take(MAX_BODY_LENGTH).collect();
    tauri::async_runtime::spawn_blocking(move || platform::show(window, &title, &body))
        .await
        .map_err(|error| error.to_string())?
}

/// Shows, restores and focuses `window`, as a click on its notification does.
fn focus(window: &tauri::Window) {
    let _ = window.unminimize();
    let _ = window.show();
    let _ = window.set_focus();
}

#[cfg(not(windows))]
mod platform {
    pub fn show(_window: tauri::Window, _title: &str, _body: &str) -> Result<bool, String> {
        Ok(false)
    }
}

#[cfg(windows)]
mod platform {
    use std::sync::{Mutex, OnceLock};

    use tauri::Manager;

    use windows::core::{IInspectable, Ref, HSTRING, PCWSTR};
    use windows::Foundation::TypedEventHandler;
    use windows::UI::Notifications::{ToastDismissedEventArgs, ToastFailedEventArgs, ToastNotification, ToastNotificationManager, ToastTemplateType};
    use windows::Win32::System::Com::CoIncrementMTAUsage;
    use windows::Win32::System::Registry::{RegCloseKey, RegCreateKeyW, RegSetValueExW, HKEY, HKEY_CURRENT_USER, REG_SZ};

    /// The toasts on screen, held until clicked, dismissed or failed so their click handler stays alive.
    static SHOWN: Mutex<Vec<ToastNotification>> = Mutex::new(Vec::new());

    fn release(toast: Ref<'_, ToastNotification>) {
        if let (Some(toast), Ok(mut shown)) = (toast.as_ref(), SHOWN.lock()) {
            shown.retain(|held| held != toast);
        }
    }

    /// Keeps the process's multithreaded apartment up, so toasts made on a blocking thread and their events outlive it.
    fn enter_apartment() -> Result<(), String> {
        static MTA: OnceLock<Result<(), String>> = OnceLock::new();
        MTA.get_or_init(|| {
            // SAFETY: the cookie is never passed to CoDecrementMTAUsage, so the apartment stays for the process's life.
            unsafe { CoIncrementMTAUsage() }.map(|_| ()).map_err(|error| error.message())
        })
        .clone()
    }

    /// Names `app_id` `name` in HKCU\Software\Classes\AppUserModelId, where Windows looks up an unpackaged app's toasts.
    fn register(app_id: &str, name: &str) -> Result<(), String> {
        let path = HSTRING::from(format!("Software\\Classes\\AppUserModelId\\{app_id}"));
        let mut key = HKEY::default();
        // SAFETY: path is a live wide string and key receives the opened handle, closed below.
        unsafe { RegCreateKeyW(HKEY_CURRENT_USER, PCWSTR(path.as_ptr()), &mut key) }
            .ok()
            .map_err(|error| error.message())?;
        let value: Vec<u8> = name.encode_utf16().chain([0]).flat_map(u16::to_le_bytes).collect();
        // SAFETY: key is open for setting values and value is a nul-terminated UTF-16 string.
        let written = unsafe { RegSetValueExW(key, windows::core::w!("DisplayName"), None, REG_SZ, Some(&value)) };
        // SAFETY: key was opened above and is closed once.
        let _ = unsafe { RegCloseKey(key) };
        written.ok().map_err(|error| error.message())
    }

    pub fn show(window: tauri::Window, title: &str, body: &str) -> Result<bool, String> {
        enter_apartment()?;
        let config = window.config();
        let app_id = config.identifier.clone();
        let name = config.product_name.clone().unwrap_or_else(|| app_id.clone());
        register(&app_id, &name)?;

        let toast = (|| -> windows::core::Result<ToastNotification> {
            let xml = ToastNotificationManager::GetTemplateContent(ToastTemplateType::ToastText02)?;
            let texts = xml.GetElementsByTagName(&HSTRING::from("text"))?;
            texts.Item(0)?.AppendChild(&xml.CreateTextNode(&HSTRING::from(title))?)?;
            texts.Item(1)?.AppendChild(&xml.CreateTextNode(&HSTRING::from(body))?)?;
            let toast = ToastNotification::CreateToastNotification(&xml)?;
            toast.Activated(&TypedEventHandler::new(move |toast: Ref<'_, ToastNotification>, _: Ref<'_, IInspectable>| {
                release(toast);
                super::focus(&window);
                Ok(())
            }))?;
            toast.Dismissed(&TypedEventHandler::new(|toast: Ref<'_, ToastNotification>, _: Ref<'_, ToastDismissedEventArgs>| {
                release(toast);
                Ok(())
            }))?;
            toast.Failed(&TypedEventHandler::new(|toast: Ref<'_, ToastNotification>, _: Ref<'_, ToastFailedEventArgs>| {
                release(toast);
                Ok(())
            }))?;
            Ok(toast)
        })()
        .map_err(|error| error.message())?;

        if let Ok(mut shown) = SHOWN.lock() {
            shown.push(toast.clone());
        }
        let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(app_id)).map_err(|error| error.message())?;
        if let Err(error) = notifier.Show(&toast) {
            if let Ok(mut shown) = SHOWN.lock() {
                shown.retain(|held| held != &toast);
            }
            return Err(error.message());
        }
        Ok(true)
    }
}
