# MindAttic.Components.WebView2.Host

The .NET side of `@mindattic/webview2-shell` (`webview2/MindAttic.Components.WebView2.Shell`): a page built for the
Electron kit runs in a WebView2 control and gets the same `ShellApi`, answered here. The WPF and MAUI kits' WebView2
shells build on it; they supply the window, this library does the rest. The message protocol is the one in the
webview2-shell README; `WebShellProtocol` names its types, kit verbs and events.

```csharp
int? debugPort = null;
#if DEBUG
debugPort = 9333;
#endif
await webView.EnsureCoreWebView2Async(await WebShellHost.CreateEnvironmentAsync(userDataFolder, debugPort));
var host = WebShellHost.Attach(webView.CoreWebView2, new WebShellOptions
{
    BundleFolder = Path.Combine(AppContext.BaseDirectory, "renderer"),
    Window = new MyWindowAdapter(window),           // IWebShellWindow, from the UI kit
    GetZoomFactor = () => webView.ZoomFactor,
    SetZoomFactor = factor => webView.ZoomFactor = factor,
#if DEBUG
    DevTools = true,
#endif
});
host.Register("tickets.list", (args, cancel) => ListTicketsAsync(args, cancel));   // invokeApp("tickets.list", args)
host.RegisterStream("log.tail", async stream =>                                    // openStream("log.tail", args, onData)
{
    await foreach (var line in TailAsync(stream.Over)) await stream.SendAsync(line, stream.Over);
});
```

## What Attach does

- Maps `BundleFolder` to `https://<HostName>/` (default `app.mindattic.example`) and opens `StartPath`
  (`index.html`), or opens `DevServerUrl` instead, whose origin then counts as the app's.
- Sets the page up as a desktop app's: no default context menu, status bar, autofill, password saving or swipe
  navigation; the browser's accelerator keys (`BrowserAcceleratorKeys`) and dev tools (`DevTools`) off unless asked
  for. `CreateEnvironmentAsync(userDataFolder, remoteDebuggingPort)` gives the environment a remote debugging port.
- Keeps the page on the app's origin: a navigation or new window anywhere else is cancelled, and an http, https or
  mailto address the person followed goes to its default handler instead.
- Copies the document's title to the window's (`SyncDocumentTitle`, default on), as Electron does.
- Answers the protocol's messages from the app's origin only, and ignores any without `"mindattic": 1`.

## Kit verbs

`shell_capabilities` (`windowControls` with a `Window`, `zoom` with both zoom delegates, every other flag off for
now), `app_info` (the entry assembly's name and informational version unless `AppName`/`AppVersion` say otherwise,
platform `win32`), `open_external` (http or https with a host, or mailto; anything else is refused), `set_title`, the
window verbs through `IWebShellWindow` (`window_minimize`, `window_toggle_maximize`, `window_close`,
`window_is_maximized`, `window_start_drag`, and the `mindattic:maximized-changed` event from its `MaximizedChanged`),
`zoom_get` and `zoom_set` (clamped to 0.25-5) and `clipboard_read_text` and `clipboard_write_text` (Win32, no UI
framework). Dialogs and notifications are not answered yet (M.COMP-T644): their flags stay off.

## App verbs, events and streams

- `Register(verb, handler)` answers the page's `app:<verb>` requests; the handler's result is the value and anything
  it throws (a `WebShellRefusal` or any other exception) is the refusal.
- `Emit(name, payload)` pushes an event to the page from any thread.
- `RegisterStream(name, onOpen)` serves `stream_open`. `onOpen` gets a `WebShellStream` after the reply; each
  `SendAsync` waits while `StreamWindow` (32) frames are unacknowledged; `End(data)` or returning sends the end
  frame, and `Fail(refusal)` or a throw ends it with a refusal. `Over` is cancelled when the page cancels, its
  document changes or the host is disposed.

Attach, Register and RegisterStream run on the WebView2's UI thread; sends from other threads are posted to it.
