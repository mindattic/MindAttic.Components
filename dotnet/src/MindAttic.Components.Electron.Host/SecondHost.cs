using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// The <see cref="IHost"/> of a host that is not primary, in place of the framework's: starting it starts nothing
/// (no hosted service, no Kestrel) and stops the app, so <c>app.Run()</c> returns and the process exits 0. Stopping
/// the app from a hosted service instead would cancel the framework host's own start, which then throws.
/// </summary>
internal sealed class SecondHost(
    IServiceProvider services,
    SingleInstanceGuard guard,
    ElectronHostOptions options,
    IHostApplicationLifetime lifetime,
    ILogger<SecondHost> logger)
    : IHost, IAsyncDisposable
{
    private int _disposed;

    public IServiceProvider Services => services;

    public Task StartAsync(CancellationToken cancellationToken = default)
    {
        logger.LogWarning(
            "Another {AppName} host is already running for this user (mutex {Mutex}); this host (pid {Pid}) exits and leaves its discovery file alone",
            options.AppName, guard.Name, Environment.ProcessId);
        lifetime.StopApplication();
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken = default)
    {
        lifetime.StopApplication();
        return Task.CompletedTask;
    }

    public void Dispose() => DisposeAsync().AsTask().GetAwaiter().GetResult();

    /// <summary>Disposes the app's services, as the framework's host does; they in turn dispose this host again.</summary>
    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref _disposed, 1) != 0)
        {
            return;
        }

        if (services is IAsyncDisposable asyncDisposable)
        {
            await asyncDisposable.DisposeAsync().ConfigureAwait(false);
        }
        else
        {
            (services as IDisposable)?.Dispose();
        }
    }
}
