//! Native file dialogs, as Electron Main's windows\dialogs.ts serves them: dialog_open_file, dialog_save_file and
//! dialog_message take the OpenFileOptions, SaveFileOptions and MessageBoxOptions of the Bridge's preload\api.ts and
//! show a dialog modal to the calling window. Each dialog runs on a thread of its own, so the window keeps painting.

use serde::Deserialize;

/// Whether this build answers the dialog commands: the page's fileDialogs flag.
pub const AVAILABLE: bool = cfg!(windows);

#[derive(Debug, Default, Deserialize)]
pub struct FileFilter {
    pub name: String,
    #[serde(default)]
    pub extensions: Vec<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct OpenFileOptions {
    pub title: Option<String>,
    pub default_path: Option<String>,
    pub filters: Vec<FileFilter>,
    pub multiple: bool,
    pub directory: bool,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct SaveFileOptions {
    pub title: Option<String>,
    pub default_path: Option<String>,
    pub filters: Vec<FileFilter>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct MessageBoxOptions {
    #[serde(rename = "type")]
    pub kind: Option<String>,
    pub title: Option<String>,
    pub message: String,
    pub detail: Option<String>,
    pub buttons: Vec<String>,
    pub default_id: Option<usize>,
    pub cancel_id: Option<usize>,
}

/// Runs `job` on a thread of its own and waits for it without holding an async worker.
async fn on_own_thread<T: Send + 'static>(job: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || std::thread::spawn(job).join())
        .await
        .map_err(|error| error.to_string())?
        .map_err(|_| "The dialog's thread failed.".to_owned())?
}

/// The window's native handle, carried to the dialog's thread as a number; 0 for none.
fn owner(window: &tauri::Window) -> isize {
    #[cfg(windows)]
    return window.hwnd().map_or(0, |hwnd| hwnd.0 as isize);
    #[cfg(not(windows))]
    {
        let _ = window;
        0
    }
}

/// The chosen paths; empty when cancelled.
#[tauri::command]
pub async fn dialog_open_file(window: tauri::Window, options: Option<OpenFileOptions>) -> Result<Vec<String>, String> {
    let owner = owner(&window);
    on_own_thread(move || platform::open_file(owner, options.unwrap_or_default())).await
}

/// The chosen path; null when cancelled.
#[tauri::command]
pub async fn dialog_save_file(window: tauri::Window, options: Option<SaveFileOptions>) -> Result<Option<String>, String> {
    let owner = owner(&window);
    on_own_thread(move || platform::save_file(owner, options.unwrap_or_default())).await
}

/// The index of the button pressed; the cancel button's (or 0) when the box is closed.
#[tauri::command]
pub async fn dialog_message(window: tauri::Window, options: MessageBoxOptions) -> Result<usize, String> {
    let owner = owner(&window);
    on_own_thread(move || platform::message(owner, options)).await
}

#[cfg(not(windows))]
mod platform {
    use super::{MessageBoxOptions, OpenFileOptions, SaveFileOptions};

    const WINDOWS_ONLY: &str = "The kit's native dialogs are only answered on Windows.";

    pub fn open_file(_owner: isize, _options: OpenFileOptions) -> Result<Vec<String>, String> {
        Err(WINDOWS_ONLY.to_owned())
    }

    pub fn save_file(_owner: isize, _options: SaveFileOptions) -> Result<Option<String>, String> {
        Err(WINDOWS_ONLY.to_owned())
    }

    pub fn message(_owner: isize, _options: MessageBoxOptions) -> Result<usize, String> {
        Err(WINDOWS_ONLY.to_owned())
    }
}

#[cfg(windows)]
mod platform {
    use super::{FileFilter, MessageBoxOptions, OpenFileOptions, SaveFileOptions};
    use std::path::Path;
    use windows::core::{Interface, HSTRING, PCWSTR};
    use windows::Win32::Foundation::{ERROR_CANCELLED, HWND};
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_INPROC_SERVER, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Controls::{
        TaskDialogIndirect, TASKDIALOGCONFIG, TASKDIALOG_BUTTON, TDF_ALLOW_DIALOG_CANCELLATION, TDF_POSITION_RELATIVE_TO_WINDOW, TD_ERROR_ICON,
        TD_INFORMATION_ICON, TD_WARNING_ICON,
    };
    use windows::Win32::UI::Shell::Common::COMDLG_FILTERSPEC;
    use windows::Win32::UI::Shell::{
        FileOpenDialog, FileSaveDialog, IFileDialog, IFileOpenDialog, IFileSaveDialog, IShellItem, SHCreateItemFromParsingName, FOS_ALLOWMULTISELECT,
        FOS_FORCEFILESYSTEM, FOS_PICKFOLDERS, SIGDN_FILESYSPATH,
    };
    use windows::Win32::UI::WindowsAndMessaging::IDCANCEL;

    /// The first button's ID; the buttons are numbered from it so none is taken for IDCANCEL.
    const FIRST_BUTTON: i32 = 100;

    /// COM for this thread, single-threaded as the shell's dialogs need; released when dropped.
    struct Apartment;

    impl Apartment {
        fn enter() -> Result<Self, String> {
            // SAFETY: the thread is the dialog's own, entered once and left in Drop.
            unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED) }.ok().map_err(|error| error.message())?;
            Ok(Self)
        }
    }

