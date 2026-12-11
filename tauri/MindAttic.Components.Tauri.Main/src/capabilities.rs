//! What this shell can do, in the page's ShellCapabilities shape (the kit's ShellApi.ts).

use serde::Serialize;

/// The ShellCapabilities record. A flag is off until the module answering its ShellApi member is in the kit.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellCapabilities {
    pub window_controls: bool,
    pub native_menus: bool,
    pub file_dialogs: bool,
    pub deep_links: bool,
    pub global_shortcuts: bool,
    pub notifications: bool,
    pub zoom: bool,
    pub secondary_windows: bool,
    pub dropped_file_paths: bool,
}

/// Which ShellApi members this build answers.
#[tauri::command]
pub fn shell_capabilities(options: tauri::State<'_, crate::Options>) -> ShellCapabilities {
    ShellCapabilities {
        window_controls: true,
        file_dialogs: crate::dialogs::AVAILABLE,
        notifications: crate::notifications::AVAILABLE,
        zoom: true,
        secondary_windows: options.secondary_windows,
        ..ShellCapabilities::default()
    }
}
