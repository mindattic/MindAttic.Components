namespace MindAttic.Components.WebView2.Host;

/// <summary>
/// Thrown by a verb handler to answer the page with a refusal: the page's call resolves with <see cref="Exception.Message"/>
/// as the reason instead of a value. Any other exception a handler throws is answered the same way.
/// </summary>
public sealed class WebShellRefusal(string reason) : Exception(reason);
