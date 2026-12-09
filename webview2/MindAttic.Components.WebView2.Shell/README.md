# @mindattic/webview2-shell

`webview2Shell()` is the Electron kit's `ShellApi` for a page in a WebView2 control hosted by a .NET window (the WPF
kit's and the MAUI kit's WebView2 shells, M.COMP-T639). It speaks to its host over `window.chrome.webview` messaging,
as `@mindattic/tauri-shell` speaks to the Tauri plugin over `invoke`, so the page sees the same `ShellApi` in all of
them.

```ts
import { setPlatform } from "@mindattic/electron-react";
import { webview2Shell } from "@mindattic/webview2-shell";

setPlatform(await webview2Shell());
```

Outside WebView2 (no `window.chrome.webview`) it returns `browserShell()`. Inside, it asks the host once for its
capability flags (`shell_capabilities`); each flag is off unless the host answers true, and all are off when the host
refuses or does not answer within `capabilitiesTimeoutMs` (default 5000). A member of `ShellApi` is present exactly
when its flag is on, as in the Tauri shell: `window` with `windowControls`, `dialog` and the native `pickFiles` with
`fileDialogs` (else `pickFiles` is the browser's `<input type="file">`), `zoom` with `zoom`, `notify` with
`notifications`, `deepLinks` (`takeDeepLink`, `onDeepLink`) with `deepLinks`, `openWindow` with `secondaryWindows`.
There are no menus or shortcuts yet. `openExternal` always goes to the host
and writes a refusal to the console. `appInfo` asks the host; `versions` come from the user agent (`chrome`, and
`webview` as "WebView2 142.0.3595.53" from its `Edg/` part).

The package also exports `setWindowTitle(title)`, `clipboard` (`readText`, `writeText`), `request(verb, args)`,
`onEvent(name, listener)`, and the app channels `invokeApp(name, args)` and `openStream(name, args, onData)`.

The app installs `@mindattic/electron-react` and `@mindattic/electron-bridge` beside it (peer dependencies). The
shell's `kind` is "webview2".

## Build

```powershell
cd D:\Projects\MindAttic\MindAttic.Components\electron
npm install
npm run build
cd ..\webview2
npm install
npm run typecheck
npm run build
cd MindAttic.Components.WebView2.Shell
npm pack
```

The npm workspace in `..\` takes the Electron kit's packages from `..\electron` by folder, so that workspace is built
first. The package publishes `dist/`, `bin/` and this README; `npm pack` gives the tarball an app installs.

## Renderer build

`@mindattic/webview2-shell/build` builds a page for a .NET host that serves it from a WebView2 virtual host
(`https://app.mindattic.example/` by default, MindAttic.Components.WebView2.Host's `HostName`). A mapped folder sends
no response headers, so the kit's CSP goes into the built `index.html` as a meta tag.

```ts
// vite.config.ts
import { webview2RendererPreset } from "@mindattic/webview2-shell/build";

export default webview2RendererPreset({ outDir: "dist/webview2" });
```

`webview2RendererPreset` is the Electron kit's `rendererPreset` (relative URLs, no inline script, no inlined assets)
with the target `chrome130` unless given, the kit's packages deduped (`WEBVIEW2_KIT_DEDUPE`, before the app's own),
`config` merged over it, and the CSP meta tag written as the first tag of the built page's head (the dev server's
page has none, as in Electron). `webview2Csp(additions)` is that policy: the Electron renderer's (`default-src 'self';
script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src
'self'; media-src 'self' blob:; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'self';
form-action 'self'`) where `'self'` is the virtual host's origin; `frame-ancestors` is left out because a meta tag
cannot carry it, and the host's messages need no directive. An addition only widens a directive, and a `script-src`,
`worker-src` or `default-src` source that is not a quoted keyword is refused as allowing remote script. The preset
takes the same additions as `csp`.

`mindattic-webview2-csp [dist/renderer/index.html] [--check] [--csp <directive>=<source> ...]` writes the policy into a
built page's meta tag (replacing the one there, or first in its head) or, with `--check`, fails naming both policies
when the page's differs or is missing. Run it with `--check` after the build, with the same additions as the preset.

## Message protocol

Both .NET hosts answer this one protocol. Every message is a JSON object with `"mindattic": 1` (the protocol
version) and a `type`; either side ignores a message without that field, so the app may use the same channel for its
own messages. The page sends with `window.chrome.webview.postMessage(object)` (the host reads it with
`CoreWebView2WebMessageReceivedEventArgs.WebMessageAsJson`) and listens with
`window.chrome.webview.addEventListener("message", e => e.data)`; the host sends with
`CoreWebView2.PostWebMessageAsJson(json)`. Property names are camelCase; ids are whole numbers the page counts up from 1.

### Request and reply (page to host, host to page)

```json
{ "mindattic": 1, "type": "request", "id": 7, "verb": "zoom_set", "args": { "factor": 1.25 } }
{ "mindattic": 1, "type": "reply", "id": 7, "value": 1.25 }
{ "mindattic": 1, "type": "reply", "id": 8, "refusal": "Only an http, https or mailto address can be opened." }
```

`args` is an object or absent. The host answers every request exactly once, with the same `id`: `value` (absent or
null for nothing) when it did it, `refusal` (a sentence for the person or the console) when it did not. An unknown verb
is refused with "Unknown verb <verb>.". The page turns a refusal into a rejected promise (`ShellRefusal`, its `message`
the refusal); the kit's `ShellApi` members catch it where the Tauri shell does (capabilities off, `openExternal` to the
console).

### Events (host to page)

```json
{ "mindattic": 1, "type": "event", "name": "mindattic:maximized-changed", "payload": true }
```

The host pushes an event whenever it likes; the page hands `payload` to each listener of `name`. Events the kit
listens for are named below; an app may push its own under its own names.

### Kit verbs

| verb | args | value |
| --- | --- | --- |
| `shell_capabilities` | | an object of `ShellCapabilities` flags; a flag that is missing or not `true` is off |
| `app_info` | | `{ "name", "version", "platform"? }`; `platform` defaults to the user agent's (`win32`, `darwin`, `linux`) |
| `open_external` | `{ "url" }` | null once handed to the default browser or mail client; refuse anything but an http or https address with a host or a mailto address, as Electron does |
| `set_title` | `{ "title" }` | null; the host's window title (the page sets `document.title` itself) |
| `window_minimize` | | null |
| `window_toggle_maximize` | | whether the window is maximized afterwards |
| `window_close` | | null |
| `window_open` | `{ "route" }`, an app route (starts with `/`, at most 2048 characters, no control characters) | null; the route opens in a window of its own, one per route path (an open one is shown on the route) |
| `window_is_maximized` | | boolean |
| `window_start_drag` | | null; starts a move of the window by the mouse, called with the primary button down on the TitleBar |
| `dialog_open_file` | `{ "options": OpenFileOptions }` | the chosen paths, empty when cancelled; `options.directory` true picks folders |
| `dialog_save_file` | `{ "options": SaveFileOptions }` | the chosen path, null when cancelled |
| `dialog_message` | `{ "options": MessageBoxOptions }` | the index of the button pressed |
| `notify` | `{ "title", "body", "id"? }` | whether it was shown; with `id`, the host pushes `mindattic:notification-closed` when it goes away |
| `zoom_get` | | the zoom factor, 1 is 100% |
| `zoom_set` | `{ "factor" }` | the factor set, clamped to 0.25-5 |
| `clipboard_read_text` | | the clipboard's text, empty when it has none |
| `clipboard_write_text` | `{ "text" }` | null |
| `deep_link_take` | | the `DeepLink` (`{ "url", "path", "query" }`) the app was launched with, once; then null, and later links come as `mindattic:deep-link` |

`OpenFileOptions`, `SaveFileOptions` and `MessageBoxOptions` are `@mindattic/electron-bridge`'s: `title`,
`defaultPath`, `filters` (`[{ "name", "extensions": ["md"] }]`), `multiple` and `directory`; `type`, `message`,
`detail`, `buttons`, `defaultId` and `cancelId`.

### Kit events

| name | payload | when |
| --- | --- | --- |
| `mindattic:maximized-changed` | boolean, whether the window is maximized | each time that changes, however it changed |
| `mindattic:notification-closed` | `{ "id", "clicked" }` | a notification shown with an `id` was clicked (`clicked` true, after the host shows and focuses its window), dismissed or failed |
| `mindattic:deep-link` | `{ "url", "path", "query" }`, `@mindattic/electron-bridge`'s `DeepLink` | a later launch handed over a link in the app's scheme, once the page has called `deep_link_take` (until then the host keeps it as the one `deep_link_take` answers) |

### App channels

An app adds its own verbs without a kit change. A request whose verb starts with `app:` is the app's: the host hands
`args` to the handler the app registered for the rest of the name and replies with what it returns or refuses with
what it throws. `invokeApp("tickets.list", args)` sends verb `app:tickets.list`; an app verb with no handler is refused
like an unknown verb.

A stream is a named flow of values from the host, which the page acknowledges so the host never runs ahead of it:

```json
{ "mindattic": 1, "type": "request", "id": 9, "verb": "stream_open", "args": { "name": "log.tail", "args": { "lines": 50 } } }
{ "mindattic": 1, "type": "reply", "id": 9 }
{ "mindattic": 1, "type": "stream", "stream": 9, "seq": 1, "data": "first line" }
{ "mindattic": 1, "type": "ack", "stream": 9, "seq": 1 }
{ "mindattic": 1, "type": "stream", "stream": 9, "seq": 2, "end": true }
{ "mindattic": 1, "type": "cancel", "stream": 9 }
```

- The stream's id is the `stream_open` request's id. The page listens for it before sending, so a frame may come
  before the reply. The host refuses an unknown stream name in the reply, and sends no frames then.
- Frames carry `seq`, counting up from 1 per stream, and `data`. The last frame has `end: true` (with `data` or not)
  and, when the stream failed, `refusal`; nothing follows it.
- The page sends `ack` with the highest `seq` it has handed to its listener. The host keeps at most 32 frames
  unacknowledged per stream and waits for an `ack` before sending more.
- The page sends `cancel` to stop the stream; the host stops and sends nothing more for it, not even an end frame.
  A page that goes away (navigation, reload) cancels all its streams: the host drops them when the document changes.
