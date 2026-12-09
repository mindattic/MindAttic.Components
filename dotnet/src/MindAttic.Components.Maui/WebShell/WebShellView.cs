using Microsoft.Maui.Handlers;
using WinUIWebView2 = Microsoft.UI.Xaml.Controls.WebView2;

namespace MindAttic.Components.Maui.WebShell;

/// <summary>
/// The view a <see cref="WebShellWindow"/> fills its page with: a bare WinUI WebView2 that the window initializes and
/// attaches <see cref="WebView2.Host.WebShellHost"/> to, unlike MAUI's WebView, which starts its own. Its handler is
/// registered by <see cref="WebShellAppBuilderExtensions.UseMindAtticWebShell"/>.
/// </summary>
public sealed class WebShellView : View
{
}

/// <summary>Makes a <see cref="WebShellView"/>'s WinUI WebView2.</summary>
public sealed class WebShellViewHandler() : ViewHandler<WebShellView, WinUIWebView2>(ViewMapper)
{
    /// <inheritdoc />
    protected override WinUIWebView2 CreatePlatformView() => new();
}

/// <summary>Registers the WebView2 shell with a MAUI app.</summary>
public static class WebShellAppBuilderExtensions
{
    /// <summary>Registers <see cref="WebShellView"/>'s handler, so a <see cref="WebShellWindow"/> can show its page.</summary>
    public static MauiAppBuilder UseMindAtticWebShell(this MauiAppBuilder builder) =>
        builder.ConfigureMauiHandlers(handlers => handlers.AddHandler<WebShellView, WebShellViewHandler>());
}
