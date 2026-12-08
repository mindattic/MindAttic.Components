using System.Security.Principal;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// The per-user named mutex behind <see cref="ElectronHostOptions.SingleInstance"/>: the first host of an app takes
/// it and holds it until the app stops; a later one finds it held and is not primary.
/// </summary>
internal sealed class SingleInstanceGuard : IDisposable
{
    private Mutex? _mutex;

    private SingleInstanceGuard(string? name)
    {
        Name = name;
        if (name is null)
        {
            IsPrimary = true;
            return;
        }

        _mutex = new Mutex(initiallyOwned: false, name);
        try
        {
            IsPrimary = _mutex.WaitOne(TimeSpan.Zero);
        }
        catch (AbandonedMutexException)
        {
            IsPrimary = true;
        }

        if (!IsPrimary)
        {
            _mutex.Dispose();
            _mutex = null;
        }
    }

    /// <summary>The mutex name, or null when single instance is off.</summary>
    public string? Name { get; }

    /// <summary>True when this host holds the mutex, or single instance is off.</summary>
    public bool IsPrimary { get; }

    public static SingleInstanceGuard Acquire(ElectronHostOptions options) =>
        new(options.SingleInstance ? MutexName(options.AppName) : null);

    /// <summary><c>Global\MindAttic.ElectronHost.&lt;app&gt;.&lt;user SID&gt;</c>, one per app and user.</summary>
    public static string MutexName(string appName)
    {
        var user = OperatingSystem.IsWindows()
            ? WindowsIdentity.GetCurrent().User?.Value ?? Environment.UserName
            : Environment.UserName;
        var app = string.Concat(appName.Select(c => char.IsLetterOrDigit(c) || c is '.' or '-' or '_' ? c : '_'));
        return $@"Global\MindAttic.ElectronHost.{app}.{user}";
    }

    public void Dispose()
    {
        var mutex = Interlocked.Exchange(ref _mutex, null);
        if (mutex is null)
        {
            return;
        }

        try
        {
            mutex.ReleaseMutex();
        }
        catch (ApplicationException)
        {
            // Not the thread that took it: the mutex frees when its last handle closes or that thread exits (abandoned).
        }

        mutex.Dispose();
    }
}

/// <summary>
/// Stops a host that is not primary before it serves anyone, and releases a primary host's mutex once it has
/// stopped (after its discovery files are removed).
/// </summary>
internal sealed class SingleInstanceService(
    SingleInstanceGuard guard,
    ElectronHostOptions options,
    IHostApplicationLifetime lifetime,
    ILogger<SingleInstanceService> logger)
    : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (guard.IsPrimary)
        {
            lifetime.ApplicationStopped.Register(guard.Dispose);
            return Task.CompletedTask;
        }

        logger.LogWarning(
            "Another {AppName} host is already running for this user (mutex {Mutex}); this host (pid {Pid}) exits and leaves its discovery file alone",
            options.AppName, guard.Name, Environment.ProcessId);
        lifetime.StopApplication();
        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
