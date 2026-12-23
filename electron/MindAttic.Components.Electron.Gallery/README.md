# MindAttic.Components.Electron.Gallery

`@mindattic/electron-gallery` (private): the kit's living catalog and visual baseline, an app built only from the
kit ([docs/electron/ARCHITECTURE.md](../../docs/electron/ARCHITECTURE.md) section 3).

- **Main** (`src/main/main.ts`): `createApp` with an in-process Node host (`src/main/demoBackend.ts`,
  `createNodeHost`) serving `contract.ts`: `demo.echo`, the `demo.counter` state path ticking once a second, and a
  `log` event stream.
- **Renderer** (`src/renderer/main.tsx`, `app.ts`): `mountApp(defineApp({...}))` with a page per control group; its `frame` option puts the kit version in the sidebar footer (a frame slot).
- **Page pattern** (`src/renderer/gallery`): a page module's default export renders `ControlPage` with its title,
  description and sections, and `lazyPage({ id, title, icon, order, load })` in `app.ts` is its one page
  contribution, loaded the first time it opens so the startup chunk stays small; a section's `StateMatrix` renders a control across its named states, each beside its `Snippet`, and
  the page's switch shows each state in dark and light side by side.

Pages (`src/renderer/pages`): Home, Buttons, Inputs, Navigation, Layout, Overlays, Markdown, Terminal, Charts,
Notifications (with LogView), Grids, Docking, Media (VideoPlayer and TrimBar, its clip in `src/renderer/public/media`) and 3D (its models in `src/renderer/public/models`). The Gallery also contributes the Gallery settings section (dark and
light side by side) and the commands Send a test notification and Clear notifications.

The demo backend (`contract.ts`) also serves `demo.answer` (a markdown answer streamed as `answer.chunk` events),
`terminal.input` and `terminal.resize` (an echo shell writing `terminal.output`), `demo.notify` (a `toast` event)
and a `metrics` event twice a second for the Charts.

From `electron/`:

```text
npm install
npm run build -w @mindattic/electron-gallery     renderer, preload and main into dist/
npm run dev -w @mindattic/electron-gallery       Vite dev server and Electron, rebuilt on change
```
