using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// Shuts the host down through <see cref="IElectronHostLifetime"/> once no session has been open for
/// <see cref="ElectronHostOptions.IdleExitAfter"/>.
/// </summary>
internal sealed class IdleExitService(
    ElectronHostOptions options,
    HostSessions sessions,
    IElectronHostLifetime hostLifetime,
    IHostApplicationLifetime lifetime,
    TimeProvider time,
    ILogger<IdleExitService> logger)
    : IHostedService, IDisposable
{
    private readonly Lock _gate = new();
    private ITimer? _timer;
    private bool _stopped;

    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (options.IdleExitAfter is null)
        {
            return Task.CompletedTask;
        }

        sessions.SessionsChanged += OnSessionsChanged;
        lifetime.ApplicationStarted.Register(() =>
        {
            if (sessions.Count == 0)
            {
                Arm();
            }
        });
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken)
    {
        sessions.SessionsChanged -= OnSessionsChanged;
        lock (_gate)
        {
            _stopped = true;
            Disarm();
        }

        return Task.CompletedTask;
    }

    public void Dispose()
    {
        lock (_gate)
        {
            _stopped = true;
            Disarm();
        }
    }

    private void OnSessionsChanged(object? sender, HostSessionsChangedEventArgs e)
    {
        if (e.Count == 0)
        {
            Arm();
        }
        else
        {
            lock (_gate)
            {
                Disarm();
            }
        }
    }

    private void Arm()
    {
        lock (_gate)
        {
            if (_stopped)
            {
                return;
            }

            Disarm();
            _timer = time.CreateTimer(_ => Fire(), null, options.IdleExitAfter!.Value, Timeout.InfiniteTimeSpan);
        }
    }

    private void Disarm()
    {
        _timer?.Dispose();
        _timer = null;
    }

    private void Fire()
    {
        lock (_gate)
        {
            if (_stopped || _timer is null || sessions.Count > 0)
            {
                return;
            }

            _stopped = true;
            Disarm();
        }

        logger.LogInformation("No UI session for {IdleExitAfter}; shutting down", options.IdleExitAfter);
        hostLifetime.Shutdown("idle", restart: false);
    }
}
