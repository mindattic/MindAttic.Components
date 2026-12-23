# @mindattic/electron-build

Shared build config for the MindAttic Electron kit and its apps: the tsconfig, ESLint and Prettier presets, the Vite
presets for main, preload and renderer, the electron-builder preset, and the `mindattic-electron` CLI. Design:
[docs/electron/ARCHITECTURE.md](../../docs/electron/ARCHITECTURE.md).

## CLI

```text
mindattic-electron build   [app folder]   renderer, preload and main into dist/
mindattic-electron build   [app folder] --web   the renderer for browsers into dist/web (Web preset)
mindattic-electron dev     [app folder] [--] [app arguments]
                                          Vite dev server, preload and main rebuilt on change, Electron restarted
mindattic-electron release [app folder] [--ui-host <folder>] [--beside <folder>] [--out <folder>]
                                          build, package and write the flat Release folder (below)
```

Options go in an optional `mindattic-electron.config.js` (or `.mjs`) in the app folder, exporting as default
`{ appName, main, preload, renderer, web, builder, release }`: the app's `<App>` name, the options of each Vite preset,
of the electron-builder preset and of `release`. Paths in the config are relative to the app folder; paths on the
command line are relative to the current directory and override the config.

`dev` gives the app everything after the app folder, unread, each time it starts Electron: `npm run dev -- --tour` runs
the app with `--tour`. The app runs in its own folder, so its relative paths start there. npm removes the `--`, so an
argument that comes first and isn't an option would be taken as the app folder; write `npm run dev -- -- file.txt`.

## Web preset

The same renderer also runs in a browser, served by the app's .NET host and talking to it over a direct WebSocket
(docs/electron/PROTOCOL.md section 2.5). `@mindattic/electron-build/vite` exports `webPreset(options)`, and
`mindattic-electron build --web` runs it with the config's `web` options (its `rendererRoot` and `worker` default to
the `renderer` ones). It keeps `rendererPreset`'s React plugin and CSP-safe output (no inline scripts, no inlined
assets) and builds no preload and no main:

- `outDir`, default `dist/web`; `base`, the URL path it is served under, default `/`;
- `targets`, default `chrome120`, `edge120`, `firefox121`, `safari17`;
- `headersFile`, default `dist/web.headers.json`: a JSON object of response headers the host sends with every file of
  the bundle, the `Content-Security-Policy` (Main's renderer policy: scripts and the Bridge socket only on the page's
  own origin) plus `X-Content-Type-Options`, `Referrer-Policy` and `Cross-Origin-Opener-Policy`; `csp` adds sources
  per directive as Main's `csp` option does, and `headers` adds or replaces headers;
- `config` is merged over the preset last. `webCsp(additions)` and `webHeaders(options)` return the same values.

The host serves `dist/web` as static files with those headers, falls back to `index.html` for page routes, and
enables `ElectronHostOptions.BrowserSessions` so the page can get its token from `POST /bridge/session`.

## electron-builder preset

`@mindattic/electron-build/builder` exports `builderPreset(options)`, which returns an electron-builder
`Configuration`, and `buildUnpacked(options)`, which runs electron-builder with it and returns the unpacked folder.
The build is an unpacked Windows x64 folder (`dir` target, no installer) holding `<App>.Electron.exe`:

- `<App>` is `appName`, default the app's package.json `productName`.
- `dist/**` and `package.json` are packed into `resources/app.asar`.
- The icon is `icon` (relative to the app folder), default `build/icon.ico` when it exists. A build whose merged
  config has no `win.icon` or `icon`, or names a missing file, fails instead of shipping Electron's icon. A `win` block
  in `config` replaces the preset's, so it carries its own `icon`.
- `appId` defaults to `com.mindattic.<app name in lower case>`; electron-builder writes to `outDir`, default
  `artifacts/electron-builder` (the unpacked folder is `win-unpacked` inside it).
- `config` is merged over the preset last.

### Version

The version is the repo's whole number, written as `N.0.0` into the packaged package.json and the exe's file
version. `readRepoVersion(appFolder, version)` reads it from, in order:

1. `builder.version` in mindattic-electron.config.js when it is a number as text (`"4"`) or a RepoVersion;
2. else, when it is `{ command: "pwsh -NoProfile -File version.ps1" }`, the command's trimmed output, run with the
   repo root as its working folder (a failing command stops the build);
3. else the `<Version>` of the nearest `Directory.Build.props`, from the app folder up to the repo root (the folder
   holding `.git`), as in the .NET repos;
4. else the highest `vN` (or `VN`) git tag of the repo.

`N`, `N.0` and `N.0.0` are accepted; a version with a non-zero minor or patch, or none at all, stops the build.

## Release layout

`mindattic-electron release` runs `build`, packages with the preset, and writes one flat folder that `/release`
copies as it is into `R:\Apps\<repo>\`, beside the old UI (WPF or web) until the Electron UI reaches parity:

```text
artifacts/Release/<App>.Electron/     under the repo root (the app folder outside a repo); release.outDir or --out
  <App>.Electron.exe                  version N.0.0 from the repo (see Version)
  *.dll, *.pak, *.bin, icudtl.dat,    Electron's runtime files
  locales/
  resources/
    app.asar                          the app: dist/ and package.json
    backend/                          the UiHost's dotnet publish folder, when release.uiHost or --ui-host is given
      <App>.UiHost.exe
```

`@mindattic/electron-main` looks for `<App>.UiHost.exe` beside the exe first, then in `resources/backend`, so the old
UI's own UiHost (when it ships one) wins over the bundled copy, and the bundled one keeps its .NET files apart from
the old UI's.

`release.beside` (or `--beside`) names the old UI's own Release output (its publish folder, not the deployed
`R:\Apps\<repo>`, which already holds the last Electron release). Every file in the Release folder that the old UI
also has (a folder both have is compared inside) is a collision: the release deletes its folder and fails, naming
them, so a deploy can never overwrite one of the old UI's files. Without `beside` it says that nothing was checked.