    impl Drop for Apartment {
        fn drop(&mut self) {
            // SAFETY: pairs the CoInitializeEx in enter.
            unsafe { CoUninitialize() };
        }
    }

    fn hwnd(owner: isize) -> Option<HWND> {
        (owner != 0).then_some(HWND(owner as *mut _))
    }

    fn failed(error: windows::core::Error) -> String {
        error.message()
    }

    fn is_cancel(error: &windows::core::Error) -> bool {
        error.code() == ERROR_CANCELLED.to_hresult()
    }

    /// Title, filters and starting folder or name, common to both file dialogs.
    fn prepare(dialog: &IFileDialog, title: Option<&str>, default_path: Option<&str>, filters: &[FileFilter]) -> windows::core::Result<()> {
        // SAFETY: every string and the filter array outlive the calls that read them.
        unsafe {
            if let Some(title) = title {
                dialog.SetTitle(&HSTRING::from(title))?;
            }
            let texts: Vec<(HSTRING, HSTRING)> = filters
                .iter()
                .map(|filter| {
                    let spec = filter.extensions.iter().map(|ext| if ext == "*" { "*.*".to_owned() } else { format!("*.{ext}") }).collect::<Vec<_>>().join(";");
                    (HSTRING::from(filter.name.as_str()), HSTRING::from(spec))
                })
                .collect();
            if !texts.is_empty() {
                let specs: Vec<COMDLG_FILTERSPEC> = texts.iter().map(|(name, spec)| COMDLG_FILTERSPEC { pszName: PCWSTR(name.as_ptr()), pszSpec: PCWSTR(spec.as_ptr()) }).collect();
                dialog.SetFileTypes(&specs)?;
            }
            if let Some(path) = default_path.filter(|path| !path.is_empty()) {
                let path = Path::new(path);
                let (folder, name) = if path.is_dir() { (Some(path), None) } else { (path.parent(), path.file_name()) };
                if let Some(folder) = folder.filter(|folder| folder.is_dir()) {
                    let item: IShellItem = SHCreateItemFromParsingName(&HSTRING::from(folder.as_os_str()), None)?;
                    dialog.SetFolder(&item)?;
                }
                if let Some(name) = name {
                    dialog.SetFileName(&HSTRING::from(name))?;
                }
            }
        }
        Ok(())
    }

    fn path_of(item: &IShellItem) -> windows::core::Result<String> {
        // SAFETY: the name the item returns is ours to free once read.
        unsafe {
            let name = item.GetDisplayName(SIGDN_FILESYSPATH)?;
            let text = name.to_string();
            CoTaskMemFree(Some(name.0 as _));
            text.map_err(|_| windows::core::Error::from(windows::Win32::Foundation::E_FAIL))
        }
    }

    pub fn open_file(owner: isize, options: OpenFileOptions) -> Result<Vec<String>, String> {
        let _apartment = Apartment::enter()?;
        // SAFETY: COM is entered on this thread and every interface is used on it only.
        unsafe {
            let dialog: IFileOpenDialog = CoCreateInstance(&FileOpenDialog, None, CLSCTX_INPROC_SERVER).map_err(failed)?;
            let mut flags = dialog.GetOptions().map_err(failed)? | FOS_FORCEFILESYSTEM;
            if options.multiple {
                flags |= FOS_ALLOWMULTISELECT;
            }
            if options.directory {
                flags |= FOS_PICKFOLDERS;
            }
            dialog.SetOptions(flags).map_err(failed)?;
            prepare(&dialog.cast().map_err(failed)?, options.title.as_deref(), options.default_path.as_deref(), &options.filters).map_err(failed)?;
            match dialog.Show(hwnd(owner)) {
                Ok(()) => {}
                Err(error) if is_cancel(&error) => return Ok(Vec::new()),
                Err(error) => return Err(failed(error)),
            }
            let items = dialog.GetResults().map_err(failed)?;
            (0..items.GetCount().map_err(failed)?).map(|index| items.GetItemAt(index).and_then(|item| path_of(&item)).map_err(failed)).collect()
        }
    }

