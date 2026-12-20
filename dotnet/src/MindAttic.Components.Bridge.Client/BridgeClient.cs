using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace MindAttic.Components.Bridge.Client;

/// <summary>How a connection ended: the close code when the peer sent one, and the reason or why it dropped.</summary>
public readonly record struct BridgeClose(int? Code, string? Reason);

/// <summary>
/// The JSON-RPC client of docs/electron/PROTOCOL.md, the .NET counterpart of @mindattic/electron-bridge's BridgeClient:
/// <c>session.hello</c> with the protocol version, client name, role and token, calls with a timeout and
/// cancellation, typed errors by protocol code, and named events. Method names, params and results are the caller's.
/// The token is handed to <see cref="ConnectAsync(IBridgeTransport, string, CancellationToken)"/>, sent only in the
/// hello and never kept or logged; no frame is logged, only method names and the host's error messages.
/// </summary>
public sealed class BridgeClient : IAsyncDisposable
{
    private static readonly JsonSerializerOptions ProtocolJson = new(JsonSerializerDefaults.Web);

    private readonly BridgeClientOptions _options;
    private readonly ILogger _logger;
    private readonly Dictionary<string, List<Action<JsonElement>>> _handlers = new(StringComparer.Ordinal);
    private readonly object _gate = new();
    private Connection? _connection;
    private BridgeHello? _hello;
    private IReadOnlySet<string> _capabilities = new HashSet<string>();

    /// <summary>A client that introduces itself as <paramref name="options"/> say.</summary>
    public BridgeClient(BridgeClientOptions? options = null, ILogger<BridgeClient>? logger = null)
    {
        _options = options ?? new BridgeClientOptions();
        _logger = (ILogger?)logger ?? NullLogger.Instance;
        State = new StateMirror(this, _options, _logger);
    }

    /// <summary>The host's state paths this client watches (PROTOCOL.md section 5).</summary>
    public StateMirror State { get; }

    /// <summary>The host's hello answer for the open connection; null when not connected.</summary>
    public BridgeHello? Hello => _hello;

    /// <summary>The effective capabilities: the flags both sides listed in the hello.</summary>
    public IReadOnlySet<string> Capabilities => _capabilities;

    /// <summary>True once the hello is answered, until the connection closes.</summary>
    public bool IsConnected => _hello is not null;

    /// <summary>Raised once per connection when it closes, after every pending call has failed.</summary>
    public event Action<BridgeClose>? Closed;

    /// <summary>Raised for every notification the host sends (state, events, <c>host.shuttingDown</c>), with its method and params.</summary>
    public event Action<string, JsonElement>? NotificationReceived;

    /// <summary>Opens a WebSocket to the host on loopback <paramref name="port"/> and says hello with <paramref name="token"/>.</summary>
    public async Task<BridgeHello> ConnectAsync(int port, string token, CancellationToken cancellationToken = default)
    {
        var transport = await WebSocketBridgeTransport.ConnectAsync(port, cancellationToken).ConfigureAwait(false);
        return await ConnectAsync(transport, token, cancellationToken).ConfigureAwait(false);
    }

