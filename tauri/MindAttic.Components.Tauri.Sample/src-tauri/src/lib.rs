//! The Sample is the kit's builder and nothing of its own, so what its window shows is what the kit does.

use mindattic_tauri_main::{builder, Options};

pub fn run() {
    builder(Options::default()).run(tauri::generate_context!()).expect("the Tauri application failed to start");
}
