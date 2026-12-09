//! The Sample is the kit's builder and nothing of its own, so what its window shows is what the kit does. Its backend
//! is the Electron Host sample, built from dotnet\samples in a dev checkout.

use mindattic_tauri_main::{builder, Backend, Options};

pub fn run() {
    let echo = Backend::new("echo", "Echo.Sample", "MindAttic.Components.Electron.Host.Sample")
        .dev_path("../../dotnet/samples/MindAttic.Components.Electron.Host.Sample/bin/{configuration}/net10.0");
    builder(Options::default().backend(echo)).run(tauri::generate_context!()).expect("the Tauri application failed to start");
}
