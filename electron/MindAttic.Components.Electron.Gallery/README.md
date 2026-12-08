# MindAttic.Components.Electron.Gallery

`@mindattic/electron-gallery` (private): the kit's living catalog and visual baseline, an app built only from the
kit ([docs/electron/ARCHITECTURE.md](../../docs/electron/ARCHITECTURE.md) section 3).

- **Main** (`src/main/main.ts`): `createApp` with an in-process Node host (`src/main/demoBackend.ts`,
  `createNodeHost`) serving `contract.ts`: `demo.echo`, the `demo.counter` state path ticking once a second, and a
  `log` event stream.
- **Renderer** (`src/renderer/main.tsx`, `app.ts`): `mountApp(defineApp({...}))` with a page per control group.

From `electron/`:

```text
npm install
npm run build -w @mindattic/electron-gallery     renderer, preload and main into dist/
npm run dev -w @mindattic/electron-gallery       Vite dev server and Electron, rebuilt on change
```