    /// <summary>
    /// Says hello on <paramref name="transport"/>, which the client then owns. Fails with <see cref="BridgeCallException"/>:
    /// <see cref="BridgeErrorKind.Unauthorized"/>, <see cref="BridgeErrorKind.BadHello"/> or
    /// <see cref="BridgeErrorKind.ProtocolMismatch"/> when the host refuses it, <see cref="BridgeErrorKind.Timeout"/>
    /// when it is not answered in <see cref="BridgeClientOptions.HelloTimeout"/>.
    /// </summary>
    public async Task<BridgeHello> ConnectAsync(IBridgeTransport transport, string token, CancellationToken cancellationToken = default)
    {
        ArgumentNullException.ThrowIfNull(transport);
        ArgumentNullException.ThrowIfNull(token);
        var connection = new Connection(transport);
        if (Interlocked.CompareExchange(ref _connection, connection, null) is not null)
        {
            await transport.DisposeAsync().ConfigureAwait(false);
            throw new InvalidOperationException("The client is already connected; close it first.");
        }
        _ = Task.Run(() => ReadAsync(connection));

        try
        {
            var answer = await RequestAsync(connection, BridgeProtocol.HelloMethod, BridgeFrames.Hello(token, _options), _options.HelloTimeout, cancellationToken).ConfigureAwait(false);
            var hello = answer?.Deserialize<BridgeHello>(ProtocolJson)
                ?? throw new BridgeCallException(BridgeErrorKind.BadHello, "The host's hello answer was empty.", BridgeProtocol.HelloMethod);
            if (hello.ProtocolVersion != BridgeProtocol.Version)
                throw new BridgeCallException(BridgeErrorKind.ProtocolMismatch,
                    $"The host answered protocol {hello.ProtocolVersion}; this client speaks {BridgeProtocol.Version}.", BridgeProtocol.HelloMethod);

            var hostFlags = new HashSet<string>(hello.Capabilities ?? [], StringComparer.Ordinal);
            _capabilities = new HashSet<string>(_options.Capabilities.Where(flag => BridgeProtocol.Capabilities.Contains(flag) && hostFlags.Contains(flag)), StringComparer.Ordinal);
            _hello = hello;
            _logger.LogInformation("Connected to {Host} {HostVersion} (pid {Pid}, session {SessionId}).", hello.Host, hello.HostVersion, hello.Pid, hello.SessionId);
            State.Connected();
            return hello;
        }
        catch (Exception e) when (e is BridgeCallException or OperationCanceledException or JsonException)
        {
            _logger.LogWarning("The hello failed: {Why}", e.Message);
            await CloseConnectionAsync(connection, BridgeCloseCodes.Normal, "hello failed").ConfigureAwait(false);
            throw;
        }
    }

    /// <summary>
    /// Calls <paramref name="method"/> with <paramref name="parameters"/> (an object, or null for <c>{}</c>) and reads
    /// the result as <typeparamref name="TResult"/>. Fails with <see cref="BridgeCallException"/>: the host's error by
    /// its code, <see cref="BridgeErrorKind.Timeout"/> after <paramref name="timeout"/> (the options' call timeout when
    /// null), <see cref="BridgeErrorKind.NotConnected"/> or <see cref="BridgeErrorKind.ConnectionClosed"/>. When
    /// <paramref name="cancellationToken"/> fires it sends <c>$/cancel</c> (if effective) and throws
    /// <see cref="OperationCanceledException"/>.
    /// </summary>
    public async Task<TResult?> CallAsync<TResult>(string method, object? parameters = null, TimeSpan? timeout = null, CancellationToken cancellationToken = default)
    {
        ArgumentException.ThrowIfNullOrEmpty(method);
        var connection = _connection;
        if (connection is null || _hello is null)
            throw new BridgeCallException(BridgeErrorKind.NotConnected, $"{method} was called while the client is not connected.", method);
        if (BridgeProtocol.CapabilityOf(method) is { } needed && !_capabilities.Contains(needed))
            throw new BridgeCallException(BridgeErrorKind.CapabilityMissing, $"{method} needs the {needed} capability.", method);

        var node = parameters is null ? new JsonObject() : JsonSerializer.SerializeToNode(parameters, parameters.GetType(), _options.Json);
        if (node is not JsonObject body) throw new ArgumentException("A call's params are always an object.", nameof(parameters));

        var result = await RequestAsync(connection, method, body, timeout ?? _options.CallTimeout, cancellationToken).ConfigureAwait(false);
        return result is { } element ? element.Deserialize<TResult>(_options.Json) : default;
    }

