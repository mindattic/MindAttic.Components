using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace MindAttic.Components.Bridge.Client;

/// <summary>Where a <see cref="BackendSupervisor"/> stands with its host.</summary>
public enum BackendState
{
    /// <summary>Not started yet.</summary>
    Idle,

    /// <summary>Looking for a running host or starting one.</summary>
    Starting,

    /// <summary>Connected: <c>session.hello</c> was answered.</summary>
    Running,

    /// <summary>The host went away; waiting to find or start it again.</summary>
    Restarting,

    /// <summary>The host can't be found or keeps exiting; nothing more is tried.</summary>
    Down,
}

/// <summary>
/// Finds, starts and watches one backend (PROTOCOL.md sections 2.1 to 2.3), the .NET counterpart of the Electron kit's
/// BackendSupervisor: reuses a running host when its discovery and token files are current and its hello answers, else
/// starts the first exe candidate that exists with a fresh token in <see cref="BackendOptions.TokenEnvironmentVariable"/>
/// (never an argument), waits for the discovery file naming that process and token, and connects
/// <see cref="Client"/> to it. When the host's process goes or its socket closes it finds or starts it again with
/// backoff, until more than <see cref="BackendOptions.CrashLoopMaxRestarts"/> losses in
/// <see cref="BackendOptions.CrashLoopWindow"/> put it <see cref="BackendState.Down"/>. The token is never logged and
/// never readable from here. Disposing stops the host only when <see cref="BackendOptions.StopHostOnDispose"/> says so:
/// hosts outlive the UI by design. A second backend is a second supervisor.
/// </summary>
public sealed class BackendSupervisor : IAsyncDisposable
{
    private readonly BackendOptions _options;
    private readonly ILogger _logger;
    private readonly CancellationTokenSource _stop = new();
    private readonly object _gate = new();
    private readonly List<long> _losses = [];
    private Task? _run;
    private TaskCompletionSource<string>? _dropped;

