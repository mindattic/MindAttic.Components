using System.Diagnostics;
using System.Reflection;
using System.Text.Json;
using MindAttic.Components.WebView2.Host.Dialogs;
using Microsoft.Web.WebView2.Core;

namespace MindAttic.Components.WebView2.Host;

/// <summary>
/// Answers @mindattic/webview2-shell for one CoreWebView2: serves the bundle from a virtual host, keeps the page on the
/// app's origin, and dispatches the page's requests to the kit verbs and to the verbs and streams the app registers.
/// Attach, Register and RegisterStream on the UI thread the CoreWebView2 belongs to; Emit and stream sends work from any.
/// </summary>
public sealed class WebShellHost : IDisposable
{
    /// <summary>The refusal open_external answers for anything but an http, https or mailto address.</summary>
    public const string NotAnOpenableAddress = "Only an http, https or mailto address can be opened.";

    private const double MinZoom = 0.25;
    private const double MaxZoom = 5.0;
    private const int MaxRouteLength = 2048;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly CoreWebView2 _core;
    private readonly WebShellOptions _options;
    private readonly SynchronizationContext? _ui;
    private readonly int _uiThread;
    private readonly Uri _appOrigin;
    private readonly Dictionary<string, Func<JsonElement?, Task<object?>>> _kitVerbs = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Func<JsonElement?, CancellationToken, Task<object?>>> _appVerbs = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Func<WebShellStream, Task>> _streamHandlers = new(StringComparer.Ordinal);
    private readonly Dictionary<long, WebShellStream> _streams = [];
    private readonly CancellationTokenSource _disposed = new();
    private DeepLink? _pendingLink;
    private bool _pageTookLink;
#if WINDOWS10_0_19041_0_OR_GREATER
    private readonly Notifications.Toasts? _toasts;
#endif

    private WebShellHost(CoreWebView2 core, WebShellOptions options)
    {
        _core = core;
        _options = options;
        _ui = SynchronizationContext.Current;
        _uiThread = Environment.CurrentManagedThreadId;
        _appOrigin = options.DevServerUrl is { } dev ? new Uri(dev.GetLeftPart(UriPartial.Authority)) : new Uri($"https://{options.HostName}");
        if (options.DeepLinkScheme is { } scheme)
        {
            DeepLinks.AssertScheme(scheme);
            _pendingLink = DeepLinks.Find(scheme, Environment.GetCommandLineArgs().Skip(1));
        }
#if WINDOWS10_0_19041_0_OR_GREATER
        if (Notifications.Toasts.Available)
        {
            var name = AppName();
            _toasts = new Notifications.Toasts(options.AppUserModelId ?? name, name, OnNotificationClosed);
        }
#endif
    }

    /// <summary>
    /// Sets <paramref name="core"/> up as a desktop app's page and opens the bundle (or the dev server): the bundle
    /// folder is mapped to https://HostName/, the default context menu, status bar, autofill, swipe navigation and
    /// (unless asked for) the browser's accelerator keys and dev tools are off, a link or navigation off the app's
    /// origin goes to the default browser instead, and the page's shell messages are answered.
    /// </summary>
    public static WebShellHost Attach(CoreWebView2 core, WebShellOptions options)
    {
        ArgumentNullException.ThrowIfNull(core);
        ArgumentNullException.ThrowIfNull(options);
        if (options.DevServerUrl is null && string.IsNullOrWhiteSpace(options.BundleFolder))
            throw new ArgumentException("BundleFolder is required unless DevServerUrl is set.", nameof(options));

        var host = new WebShellHost(core, options);
        host.Configure();
        host.RegisterKitVerbs();
        core.WebMessageReceived += host.OnWebMessage;
        core.NavigationStarting += host.OnNavigationStarting;
        core.NewWindowRequested += host.OnNewWindowRequested;
        if (options.SyncDocumentTitle && options.Window is not null) core.DocumentTitleChanged += host.OnDocumentTitleChanged;
        if (options.Window is not null) options.Window.MaximizedChanged += host.OnMaximizedChanged;
        core.Navigate(options.DevServerUrl?.ToString() ?? $"https://{options.HostName}/{options.StartPath.TrimStart('/')}");
        return host;
    }

