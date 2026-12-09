namespace MindAttic.Components.WebView2.Host;

/// <summary>
/// The window a page's shell verbs act on, supplied by the UI kit that owns it (WPF, MAUI). Every member is called on
/// the UI thread the host was attached on.
/// </summary>
public interface IWebShellWindow
{
    /// <summary>The window's Win32 handle (HWND), which owns the native dialogs the page opens; zero when it has none yet.</summary>
    nint Handle { get; }

    /// <summary>Whether the window is maximized now.</summary>
    bool IsMaximized { get; }

    /// <summary>Raised with whether the window is maximized each time that changes.</summary>
    event EventHandler<bool>? MaximizedChanged;

    /// <summary>Minimizes the window.</summary>
    void Minimize();

    /// <summary>Maximizes the window, or restores it when it is maximized; answers whether it is maximized afterwards.</summary>
    bool ToggleMaximize();

    /// <summary>Shows, restores and focuses the window, as a click on one of its notifications does.</summary>
    void Activate();

    /// <summary>Asks the window to close, as its own close button would, so its closing handlers run.</summary>
    void Close();

    /// <summary>Moves the window with the pointer while its primary button is held, as a native title bar does.</summary>
    void StartDrag();

    /// <summary>Sets the window's title.</summary>
    void SetTitle(string title);
}
