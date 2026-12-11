using System.Windows.Media;
using MindAttic.Components.WebView2.Host;

namespace MindAttic.Components.Wpf.WebShell;

/// <summary>What a <see cref="WebShellWindow"/> shows and how its WebView2 is set up.</summary>
public sealed class WebShellWindowOptions
{
    /// <summary>The folder holding the built page bundle (its index.html and assets). Required unless <see cref="DevServerUrl"/> is set.</summary>
    public string? BundleFolder { get; init; }

    /// <summary>The virtual host name the bundle is served from. Default app.mindattic.example, as <see cref="WebShellOptions.HostName"/>.</summary>
    public string HostName { get; init; } = "app.mindattic.example";

    /// <summary>The page opened first, relative to the bundle. Default index.html.</summary>
    public string StartPath { get; init; } = "index.html";

    /// <summary>A dev server to load instead of the bundle (for example http://localhost:5173/).</summary>
    public Uri? DevServerUrl { get; init; }

    /// <summary>The app's name: app_info's answer, the default title and the user data folder's name. Default: the entry assembly's name.</summary>
    public string? AppName { get; init; }

    /// <summary>The version app_info answers. Default: the entry assembly's informational version.</summary>
    public string? AppVersion { get; init; }

    /// <summary>The AppUserModelId the page's notifications are shown under. Default: the entry assembly's name.</summary>
    public string? AppUserModelId { get; init; }

    /// <summary>The window's title until the page sets one. Default: <see cref="AppName"/>.</summary>
    public string? Title { get; init; }

    /// <summary>
    /// The page's width before the window is first shown, as an Electron frameless window's width: the window adds its
    /// invisible resize frame. Default 1280, as the Electron kit's window.
    /// </summary>
    public double Width { get; init; } = 1280;

    /// <summary>The page's height before the window is first shown; the window adds its invisible bottom frame. Default 800.</summary>
    public double Height { get; init; } = 800;

    /// <summary>The narrowest the page can be made. Default 640.</summary>
    public double MinWidth { get; init; } = 640;

    /// <summary>The shortest the page can be made. Default 400.</summary>
    public double MinHeight { get; init; } = 400;

    /// <summary>The colour shown before the page paints, behind the window and the WebView2. Default: the kit's MaBg, #1E1E1E.</summary>
    public Color BackgroundColor { get; init; } = Color.FromRgb(0x1E, 0x1E, 0x1E);

    /// <summary>The WebView2 user data folder. Default: %LocalAppData%\&lt;AppName&gt;\WebView2.</summary>
    public string? UserDataFolder { get; init; }

    /// <summary>Chromium's remote debugging port, for an app's Debug build or a check over CDP; none by default.</summary>
    public int? RemoteDebuggingPort { get; init; }

    /// <summary>Whether the browser's own accelerator keys (F5, Ctrl+R, Ctrl+F, F12 and the like) work. Default false.</summary>
    public bool BrowserAcceleratorKeys { get; init; }

    /// <summary>Whether dev tools can be opened. Default false; an app turns it on in its Debug build.</summary>
    public bool DevTools { get; init; }

    /// <summary>The app's own deep-link scheme (WebShellOptions.DeepLinkScheme): the page's takeDeepLink and onDeepLink get its links. Default none.</summary>
    public string? DeepLinkScheme { get; init; }

    /// <summary>
    /// Whether the page can open a route in a window of its own (its openWindow), as in Electron: see
    /// <see cref="WebShellWindow.OpenWindow"/>. Default false.
    /// </summary>
    public bool SecondaryWindows { get; init; }

    /// <summary>
    /// Whether the window comes back where it was: its normal bounds, maximized state and zoom are saved per window (the
    /// first window and each route's) and monitor layout in %LocalAppData%\&lt;AppName&gt;\window-state.json when it
    /// closes, as the Electron kit's windowState and the Tauri kit's window_state. Default true; off, it opens centred.
    /// </summary>
    public bool SaveWindowState { get; init; } = true;

    /// <summary>
    /// These options for a window the page opens on <paramref name="route"/>. It keeps the deep-link scheme, so its page
    /// hears a link the app routes to it (WebShellWindow.RouteDeepLink), as when the first window is closed; launch and
    /// later links still go where the app sends them, the first window while it is open.
    /// </summary>
    internal WebShellWindowOptions ForRoute(string route) => new()
    {
        BundleFolder = BundleFolder,
        HostName = HostName,
        StartPath = $"{StartPath.Split('#')[0]}#{route}",
        DevServerUrl = DevServerUrl is null ? null : new UriBuilder(DevServerUrl) { Fragment = route }.Uri,
        AppName = AppName,
        AppVersion = AppVersion,
        AppUserModelId = AppUserModelId,
        Title = Title,
        Width = Width,
        Height = Height,
        MinWidth = MinWidth,
        MinHeight = MinHeight,
        BackgroundColor = BackgroundColor,
        UserDataFolder = UserDataFolder,
        RemoteDebuggingPort = RemoteDebuggingPort,
        BrowserAcceleratorKeys = BrowserAcceleratorKeys,
        DevTools = DevTools,
        DeepLinkScheme = DeepLinkScheme,
        SecondaryWindows = SecondaryWindows,
        SaveWindowState = SaveWindowState,
    };
}