    /// <summary>Hears the named event (no <c>event.</c> prefix) until the result is disposed.</summary>
    public IDisposable On(string name, Action<JsonElement> handler)
    {
        ArgumentException.ThrowIfNullOrEmpty(name);
        ArgumentNullException.ThrowIfNull(handler);
        lock (_gate)
        {
            if (!_handlers.TryGetValue(name, out var handlers)) _handlers[name] = handlers = [];
            handlers.Add(handler);
        }
        return new Hearing(this, name, handler);
    }

    /// <summary>Hears the named event as <typeparamref name="T"/>, read with the options' JSON.</summary>
    public IDisposable On<T>(string name, Action<T> handler)
    {
        ArgumentNullException.ThrowIfNull(handler);
        return On(name, payload => { if (payload.Deserialize<T>(_options.Json) is { } value) handler(value); });
    }

    /// <summary>Closes the connection; pending calls fail with <see cref="BridgeErrorKind.ConnectionClosed"/>.</summary>
    public Task CloseAsync(int code = BridgeCloseCodes.Normal, string reason = "client closed") =>
        _connection is { } connection ? CloseConnectionAsync(connection, code, reason) : Task.CompletedTask;

    /// <inheritdoc />
    public async ValueTask DisposeAsync() => await CloseAsync().ConfigureAwait(false);

    private async Task<JsonElement?> RequestAsync(Connection connection, string method, JsonObject parameters, TimeSpan timeout, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var id = Interlocked.Increment(ref connection.LastId);
        var answer = new TaskCompletionSource<JsonElement?>(TaskCreationOptions.RunContinuationsAsynchronously);
        connection.Pending[id] = (method, answer);
        try
        {
            await SendAsync(connection, BridgeFrames.Request(id, method, parameters), method).ConfigureAwait(false);
            return await answer.Task.WaitAsync(timeout, cancellationToken).ConfigureAwait(false);
        }
        catch (TimeoutException)
        {
            Cancel(connection, id);
            throw new BridgeCallException(BridgeErrorKind.Timeout, $"{method} was not answered in {timeout.TotalMilliseconds:0} ms.", method);
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            Cancel(connection, id);
            throw;
        }
        finally
        {
            connection.Pending.TryRemove(id, out _);
        }
    }

    private void Cancel(Connection connection, long id)
    {
        if (!_capabilities.Contains("cancel") || !ReferenceEquals(connection, _connection)) return;
        var frame = BridgeFrames.Notification(BridgeProtocol.CancelMethod, new JsonObject { ["id"] = id });
        _ = SendAsync(connection, frame, BridgeProtocol.CancelMethod).ContinueWith(
            done => _logger.LogDebug("$/cancel was not sent: {Why}", done.Exception!.GetBaseException().Message),
            CancellationToken.None, TaskContinuationOptions.OnlyOnFaulted, TaskScheduler.Default);
    }

    private static async Task SendAsync(Connection connection, string frame, string method)
    {
        try
        {
            await connection.Send.WaitAsync(connection.Stop.Token).ConfigureAwait(false);
        }
        catch (OperationCanceledException)
        {
            throw new BridgeCallException(BridgeErrorKind.ConnectionClosed, $"The connection closed before {method} was sent.", method);
        }
        try
        {
            await connection.Transport.SendAsync(frame, connection.Stop.Token).ConfigureAwait(false);
        }
        catch (Exception e) when (e is not BridgeCallException)
        {
            throw new BridgeCallException(BridgeErrorKind.ConnectionClosed, $"The connection closed before {method} was sent.", method, inner: e);
        }
        finally
        {
            connection.Send.Release();
        }
    }

    private async Task ReadAsync(Connection connection)
    {
        BridgeTransportFrame frame;
        try
        {
            for (;;)
            {
                frame = await connection.Transport.ReceiveAsync(connection.Stop.Token).ConfigureAwait(false);
                if (frame.IsClose) break;
                Dispatch(connection, frame.Text!);
            }
        }
        catch (OperationCanceledException)
        {
            return;
        }
        await DetachAsync(connection, new BridgeClose(frame.CloseCode, frame.CloseReason)).ConfigureAwait(false);
    }

