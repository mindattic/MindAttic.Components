using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using MindAttic.Components.WebShell;
using MindAttic.Components.WebView2.Host;
using WebView2Control = Microsoft.Web.WebView2.Wpf.WebView2;

namespace MindAttic.Components.Wpf.WebShell;

/// <summary>
/// A frameless window whose whole client is a WebView2 page answered by <see cref="WebShellHost"/>, so a page built with
/// @mindattic/webview2-shell draws its own title bar and window buttons as it does in an Electron frameless window. The
/// native frame stays on the left, right and bottom edges (their resize borders, Aero Snap and the shadow; the top edge,
/// which the page covers, resizes through a <see cref="TopResizeEdge"/> strip over it); the page's
/// startDrag moves the window through the native caption, so snap, shake and dragging a maximized window down work as
/// on any window, and a maximized window fills its monitor's work area.
/// </summary>
public class WebShellWindow : Window, IWebShellWindow
{
    private readonly WebShellWindowOptions _options;
    private readonly WebView2Control _view;
    private readonly WebShellWindow? _first;
    private readonly WebShellWindowState? _state;
    private readonly Dictionary<string, WebShellWindow> _opened = new(StringComparer.Ordinal);
    private Task<Microsoft.Web.WebView2.Core.CoreWebView2Environment>? _environment;
    private TopResizeEdge? _topEdge;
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
        MinWidth = options.MinWidth + 2 * side;
        MinHeight = options.MinHeight + bottom;
        _state = options.SaveWindowState ? new WebShellWindowState(AppFolder, windowKey) : null;
        WindowStartupLocation = _state?.HasSaved == true ? WindowStartupLocation.Manual : WindowStartupLocation.CenterScreen;
        ResizeMode = ResizeMode.CanResize;
        Background = new SolidColorBrush(options.BackgroundColor);

        _view = new WebView2Control
        {
            DefaultBackgroundColor = System.Drawing.Color.FromArgb(options.BackgroundColor.A, options.BackgroundColor.R, options.BackgroundColor.G, options.BackgroundColor.B),
        };
        Content = _view;

