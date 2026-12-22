using System.Globalization;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.UI.Windowing;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Media;
using Visibility = Microsoft.UI.Xaml.Visibility;
using MindAttic.Components.WebShell;
using MindAttic.Components.WebView2.Host;
using WinUIWebView2 = Microsoft.UI.Xaml.Controls.WebView2;
using WinUIWindow = Microsoft.UI.Xaml.Window;

namespace MindAttic.Components.Maui.WebShell;

/// <summary>
/// A MAUI window on Windows whose whole client is a WebView2 page answered by <see cref="WebShellHost"/>, so a page built
/// with @mindattic/webview2-shell draws its own title bar and window buttons as it does in an Electron frameless window.
/// The AppWindow's presenter keeps its resize border and drops the title bar, and MAUI's own title bar row is collapsed,
/// so the page fills the client; the top edge still resizes, since WinUI's non-client input window over the page answers
/// HTTOP there (no strip as in the WPF kit is needed). The page's startDrag moves the window
/// through the native caption, so snap and dragging a maximized window down work as on any window. WinUI's WebView2 has
/// no zoom factor of its own, so the page's zoom is DevTools' device metrics override, scaled by the zoom: the viewport
/// shrinks and the page reflows as in Electron. It is kept across navigations and monitor scale changes.
/// </summary>
public class WebShellWindow : Microsoft.Maui.Controls.Window, IWebShellWindow
{
    private readonly WebShellWindowOptions _options;
    private readonly WebShellView _view = new();
    private WinUIWindow? _native;
    private OverlappedPresenter? _presenter;
    private WinUIWebView2? _webView;
    private FrameworkElement? _mauiTitleBar;
    private FrameworkElement? _mauiContent;
    private double _zoom = 1;
    private readonly WebShellWindow? _first;
    private readonly WebShellWindowState? _state;
    private readonly Dictionary<string, WebShellWindow> _opened = new(StringComparer.Ordinal);
    private Task<Microsoft.Web.WebView2.Core.CoreWebView2Environment>? _environment;
    private bool _maximized;
    private string? _pendingLink;

    /// <summary>A window for <paramref name="options"/>' page; its WebView2 starts and the page loads once it is shown.</summary>
    public WebShellWindow(WebShellWindowOptions options) : this(options, null, "main")
    {
    }

    private WebShellWindow(WebShellWindowOptions options, WebShellWindow? first, string windowKey)
    {
        _first = first;
        ArgumentNullException.ThrowIfNull(options);
        if (options.DevServerUrl is null && string.IsNullOrWhiteSpace(options.BundleFolder))
            throw new ArgumentException("BundleFolder is required unless DevServerUrl is set.", nameof(options));
        _options = options;

        Title = options.Title ?? AppName;
        // An Electron frameless window's bounds are all page; this window keeps the native left, right and bottom
        // frames, invisible but counted in Width and Height, so they are added and the page gets the size asked for.
        var (side, bottom) = FrameDips();
        Width = options.Width + 2 * side;
        Height = options.Height + bottom;
        MinimumWidth = options.MinWidth + 2 * side;
        MinimumHeight = options.MinHeight + bottom;
        _state = options.SaveWindowState ? new WebShellWindowState(AppFolder, windowKey) : null;
        Page = new ContentPage { BackgroundColor = options.BackgroundColor, Padding = 0, Content = _view };

        HandlerChanged += (_, _) => OnPlatformWindow();
        _view.HandlerChanged += (_, _) => OnPlatformView();
        Destroying += (_, _) =>
        {
            _state?.Save(_zoom);
            Host?.Dispose();
            _webView?.Close();
        };
    }

    /// <summary>The host answering the page, once the WebView2 is ready; add app verbs and streams in <see cref="HostAttached"/>.</summary>
    public WebShellHost? Host { get; private set; }

    /// <summary>Raised once the host is attached and the page is navigating, before the page can send a message.</summary>
    public event EventHandler<WebShellHost>? HostAttached;

