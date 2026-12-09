using Microsoft.JSInterop;

namespace MindAttic.Components.Maui;

/// <summary>
/// One of the kit's JS modules (wwwroot/js/&lt;name&gt;.js, built from interop/src), imported on the first call and
/// kept for later ones. The component that makes one disposes it with itself.
/// </summary>
public sealed class MaJsModule(IJSRuntime js, string name) : IAsyncDisposable
{
    private readonly Lazy<Task<IJSObjectReference>> module = new(() =>
        js.InvokeAsync<IJSObjectReference>("import", $"./_content/MindAttic.Components.Maui/js/{name}.js").AsTask());

    /// <summary>Calls the module's export <paramref name="identifier"/> and returns its result.</summary>
    public async ValueTask<T> InvokeAsync<T>(string identifier, params object?[]? args) =>
        await (await module.Value).InvokeAsync<T>(identifier, args);

    /// <summary>Calls the module's export <paramref name="identifier"/>, ignoring any result.</summary>
    public async ValueTask InvokeVoidAsync(string identifier, params object?[]? args) =>
        await (await module.Value).InvokeVoidAsync(identifier, args);

    /// <summary>Releases the module, if it was imported.</summary>
    public async ValueTask DisposeAsync()
    {
        if (!module.IsValueCreated) return;
        try
        {
            await (await module.Value).DisposeAsync();
        }
        catch (JSDisconnectedException)
        {
            // The page is gone, and the module with it.
        }
    }
}
