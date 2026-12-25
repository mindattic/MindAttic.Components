using System.Collections.Concurrent;
using System.Globalization;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading.Channels;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// One client connection (PROTOCOL.md sections 1 and 3): the first frame must be <c>session.hello</c> with the
/// launch token, then JSON-RPC requests flow in and responses and notifications flow out through one writer.
/// </summary>
public sealed class HostSession
{
    private static int _nextId;

    private readonly WebSocket _socket;
    private readonly ElectronHostOptions _options;
    private readonly IElectronHostInfo _info;
    private readonly LaunchToken _token;
    private readonly BridgeSessionTokens _browserTokens;
    private readonly ILogger<HostSession> _logger;
    private readonly JsonRpcDispatcher _dispatcher;
    private readonly Channel<Outbound> _outbox = Channel.CreateUnbounded<Outbound>(new UnboundedChannelOptions { SingleReader = true });
    private readonly CancellationTokenSource _closed = new();
    private readonly ConcurrentDictionary<string, byte> _subscriptions = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, byte> _resnapshot = new(StringComparer.Ordinal);
    private readonly Lock _pushGate = new();
    private readonly StateStore _state;
    private long _pushGeneration;
    private int _pendingPushes;
    private int _closeSent;
    private MainRequestChannel? _mainRequests;
    private long _bytesReceived;
    private long _bytesSent;
    private long _messagesReceived;
    private long _messagesSent;

    /// <summary>Creates a session over an accepted socket.</summary>
    public HostSession(
        WebSocket socket,
        ElectronHostOptions options,
        IElectronHostInfo info,
        LaunchToken token,
        BridgeSessionTokens browserTokens,
        MethodRegistry registry,
        StateStore state,
        IServiceScopeFactory scopes,
        ILogger<HostSession> logger)
    {
        _socket = socket;
        _state = state;
        _options = options;
        _info = info;
        _token = token;
        _browserTokens = browserTokens;
        _logger = logger;
        _dispatcher = new JsonRpcDispatcher(this, registry, scopes, options, logger);
        Id = "s-" + Interlocked.Increment(ref _nextId).ToString("D4", CultureInfo.InvariantCulture);
    }

    /// <summary>The opaque id of this session, for logs.</summary>
    public string Id { get; }

    /// <summary>
    /// The user a browser session token was issued for (<see cref="IBridgeSessionIssuer.Issue"/>), or "" for a
    /// launch-token session or a token issued with no user.
    /// </summary>
    public string User { get; private set; } = "";

    /// <summary>
    /// Whether the session came in by the launch token or a browser token; <see cref="HostTokenKind.None"/> before hello.
    /// </summary>
    public HostTokenKind TokenKind { get; private set; }

    /// <summary>The effective capabilities: the flags both the client and the host list. Empty before hello.</summary>
    public IReadOnlySet<string> Capabilities { get; private set; } = new HashSet<string>();

    /// <summary>The client name and version from hello.</summary>
    public string Client { get; private set; } = "";

    /// <summary>
    /// The role the client declared in hello (<c>role</c>, e.g. <c>electron</c>, <c>chathost</c>, <c>test</c>), or ""
    /// when it declared none. Self-declared by a client that passed the token check, so not a basis for security: use
    /// <see cref="TokenKind"/> and <see cref="User"/> for that.
    /// </summary>
    public string Role { get; private set; } = "";

    /// <summary>
    /// The UTF-8 payload bytes of every whole text message read from this client since the socket was accepted,
    /// <c>session.hello</c> included. WebSocket framing, pings and pongs are not counted. Safe to read from any thread.
    /// </summary>
    public long BytesReceived => Interlocked.Read(ref _bytesReceived);

    /// <summary>The UTF-8 payload bytes of every message written to this client. Safe to read from any thread.</summary>
    public long BytesSent => Interlocked.Read(ref _bytesSent);

