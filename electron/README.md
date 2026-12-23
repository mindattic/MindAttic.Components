# MindAttic.Components.Electron

The Electron kit: one npm workspace holding the `@mindattic/electron-*` packages every MindAttic app's Electron UI
is built on. Design: [docs/electron/ARCHITECTURE.md](../docs/electron/ARCHITECTURE.md).
How each WPF app is ported onto it (WPF kept only until parity sign-off, then deleted; renderer and main tests run
with `node --test` and FakeHost, .NET tests with NUnit):
[mindattic-agent-standard/docs/ELECTRON-STANDARD.md](../../mindattic-agent-standard/docs/ELECTRON-STANDARD.md).

```text
MindAttic.Components.Electron.Tokens/   @mindattic/electron-tokens: CSS variables and typed token names from MaPalette
MindAttic.Components.Electron.Build/    @mindattic/electron-build: tsconfig, ESLint, Prettier and Vite presets; the mindattic-electron CLI
```

More packages (Bridge, Main, React, Shell, Build, Testing, Gallery) join as their tickets land under epic M.COMP-T307.

## Build

```powershell
cd D:\Projects\MindAttic\MindAttic.Components\electron
npm install
npm run build
```

Node is pinned in `.nvmrc`; TypeScript in the root `package.json`. Every package and app extends a preset from
`@mindattic/electron-build`: `@mindattic/electron-build/tsconfig` (strict, ES2022, bundler resolution, declarations),
`/tsconfig/node` for main and preload code, `/tsconfig/renderer` for React code. `tsconfig.base.json` here forwards
to the base preset. `npm run lint` and `npm run format` use the kit's ESLint flat config and Prettier config, which an
app re-exports from its own `eslint.config.js` and `prettier.config.js`. Packages publish only `dist/`. Versions are
whole numbers.

An app outside this folder holds the kit as tarballs in its own `kit/` folder. `tools/publish-kit.ps1` refreshes them
from a commit on `origin/main`:

```powershell
powershell -File MindAttic.Components\electron\tools\publish-kit.ps1 -App <repo>\src\<App>.Electron
```

Then run `npm install` in the app. The script stamps the kit's commit into every package it packs, and into the
packages' dependencies on each other: `1.0.0-g<commit>`, in the tarball's name and its package.json. So each kit
commit is its own version, a plain `npm install` replaces the old kit, and nothing in `node_modules` has to be deleted
first. The app's About page names that version. The package.json files here keep their whole-number versions.

An app builds with `mindattic-electron build` (renderer, preload and main into `dist/`) and develops with
`mindattic-electron dev` (Vite dev server with hot reload, preload and main rebuilt on change, Electron restarted when
main changes; the dev server URL reaches the main process in `MINDATTIC_DEV_SERVER_URL`). Preset options go in an
optional `mindattic-electron.config.js` exporting `{ main, preload, renderer }`.
