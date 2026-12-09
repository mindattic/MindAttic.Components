# MindAttic.Components.Tauri

The Tauri 2 kit: what a MindAttic app's Tauri UI is built on. The page is the Electron kit's: its React controls, its
Shell and its `ShellApi` seam ([../electron](../electron/README.md)). This folder adds what Tauri needs to stand
behind that seam.

```text
MindAttic.Components.Tauri.Shell/   @mindattic/tauri-shell: tauriShell(), the page's ShellApi of kind "tauri"
MindAttic.Components.Tauri.Main/    mindattic-tauri-main: the Rust builder and the Tauri plugin mindattic (M.COMP-T552)
```

More parts join as their tickets land under M.COMP-T502.

## Build

```powershell
cd D:\Projects\MindAttic\MindAttic.Components\electron
npm install
npm run build
cd ..\tauri
npm install
npm run build
```

The npm workspace here holds the page packages. They take the Electron kit's packages from `..\electron` by folder,
so that workspace is built first. `tsconfig.base.json` forwards to the Electron kit's base preset. Packages publish
only `dist/`; `npm pack` in a package folder gives the tarball an app installs. Versions are whole numbers.

## @mindattic/tauri-shell

```ts
import { setPlatform } from "@mindattic/electron-react";
import { tauriShell } from "@mindattic/tauri-shell";

setPlatform(await tauriShell());
```

`tauriShell()` reads the capability flags once from the plugin command `plugin:mindattic|shell_capabilities`; every
flag is off when the command does not answer. `appInfo` and `versions` come from `@tauri-apps/api` and the webview's
user agent, `pickFiles` goes through an `<input type="file">` as in a browser, and there is no `openWindow`.
`openExternal` is the browser's `window.open` until the kit's external links land (M.COMP-T547). `setWindowTitle(title)`
sets the window's title and needs the app to grant `core:window:allow-set-title`. `invokeKit(command, args)` calls a
command of the plugin.

Each later capability is one file under `src\`, joined in `tauriShell.ts` when its flag is on.

The app installs `@mindattic/electron-react` and `@mindattic/electron-bridge` beside it (peer dependencies).
