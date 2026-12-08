# @mindattic/create-electron-app

`npm create @mindattic/electron-app <App>` writes a new Electron app on the MindAttic kit, in the shape of
[docs/electron/ARCHITECTURE.md](../../docs/electron/ARCHITECTURE.md) section 2. Window, security, packaging and build
settings are the kit's; the app holds only its names, its contract and its pages.

```text
npm create @mindattic/electron-app MindAttic.Orchestrator -- --dir src/MindAttic.Orchestrator.Electron \
  --app-id com.mindattic.orchestrator.electron --product-name "MindAttic Orchestrator" \
  --exe-name MindAttic.Orchestrator.Electron --scheme orchestrator
cd src/MindAttic.Orchestrator.Electron
npm install
npm run build
```

From a kit checkout, run `node electron/MindAttic.Components.Electron.Create/index.mjs <App> ...` instead.

| Option | Default | |
| --- | --- | --- |
| `<App>` | | The app's name: the exe is `<App>.Electron.exe`, the backend `<App>.UiHost.exe`, logs go under `<App>`. |
| `--dir <folder>` | `./<App>` | Where the app is written; a folder that is not empty needs `--force`. |
| `--name <name>` | last part of `<App>`, lower case | `createApp`'s name: the `app://<name>/` renderer origin. |
| `--product-name <text>` | `<App>` | package.json `productName`, the window title and the shell's app name. |
| `--app-id <id>` | `com.mindattic.<app>` | The packaged app's Windows app id. |
| `--exe-name <name>` | `<App>.Electron` | The packaged executable, without `.exe`. |
| `--scheme <scheme>` / `--no-scheme` | the short name | The deep-link scheme `createApp` registers. |
| `--kit <folder>` | this checkout's `electron/` | Packs the kit's packages into `<dir>/kit/*.tgz` and depends on those. |
| `--kit-version <range>` | `^1.0.0` | Depends on the published kit packages instead (the default outside a kit checkout). |

## What it writes

```text
package.json                  productName; scripts dev, build, release (mindattic-electron), typecheck, lint, format
mindattic-electron.config.js  appName, appId, productName, executableName; main bundles the kit packages
contract.ts                   defineContract: one method (app.greet) and one state path (app.status)
src/main/index.ts             createApp({ name, title, protocol, logName, bridgeEndpoint }) over an in-process Node host
                              that implements the contract
src/preload/index.ts          import "@mindattic/electron-bridge/preload"
src/renderer/                 index.html; main.tsx: mountApp(defineApp({...}), "#root", { contract }) with both
                              styles.css files; host.ts: createHostHooks(contract); pages/HomePage.tsx
tsconfig.json, tsconfig.node.json, eslint.config.js, prettier.config.js   the @mindattic/electron-build presets
```