    /// <summary>How many whole text messages were read from this client. Safe to read from any thread.</summary>
    public long MessagesReceived => Interlocked.Read(ref _messagesReceived);

    /// <summary>
    /// How many messages (responses, notifications, state pushes) were written to this client; one still queued
    /// or dropped by an overflow is not counted. Safe to read from any thread.
    /// </summary>
    public long MessagesSent => Interlocked.Read(ref _messagesSent);

    /// <summary>Set by the endpoint before the session runs; told when this session is Main's own.</summary>
    internal ElectronMain? Main { get; set; }

    /// <summary>Cancelled when the session ends.</summary>
    public CancellationToken Closed => _closed.Token;

    /// <summary>True when both sides list <paramref name="capability"/>.</summary>
    public bool Has(string capability) => Capabilities.Contains(capability);

    /// <summary>True when this session receives pushes for <paramref name="path"/>.</summary>
    public bool IsSubscribed(string path) => _subscriptions.ContainsKey(path);

    internal void Subscribe(string path) => _subscriptions.TryAdd(path, 0);

    internal void Unsubscribe(string path) => _subscriptions.TryRemove(path, out _);

    /// <summary>Queues one JSON-RPC message for this client.</summary>
    public void Send(JsonNode message) => _outbox.Writer.TryWrite(new Outbound(message.ToJsonString(), null, null));

    /// <summary>
    /// Queues a state push for <paramref name="path"/> (or an event when it is null). When
    /// <see cref="ElectronHostOptions.SendQueueCapacity"/> pushes are already waiting, every pending push is
    /// dropped and each subscribed path gets a fresh snapshot instead; overflowing again before those snapshots
    /// went out closes the session with 4429.
    /// </summary>
    internal void Push(string json, string? path)
    {
        lock (_pushGate)
        {
            if (path is not null && _resnapshot.ContainsKey(path))
            {
                return;
            }

            if (_pendingPushes >= _options.SendQueueCapacity)
            {
                if (!_resnapshot.IsEmpty)
                {
                    _logger.LogWarning("Session {SessionId} is too far behind; closing it", Id);
                    Close(HostCloseCodes.TooFarBehind, "send queue full");
                    return;
                }

                _logger.LogWarning("Session {SessionId} send queue overflowed; dropping its pending pushes for fresh snapshots", Id);
                _pushGeneration++;
                _pendingPushes = 0;
                foreach (var subscribed in _subscriptions.Keys)
                {
                    _resnapshot.TryAdd(subscribed, 0);
                }

                _outbox.Writer.TryWrite(new Outbound(null, null, null, Resnapshot: true));
                return;
            }

            _pendingPushes++;
            _outbox.Writer.TryWrite(new Outbound(json, null, null, _pushGeneration));
        }
    }

    /// <summary>Sends fresh snapshots for the paths an overflow marked, unmarking each in step with the store.</summary>
    private void SendResnapshots()
    {
        lock (_state.Gate)
        {
            var paths = _resnapshot.Keys.ToList();
            foreach (var path in paths)
            {
                _resnapshot.TryRemove(path, out _);
            }

            StateMethods.SendSnapshots(this, _state, _info, paths.Where(IsSubscribed));
        }
    }

    /// <summary>False for a push an overflow has dropped; counts a live one as sent.</summary>
    private bool TakePush(Outbound item)
    {
        lock (_pushGate)
        {
            if (item.Generation != _pushGeneration)
            {
                return false;
            }

            _pendingPushes--;
            return true;
        }
    }

    /// <summary>Queues a notification <c>{method, params}</c> for this client.</summary>
    public void Notify(string method, JsonNode? parameters) => Send(JsonRpcFrames.Notification(method, parameters));

    /// <summary>Closes the socket with <paramref name="code"/> once everything queued before it has been sent.</summary>
    public void Close(int code, string reason)
    {
        if (Interlocked.Exchange(ref _closeSent, 1) == 0)
        {
            _outbox.Writer.TryWrite(new Outbound(null, code, reason));
            _outbox.Writer.TryComplete();
        }
    }

