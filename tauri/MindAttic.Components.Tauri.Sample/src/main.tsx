import "@mindattic/electron-react/styles.css";
import "@mindattic/electron-shell/styles.css";
import "./sample.css";
import { setPlatform } from "@mindattic/electron-react";
import { mountApp } from "@mindattic/electron-shell";
import { tauriShell } from "@mindattic/tauri-shell";
import { app } from "./app";

setPlatform(await tauriShell());
// No backend: the Sample shows the shell alone.
mountApp(app, "#root", { bridge: false });
