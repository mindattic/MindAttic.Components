# @mindattic/electron-build

Shared build config for the MindAttic Electron kit and its apps: the tsconfig, ESLint and Prettier presets, the Vite
presets for main, preload and renderer, the electron-builder preset, and the `mindattic-electron` CLI. Design:
[docs/electron/ARCHITECTURE.md](../../docs/electron/ARCHITECTURE.md).

## CLI

```text
mindattic-electron build [app folder]   renderer, preload and main into dist/
mindattic-electron dev   [app folder]   Vite dev server, preload and main rebuilt on change, Electron restarted
```

Options go in an optional `mindattic-electron.config.js` (or `.mjs`) in the app folder, exporting as default
`{ main, preload, renderer }`: the options of each Vite preset.

## electron-builder preset

`@mindattic/electron-build/builder` exports `builderPreset(options)`, which returns an electron-builder
`Configuration`, and `buildUnpacked(options)`, which runs electron-builder with it and returns the unpacked folder.
The build is an unpacked Windows x64 folder (`dir` target, no installer) holding `<App>.Electron.exe`:

- `<App>` is `appName`, default the app's package.json `productName`.
- `dist/**` and `package.json` are packed into `resources/app.asar`.
- The icon is `icon` (relative to the app folder), default `build/icon.ico` when it exists.
- `appId` defaults to `com.mindattic.<app name in lower case>`; electron-builder writes to `outDir`, default
  `artifacts/electron-builder` (the unpacked folder is `win-unpacked` inside it).
- `config` is merged over the preset last.

### Version

The version is the repo's whole number, written as `N.0.0` into the packaged package.json and the exe's file
version. `readRepoVersion(appFolder)` reads it from, in order:

1. the `<Version>` of the nearest `Directory.Build.props`, from the app folder up to the repo root (the folder
   holding `.git`), as in the .NET repos;
2. else the highest `vN` (or `VN`) git tag of the repo.

`N`, `N.0` and `N.0.0` are accepted; a version with a non-zero minor or patch, or none at all, stops the build.
Pass `version` to override it.