    internal async Task RunAsync(CancellationToken aborted)
    {
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(aborted, _closed.Token);
        var writer = WriteLoopAsync(linked.Token);
        try
        {
            if (await HelloAsync(linked.Token))
            {
                await ReadLoopAsync(linked.Token);
            }
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException)
        {
            _logger.LogDebug("Session {SessionId} socket ended: {Message}", Id, ex.Message);
        }
        finally
        {
            if (_mainRequests is not null)
            {
                Main!.Detach(_mainRequests);
            }

            _outbox.Writer.TryComplete();
            await Task.WhenAny(writer, Task.Delay(TimeSpan.FromSeconds(2), CancellationToken.None));
            await _closed.CancelAsync();
            if (_socket.State is not WebSocketState.Closed and not WebSocketState.Aborted)
            {
                _socket.Abort();
            }

            _logger.LogInformation("Session {SessionId} closed ({CloseStatus})", Id, _socket.CloseStatus);
        }
    }

    private async Task<bool> HelloAsync(CancellationToken cancellationToken)
    {
        var receive = ReceiveTextAsync(cancellationToken);
        var deadline = Task.Delay(_options.HelloTimeout, cancellationToken);
        if (await Task.WhenAny(receive, deadline) == deadline)
        {
            _logger.LogInformation("Session {SessionId} sent no hello in time", Id);
            Close(HostCloseCodes.HelloTimeout, "hello timeout");
            return false;
        }

        var text = await receive;
        if (text is null)
        {
            return false;
        }

        JsonObject? hello;
        try
        {
            hello = JsonNode.Parse(text) as JsonObject;
        }
        catch (JsonException)
        {
            hello = null;
        }

        if (hello is null || (string?)hello["method"] != "session.hello" || hello["id"] is not JsonValue)
        {
            Close(HostCloseCodes.BadHello, "expected session.hello");
            return false;
        }

        if (hello["params"] is not JsonObject parameters
            || !TryGetInt(parameters["protocolVersion"], out var version)
            || parameters["capabilities"] is not JsonArray capabilities)
        {
            Close(HostCloseCodes.BadHello, "malformed session.hello");
            return false;
        }

        var token = parameters["token"] is JsonValue tokenValue && tokenValue.TryGetValue<string>(out var t) ? t : null;
        var hasLaunchToken = _token.Verify(token);
        if (!hasLaunchToken && !TryRedeemBrowserToken(token))
        {
            _logger.LogWarning("Session {SessionId} refused: wrong or missing token", Id);
            Close(HostCloseCodes.Unauthorized, "unauthorized");
            return false;
        }

        TokenKind = hasLaunchToken ? HostTokenKind.Launch : HostTokenKind.Browser;
        if (version < HostProtocol.MinVersion || version > HostProtocol.Version)
        {
            _logger.LogWarning("Session {SessionId} refused: client protocol {Version}", Id, version);
            Close(
                HostCloseCodes.ProtocolMismatch,
                $"{{\"protocolVersion\":{HostProtocol.Version},\"minProtocolVersion\":{HostProtocol.MinVersion}}}");
            return false;
        }

        var offered = capabilities.Select(c => c is JsonValue v && v.TryGetValue<string>(out var s) ? s : null);
        Client = $"{(string?)parameters["client"]} {(string?)parameters["clientVersion"]}".Trim();
        Role = parameters["role"] is JsonValue roleValue && roleValue.TryGetValue<string>(out var role) ? role.Trim() : "";
        var allowed = await _dispatcher.AllowedCapabilitiesAsync(cancellationToken);
        // Main's relay strips this flag from a renderer's hello, and a browser token never earns it.
        string[] supported = hasLaunchToken && Main is not null && offered.Contains(HostProtocol.MainRequests)
            ? [.. allowed, HostProtocol.MainRequests]
            : [.. allowed];
        Capabilities = supported.Where(offered.Contains).ToHashSet(StringComparer.Ordinal);

        Send(JsonRpcFrames.Result(hello["id"], new JsonObject
        {
            ["protocolVersion"] = version,
            ["minProtocolVersion"] = HostProtocol.MinVersion,
            ["host"] = _info.HostName,
            ["hostVersion"] = _info.HostVersion,
            ["pid"] = _info.Pid,
            ["sessionId"] = Id,
            ["epoch"] = _info.Epoch,
            ["capabilities"] = new JsonArray([.. supported.Select(c => (JsonNode)c)]),
        }));
        _logger.LogInformation("Session {SessionId} opened by {Client} (role {Role}), protocol {Version}", Id, Client, Role, version);
        if (Has(HostProtocol.MainRequests))
        {
            _mainRequests = new MainRequestChannel(this);
            Main!.Attach(_mainRequests);
        }

        return true;
    }

