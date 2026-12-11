# MindAttic.Components.Tauri

The Tauri 2 kit: what a MindAttic app's Tauri UI is built on. The page is the Electron kit's: its React controls, its
Shell and its `ShellApi` seam ([../electron](../electron/README.md)). This folder adds what Tauri needs to stand
behind that seam.

```text
MindAttic.Components.Tauri.Shell/   @mindattic/tauri-shell: tauriShell(), the page's ShellApi of kind "tauri"
MindAttic.Components.Tauri.Main/    mindattic-tauri-main: the Rust builder and the Tauri plugin mindattic (M.COMP-T552)
MindAttic.Components.Tauri.Sample/  an app built only from the two above: the kit's build target and live check (M.COMP-T553)
```

More parts join as their tickets land under M.COMP-T502.

## Build

```powershell
cd D:\Projects\MindAttic\MindAttic.Components\electron
npm install
npm run build
cd ..\tauri
npm install
npm run build
```

The npm workspace here holds the page packages. They take the Electron kit's packages from `..\electron` by folder,
so that workspace is built first. `tsconfig.base.json` forwards to the Electron kit's base preset. Packages publish
only `dist/`; `npm pack` in a package folder gives the tarball an app installs. Versions are whole numbers.

## @mindattic/tauri-shell

```ts
import { setPlatform } from "@mindattic/electron-react";
import { tauriShell } from "@mindattic/tauri-shell";

setPlatform(await tauriShell());
```

`tauriShell()` reads the capability flags once from the plugin command `plugin:mindattic|shell_capabilities`; every
flag is off when the command does not answer. `appInfo` and `versions` come from `@tauri-apps/api` and the webview's
user agent, `dialog` and `pickFiles` are the native dialogs below while `fileDialogs` is on (else `pickFiles` goes through
an `<input type="file">` as in a browser), `zoom` is the plugin's zoom commands below, `notify` is the plugin's `notify` below while `notifications` is on, and
`openWindow` is the plugin's `window_open` below while `secondaryWindows` is on.
`openExternal` calls the plugin's `open_external` (below) and writes a refusal to the console. `setWindowTitle(title)`
sets the window's title and needs the app to grant `core:window:allow-set-title`. `invokeKit(command, args)` calls a
command of the plugin.

Each later capability is one file under `src\`, joined in `tauriShell.ts` when its flag is on.

The app installs `@mindattic/electron-react` and `@mindattic/electron-bridge` beside it (peer dependencies).

## External links

The plugin command `open_external(url)` opens only an http or https address with a host: it is parsed, written back out
and handed to the default browser as one argument with no shell string (`ShellExecuteW` on Windows, `open` on macOS,
`xdg-open` on Linux). It answers null once handed over, or why not: anything else gets "Only an http or https address
can be opened." (`NOT_A_WEB_ADDRESS`). The plugin also keeps the page on the app's origin, as Electron Main's
`security\navigation.ts` does: a navigation of the window to anywhere but `tauri://localhost`, `http(s)://tauri.localhost`
or, in a dev build, the dev server is stopped. `mindattic:default` grants `allow-open-external`.

## File dialogs

The plugin commands `dialog_open_file`, `dialog_save_file` and `dialog_message` take the Bridge's `OpenFileOptions`,
`SaveFileOptions` and `MessageBoxOptions` and answer as Electron Main's `windows\dialogs.ts` does: the chosen paths (empty
when cancelled), the chosen path (null when cancelled) and the index of the button pressed (the `cancelId`, or 0, when
the box is closed). Each dialog is modal to the calling window and runs on a thread of its own. They are the shell's
`IFileOpenDialog`, `IFileSaveDialog` and a task dialog, so `fileDialogs` is on on Windows only; the task dialog needs
Common Controls 6, which the manifest `tauri-build` writes already names. `mindattic:default` grants all three.

## Notifications

