namespace MindAttic.Components.WebView2.Host;

/// <summary>
/// The message types, kit verbs and events of @mindattic/webview2-shell's message protocol (its README). Every message
/// is a JSON object carrying <c>"mindattic": 1</c> and a <c>type</c>; anything else on the channel is the app's.
/// </summary>
public static class WebShellProtocol
{
    /// <summary>The protocol version every message carries as <c>"mindattic"</c>.</summary>
    public const int Version = 1;

    /// <summary>Page to host: call a verb. <c>{ id, verb, args? }</c>.</summary>
    public const string Request = "request";

    /// <summary>Host to page: the one answer to a request. <c>{ id, value? }</c> or <c>{ id, refusal }</c>.</summary>
    public const string Reply = "reply";

    /// <summary>Host to page: something happened. <c>{ name, payload? }</c>.</summary>
    public const string Event = "event";

    /// <summary>Host to page: one frame of a stream. <c>{ stream, seq, data?, end?, refusal? }</c>.</summary>
    public const string Stream = "stream";

    /// <summary>Page to host: every frame of the stream up to seq was taken. <c>{ stream, seq }</c>.</summary>
    public const string Ack = "ack";

    /// <summary>Page to host: stop the stream; nothing more is sent for it. <c>{ stream }</c>.</summary>
    public const string Cancel = "cancel";

    /// <summary>The prefix of an app verb; the rest of the name is what the app registered.</summary>
    public const string AppVerbPrefix = "app:";

    /// <summary><c>{ name, args? }</c>: opens the app stream registered under name; the request's id is the stream's.</summary>
    public const string StreamOpen = "stream_open";

    /// <summary>Answers the ShellCapabilities flags, each true only where the host serves it.</summary>
    public const string ShellCapabilities = "shell_capabilities";

    /// <summary>Answers <c>{ name, version, platform }</c>.</summary>
    public const string AppInfo = "app_info";

    /// <summary><c>{ url }</c>: hands an http or https address with a host (or a mailto address) to its default handler.</summary>
    public const string OpenExternal = "open_external";

    /// <summary><c>{ title }</c>: sets the window's title.</summary>
    public const string SetTitle = "set_title";

    /// <summary>Minimizes the window.</summary>
    public const string WindowMinimize = "window_minimize";

    /// <summary>Maximizes or restores the window; answers whether it is maximized.</summary>
    public const string WindowToggleMaximize = "window_toggle_maximize";

    /// <summary>Asks the window to close.</summary>
    public const string WindowClose = "window_close";

    /// <summary>Opens the page on <c>{ route }</c> (an app route such as /terminal) in another window of the app.</summary>
    public const string WindowOpen = "window_open";

    /// <summary>Answers whether the window is maximized.</summary>
    public const string WindowIsMaximized = "window_is_maximized";

    /// <summary>Starts moving the window with the pointer.</summary>
    public const string WindowStartDrag = "window_start_drag";

    /// <summary>Answers the zoom factor (1 is 100%).</summary>
    public const string ZoomGet = "zoom_get";

    /// <summary><c>{ factor }</c>: sets the zoom factor clamped to 0.25-5; answers the factor applied.</summary>
    public const string ZoomSet = "zoom_set";

    /// <summary>Answers the clipboard's text, empty when it holds none.</summary>
    public const string ClipboardReadText = "clipboard_read_text";

    /// <summary><c>{ text }</c>: puts text on the clipboard.</summary>
    public const string ClipboardWriteText = "clipboard_write_text";

    /// <summary><c>{ options: OpenFileOptions }</c>: answers the chosen paths, empty when cancelled; <c>options.directory</c> picks folders.</summary>
    public const string DialogOpenFile = "dialog_open_file";

    /// <summary><c>{ options: SaveFileOptions }</c>: answers the chosen path, null when cancelled.</summary>
    public const string DialogSaveFile = "dialog_save_file";

    /// <summary><c>{ options: MessageBoxOptions }</c>: answers the index of the button pressed.</summary>
    public const string DialogMessage = "dialog_message";

    /// <summary><c>{ title, body, id? }</c>: answers whether a notification was shown; with id, <see cref="NotificationClosedEvent"/> follows.</summary>
    public const string Notify = "notify";

    /// <summary>Answers the deep link the app was launched with (<c>{ url, path, query }</c>) once, then null; null always without a scheme.</summary>
    public const string DeepLinkTake = "deep_link_take";

    /// <summary>Event: <c>{ url, path, query }</c>, a link in the app's scheme that a later launch handed over, once the page took the launch link.</summary>
    public const string DeepLinkEvent = "mindattic:deep-link";

    /// <summary>Event: whether the window is maximized, each time that changes.</summary>
    public const string MaximizedChangedEvent = "mindattic:maximized-changed";

    /// <summary>Event: <c>{ id, clicked }</c> once a notification shown with an id is clicked (after the window is focused), dismissed or failed.</summary>
    public const string NotificationClosedEvent = "mindattic:notification-closed";
}