    private void Dispatch(Connection connection, string text)
    {
        if (BridgeFrames.Read(text) is not { } message)
        {
            _logger.LogWarning("A frame from the host was not of the protocol's shape; dropped.");
            return;
        }

        if (message.Method is { } method)
        {
            if (message.Id is not null) return;
            Notified(method, message.Params);
            return;
        }

        if (message.Id is not { } id || !connection.Pending.TryRemove(id, out var call)) return;
        if (message.ErrorCode is { } code)
        {
            _logger.LogDebug("{Method} failed with {Code}: {Message}", call.Method, code, message.ErrorMessage);
            call.Answer.TrySetException(BridgeCallException.FromRpc(code, message.ErrorMessage!, call.Method, message.ErrorData));
        }
        else
        {
            call.Answer.TrySetResult(message.Result);
        }
    }

    private void Notified(string method, JsonElement parameters)
    {
        State.Receive(method, parameters);
        Raise(() => NotificationReceived?.Invoke(method, parameters), method);
        if (!method.StartsWith(BridgeProtocol.EventPrefix, StringComparison.Ordinal)) return;

        Action<JsonElement>[] handlers;
        lock (_gate) handlers = _handlers.TryGetValue(method[BridgeProtocol.EventPrefix.Length..], out var found) ? [.. found] : [];
        foreach (var handler in handlers) Raise(() => handler(parameters), method);
    }

    private void Raise(Action action, string method)
    {
        try
        {
            action();
        }
        catch (Exception e)
        {
            _logger.LogWarning(e, "A handler of {Method} threw.", method);
        }
    }

    private async Task CloseConnectionAsync(Connection connection, int code, string reason)
    {
        try
        {
            await connection.Transport.CloseAsync(code, reason, CancellationToken.None).ConfigureAwait(false);
        }
        catch (Exception e)
        {
            _logger.LogDebug("Closing the transport failed: {Why}", e.Message);
        }
        await DetachAsync(connection, new BridgeClose(code, reason)).ConfigureAwait(false);
    }

    private async Task DetachAsync(Connection connection, BridgeClose close)
    {
        if (Interlocked.CompareExchange(ref _connection, null, connection) != connection) return;
        _hello = null;
        _capabilities = new HashSet<string>();
        connection.Stop.Cancel();

        foreach (var (id, call) in connection.Pending)
        {
            if (connection.Pending.TryRemove(id, out _))
                call.Answer.TrySetException(BridgeCallException.FromClose(close.Code, close.Reason, call.Method)
                    ?? new BridgeCallException(BridgeErrorKind.ConnectionClosed, $"The connection closed before {call.Method} was answered.", call.Method));
        }

        await connection.Transport.DisposeAsync().ConfigureAwait(false);
        _logger.LogInformation("The connection closed ({Code} {Reason}).", close.Code, close.Reason);
        Raise(() => Closed?.Invoke(close), "close");
    }

    private void Unhear(string name, Action<JsonElement> handler)
    {
        lock (_gate)
        {
            if (_handlers.TryGetValue(name, out var handlers) && handlers.Remove(handler) && handlers.Count == 0) _handlers.Remove(name);
        }
    }

    private sealed class Connection(IBridgeTransport transport)
    {
        public IBridgeTransport Transport { get; } = transport;
        public ConcurrentDictionary<long, (string Method, TaskCompletionSource<JsonElement?> Answer)> Pending { get; } = new();
        public SemaphoreSlim Send { get; } = new(1, 1);
        public CancellationTokenSource Stop { get; } = new();
        public long LastId;
    }

    private sealed class Hearing(BridgeClient client, string name, Action<JsonElement> handler) : IDisposable
    {
        public void Dispose() => client.Unhear(name, handler);
    }
}