    private bool TryRedeemBrowserToken(string? token)
    {
        if (!_browserTokens.TryRedeem(token, out var user))
        {
            return false;
        }

        User = user;
        return true;
    }

    private async Task ReadLoopAsync(CancellationToken cancellationToken)
    {
        while (!cancellationToken.IsCancellationRequested)
        {
            var text = await ReceiveTextAsync(cancellationToken);
            if (text is null)
            {
                return;
            }

            OnFrame(text);
        }
    }

    private void OnFrame(string text)
    {
        JsonNode? node;
        try
        {
            node = JsonNode.Parse(text);
        }
        catch (JsonException)
        {
            Send(JsonRpcFrames.Error(null, JsonRpcErrorCodes.ParseError, "Parse error."));
            return;
        }

        if (node is JsonArray)
        {
            Send(JsonRpcFrames.Error(null, JsonRpcErrorCodes.InvalidRequest, "Batches are not supported."));
            return;
        }

        if (_mainRequests is not null
            && node is JsonObject response
            && !response.ContainsKey("method")
            && (response.ContainsKey("result") || response.ContainsKey("error")))
        {
            _mainRequests.Settle(response);
            return;
        }

        if (node is not JsonObject message
            || (string?)message["jsonrpc"] != "2.0"
            || message["method"] is not JsonValue methodValue
            || !methodValue.TryGetValue<string>(out var method))
        {
            Send(JsonRpcFrames.Error((node as JsonObject)?["id"], JsonRpcErrorCodes.InvalidRequest, "Invalid request."));
            return;
        }

        var id = message["id"];
        if (method == "session.hello")
        {
            Send(JsonRpcFrames.Error(id, JsonRpcErrorCodes.InvalidRequest, "The session already said hello."));
            return;
        }

        _dispatcher.Dispatch(message, method);
    }

    /// <summary>One whole text message, or null when the socket closed (a close or an error frame was sent).</summary>
    private async Task<string?> ReceiveTextAsync(CancellationToken cancellationToken)
    {
        var buffer = new byte[16 * 1024];
        using var message = new MemoryStream();
        while (true)
        {
            var result = await _socket.ReceiveAsync(buffer, cancellationToken);
            if (result.MessageType == WebSocketMessageType.Close)
            {
                Close(HostCloseCodes.Normal, "");
                return null;
            }

            if (result.MessageType == WebSocketMessageType.Binary)
            {
                Close(HostCloseCodes.UnsupportedData, "binary frames are not supported");
                return null;
            }

            if (message.Length + result.Count > _options.MaxFrameBytes)
            {
                Close(HostCloseCodes.TooBig, "frame too big");
                return null;
            }

            message.Write(buffer, 0, result.Count);
            if (result.EndOfMessage)
            {
                Interlocked.Add(ref _bytesReceived, message.Length);
                Interlocked.Increment(ref _messagesReceived);
                return Encoding.UTF8.GetString(message.GetBuffer(), 0, (int)message.Length);
            }
        }
    }