    pub fn save_file(owner: isize, options: SaveFileOptions) -> Result<Option<String>, String> {
        let _apartment = Apartment::enter()?;
        // SAFETY: COM is entered on this thread and every interface is used on it only.
        unsafe {
            let dialog: IFileSaveDialog = CoCreateInstance(&FileSaveDialog, None, CLSCTX_INPROC_SERVER).map_err(failed)?;
            dialog.SetOptions(dialog.GetOptions().map_err(failed)? | FOS_FORCEFILESYSTEM).map_err(failed)?;
            if let Some(ext) = options.filters.first().and_then(|filter| filter.extensions.first()).filter(|ext| *ext != "*") {
                dialog.SetDefaultExtension(&HSTRING::from(ext.as_str())).map_err(failed)?;
            }
            prepare(&dialog.cast().map_err(failed)?, options.title.as_deref(), options.default_path.as_deref(), &options.filters).map_err(failed)?;
            match dialog.Show(hwnd(owner)) {
                Ok(()) => {}
                Err(error) if is_cancel(&error) => return Ok(None),
                Err(error) => return Err(failed(error)),
            }
            let item = dialog.GetResult().map_err(failed)?;
            path_of(&item).map(Some).map_err(failed)
        }
    }

    /// A task dialog with the buttons named, as Electron's showMessageBox; it needs Common Controls 6, which the
    /// manifest tauri-build writes names.
    pub fn message(owner: isize, options: MessageBoxOptions) -> Result<usize, String> {
        let labels: Vec<HSTRING> = if options.buttons.is_empty() { vec![HSTRING::from("OK")] } else { options.buttons.iter().map(HSTRING::from).collect() };
        let buttons: Vec<TASKDIALOG_BUTTON> =
            labels.iter().enumerate().map(|(index, label)| TASKDIALOG_BUTTON { nButtonID: FIRST_BUTTON + index as i32, pszButtonText: PCWSTR(label.as_ptr()) }).collect();
        let title = options.title.as_deref().map(HSTRING::from);
        let message = HSTRING::from(options.message.as_str());
        let detail = options.detail.as_deref().map(HSTRING::from);
        let text = |value: &Option<HSTRING>| value.as_ref().map_or(PCWSTR::null(), |text| PCWSTR(text.as_ptr()));
        let mut config = TASKDIALOGCONFIG {
            cbSize: std::mem::size_of::<TASKDIALOGCONFIG>() as u32,
            hwndParent: hwnd(owner).unwrap_or_default(),
            dwFlags: TDF_ALLOW_DIALOG_CANCELLATION | TDF_POSITION_RELATIVE_TO_WINDOW,
            pszWindowTitle: text(&title),
            pszMainInstruction: PCWSTR(message.as_ptr()),
            pszContent: text(&detail),
            cButtons: buttons.len() as u32,
            pButtons: buttons.as_ptr(),
            nDefaultButton: FIRST_BUTTON + options.default_id.filter(|id| *id < buttons.len()).unwrap_or(0) as i32,
            ..Default::default()
        };
        config.Anonymous1.pszMainIcon = match options.kind.as_deref() {
            Some("info") => TD_INFORMATION_ICON,
            Some("warning") => TD_WARNING_ICON,
            Some("error") => TD_ERROR_ICON,
            _ => PCWSTR::null(),
        };
        let mut pressed = 0i32;
        // SAFETY: the config, its buttons and every string it points at outlive the call.
        unsafe { TaskDialogIndirect(&config, Some(&mut pressed), None, None) }.map_err(failed)?;
        let cancel = options.cancel_id.filter(|id| *id < buttons.len()).unwrap_or(0);
        Ok(if pressed == IDCANCEL.0 { cancel } else { (pressed - FIRST_BUTTON).clamp(0, buttons.len() as i32 - 1) as usize })
    }
}