    /// <summary>A supervisor that connects <paramref name="client"/> to the backend <paramref name="options"/> name.</summary>
    public BackendSupervisor(BackendOptions options, BridgeClient client, ILogger<BackendSupervisor>? logger = null)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(client);
        _options = options;
        _logger = (ILogger?)logger ?? NullLogger.Instance;
        Client = client;
        Client.Closed += OnClosed;
    }

    /// <summary>The client connected to the host while <see cref="State"/> is <see cref="BackendState.Running"/>.</summary>
    public BridgeClient Client { get; }

    /// <summary>The state now.</summary>
    public BackendState State { get; private set; } = BackendState.Idle;

    /// <summary>The host connected to, while <see cref="State"/> is <see cref="BackendState.Running"/>.</summary>
    public HostEndpoint? Endpoint { get; private set; }

    /// <summary>Why the last attempt failed or the host was lost; never holds the token.</summary>
    public string? LastError { get; private set; }

    /// <summary>Raised on whichever thread changed <see cref="State"/>.</summary>
    public event Action<BackendState>? StateChanged;

    /// <summary>Starts finding or starting the host in the background; a second call does nothing.</summary>
    public void Start()
    {
        lock (_gate) _run ??= Task.Run(() => RunAsync(_stop.Token));
    }

    /// <inheritdoc />
    public async ValueTask DisposeAsync()
    {
        if (_stop.IsCancellationRequested) return;
        _stop.Cancel();
        Task? run;
        lock (_gate) run = _run;
        if (run is not null) await run.ConfigureAwait(false);
        Client.Closed -= OnClosed;
        if (_options.StopHostOnDispose && Endpoint is { } endpoint) await StopHostAsync(endpoint).ConfigureAwait(false);
        await Client.CloseAsync().ConfigureAwait(false);
        _stop.Dispose();
    }

    private void OnClosed(BridgeClose close) => _dropped?.TrySetResult($"{close.Code} {close.Reason}".Trim());

    private async Task RunAsync(CancellationToken stop)
    {
        SetState(BackendState.Starting);
        while (!stop.IsCancellationRequested)
        {
            string how;
            try
            {
                var endpoint = await LaunchAsync(stop).ConfigureAwait(false);
                var dropped = _dropped = new TaskCompletionSource<string>(TaskCreationOptions.RunContinuationsAsynchronously);
                if (!Client.IsConnected) dropped.TrySetResult("closed during hello");
                Endpoint = endpoint;
                LastError = null;
                SetState(BackendState.Running);

                string? closed = null;
                while (closed is null && HostDiscovery.IsProcessAlive(endpoint.Pid))
                {
                    var wait = Task.Delay(_options.WatchInterval, stop);
                    if (await Task.WhenAny(dropped.Task, wait).ConfigureAwait(false) == wait) await wait.ConfigureAwait(false);
                    else closed = await dropped.Task.ConfigureAwait(false);
                }
                how = closed is null ? "its process is gone" : $"its socket closed ({closed})";
            }
            catch (OperationCanceledException) when (stop.IsCancellationRequested)
            {
                return;
            }
            catch (FileNotFoundException e)
            {
                Fail(e.Message);
                return;
            }
            catch (Exception e)
            {
                how = e.Message;
            }

            Endpoint = null;
            await Client.CloseAsync(BridgeCloseCodes.Normal, "host lost").ConfigureAwait(false);
            LastError = how;
            var now = Environment.TickCount64;
            _losses.RemoveAll(at => now - at >= (long)_options.CrashLoopWindow.TotalMilliseconds);
            _losses.Add(now);
            if (_losses.Count > _options.CrashLoopMaxRestarts)
            {
                Fail($"The host was lost ({how}) {_losses.Count} times in {_options.CrashLoopWindow.TotalSeconds:0} s; not restarting it.");
                return;
            }

            var delay = _options.Backoff.Delay(_losses.Count, Random.Shared.NextDouble());
            _logger.LogWarning("The host was lost ({How}); trying again in {Delay} ms.", how, delay.TotalMilliseconds);
            SetState(BackendState.Restarting);
            try
            {
                await Task.Delay(delay, stop).ConfigureAwait(false);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    private async Task<HostEndpoint> LaunchAsync(CancellationToken stop)
    {
        var found = HostDiscovery.Read(_options);
        if (found.Ok)
        {
            try
            {
                await HelloAsync(found.Endpoint!, found.Token!, stop).ConfigureAwait(false);
                _logger.LogInformation("Reusing {Host} {Version} (pid {Pid}).", found.Endpoint!.Host, found.Endpoint.HostVersion, found.Endpoint.Pid);
                return found.Endpoint;
            }
            catch (Exception e) when (!stop.IsCancellationRequested)
            {
                _logger.LogInformation("Not reusing a host: hello to port {Port} failed: {Why}.", found.Endpoint!.Port, e.Message);
            }
        }
        else
        {
            _logger.LogInformation("Not reusing a host: {Why}.", found.Reason);
        }

        var exe = HostDiscovery.LocateExe(_options.ExeCandidates, AppContext.BaseDirectory);
        _logger.LogInformation("Starting {Exe}.", exe);

        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var hash = HostDiscovery.TokenHash(token);
        var start = new ProcessStartInfo(exe) { UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = Path.GetDirectoryName(exe)! };
        foreach (var argument in _options.Arguments) start.ArgumentList.Add(argument);
        start.Environment[_options.TokenEnvironmentVariable] = token;
        if (_options.Port > 0) start.Environment[_options.PortEnvironmentVariable] = _options.Port.ToString(System.Globalization.CultureInfo.InvariantCulture);
        else start.Environment.Remove(_options.PortEnvironmentVariable);
        using var child = Process.Start(start) ?? throw new InvalidOperationException("The host could not start.");

        var deadline = Environment.TickCount64 + (long)_options.DiscoveryTimeout.TotalMilliseconds;
        try
        {
            for (;;)
            {
                var written = HostDiscovery.Read(_options);
                if (written.Ok && written.Endpoint!.Pid == child.Id && HostDiscovery.HashesEqual(written.Endpoint.TokenHash, hash))
                {
                    await HelloAsync(written.Endpoint, token, stop).ConfigureAwait(false);
                    _logger.LogInformation("{Host} is listening on 127.0.0.1:{Port} (pid {Pid}).", written.Endpoint.Host, written.Endpoint.Port, written.Endpoint.Pid);
                    return written.Endpoint;
                }
                if (child.HasExited)
                    throw new InvalidOperationException($"The host exited before it was ready (code {child.ExitCode}).");
                if (Environment.TickCount64 >= deadline)
                    throw new TimeoutException("The host did not write its discovery file in time.");
                await Task.Delay(_options.DiscoveryPoll, stop).ConfigureAwait(false);
            }
        }
        catch (Exception e) when (e is not OperationCanceledException || !stop.IsCancellationRequested)
        {
            Kill(child);
            throw;
        }
    }

    /// <summary>Connects <see cref="Client"/> to the host and says hello with the token, within the hello timeout.</summary>
    private async Task HelloAsync(HostEndpoint endpoint, string token, CancellationToken stop)
    {
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(stop);
        timeout.CancelAfter(_options.HelloTimeout);
        try
        {
            var transport = await WebSocketBridgeTransport.ConnectAsync(endpoint.SocketUri, timeout.Token).ConfigureAwait(false);
            await Client.ConnectAsync(transport, token, timeout.Token).ConfigureAwait(false);
        }
        catch (OperationCanceledException) when (!stop.IsCancellationRequested)
        {
            throw new TimeoutException($"session.hello was not answered in {_options.HelloTimeout.TotalMilliseconds:0} ms");
        }
    }

    private async Task StopHostAsync(HostEndpoint endpoint)
    {
        try
        {
            await Client.CallAsync<JsonElement>("host.shutdown", new { reason = "app quit" }, _options.ShutdownGrace).ConfigureAwait(false);
        }
        catch (BridgeCallException e)
        {
            _logger.LogWarning("host.shutdown failed: {Why}", e.Message);
        }

        var deadline = Environment.TickCount64 + (long)_options.ShutdownGrace.TotalMilliseconds;
        while (HostDiscovery.IsProcessAlive(endpoint.Pid) && Environment.TickCount64 < deadline) await Task.Delay(100).ConfigureAwait(false);
        if (!HostDiscovery.IsProcessAlive(endpoint.Pid)) return;

        _logger.LogWarning("The host (pid {Pid}) did not exit within {Grace} ms; killing it.", endpoint.Pid, _options.ShutdownGrace.TotalMilliseconds);
        try
        {
            using var process = Process.GetProcessById(endpoint.Pid);
            Kill(process);
        }
        catch (ArgumentException)
        {
        }
    }

    private static void Kill(Process process)
    {
        try
        {
            if (!process.HasExited) process.Kill();
        }
        catch (InvalidOperationException)
        {
        }
    }

    private void Fail(string why)
    {
        LastError = why;
        Endpoint = null;
        _logger.LogError("{Why}", why);
        SetState(BackendState.Down);
    }

    private void SetState(BackendState state)
    {
        if (state == State) return;
        State = state;
        StateChanged?.Invoke(state);
    }
}
