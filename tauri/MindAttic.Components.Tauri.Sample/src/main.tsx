import "@mindattic/electron-react/styles.css";
import "@mindattic/electron-shell/styles.css";
import "./sample.css";
import { createBridge, setPlatform } from "@mindattic/electron-react";
import { mountApp } from "@mindattic/electron-shell";
import { installMindattic, tauriShell, tauriTransport } from "@mindattic/tauri-shell";
import { app } from "./app";

setPlatform(await tauriShell());
// window.mindattic.openStream answers from the crate's Options::streams; the Sample names none, so every name is refused.
installMindattic();
// Its Bridge reaches the echo backend through the crate's relay, which keeps the token.
mountApp(app, "#root", { bridge: createBridge({ transport: tauriTransport() }) });