The plugin command `notify(title, body, id)` answers `ShellApi.notify` as Electron Main's `desktop\notifications.ts` does:
the title (cut to 256 characters, and refused when empty) and the body (cut to 4096) are shown as a system notification;
it answers whether it was shown, and a click shows, restores and focuses the window that asked. Given an `id`, it emits
`NOTIFICATION_CLOSED_EVENT` (`mindattic:notification-closed`) to that window with a `NotificationClosed` (`id`,
`clicked`) once the notification is clicked, dismissed or failed; the page's `notify` passes one when the caller gives
an `onClick` and runs it when `clicked` is true, so a click routes in the page as Electron's notification link does. On
Windows it is a toast
under the app's identifier; an app run from its folder has no Start menu entry naming that identifier, so the command
writes the product name as its `DisplayName` under `HKCU\Software\Classes\AppUserModelId\<identifier>`, which is
where Windows reads an unpackaged app's name for its toasts. `notifications` is on on Windows only; `mindattic:default`
grants `allow-notify`.

## Dropped file paths

`droppedFilePaths` is off, and the kit has no `pathForFile`, because in Tauri it cannot be answered without breaking the
page's own drop targets. `ShellApi.pathForFile(file)` is synchronous, as Electron's `webUtils.getPathForFile` is: the
page's drop handler asks for the path of a `File` it was just given. Tauri's drag-drop event carries the paths, but on
Windows wry gets them by revoking WebView2's own drop target and registering its own on the webview's windows
(`wry\src\webview2\drag_drop.rs`), so while the window's `dragDropEnabled` is on (the default) a file dropped on the page
reaches no `dragenter`, `dragover` or `drop` listener of the page and no `File` exists to ask about. With
`dragDropEnabled` off the page gets its `File` objects back, but then the only way to a path is WebView2's
`chrome.webview.postMessageWithAdditionalObjects`, which hands the host a `CoreWebView2File` with its path in a later
message, after the page's drop handler has returned. Re-dispatching the drop to the page once the path came back would
make it an untrusted, synthetic event and take its default action away from the page. A page in Tauri that needs a
dropped file's path listens for Tauri's own drag-drop event instead.

## Single instance

`Options.single_instance` (on by default; `Options::default().single_instance(false)` turns it off) keeps one instance
per user, as Electron Main's `singleInstance.ts` does. The kit's plugin, registered first by `builder`, takes a lock named
for the app's identifier and the Tauri shell, so an app's Tauri, Electron and MAUI builds do not block each other. A
second start hands its command line and working folder to the first and exits; the first shows, restores and focuses its
`main` window (or its only one) and emits `SECOND_INSTANCE_EVENT` (`mindattic:second-instance`) with a `SecondInstance`
(`argv`, `workingDirectory`), which the app's Rust side or its page can listen for. Windows only for now; elsewhere every
start runs.

## Window state

`Options.window_state` (on by default; `.window_state(false)` turns it off) brings each window back where it was, as
Electron Main's `windows\windowState.ts` does. When a window closes, its normal (unmaximized) bounds in physical pixels
and whether it was maximized (with its zoom factor, when the page set one) are written to `window-state.json` in the app's local data folder, keyed by the window's
label and the monitor layout; when a window with saved state is made, it is moved and sized back, pulled into the work
area of the screen it is on, and maximized again if it was, and its page is zoomed back once its webview is made. Bounds that no screen shows at least 64 px of, across and
down, are refused: the window keeps the saved size, no larger than the primary screen, centred.

## Window controls

The plugin commands `window_minimize`, `window_toggle_maximize` (answering whether the window is maximized afterwards),
`window_close`, `window_is_maximized` and `window_start_drag` answer `ShellApi.window`, the Bridge's `MindatticWindowApi`,
for a window with `decorations` off, and `MAXIMIZED_CHANGED_EVENT` (`mindattic:maximized-changed`) is emitted to a window
with whether it is maximized each time that changes. The commands are async, so they never run on the main thread.
`windowControls` is on everywhere; `mindattic:default` grants all five. The Electron kit's TitleBar shows its caption
buttons from the flag, as in Electron; a Tauri page has no drag region of its own, so the page package's `window` also
has `startDrag`, which the TitleBar calls once the pointer moves 4 px with the primary button held on the bar, and a
double-click on the bar maximizes or restores the window as it does in Electron.

## Secondary windows

