//! The MindAttic Tauri kit's Rust side, the counterpart of Electron Main's createApp: `builder(Options)` is a
//! `tauri::Builder` with the kit registered as the plugin `mindattic`, whose commands the permission
//! `mindattic:default` grants. A thin shell: the page talks to the .NET hosts itself, so nothing here is a
//! second transport. A capability is one module, plus its commands in `plugin` below, in build.rs and in
//! permissions/default.toml.

use tauri::{plugin::TauriPlugin, Manager, Wry};

mod backend;
mod capabilities;
mod dialogs;
mod endpoint;
mod links;
mod notifications;
mod options;
mod single_instance;
mod window;
mod window_state;
mod zoom;

pub use backend::{Backend, Backends, Live};
pub use capabilities::ShellCapabilities;
pub use dialogs::{FileFilter, MessageBoxOptions, OpenFileOptions, SaveFileOptions};
pub use endpoint::Endpoint;
pub use links::NOT_A_WEB_ADDRESS;
pub use notifications::{NotificationClosed, NOTIFICATION_CLOSED_EVENT};
pub use options::{AppInfo, Options};
pub use single_instance::{SecondInstance, SECOND_INSTANCE_EVENT};
pub use window::{MAXIMIZED_CHANGED_EVENT, SECONDARY_WINDOW_PREFIX};

/// The plugin's name: the page invokes `plugin:mindattic|<command>`.
pub const PLUGIN: &str = "mindattic";

/// The kit as a Tauri plugin, for an app that makes its own `tauri::Builder`.
pub fn plugin(options: Options) -> TauriPlugin<Wry> {
    tauri::plugin::Builder::new(PLUGIN)
        .invoke_handler(tauri::generate_handler![
            capabilities::shell_capabilities,
            options::app_info,
            links::open_external,
            dialogs::dialog_open_file,
            dialogs::dialog_save_file,
            dialogs::dialog_message,
            notifications::notify,
            zoom::zoom_get,
            zoom::zoom_set,
            window::window_minimize,
            window::window_toggle_maximize,
            window::window_close,
            window::window_is_maximized,
            window::window_start_drag,
            window::window_open,
        ])
        .on_navigation(|webview, url| links::is_app_url(url, webview.config().build.dev_url.as_ref()))
        .on_window_ready(|window| {
            window::track(&window);
            if let Some(states) = window.try_state::<window_state::WindowStates>() {
                window_state::track(&window, &states);
            }
        })
        .on_webview_ready(|webview| {
            let saved = webview.try_state::<window_state::WindowStates>().and_then(|states| states.zoom(&webview.window()));
            if let Some(factor) = saved {
                let _ = zoom::apply(&webview, factor);
            }
        })
        .setup(move |app, _api| {
            if options.single_instance {
                single_instance::acquire(app);
            }
            if options.window_state {
                app.manage(window_state::WindowStates::load(app));
            }
            if !options.backends.is_empty() {
                backend::start(app, &options.backends);
            }
            app.manage(zoom::Zooms::default());
            app.manage(options);
            Ok(())
        })
        .build()
}

/// A `tauri::Builder` with the kit registered first, so a second instance exits before another plugin starts; the app
/// adds what is its own and runs it.
pub fn builder(options: Options) -> tauri::Builder<Wry> {
    tauri::Builder::default().plugin(plugin(options))
}