    private async Task WriteLoopAsync(CancellationToken cancellationToken)
    {
        try
        {
            await foreach (var item in _outbox.Reader.ReadAllAsync(cancellationToken))
            {
                if (item.Resnapshot)
                {
                    SendResnapshots();
                }
                else if (item.Generation >= 0 && !TakePush(item))
                {
                    continue;
                }

                if (item.Json is not null)
                {
                    var payload = Encoding.UTF8.GetBytes(item.Json);
                    await _socket.SendAsync(payload, WebSocketMessageType.Text, true, cancellationToken);
                    Interlocked.Add(ref _bytesSent, payload.Length);
                    Interlocked.Increment(ref _messagesSent);
                }
                else if (item.CloseCode is { } code && _socket.State is WebSocketState.Open or WebSocketState.CloseReceived)
                {
                    await _socket.CloseOutputAsync((WebSocketCloseStatus)code, item.CloseReason, cancellationToken);
                    return;
                }
            }
        }
        catch (Exception ex) when (ex is WebSocketException or OperationCanceledException)
        {
            _logger.LogDebug("Session {SessionId} writer stopped: {Message}", Id, ex.Message);
        }
    }

    private static bool TryGetInt(JsonNode? node, out int value)
    {
        value = 0;
        return node is JsonValue v && v.GetValueKind() == JsonValueKind.Number && v.TryGetValue(out value);
    }

    /// <summary>A frame, a close, or the marker to resnapshot after an overflow; pushes carry their generation.</summary>
    private sealed record Outbound(string? Json, int? CloseCode, string? CloseReason, long Generation = -1, bool Resnapshot = false);
}

/// <summary>JSON-RPC 2.0 error codes on the wire (PROTOCOL.md section 10).</summary>
public static class JsonRpcErrorCodes
{
    /// <summary>The frame is not JSON.</summary>
    public const int ParseError = -32700;

    /// <summary>Not a JSON-RPC request, a batch, or a second hello.</summary>
    public const int InvalidRequest = -32600;

    /// <summary>No handler for the method.</summary>
    public const int MethodNotFound = -32601;

    /// <summary>Params do not bind.</summary>
    public const int InvalidParams = -32602;

    /// <summary>The handler threw something unexpected.</summary>
    public const int Internal = -32603;

    /// <summary><c>$/cancel</c> stopped the handler.</summary>
    public const int Cancelled = -32800;

    /// <summary>A service behind the method is down.</summary>
    public const int HostUnavailable = 1001;

    /// <summary>An id or state path does not exist.</summary>
    public const int NotFound = 1002;

    /// <summary>The target changed since the client's seq.</summary>
    public const int Conflict = 1003;

    /// <summary>A rule refused it; the message is shown as is.</summary>
    public const int Refused = 1004;

    /// <summary>The target is mid-operation.</summary>
    public const int Busy = 1005;

    /// <summary>The caller is not authenticated, or its role may not call the method, or the app refused the call.</summary>
    public const int Forbidden = 1006;
}

internal static class JsonRpcFrames
{
    public static JsonObject Result(JsonNode? id, JsonNode? result) => new()
    {
        ["jsonrpc"] = "2.0",
        ["id"] = id?.DeepClone(),
        ["result"] = result ?? new JsonObject(),
    };

    public static JsonObject Error(JsonNode? id, int code, string message, JsonNode? data = null)
    {
        var error = new JsonObject { ["code"] = code, ["message"] = message };
        if (data is not null)
        {
            error["data"] = data;
        }

        return new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id?.DeepClone(), ["error"] = error };
    }

    public static JsonObject Notification(string method, JsonNode? parameters) => new()
    {
        ["jsonrpc"] = "2.0",
        ["method"] = method,
        ["params"] = parameters ?? new JsonObject(),
    };
}
