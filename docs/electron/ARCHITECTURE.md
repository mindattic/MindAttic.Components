---
layer: design
status: living
ticket: MAT-T587, MAT-T732
---
# MindAttic.Components.Electron — architecture

> Owner, 2026-12-07: "make Electron the new standard, keep the old UIs but the future state of all applications
> with a UI is electron which means MindAttic.Components.Electron.* needs to be build robustly and reusable and
> extensible." (MAT-T587)
>
> Amended 2026-12-19 (MAT-T732): every WPF app is rewritten in Electron and its WPF UI is deleted after parity. The
> per-app port rules live in
> [mindattic-agent-standard/docs/ELECTRON-STANDARD.md](../../../mindattic-agent-standard/docs/ELECTRON-STANDARD.md).

## 1. The rule

- **Every MindAttic application with a UI gets an Electron app.** That covers every WPF desktop app and every web
  application (Blazor and ASP.NET UIs), Prose Writer, Prose Launcher and Prose Codex included.
- **The old UI goes after parity.** A WPF UI keeps building and running beside its Electron app only until the owner
  signs off that app's parity check; then the WPF project, its tests and its `MindAttic.Components.Wpf` reference are
  deleted in one task (MAT-T732, which replaces MAT-T587's "the old UI stays"). No new XAML is written.
- **No Electron app writes its own shell, transport, theme or controls.** Those come from the packages below, the same
  way WPF controls come from `MindAttic.Components.Wpf`. A control an app needs and the kit lacks is added to the kit
  first, then used.
- **Out of scope:** public websites (MindAttic.Web, the sites IdeaCms renders, the GLMZ wiki), games, mods, engine
  editors, console and TUI apps (MindAttic.Launcher, Prose.Cli), and demo harnesses.

## 2. The shape of every Electron app

```
 ┌──────────────── Electron app (<App>.Electron.exe) ────────────────┐
 │ main process        @mindattic/electron-main                       │
 │   windows, tray, menus, deep links, single instance, updates,     │
 │   starts or reuses the backend, supervises it, logs               │
 │ preload             @mindattic/electron-bridge/preload             │
 │   window.mindattic: typed, contextIsolated, no Node in renderer    │
 │ renderer (React)    @mindattic/electron-react + app pages          │
 └──────────────┬─────────────────────────────────────────────────────┘
                │ JSON-RPC 2.0 over an authenticated local WebSocket
                │ (state.snapshot / state.patch / events / calls)
 ┌──────────────┴──── backend: <App>.UiHost (.NET) ──────────────────┐
 │ MindAttic.Components.Electron.Host: socket, auth token, discovery │
 │ file, method registry, state store, patch publisher                │
 │ the app's existing Core services and view models, now headless     │
 └────────────────────────────────────────────────────────────────────┘
```

- **The backend stays in .NET.** A WPF app's logic already lives in services and view models. The port moves anything
  WPF-only out of them into a UI-neutral model in the app's Core project, and hosts that model in `<App>.UiHost`.
  The WPF app (until it is deleted) and the Electron app read the same model. Nothing is rewritten in TypeScript that
  already works in C#.
- **Web apps use the same renderer twice.** The React renderer talks only to the Bridge client, which has two
  transports: Electron IPC → local socket (desktop) and a direct WebSocket from the browser (web). A Blazor app's
  Electron port therefore also yields a browser build of the same UI served by its existing ASP.NET host.
- **A UiHost asks Main for what only Main can do** (a file picker, a confirmation, opening a window) with a host-to-main
  request, never with an event and a reply method of its own. The app registers each method in
  `createApp({ mainRequests: { "gallery.file.pick": (params, { window, signal }) => ... } })` and the UiHost injects
  `IElectronMain` and calls `await main.RequestAsync<string[]>("gallery.file.pick", new { ... })`. Every request has a
  time limit (30 s); a method that waits for a person gets its own, in
  `AddElectronHost(o => o.Main.Timeouts["gallery.file.pick"] = TimeSpan.FromMinutes(30))`, and a page call that waits on
  it needs as long a timeout. A failure is an `ElectronMainException`: not connected, disconnected, timed out, or Main's
  own error, an unregistered method included. `IElectronMain.Connected` fires each time Main connects, the moment to send
  again what Main must know. The renderer can neither send nor answer these requests: they travel on Main's own
  connection to its supervised backend ([PROTOCOL.md](PROTOCOL.md) section 4.1). When the page itself wants a dialog, it
  uses the preload's; when the UiHost only has news for the page, it publishes state or an event.
- **Local files reach the page from Main**, never by `file://` and never through a UiHost route. Two ways, usable together:
  - `createApp({ media: { shots: "D:\\Shots" } })` when the folders are known at start (the app's own data, a fixed
    library). The page uses `app://<name>/media/shots/a.png`.
  - `createApp({ approvedMedia: true })` when the user opens folders while the app runs, network paths included. The UiHost
    injects `IElectronMedia` (Electron.Host 8 or later) and calls `await media.ApproveAsync(folders, files)` with the whole
    list each time it changes; `files` is for loose files whose folder should stay closed. It returns the paths Main
    refused. The page uses `mediaUrl(file)` from `@mindattic/electron-bridge` with the absolute path; anything not approved
    is a 404. Dropping a folder from the list stops new requests for it, the list empties when the backend stops, and the
    last list is sent again whenever Main connects.
  - Never name a whole drive as a media root to reach any folder: the page could then read the whole disk. Approve what
    the user chose in a picker the UiHost or Main opened, or what the app already stores; a UiHost method that approves
    any path the page sends gives the page that same disk ([PROTOCOL.md](PROTOCOL.md) section 4.2).
- **Apps with no .NET backend** (pure web or Node tools) register Node-side methods on the same Bridge contract in the
  main process instead of a UiHost.

## 3. The packages

The family lives in `MindAttic.Components/electron/` as one npm workspace plus one .NET project. npm names are
lower-case; the folder and product name keep the `MindAttic.Components.Electron.*` form.

| Package (folder) | npm / NuGet name | Owns |
|---|---|---|
| `MindAttic.Components.Electron.Tokens` | `@mindattic/electron-tokens` | CSS custom properties generated from `MindAttic.Components.Tokens` (the same palette WPF and web use), the Cyberspace theme and the web package's themes, type scale, spacing, motion, focus ring. One source: the tokens file, never hand-copied hex. |
| `MindAttic.Components.Electron.Bridge` | `@mindattic/electron-bridge` | The protocol: JSON-RPC 2.0 framing, `hello` with protocol version and capabilities, token auth, request/response with timeouts and cancellation, server push (`state.snapshot`, `state.patch` as RFC 6902 JSON Patch with a sequence number, named events), resume from a sequence after reconnect, backoff. Ships the typed client, the preload script that exposes `window.mindattic`, and a schema-first contract generator (one `contract.ts` per app gives typed calls on both sides). |
| `MindAttic.Components.Electron.Main` | `@mindattic/electron-main` | The main-process kit: `createApp({...})` with single instance, deep-link protocol registration (`<app>://`), launch arguments (`launch: { ticket: "--ticket" }` maps switches to `window.mindattic.desktop.launchInfo().args`; `launch: { commandLine: true, switches: { ... } }` also gives `argv`, the user's own arguments in the order typed without the exe, the app path of an unpacked start, `--tour` and the switches Chromium, Electron and Node read, and `workingDirectory`; a second launch replaces them and raises `onLaunch`, even for the same path, and one that arrives while the page loads is what `launchInfo()` answers), window state save and restore, a tray-app window mode (`window: { show: false, hideOnClose: true }`: the main window starts hidden with its page and Bridge running, close hides it, a second launch leaves it hidden, only an app quit ends the app; the page opens it with `window.mindattic.window.show({ center })` and closes it with `hide()`; `alwaysOnTop`, `skipTaskbar`, `resizable` and `center` shape it; a click on the tray icon does nothing when the window starts hidden, and a double-click sends the command id in the tray model's `doubleClick` or `setMenus({ trayDoubleClick })`; `desktop.notify({ title, body, command })` sends its command id on a click without showing the window; both arrive through `onMenuCommand`), a close guard (`window.mindattic.window.onCloseRequest`, or `useCloseGuard` in React: the main window's close and the app's quit wait for the page to answer `close` or `stay`, before any backend is stopped; a page that gives no answer within `closeTimeoutMs`, 10 seconds by default, is closed without one, and `request.hold()` lifts that limit while the page shows a question; when Windows logs off the page is told with reason `sessionEnd` and nothing waits), tray and native menus from a declarative model, global and local shortcuts, backend supervision (find the exe, reuse a live one from its discovery file when `hello` succeeds, else start it detached, restart with backoff, stop on quit unless it outlives the UI by design; a window's Bridge connect waits while the backend is starting or restarting and opens as soon as it runs, instead of failing and backing off), crash dumps, logging into MindAttic.Log's folder and format (page addresses in the kit's lines, the renderer's console output and logged errors are cut to scheme, host and path, since a query or fragment can hold a sign-in token; `pageAddress` and `withPageAddresses` do the same for an app's own lines; `@mindattic/electron-main/log` is that logger without Electron, for a plain Node process), secure defaults (contextIsolation, sandbox, no nodeIntegration, strict CSP, navigation and new-window lockdown, a permission handler that lets the app's own pages write text to the clipboard and denies everything not listed in `permissions`), embedded web pages (`createApp({ browsers: { console: { partition: "persist:console", url, popups, dialogs, permissions } } })`: each window gets one WebContentsView per browser name and `instance`, sandboxed, with no preload, in its own partition, every permission denied unless listed, http(s) only; a new window opens in the same view; `dialogs: "accept"` answers the page's own dialogs and logs their kind, not their text, for pages automation drives; the renderer can open only the names declared here, and leaving the app's page hides a view without reloading it; `remoteDebuggingPort` opens the DevTools port on 127.0.0.1 outside `--tour`, where any program on the computer can reach every page of the app, and `BrowserState.targetId` names the view's target on it), dev reload. |
| `MindAttic.Components.Electron.React` | `@mindattic/electron-react` | The controls. One configurable control per kind, as in WPF: **one `Button`** (variant, size, icon, toggle, busy and the WPF `MaButton` presets by name), IconButton, ToolButton, Textbox, TextArea, NumberBox, Select, Combo, Chip, Checkbox, Toggle, Radio, Range, FormRow, Tabs and a TabStrip with drag reorder and close, TreeView and ListView (virtualized, keyboard, multi-select, drag and drop; `itemWidth` and `itemHeight` make the ListView a wrapping grid of fixed-size cells for card galleries), DataGrid (virtualized, sort, filter, resize, reorder, inline edit, selectable cell text, Ctrl+C copies the selected rows tab-separated), PropertyGrid, Menu and ContextMenu, Toolbar, TitleBar (frameless window controls), Sidebar, StatusBar, Splitter and dockable panes with saved layout, Modal and Dialog (confirm, prompt, file pickers through main), Toast and NotificationCenter, `copyText` (puts text on the clipboard, with an error toast when refused), Tooltip, ProgressBar, Spinner, Card, EmptyState, Badge, Avatar, CommandPalette, MarkdownView, LogView (virtualized, levels, search), CodeEditor (Monaco), Terminal (xterm.js), Charts (one wrapper), VideoPlayer (a video or song from a URL, never a file path: play and pause, seek, time, volume, mute, speed, loop, buffering and error states; `keys="playback"` leaves the arrows to the app; its `handle` plays, seeks, steps by frame, and `release()` lets the file go before it is deleted or overwritten), TrimBar (in and out marks over a media timeline, in whole milliseconds, with a playhead; the app owns the player and passes `position`, `duration` and `onSeek`), Viewport3D (three.js, in its own `@mindattic/electron-react/viewport3d` entry: the app passes three.js objects built from buffers, glTF, GLB or OBJ files, and the kit draws, frames and picks them, with orbit and fly cameras, drags the app can take over, an axis inset, labels and `renderToPng` for thumbnails; `materialMode="wpf"` lights and blends as WPF's 3D views do, see [Viewport3D: the WPF look](#viewport3d-the-wpf-look)), EmbeddedBrowser (a web page inside the app, as WPF's AddressBar over a WebView2: Main draws the page over the control's area, following its moves, scrolling and zoom, and hides it under the kit's modals, menus and popovers or an overlay marked `data-covers-browser`; toasts and tooltips do not hide it, so they are covered by it; the page has a right-click menu (Back, Forward, Reload, Cut, Copy, Paste, Select all, Copy link address) and its own zoom by Ctrl+Plus, Ctrl+Minus, Ctrl+0 and Ctrl+wheel; `lockedReason` refuses the address bar's actions and says why, and turns off the menu's Back, Forward and Reload; Ctrl+F, in the page or on the control, and the menu's Find... open a find bar on a row of its own, so the page's area shrinks rather than the view covering it: it searches as you type, Enter and Shift+Enter go to the next and previous match, it shows "3 of 12" or No matches, Esc or its close button closes it and clears the marks, and it works while navigation is locked; Main drives it from the `openFind`, `find` and `stopFind` commands and reports it as `BrowserState.find`) and AddressBar on its own, Settings page builder. Hooks: `useHostState(path)`, `useHostCall`, `useHostEvent`, `useShortcut`, `useTheme`, `usePersistedState`. Accessibility (roles, focus order, keyboard) is part of every control's done line. |
| `MindAttic.Components.Electron.Shell` | `@mindattic/electron-shell` | The app frame every app gets for free: `defineApp({ areas, pages, commands, menus, panels, settings, statusItems })`, routing, the standard layout (title bar, an area tab strip when the app has areas, sidebar, page area, status bar, toasts), command palette wiring, About and Settings pages, theme picker, connection banner when the backend is down, keepAlive pages and areas that stay mounted while hidden, and `mountApp(app, el, { frame })` slots (sidebarFooter, titleBarCenter, statusBarStart/End). **The extension point:** apps contribute pages, commands, menu items, panels, settings sections and status items; a contribution is a plain object, so a plugin package can add to any app the same way. |
| `MindAttic.Components.Electron.Host` (.NET) | NuGet `MindAttic.Components.Electron.Host` | The backend side of the Bridge for any .NET app: `builder.AddElectronHost()`, a Kestrel WebSocket bound to loopback, per-launch random token, discovery file (`%LOCALAPPDATA%\MindAttic\<App>\uihost.json`: port, pid, token hash, protocol), `[HostMethod]` registration or `MapMethod("name", handler)`, an observable state store that diffs and pushes patches, events, cancellation, protocol version check, MindAttic.Log logging. Netstandard-free: net10.0. |
| `MindAttic.Components.Electron.Build` | `@mindattic/electron-build` | Shared tsconfig (strict), ESLint, Prettier, Vite configs for main, preload and renderer, electron-builder config producing `<App>.Electron.exe`, the version from the repo's `vN`, and a flat Release output that `/release` copies to `R:\Apps\<repo>\` (beside the old UI only during the parity window). `npm create @mindattic/electron-app` scaffolds a new app with all of the above wired. |
| `MindAttic.Components.Electron.Testing` | `@mindattic/electron-testing` | Playwright-for-Electron fixtures, a fake Host for renderer tests, `FakeLaunch` for `launchInfo()` and `onLaunch`, contract tests for a Bridge pair. Run only when the owner asks (golden rule). |
| `MindAttic.Components.Electron.Gallery` | (app) | A living catalog app built on the kit itself: every control in every state and theme. It is the kit's first consumer and its visual baseline. |

### Viewport3D: the WPF look

`<Viewport3D materialMode="wpf">` and `renderToPng(objects, { materialMode: "wpf" })` draw a model as WPF (HelixToolkit) did.
The default, `"standard"`, is three.js's own materials: they light in linear light, WPF lights the colours as the screen
shows them, so the same model comes out differently.

- The app keeps its three.js materials and changes them as always, then calls `requestRender`. Only for the length of a draw
  is each lit, line and points material swapped for the kit's shader; that shader and its textures are freed with the
  material, when it leaves the view, or with the view. Unlit materials, `ShaderMaterial`s, a material with its own
  `onBeforeCompile` and dashed lines are drawn as they are.
- From the three.js material: colour, normal, emission and alpha maps, `normalScale`, `alphaTest`, `transparent`, `side`,
  `vertexColors`, `flatShading`. Skins, morphs, instances and batches work, and mirrored and skewed transforms.
- `setWpfSurface(material, surface)` gives the numbers a three.js material has no place for, all optional, colours in sRGB
  0 to 1: `diffuse` (RGBA), `ambient`, `specular`, `shininess`, `specularMap`, `emissive`, `size` (a point's px),
  `depthWrite` (default true, blended or not). They win over the material's own. `loadModel`'s `onMaterial` is the place to
  read them from a glTF file's `extras`:

```ts
await loadModel(url, {
  onMaterial: async (material, texture) => {
    const { shine, ...surface } = material.userData.myLook as MyLook; // the file's own names
    setWpfSurface(material, { ...surface, specularMap: shine ? await texture(shine.index) : null });
  },
});
```

- The formula, on sRGB values, `N` = normal + x * tangent + y * bitangent and never turned round for a back face:
  `clamp(sum(light * (max(N.L, 0) * colour + min((N.H)^shininess, alpha) * specular))) + emissive * emission map + ambient *
  ambient light`, where colour = diffuse * colour map * vertex colour. Without an `ambient`, the ambient light shows colour.
- Lights are the viewport's `lights` only, not those inside `objects`. Lines are 1 px wide, as everywhere in WebGL. Blended
  objects are drawn far to near after the opaque ones; WPF's own order can differ where they overlap.

## 4. Decisions

- **Stack:** Electron (current stable), TypeScript strict, React 19, Vite, electron-builder, npm workspaces,
  `node --test` with FakeHost from `@mindattic/electron-testing` for renderer and main (no vitest or jest), NUnit with
  `MindAttic.Components.Electron.Host.Testing` for .NET, Playwright for end-to-end. Same choices as Orchestrator's
  plan (M.ORCH-T3575), so Orchestrator adopts the kit instead of building its own.
- **Robust:** every backend call has a timeout and a typed error; the renderer never blocks on the backend; reconnect
  and resume are in the Bridge, not in apps; the main process supervises its children; logs go to MindAttic.Log; no
  secret ever goes to the renderer or a log (Vault stays the only key store, read by the .NET backend).
- **Reusable:** an app's own code is its pages, its contract and its UiHost methods. Anything a second app would copy
  moves into the kit (the R14 rule).
- **Extensible:** contributions (pages, commands, menus, panels, settings, status items), theme tokens, control
  `variant` registries, and a versioned protocol with capability flags so an old Electron can talk to a newer host
  and the reverse.
- **Test launches:** `launchApp` and the fixtures in `@mindattic/electron-testing/playwright` give the app a user profile
  of its own, `<root>\home`: `USERPROFILE`, `HOME`, `APPDATA`, `LOCALAPPDATA`, `TEMP` and `TMP` move together, because .NET
  finds its folders by `USERPROFILE` and ignores `LOCALAPPDATA`. A spec sets none of them itself. A launch with one of
  them still in the real profile is refused. Two kinds of folder stay the real ones, so a spec must not let the app write
  there: .NET's `SpecialFolder.UserProfile` (Windows takes it from the account; a UiHost that reads the `USERPROFILE`
  variable instead gets the moved one) and a known folder moved out of the profile (Documents on another drive or in
  OneDrive).
- **Versioning:** the kit publishes whole-number versions like the rest of the portfolio. Apps pin a major.
- **Security baseline:** contextIsolation on, sandbox on, nodeIntegration off, a CSP with no remote script, IPC
  surface limited to the preload's typed API, loopback-only sockets with a per-launch token.

## 5. Order of work

1. **Kit foundation** (this repo): Tokens, Bridge, Host, Main, Build, a minimal React set (Button, Textbox, TreeView,
   Tabs, Modal, Toast), Shell, Gallery. This unblocks every app.
2. **Orchestrator** keeps its in-flight Electron plan (M.ORCH-T3575) but takes its generic pieces from the kit; what it
   builds that is generic lands here.
3. **Apps**, each in its own repo under one `level:epic` "Electron app" with features for: UiHost extraction, the
   Electron app shell, each screen at parity, desktop integration, build and release, parity check and default
   switch. Each app's tasks `require` the kit stories they use.
4. **Kit growth** follows demand: a control is built when the first app asks for it, never speculatively beyond the
   list above.

## 6. Apps in scope (2026-12-07 inventory)

WPF: MindAttic.Orchestrator (in progress), MindAttic.Tickets (Tickets.Desktop), MindAttic.Vault
(Vault.Desktop.Wpf), MindAttic.Scheduler, MindAttic.Log (Log.Reader), MindAttic.Media.Capture, MindAttic.Media.Viewer,
MindAttic.Browser, Prose (Prose.Writer, Prose.Launcher, KdpFilePicker), Android.Emulator.Suite, Automata,
Convergence.Studio, SpaceGod.Studio, JobHunt, KdpPublish, MediaButler, Mods.MechWarrior5.SaveEditor, ProcessLogger,
RusNet (RusNet.Viewer), Unstuck (UnstuckTaskbar).

Web: Prose (Prose.Hub with ObserverUi and WriterUi, and the Prose Codex, rebuilt from its deleted Blazor pages),
MindAttic.Vault (Vault.Dashboard), Cursory, Formicarium (dashboard), Gadfly, IdeaCms (the authoring app, not the sites
it renders), IdiotProof, OpenCredentials, TaxRateCollector, ThinkTank, Tutor.
