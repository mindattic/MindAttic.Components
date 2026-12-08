# MindAttic.Components.Electron

The Electron kit: one npm workspace holding the `@mindattic/electron-*` packages every MindAttic app's Electron UI
is built on. Design: [docs/electron/ARCHITECTURE.md](../docs/electron/ARCHITECTURE.md).

```text
MindAttic.Components.Electron.Tokens/   @mindattic/electron-tokens: CSS variables and typed token names from MaPalette
MindAttic.Components.Electron.Build/    @mindattic/electron-build: shared tsconfig, ESLint and Prettier presets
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