        SourceInitialized += (_, _) =>
        {
            DropCaption();
            RestoreState();
        };
        StateChanged += (_, _) => OnStateChanged();
        LocationChanged += (_, _) => _state?.Update(new WindowInteropHelper(this).Handle);
        SizeChanged += (_, _) => _state?.Update(new WindowInteropHelper(this).Handle);
        Closing += (_, _) =>
        {
            _state?.Update(new WindowInteropHelper(this).Handle);
            _state?.Save(_view.ZoomFactor);
        };
        Loaded += async (_, _) => await AttachAsync();
        Closed += (_, _) =>
        {
            Host?.Dispose();
            _view.Dispose();
            _topEdge?.Dispose();
        };
    }

    /// <summary>The host answering the page, once the WebView2 is ready; add app verbs and streams in <see cref="HostAttached"/>.</summary>
    public WebShellHost? Host { get; private set; }

    /// <summary>Raised once the host is attached and the page is navigating, before the page can send a message.</summary>
    public event EventHandler<WebShellHost>? HostAttached;

    /// <summary>
    /// Raised on the first window for each window the page opens on a route (<see cref="OpenWindow"/>), before it is
    /// shown: add its <see cref="HostAttached"/> and Closed handlers there, as for the first window.
    /// </summary>
    public event EventHandler<WebShellWindow>? WindowOpened;

    /// <summary>Raised when the WebView2 cannot start (no runtime, a user data folder it cannot use).</summary>
    public event EventHandler<Exception>? HostFailed;

    /// <summary>The WebView2 control holding the page.</summary>
    public WebView2Control WebView => _view;

    /// <inheritdoc />
    public bool IsMaximized => WindowState == WindowState.Maximized;

    /// <inheritdoc />
    public event EventHandler<bool>? MaximizedChanged;

    nint IWebShellWindow.Handle => new WindowInteropHelper(this).Handle;

    private string AppName => _options.AppName ?? Assembly.GetEntryAssembly()?.GetName().Name ?? "MindAttic";

    private string AppFolder => Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        string.Concat(AppName.Select(c => Path.GetInvalidFileNameChars().Contains(c) ? '_' : c)));

    /// <inheritdoc />
    public void Minimize() => WindowState = WindowState.Minimized;

    /// <inheritdoc />
    public bool ToggleMaximize()
    {
        WindowState = IsMaximized ? WindowState.Normal : WindowState.Maximized;
        return IsMaximized;
    }

    void IWebShellWindow.Activate()
    {
        if (WindowState == WindowState.Minimized) WindowState = _maximized ? WindowState.Maximized : WindowState.Normal;
        Show();
        Activate();
        _view.Focus();
    }

    /// <inheritdoc />
    public void StartDrag()
    {
        var handle = new WindowInteropHelper(this).Handle;
        if (handle == 0 || !GetCursorPos(out var cursor)) return;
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
        window.Closed += (_, _) =>
        {
            if (_opened.TryGetValue(key, out var held) && ReferenceEquals(held, window)) _opened.Remove(key);
        };
        WindowOpened?.Invoke(this, window);
        window.Show();
    }

    private Task<Microsoft.Web.WebView2.Core.CoreWebView2Environment> EnvironmentAsync()
    {
        if (_first is not null) return _first.EnvironmentAsync();
        var userData = _options.UserDataFolder ?? Path.Combine(AppFolder, "WebView2");
        return _environment ??= WebShellHost.CreateEnvironmentAsync(userData, _options.RemoteDebuggingPort);
    }

    private async Task AttachAsync()
    {
        if (Host is not null) return;
        try
        {
            await _view.EnsureCoreWebView2Async(await EnvironmentAsync());
        }
        catch (Exception ex) when (ex is COMException or Microsoft.Web.WebView2.Core.WebView2RuntimeNotFoundException or ArgumentException or UnauthorizedAccessException or IOException)
        {
            HostFailed?.Invoke(this, ex);
            return;
        }
        if (!IsLoaded) return;
        if (_state?.Zoom is { } zoom) _view.ZoomFactor = zoom;

        Host = WebShellHost.Attach(_view.CoreWebView2, new WebShellOptions
        {
            BundleFolder = _options.BundleFolder,
            HostName = _options.HostName,
            StartPath = _options.StartPath,
            DevServerUrl = _options.DevServerUrl,
            Window = this,
            GetZoomFactor = () => _view.ZoomFactor,
            SetZoomFactor = factor => _view.ZoomFactor = factor,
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

    private void DropCaption()
    {
        var handle = new WindowInteropHelper(this).Handle;
        _topEdge = new TopResizeEdge(handle);
        HwndSource.FromHwnd(handle)?.AddHook(WindowProc);
        SetWindowPos(handle, 0, 0, 0, 0, 0, SwpFrameChanged | SwpNoMove | SwpNoSize | SwpNoZOrder | SwpNoActivate);
    }

    // The client takes the caption and the top frame, as Chromium's frameless window does; the left, right and bottom
    // frames stay native. A maximized window's top would hang above the work area by the frame, so it is kept back.
    private nint WindowProc(nint hwnd, int message, nint wParam, nint lParam, ref bool handled)
    {
        if (message == WmWindowPosChanged) _topEdge?.Follow();
        if (message != WmNcCalcSize || wParam == 0) return 0;
        var top = Marshal.PtrToStructure<Rect>(lParam).Top;
        DefWindowProc(hwnd, message, wParam, lParam);
        var client = Marshal.PtrToStructure<Rect>(lParam);
        client.Top = top;
        if (IsZoomed(hwnd))
        {
            var dpi = GetDpiForWindow(hwnd);
            client.Top += GetSystemMetricsForDpi(SmCySizeFrame, dpi) + GetSystemMetricsForDpi(SmCxPaddedBorder, dpi);
        }
        Marshal.StructureToPtr(client, lParam, false);
        handled = true;
        return 0;
    }

    private static (double Side, double Bottom) FrameDips()
    {
        var dpi = GetDpiForSystem();
        var padding = GetSystemMetricsForDpi(SmCxPaddedBorder, dpi);
        return ((GetSystemMetricsForDpi(SmCxSizeFrame, dpi) + padding) * 96.0 / dpi,
            (GetSystemMetricsForDpi(SmCySizeFrame, dpi) + padding) * 96.0 / dpi);
    }

    private void RestoreState()
    {
        if (_state is null) return;
        _state.Restore(new WindowInteropHelper(this).Handle);
        if (_state.Maximized) WindowState = WindowState.Maximized;
    }

    private void OnStateChanged()
    {
        _state?.Update(new WindowInteropHelper(this).Handle);
        if (WindowState == WindowState.Minimized || IsMaximized == _maximized) return;
        _maximized = IsMaximized;
        MaximizedChanged?.Invoke(this, _maximized);
    }

    private const int WmNcLButtonDown = 0x00A1;
    private const int HtCaption = 2;
    private const int WmNcCalcSize = 0x0083;
    private const int WmWindowPosChanged = 0x0047;
    private const int SmCxSizeFrame = 32;
    private const int SmCySizeFrame = 33;
    private const int SmCxPaddedBorder = 92;
    private const uint SwpNoSize = 0x0001;
    private const uint SwpNoMove = 0x0002;
    private const uint SwpNoZOrder = 0x0004;
    private const uint SwpNoActivate = 0x0010;
    private const uint SwpFrameChanged = 0x0020;

    [StructLayout(LayoutKind.Sequential)]
    private struct Point
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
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
    private static extern nint DefWindowProc(nint window, int message, nint wParam, nint lParam);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsZoomed(nint window);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(nint window);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForSystem();

    [DllImport("user32.dll")]
    private static extern int GetSystemMetricsForDpi(int index, uint dpi);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(nint window, nint insertAfter, int x, int y, int width, int height, uint flags);
}
