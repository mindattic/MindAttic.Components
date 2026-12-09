namespace MindAttic.Components.WebView2.Host;

/// <summary>What <see cref="WebShellHost.Attach"/> serves and which shell verbs it answers.</summary>
public sealed class WebShellOptions
{
    /// <summary>The folder holding the built page bundle (its index.html and assets). Required unless <see cref="DevServerUrl"/> is set.</summary>
    public string? BundleFolder { get; init; }

    /// <summary>The virtual host name the bundle is served from as https://&lt;HostName&gt;/. Default app.mindattic.example.</summary>
    public string HostName { get; init; } = "app.mindattic.example";

    /// <summary>The page opened first, relative to the bundle. Default index.html.</summary>
    public string StartPath { get; init; } = "index.html";

    /// <summary>A dev server to load instead of the bundle (for example http://localhost:5173/); its origin counts as the app's.</summary>
    public Uri? DevServerUrl { get; init; }

    /// <summary>The window the window verbs act on; without one windowControls is off and those verbs are refused.</summary>
    public IWebShellWindow? Window { get; init; }

    /// <summary>Reads the page's zoom factor (the UI kit's WebView2.ZoomFactor); zoom is off unless this and <see cref="SetZoomFactor"/> are set.</summary>
    public Func<double>? GetZoomFactor { get; init; }

    /// <summary>Sets the page's zoom factor (the UI kit's WebView2.ZoomFactor), already clamped to 0.25-5.</summary>
    public Action<double>? SetZoomFactor { get; init; }

    /// <summary>The name app_info answers. Default: the entry assembly's name.</summary>
    public string? AppName { get; init; }

    /// <summary>The version app_info answers. Default: the entry assembly's informational version without its build metadata.</summary>
    public string? AppVersion { get; init; }

    /// <summary>
    /// The AppUserModelId notify's toasts are shown under, registered for the current user with app_info's name as its
    /// display name. Default: the entry assembly's name.
    /// </summary>
    public string? AppUserModelId { get; init; }

    /// <summary>Whether the browser's own accelerator keys (F5, Ctrl+R, Ctrl+F, Ctrl+P, F12 and the like) work. Default false.</summary>
    public bool BrowserAcceleratorKeys { get; init; }

    /// <summary>Whether dev tools can be opened. Default false; an app turns it on in its Debug build.</summary>
    public bool DevTools { get; init; }

    /// <summary>
    /// The app's own deep-link scheme (orchestrator for orchestrator://), as the Electron kit's createApp protocol: with
    /// one, deepLinks is on, the first such link on the command line waits for the page's takeDeepLink and later ones
    /// (<see cref="WebShellHost.RouteDeepLink"/>) reach its onDeepLink. Lower case, not a web or built-in scheme. Default none.
    /// </summary>
    public string? DeepLinkScheme { get; init; }

    /// <summary>
    /// Opens the page on an app route in another window of the app, as the Electron kit's openWindow: with one,
    /// secondaryWindows is on and window_open calls it on the UI thread with a route the host has checked (it starts with
    /// /, is at most 2048 characters and has no control characters). Default none.
    /// </summary>
    public Action<string>? OpenWindow { get; init; }

    /// <summary>Whether the page's document title is copied to the window's title as it changes, as Electron does. Default true.</summary>
    public bool SyncDocumentTitle { get; init; } = true;

    /// <summary>How many frames a stream sends before it waits for the page's ack. Default 32, as the page expects.</summary>
    public int StreamWindow { get; init; } = 32;
}