`Options.secondary_windows` (off by default; `.secondary_windows(true)` turns it on) lets the page open an app route in a
window of its own, as Electron Main's `openWindow` and the WebView2 host's `window_open` do: `secondaryWindows` is then
on and the page package's `openWindow(route)` calls the plugin command `window_open`, which `mindattic:default` grants
and which is refused while the option is off. The route must be an app route, starting with `/` (`/terminal`,
`/projects/42?tab=log`), at most 2048 characters and with no control characters. The window is made from the app's first
window in `tauri.conf.json` (so it is frameless when that one is) on the app's own page with the route as its hash, and
labelled `SECONDARY_WINDOW_PREFIX` (`route-`) followed by the route's path with each character but a letter or digit made
a dash; opening a route whose window is open restores and focuses it, moving it to the route. An app grants its
capabilities to these windows too (`"windows": ["main", "route-*"]`). They are not the main window, so closing the main
window leaves them open and the app runs until the last one closes; whatever an app keeps per webview (relays, streams)
it keeps per label for them as for the main one.

## Zoom

The plugin commands `zoom_get` and `zoom_set(factor)` answer `ShellApi.zoom` as Electron Main's `windowsppWindows.ts`
answers getZoom and setZoom: the factor is kept per window label (1, 100%, until the page sets one), `zoom_set` clamps it
to 0.25-5, applies it to the calling webview and answers the factor applied, and a factor that is not a number is refused.
With window state on, the factor is saved with the window and put back when it is made. The webview's own Ctrl+wheel and
Ctrl+plus zoom is off in Tauri by default, so the kept factor is the page's. `zoom` is on everywhere; `mindattic:default`
grants both commands.

## Backends

