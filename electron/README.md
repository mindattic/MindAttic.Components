# MindAttic.Components.Electron

The Electron kit: one npm workspace holding the `@mindattic/electron-*` packages every MindAttic app's Electron UI
is built on. Design: [docs/electron/ARCHITECTURE.md](../docs/electron/ARCHITECTURE.md).

```text
MindAttic.Components.Electron.Tokens/   @mindattic/electron-tokens: CSS variables and typed token names from MaPalette
```

More packages (Bridge, Main, React, Shell, Build, Testing, Gallery) join as their tickets land under epic M.COMP-T307.

## Build

```powershell
cd D:\Projects\MindAttic\MindAttic.Components\electron
npm install
npm run build
```

Node is pinned in `.nvmrc`; TypeScript in the root `package.json`. Every package extends `tsconfig.base.json`
(strict, ES2022, bundler resolution, declarations) and publishes only `dist/`. Versions are whole numbers.