    /// <summary>
    /// Raised on the first window for each window the page opens on a route (<see cref="OpenWindow"/>), before it is
    /// opened: add its <see cref="HostAttached"/> and Destroying handlers there, as for the first window.
    /// </summary>
    public event EventHandler<WebShellWindow>? WindowOpened;

    /// <summary>Raised when the WebView2 cannot start (no runtime, a user data folder it cannot use).</summary>
    public event EventHandler<Exception>? HostFailed;

    /// <summary>The WinUI WebView2 holding the page, once the view has its handler.</summary>
    public WinUIWebView2? WebView => _webView;

    /// <inheritdoc />
    public bool IsMaximized => _presenter?.State == OverlappedPresenterState.Maximized;

    /// <inheritdoc />
    public event EventHandler<bool>? MaximizedChanged;

    nint IWebShellWindow.Handle => _native is null ? 0 : WinRT.Interop.WindowNative.GetWindowHandle(_native);

    private string AppName => _options.AppName ?? Assembly.GetEntryAssembly()?.GetName().Name ?? "MindAttic";

    private string AppFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        string.Concat(AppName.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c)));

    /// <inheritdoc />
    public void Minimize() => _presenter?.Minimize();

    /// <inheritdoc />
    public bool ToggleMaximize()
    {
        if (IsMaximized) _presenter?.Restore();
        else _presenter?.Maximize();
        return IsMaximized;
    }

    void IWebShellWindow.Activate()
    {
        if (_native is null) return;
        if (_presenter?.State == OverlappedPresenterState.Minimized) _presenter.Restore();
        _native.Activate();
        SetForegroundWindow(WinRT.Interop.WindowNative.GetWindowHandle(_native));
        _webView?.Focus(FocusState.Programmatic);
    }

    void IWebShellWindow.Close() => Microsoft.Maui.Controls.Application.Current?.CloseWindow(this);

    /// <inheritdoc />
    public void StartDrag()
    {
        if (_native is null || !GetCursorPos(out var cursor)) return;
        var handle = WinRT.Interop.WindowNative.GetWindowHandle(_native);
        // The press is the WebView2's; give it up and hand the window's caption the same press, as Tauri's drag does.
        ReleaseCapture();
        PostMessage(handle, WmNcLButtonDown, HtCaption, (nint)(((cursor.Y & 0xFFFF) << 16) | (cursor.X & 0xFFFF)));
    }

    /// <inheritdoc />
    public void SetTitle(string title) => Title = title;

    /// <summary>
    /// Hands a link in <see cref="WebShellWindowOptions.DeepLinkScheme"/> to the page's onDeepLink (<see cref="WebShellHost.RouteDeepLink"/>),
    /// holding it until the host is attached; false when it is not such a link.
    /// </summary>
    public bool RouteDeepLink(string? link)
    {
        if (Host is not null) return Host.RouteDeepLink(link);
        if (_options.DeepLinkScheme is not { } scheme || DeepLinks.Parse(scheme, link) is null) return false;
        _pendingLink = link;
        return true;
    }

    /// <summary>Routes the first link in the deep-link scheme among a later launch's <paramref name="args"/>; false when there is none.</summary>
    public bool RouteDeepLinks(IEnumerable<string> args) =>
        _options.DeepLinkScheme is { } scheme && DeepLinks.Find(scheme, args) is { } link && RouteDeepLink(link.Url);

    private static (double Side, double Bottom) FrameDips()
    {
        var dpi = GetDpiForSystem();
        var padding = GetSystemMetricsForDpi(SmCxPaddedBorder, dpi);
        return ((GetSystemMetricsForDpi(SmCxSizeFrame, dpi) + padding) * 96.0 / dpi,
            (GetSystemMetricsForDpi(SmCySizeFrame, dpi) + padding) * 96.0 / dpi);
    }

    private void OnPlatformWindow()
    {
        if (Handler?.PlatformView is not WinUIWindow native || ReferenceEquals(native, _native)) return;
        _native = native;
        // The presenter drops the system title bar; MAUI's own title bar row and the content margin it keeps for it go
        // too, so the page fills the client as in an Electron frameless window.
        if (native.Content is FrameworkElement root) root.LayoutUpdated += (_, _) => DropMauiTitleBar(root);
        _presenter = native.AppWindow.Presenter as OverlappedPresenter;
        _presenter?.SetBorderAndTitleBar(hasBorder: true, hasTitleBar: false);
        native.AppWindow.Changed += OnAppWindowChanged;
        var handle = WinRT.Interop.WindowNative.GetWindowHandle(native);
        if (_state?.HasSaved == true)
        {
            _state.Restore(handle);
            if (_state.Maximized) _presenter?.Maximize();
        }
        else Center(native.AppWindow);
        _state?.Update(handle);
        _maximized = IsMaximized;
    }

    private void DropMauiTitleBar(FrameworkElement root)
    {
        _mauiTitleBar ??= Find(root, "AppTitleBarContainer");
        _mauiContent ??= Find(root, "ContentGrid");
        if (_mauiTitleBar is { Visibility: Visibility.Visible }) _mauiTitleBar.Visibility = Visibility.Collapsed;
        if (_mauiContent is { } content && content.Margin != default) content.Margin = default;
    }

    private static FrameworkElement? Find(DependencyObject element, string name)
    {
        if (element is FrameworkElement named && named.Name == name) return named;
        var count = VisualTreeHelper.GetChildrenCount(element);
        for (var i = 0; i < count; i++)
            if (Find(VisualTreeHelper.GetChild(element, i), name) is { } found) return found;
        return null;
    }

    private static void Center(AppWindow window)
    {
        var area = DisplayArea.GetFromWindowId(window.Id, DisplayAreaFallback.Primary).WorkArea;
        window.Move(new Windows.Graphics.PointInt32(
            area.X + Math.Max(0, (area.Width - window.Size.Width) / 2),
            area.Y + Math.Max(0, (area.Height - window.Size.Height) / 2)));
    }

    private void OnAppWindowChanged(AppWindow sender, AppWindowChangedEventArgs args)
    {
        if (_native is not null) _state?.Update(WinRT.Interop.WindowNative.GetWindowHandle(_native));
        if (!args.DidPresenterChange && !args.DidSizeChange) return;
        if (_presenter?.State == OverlappedPresenterState.Minimized || IsMaximized == _maximized) return;
        _maximized = IsMaximized;
        MaximizedChanged?.Invoke(this, _maximized);
    }

    private void OnPlatformView()
    {
        if (_view.Handler?.PlatformView is not WinUIWebView2 webView || ReferenceEquals(webView, _webView)) return;
        _webView = webView;
        var background = _options.BackgroundColor;
        webView.DefaultBackgroundColor = Windows.UI.Color.FromArgb(
            (byte)(background.Alpha * 255), (byte)(background.Red * 255), (byte)(background.Green * 255), (byte)(background.Blue * 255));
        webView.Loaded += async (_, _) => await AttachAsync(webView);
    }

    /// <summary>
    /// Opens the page on <paramref name="route"/> in another window, as the Electron kit's openWindow: one window per
    /// route path, so opening a path that is open shows that window on the route instead. It shares the first window's
    /// WebView2 environment and user data folder and has a host of its own, announced by <see cref="WindowOpened"/>.
    /// The page calls it with <see cref="WebShellWindowOptions.SecondaryWindows"/> on.
    /// </summary>
    public void OpenWindow(string route)
    {
        if (!WebShellHost.IsRoute(route)) throw new ArgumentException("route must be an app route such as /terminal.", nameof(route));
        if (_first is not null)
        {
            _first.OpenWindow(route);
            return;
        }
        var key = route.Split('?')[0];
        if (_opened.TryGetValue(key, out var open))
        {
            open.Host?.ShowRoute(route);
            ((IWebShellWindow)open).Activate();
            return;
        }
        var window = new WebShellWindow(_options.ForRoute(route), this, key);
        _opened[key] = window;
        window.Destroying += (_, _) =>
        {
            if (_opened.TryGetValue(key, out var held) && ReferenceEquals(held, window)) _opened.Remove(key);
        };
        WindowOpened?.Invoke(this, window);
        Microsoft.Maui.Controls.Application.Current?.OpenWindow(window);
    }

    private Task<Microsoft.Web.WebView2.Core.CoreWebView2Environment> EnvironmentAsync()
    {
        if (_first is not null) return _first.EnvironmentAsync();
        var userData = _options.UserDataFolder ?? Path.Combine(AppFolder, "WebView2");
        return _environment ??= WebShellHost.CreateEnvironmentAsync(userData, _options.RemoteDebuggingPort);
    }

    private async Task AttachAsync(WinUIWebView2 webView)
    {
        if (Host is not null) return;
        try
        {
            await webView.EnsureCoreWebView2Async(await EnvironmentAsync());
        }
        catch (Exception ex) when (ex is COMException or ArgumentException or UnauthorizedAccessException or IOException)
        {
            HostFailed?.Invoke(this, ex);
            return;
        }
        if (Host is not null) return;

        var core = webView.CoreWebView2;
        if (_state?.Zoom is { } zoom)
        {
            _zoom = zoom;
            ApplyZoom(core);
        }
        core.NavigationCompleted += (_, _) => { if (_zoom != 1) ApplyZoom(core); };
        if (webView.XamlRoot is { } root)
        {
            var monitorScale = root.RasterizationScale;
            root.Changed += (_, _) =>
            {
                if (root.RasterizationScale == monitorScale) return;
                monitorScale = root.RasterizationScale;
                if (_zoom != 1) ApplyZoom(core);
            };
        }
        Host = WebShellHost.Attach(core, new WebShellOptions
        {
            BundleFolder = _options.BundleFolder,
            HostName = _options.HostName,
            StartPath = _options.StartPath,
            DevServerUrl = _options.DevServerUrl,
            Window = this,
            GetZoomFactor = () => _zoom,
            SetZoomFactor = factor =>
            {
                _zoom = factor;
                ApplyZoom(core);
            },
            AppName = _options.AppName,
            AppVersion = _options.AppVersion,
            AppUserModelId = _options.AppUserModelId,
            BrowserAcceleratorKeys = _options.BrowserAcceleratorKeys,
            DevTools = _options.DevTools,
            DeepLinkScheme = _options.DeepLinkScheme,
            OpenWindow = _options.SecondaryWindows ? OpenWindow : null,
        });
        HostAttached?.Invoke(this, Host);
        if (_pendingLink is { } link)
        {
            _pendingLink = null;
            Host.RouteDeepLink(link);
        }
    }

    private void ApplyZoom(Microsoft.Web.WebView2.Core.CoreWebView2 core)
    {
        if (_zoom == 1)
        {
            _ = core.CallDevToolsProtocolMethodAsync("Emulation.clearDeviceMetricsOverride", "{}");
            return;
        }
        // No width or height keeps the WebView's own size; the scale shrinks the viewport by the zoom and the device scale
        // factor is the monitor's times the zoom, so innerWidth and devicePixelRatio read as under Electron's zoom factor.
        var deviceScale = (_webView?.XamlRoot?.RasterizationScale ?? 1) * _zoom;
        _ = core.CallDevToolsProtocolMethodAsync("Emulation.setDeviceMetricsOverride", string.Create(CultureInfo.InvariantCulture,
            $$"""{"width":0,"height":0,"deviceScaleFactor":{{deviceScale}},"mobile":false,"scale":{{_zoom}}}"""));
    }

    private const int WmNcLButtonDown = 0x00A1;
    private const int HtCaption = 2;
    private const int SmCxSizeFrame = 32;
    private const int SmCySizeFrame = 33;
    private const int SmCxPaddedBorder = 92;

    [StructLayout(LayoutKind.Sequential)]
    private struct Point
    {
        public int X;
        public int Y;
    }

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetCursorPos(out Point point);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool PostMessage(nint window, int message, nint wParam, nint lParam);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetForegroundWindow(nint window);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForSystem();

    [DllImport("user32.dll")]
    private static extern int GetSystemMetricsForDpi(int index, uint dpi);
}