`Options::default().backend(Backend::new(name, app_folder, exe_stem))` names a .NET host the app talks to; the first
named is the default. Each is found or started as Electron Main's `backend\supervisor.ts` does: its discovery and token
files (`uihost.json` and `uihost.token` unless set) are read from `%LOCALAPPDATA%\MindAttic\<app_folder>`, and a host
whose pid runs, whose token hashes to `tokenHash`, whose protocol range holds 1 and whose `session.hello` answers is
reused. Otherwise its exe is searched for (the `exe_env` variable's path alone when set; else beside the app, the
`install_folder` beside the app's folder, `resources\backend`, then, for an exe run from cargo's `target` folder,
`dev_path` from the Tauri project folder with `{configuration}` as Debug and Release, and a `*` segment matching each folder there at run time, newest first, so a target framework is never written down) and started detached with a fresh
token in `token_env` and `port_env` removed, and is ready once its discovery file names that pid and token, within
`start_timeout` (15 seconds unless set, as Electron's `discoveryTimeoutMs`; a slow first start wants more). A host that
exits is started again with backoff (doubling to 10 seconds) for as long as the app runs; a host of another protocol
version is not started over, only read again. While a host is held, and while the next try is waited for, the discovery
files are read again every 5 seconds: when they name a live host other than the one held (another pid, epoch or token),
its hello is sent and, once it answers, the slot switches to it, so a host that takes over while the old one's process
lingers is followed. The shell never stops a host. The live endpoints are the managed `Backends` (`live(name)`,
`default_live()`); a relay calls `refresh(name)` or `refresh_default()` before each connect, which does the same read
and switch first, so a page's reconnect reaches the live host's port with its token. The token is never logged or sent
to the page.

`Endpoint::new(backend)` is a host reached per connect rather than kept, as Electron Main's endpoint backends are (the
Orchestrator's ChatHost, which writes `chathost.json` and `chathost.token` beside `uihost.json`). The app names it with
`Options::endpoint(endpoint)` and the relay calls `find_or_start()` before each connect: the discovery and token files are read with the same checks (no
hello is sent), and when none is live the host is started detached from the first of the same exe search (then, for an
exe run from cargo's `target` folder, `dev_script(runner, path)`'s script) and read every 250 ms for up to 60 seconds (the
backend's `start_timeout` when set), one start shared by every connect waiting. The host makes its own token, so none is
handed to it; it is never supervised or stopped. The relay puts the token on `session.hello`.

## Bridge relay

The page's Bridge reaches a host through the crate, as the Electron kit's `socketRelay` carries it through Main:
`createBridge({ transport: tauriTransport() })` with no token. `tauriTransport(backend?)` (`@mindattic/tauri-shell`) is a
Bridge `TransportFactory` over the plugin commands `bridge_open({ backend, onEvent })`, `bridge_send({ id, text })`,
`bridge_close({ id, code, reason })` and `bridge_ack({ id, count })`. `backend` names a backend or an endpoint of the
app's options; with none it is the first backend. `bridge_open` finds the host as above (`refresh` for a backend,
`find_or_start` for an endpoint), opens its loopback WebSocket within 5 seconds and answers the connection's id; the
host's frames reach the page on the channel as `{ text }` and the end as `{ closed: [code, reason] }`. Rust holds the
socket and puts the host's token on the page's `session.hello` (`params.token`, replacing any the page sent), so the
page never has the token, port or URL, and neither the token nor a frame is logged. A frame over 4 MiB closes the
connection with 1009; the page may close with 1000 or 3000-4999 only. The page acknowledges every 64 frames, and past
1024 unacknowledged the relay stops reading the socket, so a page that stopped reading backs up into the host. Each
webview has one connection per host name, opening again replaces it, and a webview's connections are dropped when its
page loads again or its window is destroyed. `tauriBridgeFor(backend)` is the same relay as the `MindatticBridgeApi`
that Electron's `window.mindattic.bridgeFor` answers, for ipcTransport. `mindattic:default` grants the four commands.

## Named streams

`Options::stream(Stream::new(name, path))` names a socket the page opens with `window.mindattic.openStream(name, params)`,
as Electron Main's `createApp({ streams })`: `.backend(name)` picks a backend or endpoint (the first backend unless set),
`.max_message_bytes(n)` the largest message the page may send (4 MiB unless set; a larger one closes the stream with
1009), and `.first_frame(|token, params| ...)` makes the first frame, a `StreamFrame::Text` or `Binary`, from the host's
token and the page's params (an `Err` refuses the open with its text; none is sent unless set). A name is lower-case
letters, digits and dashes and a path starts with `/`; `Stream::new` panics otherwise, as createApp throws. The plugin
commands are `stream_open({ name, params, onEvent })`, `stream_send({ id, text })`, `stream_input` (the request's raw
body, with the stream's id in its `stream-id` header), `stream_close({ id })` and `stream_ack({ id, count })`. A name the
app does not have is refused. Rust opens the socket within 5 seconds, sends the first frame, then relays messages both
ways unchanged: output reaches the page as raw bytes, binary messages already waiting joined up to 256 KiB, a text
message as `{ text }` and the end as `{ closed: [code, reason] }`. The page acknowledges every 256 KiB, and past 4 MiB
unacknowledged the relay stops reading the socket. The token, port and URL never reach the page, and neither the token
nor a message is logged. A webview's streams end when its page loads again or its window is destroyed.
`@mindattic/tauri-shell`'s `tauriOpenStream(name, params?)` is the page's side; `installMindattic()` sets
`window.mindattic.openStream` to it and `bridgeFor` to `tauriBridgeFor`, keeping any other member. `mindattic:default`
grants the five commands.

## Sample

```powershell
cd D:\Projects\MindAttic\MindAttic.Components\tauri\MindAttic.Components.Tauri.Sample
npm run typecheck
npm run app:build
```

`MindAttic.Components.Tauri.Sample` is the kit's own app. Its Rust side is `builder(Options::default())` with the Electron Host sample
(`dotnet\samples\MindAttic.Components.Electron.Host.Sample`, built in Debug or Release) as its backend and nothing
else, its page's Bridge is `createBridge({ transport: tauriTransport() })` to that backend, it names no stream (`installMindattic()` is called, so `openStream` refuses every name), its capability file grants `core:default`, `core:window:allow-set-title` and `mindattic:default`, and its page
mounts the Electron kit's Shell on `await tauriShell()` with one page: the shell's kind, app info, versions and
capability flags, and a button per `ShellApi` member that tries it (disabled when the shell lacks the member). A kit
task adds its capability to the crate and the page package and sees it here.

`app:build` is `tauri build --debug --no-bundle`; the exe is
`src-tauri\target\debug\MindAttic.Components.Tauri.Sample.exe`. The page is built by `page:build` (Vite, through the
Electron kit's renderer preset), which the Tauri build runs first, so both workspaces above must be built before it.
To read the page from outside, start the exe with `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<port>`.
