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
| `--dotnet` | | Adds the .NET backend `<App>.UiHost` (below); Main starts it. |
| `--ui-host-dir <folder>` | `<App>.UiHost` beside `--dir` | Where `--dotnet` writes the UiHost. |
| `--ui-host <folder>` | | An existing UiHost project instead: Main starts its exe (name and target framework from its .csproj) and `npm run contract` writes the contract's C# into its `Contract` folder. |
| `--kit <folder>` | this checkout's `electron/` | Packs the kit's packages into `<dir>/kit/*.tgz` and depends on those. |
| `--kit-version <range>` | `^1.0.0` | Depends on the published kit packages instead (the default outside a kit checkout). |

## What it writes

```text
package.json                  productName; scripts dev, build, release (mindattic-electron), typecheck, lint, format
mindattic-electron.config.js  appName, appId, icon, productName, executableName; main bundles the kit packages
build/icon.ico                a starter icon; replace it with the app's own (a build without an icon fails)
contract.ts                   defineContract: one method (app.greet) and one state path (app.status)
src/main/index.ts             createApp({ name, title, protocol, logName, bridgeEndpoint }) over an in-process Node host
                              that implements the contract; with a UiHost, createApp({ ..., backend: { appName,
                              devPath } }) instead, and package.json gets `npm run contract`
src/preload/index.ts          import "@mindattic/electron-bridge/preload"
src/renderer/                 index.html; main.tsx: mountApp(defineApp({...}), "#root", { contract }) with both
                              styles.css files; host.ts: createHostHooks(contract); pages/HomePage.tsx
tsconfig.json, tsconfig.node.json, eslint.config.js, prettier.config.js   the @mindattic/electron-build presets
```

With `--dotnet`, beside the app:

```text
<App>.UiHost/
  <App>.UiHost.csproj   Microsoft.NET.Sdk.Web, net10.0, MindAttic.Components.Electron.Host 10.0.0; before each build
                        the GenerateContract target runs the app's mindattic-contract on contract.ts into Contract/
                        (<Contract>.Contract.g.cs, <Contract>.Methods.g.cs, contract.schema.json) and compiles them
  Program.cs            builder.AddElectronHost(); builder.AddContract<I<Contract>Methods, AppMethods>();
                        app.MapElectronHost(); sets app.status
  AppMethods.cs         implements I<Contract>Methods
```

`<Contract>` is `<App>` without its dots. The generator is the app's own `@mindattic/electron-bridge`, so when
`node_modules` is missing (a fresh checkout) `dotnet build` runs `npm ci` in the app first. That needs the app's
`package-lock.json`: run `npm install` once in a new app and commit the lockfile (and `kit/`, when it has one).

## Template placeholders

Every file and folder under `templates/` is copied as text with its placeholders filled, in file contents and in file
and folder names alike (an `.ico` is copied as it is). A placeholder is `__NAME__`: upper-case letters and underscores between double underscores.
One that `index.mjs` does not define is left as written.

| Placeholder | Value | Example (`MindAttic.Orchestrator`) |
| --- | --- | --- |
| `__APP__` | `<App>` as given | `MindAttic.Orchestrator` |
| `__CONTRACT__` | `<App>` without its dots, each part capitalized | `MindAtticOrchestrator` |
| `__NAME__` | `--name` | `orchestrator` |
| `__SCHEME__` | `--scheme`; no value with `--no-scheme` | `orchestrator` |
| `__PRODUCT__`, `__TITLE__` | `--product-name` | `MindAttic.Orchestrator` |
| `__APP_ID__` | `--app-id` | `com.mindattic.mindattic.orchestrator` |
| `__EXE__` | `--exe-name` | `MindAttic.Orchestrator.Electron` |
| `__PACKAGE__` | `--exe-name` in lower case, as an npm package name | `mindattic.orchestrator.electron` |
| `__UIHOST_EXE__` | the UiHost's exe when it is not `<App>.UiHost.exe`; otherwise no value | |
| `__UIHOST_DEV_PATH__` | the UiHost's Debug exe, relative to the app; no value without a UiHost | `../MindAttic.Orchestrator.UiHost/bin/Debug/net10.0/MindAttic.Orchestrator.UiHost.exe` |
| `__ELECTRON_DIR__` | the app's folder, relative to the UiHost project; no value without a UiHost | `..\MindAttic.Orchestrator.Electron` |

A line that names a placeholder with no value is dropped whole, so an optional setting takes one line of its own in a
template (`protocol: "__SCHEME__",`).

File names: `_gitignore` is written as `.gitignore` (npm leaves a `.gitignore` out of a published package), and a
placeholder in a name is filled (`__APP__.UiHost.csproj` becomes `MindAttic.Orchestrator.UiHost.csproj`).

Template folders: `templates/app/**` is the app, copied to `--dir` as it is laid out; `templates/main/node.ts` or
`templates/main/uihost.ts` becomes the app's `src/main/index.ts` (in-process Node host, or a UiHost backend);
`templates/uihost/**` is the `--dotnet` project. Templates import only the kit's published entry points
(`@mindattic/electron-bridge/contract`, `/node` and `/preload`, `@mindattic/electron-main`, `@mindattic/electron-react`,
`@mindattic/electron-shell`, both `styles.css` files, and the `@mindattic/electron-build` presets).
