using System.Diagnostics;
using System.Security.Cryptography;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;

namespace MindAttic.Components.Electron.Host;

/// <summary>What a running Electron host is: its names, process, state epoch and the port it listens on.</summary>
public interface IElectronHostInfo
{
    /// <summary>The app's name (the discovery folder's name).</summary>
    string AppName { get; }

    /// <summary>The host name reported in hello, e.g. <c>Gallery.UiHost</c>.</summary>
    string HostName { get; }

    /// <summary>The host build's version.</summary>
    string HostVersion { get; }

    /// <summary>This process's id.</summary>
    int Pid { get; }

    /// <summary>When this host started, UTC.</summary>
    DateTimeOffset StartedAt { get; }

    /// <summary>The state epoch of this host start (PROTOCOL.md section 5).</summary>
    string Epoch { get; }

    /// <summary>The WebSocket path, <c>/bridge</c> by default.</summary>
    string Path { get; }

    /// <summary>
    /// False only in a host that found another host of the same app running with
    /// <see cref="ElectronHostOptions.SingleInstance"/> on; that host stops without serving.
    /// </summary>
    bool IsPrimary { get; }

    /// <summary>The loopback port Kestrel resolved. Throws until the server is listening.</summary>
    int Port { get; }

    /// <summary>The socket URL clients connect to, <c>ws://127.0.0.1:&lt;port&gt;&lt;path&gt;</c>.</summary>
    Uri Url { get; }
}

internal sealed class ElectronHostInfo(ElectronHostOptions options, IServer server, SingleInstanceGuard guard) : IElectronHostInfo
{
    private int _port;

    public string AppName => options.AppName;

    public string HostName => options.HostName;

    public string HostVersion => options.HostVersion;

    public int Pid { get; } = Environment.ProcessId;

    public DateTimeOffset StartedAt { get; } = StartTime();

    public string Epoch { get; } = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(4));

    public string Path => options.Path;

    public bool IsPrimary => guard.IsPrimary;

    public int Port
    {
        get
        {
            if (_port != 0)
            {
                return _port;
            }

            var addresses = server.Features.Get<IServerAddressesFeature>()?.Addresses ?? [];
            foreach (var address in addresses)
            {
                if (Uri.TryCreate(address, UriKind.Absolute, out var uri) && uri.Port > 0)
                {
                    return _port = uri.Port;
                }
            }

            throw new InvalidOperationException("The Electron host is not listening yet.");
        }
    }

    public Uri Url => new($"ws://127.0.0.1:{Port}{Path}");

    private static DateTimeOffset StartTime()
    {
        using var process = Process.GetCurrentProcess();
        var started = new DateTimeOffset(process.StartTime.ToUniversalTime(), TimeSpan.Zero);
        return new DateTimeOffset(started.Ticks - (started.Ticks % TimeSpan.TicksPerSecond), TimeSpan.Zero);
    }
}