    /// <summary>
    /// A WebView2 environment for the UI kit to initialize its control with, with Chromium's remote debugging on
    /// <paramref name="remoteDebuggingPort"/> when one is given (an app passes one in its Debug build).
    /// </summary>
    public static Task<CoreWebView2Environment> CreateEnvironmentAsync(string? userDataFolder = null, int? remoteDebuggingPort = null)
    {
        var environmentOptions = new CoreWebView2EnvironmentOptions();
        if (remoteDebuggingPort is { } port) environmentOptions.AdditionalBrowserArguments = $"--remote-debugging-port={port}";
#if WEBVIEW2_WINRT
        return CoreWebView2Environment.CreateWithOptionsAsync("", userDataFolder ?? "", environmentOptions).AsTask();
#else
        return CoreWebView2Environment.CreateAsync(null, userDataFolder, environmentOptions);
#endif
    }

    /// <summary>The origin the page is served from (https://HostName, or the dev server's).</summary>
    public Uri AppOrigin => _appOrigin;

    /// <summary>
    /// Adds an app verb, which the page calls as <c>app:</c><paramref name="verb"/> (invokeApp(verb, args)); the
    /// handler's result is the reply's value and anything it throws is the refusal.
    /// </summary>
    public void Register(string verb, Func<JsonElement?, CancellationToken, Task<object?>> handler)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(verb);
        ArgumentNullException.ThrowIfNull(handler);
        if (!_appVerbs.TryAdd(verb, handler)) throw new ArgumentException($"{verb} is already registered.", nameof(verb));
    }

    /// <summary>Adds a synchronous app verb.</summary>
    public void Register(string verb, Func<JsonElement?, object?> handler)
    {
        ArgumentNullException.ThrowIfNull(handler);
        Register(verb, (args, _) => Task.FromResult(handler(args)));
    }

    /// <summary>
    /// Adds a named stream the page can open (openStream(name, args, onData)). <paramref name="onOpen"/> runs once per
    /// open, after the reply; when it returns the stream ends, or fails with what it threw, unless it is over already.
    /// </summary>
    public void RegisterStream(string name, Func<WebShellStream, Task> onOpen)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        ArgumentNullException.ThrowIfNull(onOpen);
        if (!_streamHandlers.TryAdd(name, onOpen)) throw new ArgumentException($"Stream {name} is already registered.", nameof(name));
    }

    /// <summary>Pushes an event to the page's listeners of <paramref name="name"/>.</summary>
    public void Emit(string name, object? payload = null)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(name);
        Send(new { mindattic = WebShellProtocol.Version, type = WebShellProtocol.Event, name, payload });
    }

    /// <summary>
    /// Hands <paramref name="raw"/> to the page's onDeepLink when it is a link in <see cref="WebShellOptions.DeepLinkScheme"/>,
    /// as the Electron kit does for a second launch's link; until the page has taken its launch link (it is loading) the
    /// link waits as the one takeDeepLink answers. Answers false for anything else, or without a scheme.
    /// </summary>
    public bool RouteDeepLink(string? raw)
    {
        if (_options.DeepLinkScheme is not { } scheme || DeepLinks.Parse(scheme, raw) is not { } link) return false;
        OnUi(() =>
        {
            if (_pageTookLink) Emit(WebShellProtocol.DeepLinkEvent, link);
            else _pendingLink = link;
        });
        return true;
    }

    /// <summary>Routes the first link in the app's scheme among a later launch's <paramref name="args"/>; false when there is none.</summary>
    public bool RouteDeepLinks(IEnumerable<string> args) =>
        _options.DeepLinkScheme is { } scheme && DeepLinks.Find(scheme, args) is { } link && RouteDeepLink(link.Url);

    /// <summary>
    /// Whether <paramref name="route"/> is an app route a page may open a window on, as the Electron kit's parseRoute: it
    /// starts with /, is at most 2048 characters and has no control characters.
    /// </summary>
    public static bool IsRoute(string? route) =>
        route is { Length: > 0 and <= MaxRouteLength } && route[0] == '/' && !route.Any(char.IsControl);

    /// <summary>Moves the page to <paramref name="route"/> (the hash of its address), as a window opened again on another route.</summary>
    /// <remarks>
    /// The hash is set inside the document (M.COMP-T655): a Navigate to a new hash raised NavigationStarting, which dropped the
    /// page's streams and its taken launch link although the document stayed, so that window got no more deep links and kept
    /// its old route. A same-document hash change keeps both, and the page's router follows it as it does a link.
    /// </remarks>
    public void ShowRoute(string route)
    {
        if (!IsRoute(route) || _core.Source is not { Length: > 0 } source || !IsAppUrl(source)) return;
        _ = SetHashAsync(route);
    }

    private async Task SetHashAsync(string route)
    {
        try
        {
            await _core.ExecuteScriptAsync($"location.hash = {JsonSerializer.Serialize(route)};");
        }
        catch (Exception error) when (error is InvalidOperationException or ObjectDisposedException or System.Runtime.InteropServices.COMException)
        {
            // The window closed meanwhile: nothing to move.
        }
    }

    /// <summary>Stops answering the page and closes its streams.</summary>
    public void Dispose()
    {
        if (_disposed.IsCancellationRequested) return;
        _disposed.Cancel();
        _core.WebMessageReceived -= OnWebMessage;
        _core.NavigationStarting -= OnNavigationStarting;
        _core.NewWindowRequested -= OnNewWindowRequested;
        _core.DocumentTitleChanged -= OnDocumentTitleChanged;
        if (_options.Window is not null) _options.Window.MaximizedChanged -= OnMaximizedChanged;
        DropStreams();
    }

    internal void Send(object message)
    {
        if (_disposed.IsCancellationRequested) return;
        var json = JsonSerializer.Serialize(message, Json);
        if (Environment.CurrentManagedThreadId == _uiThread || _ui is null) Post(json);
        else _ui.Post(_ => Post(json), null);
    }

    internal void Forget(WebShellStream stream, long id) => OnUi(() =>
    {
        if (_streams.TryGetValue(id, out var held) && ReferenceEquals(held, stream)) _streams.Remove(id);
    });

    private void OnUi(Action action)
    {
        if (Environment.CurrentManagedThreadId == _uiThread || _ui is null) action();
        else _ui.Post(_ => action(), null);
    }

    private void DropStreams()
    {
        foreach (var stream in _streams.Values.ToList()) stream.Drop();
    }

    private void Post(string json)
    {
        if (_disposed.IsCancellationRequested) return;
        try { _core.PostWebMessageAsJson(json); }
        catch (InvalidOperationException) { /* The CoreWebView2 is gone; nothing is listening. */ }
        catch (System.Runtime.InteropServices.COMException) { /* Same, reported by the runtime. */ }
    }

    private void Configure()
    {
        if (_options.DevServerUrl is null)
            _core.SetVirtualHostNameToFolderMapping(_options.HostName, Path.GetFullPath(_options.BundleFolder!), CoreWebView2HostResourceAccessKind.Deny);

        var settings = _core.Settings;
        settings.AreDefaultContextMenusEnabled = false;
        settings.IsStatusBarEnabled = false;
        settings.AreBrowserAcceleratorKeysEnabled = _options.BrowserAcceleratorKeys;
        settings.AreDevToolsEnabled = _options.DevTools;
        settings.IsGeneralAutofillEnabled = false;
        settings.IsPasswordAutosaveEnabled = false;
        settings.IsSwipeNavigationEnabled = false;
        settings.AreHostObjectsAllowed = false;
        settings.IsWebMessageEnabled = true;
    }

    private void RegisterKitVerbs()
    {
        void Kit(string verb, Func<JsonElement?, object?> handler) => _kitVerbs[verb] = args => Task.FromResult(handler(args));
        void KitAsync(string verb, Func<JsonElement?, Task<object?>> handler) => _kitVerbs[verb] = handler;

        var window = _options.Window;
        bool zoom = _options.GetZoomFactor is not null && _options.SetZoomFactor is not null;
        bool notifications = false;
#if WINDOWS10_0_19041_0_OR_GREATER
        notifications = _toasts is not null;
#endif

        Kit(WebShellProtocol.ShellCapabilities, _ => new
        {
            windowControls = window is not null,
            nativeMenus = false,
            fileDialogs = true,
            deepLinks = _options.DeepLinkScheme is not null,
            globalShortcuts = false,
            notifications,
            zoom,
            secondaryWindows = _options.OpenWindow is not null,
            droppedFilePaths = false,
        });
        Kit(WebShellProtocol.AppInfo, _ => AppInfo());
        Kit(WebShellProtocol.OpenExternal, args => { OpenExternal(Text(args, "url")); return null; });
        Kit(WebShellProtocol.DeepLinkTake, _ =>
        {
            var link = _pendingLink;
            _pendingLink = null;
            _pageTookLink = true;
            return link;
        });

        IWebShellWindow Window() => window ?? throw new WebShellRefusal("This host has no window controls.");
        Kit(WebShellProtocol.WindowMinimize, _ => { Window().Minimize(); return null; });
        Kit(WebShellProtocol.WindowToggleMaximize, _ => Window().ToggleMaximize());
        Kit(WebShellProtocol.WindowClose, _ => { Window().Close(); return null; });
        Kit(WebShellProtocol.WindowOpen, args =>
        {
            var open = _options.OpenWindow ?? throw new WebShellRefusal("This host has no secondary windows.");
            var route = Text(args, "route");
            if (!IsRoute(route)) throw new WebShellRefusal("openWindow: route must be an app route such as /terminal.");
            open(route);
            return null;
        });
        Kit(WebShellProtocol.WindowIsMaximized, _ => window?.IsMaximized ?? false);
        Kit(WebShellProtocol.WindowStartDrag, _ => { Window().StartDrag(); return null; });
        Kit(WebShellProtocol.SetTitle, args => { Window().SetTitle(Text(args, "title")); return null; });

        Kit(WebShellProtocol.ZoomGet, _ => zoom ? _options.GetZoomFactor!() : 1.0);
        Kit(WebShellProtocol.ZoomSet, args =>
        {
            if (!zoom) throw new WebShellRefusal("This host has no zoom.");
            var factor = args is { ValueKind: JsonValueKind.Object } a && a.TryGetProperty("factor", out var f) && f.ValueKind == JsonValueKind.Number ? f.GetDouble() : double.NaN;
            if (!double.IsFinite(factor)) throw new WebShellRefusal("setZoom: factor must be a number.");
            factor = Math.Clamp(factor, MinZoom, MaxZoom);
            _options.SetZoomFactor!(factor);
            return factor;
        });

        Kit(WebShellProtocol.ClipboardReadText, _ => Clipboard.ReadText() ?? "");
        Kit(WebShellProtocol.ClipboardWriteText, args => { Clipboard.WriteText(Text(args, "text")); return null; });

        nint Owner() => window?.Handle ?? 0;
        KitAsync(WebShellProtocol.DialogOpenFile, async args =>
        {
            var (owner, options) = (Owner(), DialogOptions<OpenFileOptions>(args, required: false));
            return await NativeDialogs.OnOwnThread(() => NativeDialogs.OpenFile(owner, options));
        });
        KitAsync(WebShellProtocol.DialogSaveFile, async args =>
        {
            var (owner, options) = (Owner(), DialogOptions<SaveFileOptions>(args, required: false));
            return await NativeDialogs.OnOwnThread(() => NativeDialogs.SaveFile(owner, options));
        });
        KitAsync(WebShellProtocol.DialogMessage, async args =>
        {
            var (owner, options) = (Owner(), DialogOptions<MessageBoxOptions>(args, required: true));
            return await NativeDialogs.OnOwnThread(() => NativeDialogs.Message(owner, options));
        });

        Kit(WebShellProtocol.Notify, args =>
        {
            var title = args is { ValueKind: JsonValueKind.Object } a && a.TryGetProperty("title", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString()! : "";
            if (title.Length == 0) throw new WebShellRefusal("notify: title must be text.");
#if WINDOWS10_0_19041_0_OR_GREATER
            return _toasts?.Show(title, OptionalText(args, "body") ?? "", OptionalText(args, "id")) ?? false;
#else
            return false;
#endif
        });
    }

    /// <summary>A dialog verb's <c>options</c>, the defaults when the page sent none unless <paramref name="required"/>.</summary>
    private static T DialogOptions<T>(JsonElement? args, bool required) where T : new()
    {
        if (args is { ValueKind: JsonValueKind.Object } a && a.TryGetProperty("options", out var options) && options.ValueKind == JsonValueKind.Object)
        {
            try { return options.Deserialize<T>(Json) ?? new T(); }
            catch (JsonException error) { throw new WebShellRefusal($"options: {error.Message}"); }
        }
        return required ? throw new WebShellRefusal("options must be an object.") : new T();
    }

    private static string? OptionalText(JsonElement? args, string name) =>
        args is { ValueKind: JsonValueKind.Object } a && a.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    /// <summary>A notification went away: a click shows and focuses the window first; one shown with an id tells the page.</summary>
    private void OnNotificationClosed(string? id, bool clicked) => OnUi(() =>
    {
        if (_disposed.IsCancellationRequested) return;
        if (clicked) _options.Window?.Activate();
        if (id is not null) Emit(WebShellProtocol.NotificationClosedEvent, new { id, clicked });
    });

    private object AppInfo()
    {
        var entry = Assembly.GetEntryAssembly();
        var version = _options.AppVersion
            ?? entry?.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0]
            ?? entry?.GetName().Version?.ToString()
            ?? "0.0.0";
        return new { name = AppName(), version, platform = "win32" };
    }

    private string AppName() => _options.AppName ?? Assembly.GetEntryAssembly()?.GetName().Name ?? "app";

    private static string Text(JsonElement? args, string name) =>
        args is { ValueKind: JsonValueKind.Object } a && a.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String
            ? value.GetString()!
            : throw new WebShellRefusal($"{name} must be a string.");

    /// <summary>Hands an http, https or mailto address to its default handler; refuses anything else.</summary>
    private static void OpenExternal(string raw)
    {
        if (!Openable(raw, out var address)) throw new WebShellRefusal(NotAnOpenableAddress);
        try { Process.Start(new ProcessStartInfo(address) { UseShellExecute = true })?.Dispose(); }
        catch (Exception error) when (error is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            throw new WebShellRefusal(error.Message);
        }
    }

    private static bool Openable(string raw, out string address)
    {
        address = "";
        if (!Uri.TryCreate(raw, UriKind.Absolute, out var uri)) return false;
        var web = (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps) && !string.IsNullOrEmpty(uri.Host);
        if (!web && uri.Scheme != Uri.UriSchemeMailto) return false;
        address = uri.AbsoluteUri;
        return true;
    }

    private bool IsAppUrl(string raw) =>
        Uri.TryCreate(raw, UriKind.Absolute, out var uri)
        && (uri.Scheme == _appOrigin.Scheme && string.Equals(uri.Authority, _appOrigin.Authority, StringComparison.OrdinalIgnoreCase)
            || uri.Scheme == "about" || uri.Scheme == "data" || uri.Scheme == "blob");

    private void OnNavigationStarting(object? sender, CoreWebView2NavigationStartingEventArgs e)
    {
        if (IsAppUrl(e.Uri))
        {
            DropStreams();
            // A new document has no listener until it takes its launch link again; links wait for it meanwhile.
            _pageTookLink = false;
            return;
        }
        e.Cancel = true;
        if (e.IsUserInitiated && Openable(e.Uri, out var address)) TryOpen(address);
    }

    private void OnNewWindowRequested(object? sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        if (Openable(e.Uri, out var address)) TryOpen(address);
    }

    private static void TryOpen(string address)
    {
        try { OpenExternal(address); }
        catch (WebShellRefusal) { /* Nothing to hand it to; the page stays where it is. */ }
    }

    private void OnDocumentTitleChanged(object? sender, object e) => _options.Window?.SetTitle(_core.DocumentTitle);

    private void OnMaximizedChanged(object? sender, bool maximized) => Emit(WebShellProtocol.MaximizedChangedEvent, maximized);

    private void OnWebMessage(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!IsAppUrl(e.Source)) return;
        JsonElement message;
        try
        {
            using var document = JsonDocument.Parse(e.WebMessageAsJson);
            message = document.RootElement.Clone();
        }
        catch (JsonException) { return; }
        if (message.ValueKind != JsonValueKind.Object
            || !message.TryGetProperty("mindattic", out var version) || !version.TryGetInt32(out var v) || v != WebShellProtocol.Version
            || !message.TryGetProperty("type", out var type) || type.ValueKind != JsonValueKind.String) return;

        switch (type.GetString())
        {
            case WebShellProtocol.Request when Number(message, "id") is { } id:
                _ = AnswerAsync(id, message);
                break;
            case WebShellProtocol.Ack when StreamOf(message) is { } stream && Number(message, "seq") is { } seq:
                stream.Acked(seq);
                break;
            case WebShellProtocol.Cancel when StreamOf(message) is { } stream:
                stream.Drop();
                break;
        }
    }

    private static JsonElement? Args(JsonElement message) =>
        message.TryGetProperty("args", out var args) && args.ValueKind is not JsonValueKind.Null and not JsonValueKind.Undefined ? args : null;

    private static long? Number(JsonElement message, string name) =>
        message.TryGetProperty(name, out var number) && number.ValueKind == JsonValueKind.Number && number.TryGetInt64(out var value) ? value : null;

    private WebShellStream? StreamOf(JsonElement message) =>
        Number(message, "stream") is { } id && _streams.TryGetValue(id, out var stream) ? stream : null;

    private async Task AnswerAsync(long id, JsonElement message)
    {
        var verb = message.TryGetProperty("verb", out var v) && v.ValueKind == JsonValueKind.String ? v.GetString()! : "";
        var args = Args(message);
        if (verb == WebShellProtocol.StreamOpen)
        {
            await OpenStreamAsync(id, args);
            return;
        }
        object? value;
        try
        {
            if (_kitVerbs.TryGetValue(verb, out var kit)) value = await kit(args);
            else if (verb.StartsWith(WebShellProtocol.AppVerbPrefix, StringComparison.Ordinal)
                     && _appVerbs.TryGetValue(verb[WebShellProtocol.AppVerbPrefix.Length..], out var app)) value = await app(args, _disposed.Token);
            else throw new WebShellRefusal($"Unknown verb {verb}.");
        }
        catch (Exception error)
        {
            Refuse(id, error.Message);
            return;
        }
        Send(new { mindattic = WebShellProtocol.Version, type = WebShellProtocol.Reply, id, value });
    }

    private async Task OpenStreamAsync(long id, JsonElement? args)
    {
        var name = args is { ValueKind: JsonValueKind.Object } a && a.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String ? n.GetString()! : "";
        if (!_streamHandlers.TryGetValue(name, out var onOpen))
        {
            Refuse(id, $"Unknown stream {name}.");
            return;
        }
        if (_streams.ContainsKey(id))
        {
            Refuse(id, "A stream with that id is already open.");
            return;
        }
        JsonElement? streamArgs = args!.Value.TryGetProperty("args", out var inner) && inner.ValueKind is not JsonValueKind.Null and not JsonValueKind.Undefined ? inner : null;
        var stream = new WebShellStream(this, id, name, streamArgs, _options.StreamWindow);
        _streams[id] = stream;
        Send(new { mindattic = WebShellProtocol.Version, type = WebShellProtocol.Reply, id });
        try
        {
            await onOpen(stream);
            stream.End();
        }
        catch (Exception error) { stream.Fail(error.Message); }
    }

    private void Refuse(long id, string refusal) => Send(new { mindattic = WebShellProtocol.Version, type = WebShellProtocol.Reply, id, refusal });
}
