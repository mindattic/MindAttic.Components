using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>Stops the host the protocol's way (PROTOCOL.md section 8).</summary>
public interface IElectronHostLifetime
{
    /// <summary>
    /// Sends <c>host.shuttingDown {reason, restart}</c> to every session, closes each with 1012 when
    /// <paramref name="restart"/> (clients reconnect and resume) or 1001 (clients go down), and stops the app.
    /// </summary>
    void Shutdown(string reason, bool restart = false);
}

/// <summary>
/// Closes every session cleanly when the app stops, by request (<c>host.shutdown</c>, <see cref="Shutdown"/>) or by
/// signal (Ctrl+C, a service stop); the discovery files are removed on the same stop.
/// </summary>
internal sealed class HostLifetime(HostSessions sessions, IHostApplicationLifetime lifetime, ILogger<HostLifetime> logger)
    : IElectronHostLifetime, IHostedService
{
    private static readonly TimeSpan DrainTimeout = TimeSpan.FromSeconds(2);

    public Task StartAsync(CancellationToken cancellationToken)
    {
        lifetime.ApplicationStopping.Register(() => CloseSessions("stopping", restart: false, except: null));
        return Task.CompletedTask;
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(DrainTimeout);
        while (sessions.All.Count > 0 && !timeout.IsCancellationRequested)
        {
            await Task.Delay(50, CancellationToken.None);
        }
    }

    public void Shutdown(string reason, bool restart = false)
    {
        logger.LogInformation("Host {Action} requested", restart ? "restart" : "shutdown");
        CloseSessions(reason, restart, except: null);
        lifetime.StopApplication();
    }

    /// <summary><c>host.shutdown</c>: the caller already has its result; it closes with 1001 like the rest.</summary>
    internal void ShutdownFrom(HostSession caller, string reason)
    {
        logger.LogInformation("Host shutdown requested by session {SessionId}", caller.Id);
        CloseSessions(reason, restart: false, except: caller);
        caller.Close(HostCloseCodes.GoingAway, "shutdown");
        lifetime.StopApplication();
    }

    private void CloseSessions(string reason, bool restart, HostSession? except)
    {
        foreach (var session in sessions.All)
        {
            if (session == except)
            {
                continue;
            }

            session.Notify("host.shuttingDown", new System.Text.Json.Nodes.JsonObject { ["reason"] = reason, ["restart"] = restart });
            session.Close(restart ? HostCloseCodes.ServiceRestart : HostCloseCodes.GoingAway, restart ? "restart" : "shutdown");
        }
    }
}
