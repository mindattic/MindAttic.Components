using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// Requests from this host to the Electron app's main process (PROTOCOL.md section 4.1): file pickers, dialogs,
/// windows, anything only Main can do. Main answers the methods its app registered in
/// <c>createApp({ mainRequests })</c>, on a connection of its own that no renderer shares.
/// </summary>
public interface IElectronMain
{
    /// <summary>True while Main's request connection is open.</summary>
    bool IsConnected { get; }

    /// <summary>
    /// Raised on a pool thread each time Main's request connection opens, a restarted app's included: send again
    /// whatever Main must know. A handler that throws does not stop the others.
    /// </summary>
    event EventHandler? Connected;

    /// <summary>
    /// Asks Main to run <paramref name="method"/> and returns its answer, or default when Main answered nothing.
    /// Waits up to <see cref="ElectronMainOptions.ConnectTimeout"/> for Main to connect.
    /// </summary>
    /// <param name="method">The dotted method name, e.g. <c>gallery.file.pick</c>.</param>
    /// <param name="parameters">An object that serializes to a JSON object, or null for <c>{}</c>.</param>
    /// <param name="timeout">
    /// How long to wait in all. Null takes <see cref="ElectronMainOptions.Timeouts"/> for the method, else
    /// <see cref="ElectronMainOptions.DefaultTimeout"/>. A request that waits for a person needs a long one.
    /// </param>
    /// <param name="cancellationToken">Cancels the request; Main's handler is told.</param>
    /// <exception cref="ElectronMainException">Main is not connected, disconnected, timed out or answered an error.</exception>
    Task<TResult?> RequestAsync<TResult>(
        string method,
        object? parameters = null,
        TimeSpan? timeout = null,
        CancellationToken cancellationToken = default);

    /// <summary>As <see cref="RequestAsync{TResult}"/>, for a method whose answer does not matter.</summary>
    Task RequestAsync(
        string method,
        object? parameters = null,
        TimeSpan? timeout = null,
        CancellationToken cancellationToken = default);
}

/// <summary>Why a request to Main failed.</summary>
public enum ElectronMainFailure
{
    /// <summary>Main did not connect in time: no Electron app runs, or it registered no <c>mainRequests</c>.</summary>
    NotConnected,

    /// <summary>Main's connection closed before it answered.</summary>
    Disconnected,

    /// <summary>The request's timeout passed.</summary>
    Timeout,

    /// <summary>Main answered an error (<see cref="ElectronMainException.Code"/>), or a result of the wrong shape.</summary>
    Failed,
}

/// <summary>A request to Main that got no result.</summary>
public sealed class ElectronMainException : Exception
{
    internal ElectronMainException(
        ElectronMainFailure failure,
        string method,
        string message,
        int? code = null,
        JsonNode? errorData = null,
        Exception? inner = null)
        : base(message, inner)
    {
        Failure = failure;
        Method = method;
        Code = code;
        ErrorData = errorData;
    }

    /// <summary>What went wrong.</summary>
    public ElectronMainFailure Failure { get; }

    /// <summary>The method that was asked.</summary>
    public string Method { get; }

    /// <summary>Main's error code (<see cref="JsonRpcErrorCodes"/>, e.g. MethodNotFound), when it answered one.</summary>
    public int? Code { get; }

    /// <summary>The <c>data</c> of Main's error, when it sent any.</summary>
    public JsonNode? ErrorData { get; }
}

internal sealed partial class ElectronMain(ElectronHostOptions options, ILogger<ElectronMain> logger) : IElectronMain
{
    private readonly Lock _gate = new();
    private MainRequestChannel? _channel;
    private TaskCompletionSource<MainRequestChannel> _attached = NewAttached();

    public event EventHandler? Connected;

    public bool IsConnected
    {
        get
        {
            lock (_gate)
            {
                return _channel is not null;
            }
        }
    }

    /// <summary>Main's connection said hello; the newest one takes the place of any before it.</summary>
    public void Attach(MainRequestChannel channel)
    {
        TaskCompletionSource<MainRequestChannel> attached;
        lock (_gate)
        {
            if (_channel is not null)
            {
                _attached = NewAttached();
            }

            _channel = channel;
            attached = _attached;
        }

        attached.TrySetResult(channel);

        // Off the session's thread: a handler that waits for a request's answer must not stop that answer being read.
        _ = Task.Run(RaiseConnected);
    }

    public void Detach(MainRequestChannel channel)
    {
        lock (_gate)
        {
            if (_channel == channel)
            {
                _channel = null;
                _attached = NewAttached();
            }
        }

        channel.Close();
    }

    public Task RequestAsync(string method, object? parameters, TimeSpan? timeout, CancellationToken cancellationToken) =>
        SendAsync(method, parameters, timeout, cancellationToken);

    public async Task<TResult?> RequestAsync<TResult>(string method, object? parameters, TimeSpan? timeout, CancellationToken cancellationToken)
    {
        var result = await SendAsync(method, parameters, timeout, cancellationToken);
        if (result is null)
        {
            return default;
        }

        try
        {
            return result.Deserialize<TResult>(HostJson.Options);
        }
        catch (JsonException ex)
        {
            throw new ElectronMainException(
                ElectronMainFailure.Failed, method, $"Main's answer to {method} is not a {typeof(TResult).Name}.", inner: ex);
        }
    }

    private async Task<JsonNode?> SendAsync(string method, object? parameters, TimeSpan? timeout, CancellationToken cancellationToken)
    {
        ArgumentNullException.ThrowIfNull(method);
        if (!MethodName().IsMatch(method))
        {
            throw new ArgumentException($"'{method}' is not a dotted method name.", nameof(method));
        }

        var limit = timeout ?? (options.Main.Timeouts.TryGetValue(method, out var own) ? own : options.Main.DefaultTimeout);
        if (limit <= TimeSpan.Zero)
        {
            throw new ArgumentOutOfRangeException(nameof(timeout), limit, "A request to Main needs a positive timeout.");
        }

        var body = parameters is null
            ? new JsonObject()
            : JsonSerializer.SerializeToNode(parameters, parameters.GetType(), HostJson.Options) as JsonObject
                ?? throw new ArgumentException("A request's parameters must serialize to a JSON object.", nameof(parameters));

        cancellationToken.ThrowIfCancellationRequested();
        using var expiry = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        expiry.CancelAfter(limit);
        var channel = await ConnectedChannelAsync(method, limit, cancellationToken);
        try
        {
            return await channel.RequestAsync(method, body, expiry.Token);
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            throw new ElectronMainException(
                ElectronMainFailure.Timeout, method, $"Main did not answer {method} within {limit.TotalSeconds:0.###} seconds.");
        }
    }

    private async Task<MainRequestChannel> ConnectedChannelAsync(string method, TimeSpan limit, CancellationToken cancellationToken)
    {
        Task<MainRequestChannel> attached;
        lock (_gate)
        {
            attached = _attached.Task;
        }

        var wait = limit < options.Main.ConnectTimeout ? limit : options.Main.ConnectTimeout;
        try
        {
            return await attached.WaitAsync(wait, cancellationToken);
        }
        catch (TimeoutException)
        {
            throw new ElectronMainException(
                ElectronMainFailure.NotConnected, method, $"Electron's main process is not connected, so it cannot answer {method}.");
        }
    }

    private void RaiseConnected()
    {
        foreach (var handler in (Connected?.GetInvocationList() ?? []).Cast<EventHandler>())
        {
            try
            {
                handler(this, EventArgs.Empty);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "A handler of IElectronMain.Connected failed");
            }
        }
    }

    private static TaskCompletionSource<MainRequestChannel> NewAttached() => new(TaskCreationOptions.RunContinuationsAsynchronously);

    [GeneratedRegex(@"^[A-Za-z][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+)+\z")]
    private static partial Regex MethodName();
}

/// <summary>
/// The requests in flight on one session of Main's. A response is matched only against this session's own requests,
/// so no other client can answer one.
/// </summary>
internal sealed class MainRequestChannel(HostSession session)
{
    private readonly Lock _gate = new();
    private readonly Dictionary<long, (string Method, TaskCompletionSource<JsonNode?> Answer)> _pending = [];
    private long _nextId;
    private bool _closed;

    /// <summary>Sends one request; on cancellation tells Main with <c>$/cancel</c> and drops a late answer.</summary>
    public async Task<JsonNode?> RequestAsync(string method, JsonObject parameters, CancellationToken cancellationToken)
    {
        var answer = new TaskCompletionSource<JsonNode?>(TaskCreationOptions.RunContinuationsAsynchronously);
        long id;
        lock (_gate)
        {
            if (_closed)
            {
                throw Disconnected(method);
            }

            id = ++_nextId;
            _pending.Add(id, (method, answer));
        }

        session.Send(new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id, ["method"] = method, ["params"] = parameters });
        try
        {
            return await answer.Task.WaitAsync(cancellationToken);
        }
        catch (OperationCanceledException)
        {
            if (Take(id) is not null && session.Has("cancel"))
            {
                session.Notify("$/cancel", new JsonObject { ["id"] = id });
            }

            throw;
        }
    }

    /// <summary>Settles the request a response answers; one for an unknown id (already given up) is dropped.</summary>
    public void Settle(JsonObject response)
    {
        if (response["id"] is not JsonValue idValue
            || idValue.GetValueKind() != JsonValueKind.Number
            || !idValue.TryGetValue<long>(out var id)
            || Take(id) is not { } pending)
        {
            return;
        }

        if (!response.ContainsKey("error"))
        {
            pending.Answer.TrySetResult(response["result"]?.DeepClone());
            return;
        }

        var error = response["error"] as JsonObject;
        var code = error?["code"] is JsonValue c && c.GetValueKind() == JsonValueKind.Number && c.TryGetValue<int>(out var number)
            ? number
            : JsonRpcErrorCodes.Internal;
        var message = error?["message"] is JsonValue m && m.TryGetValue<string>(out var text) ? text : $"Main failed to answer {pending.Method}.";
        pending.Answer.TrySetException(
            new ElectronMainException(ElectronMainFailure.Failed, pending.Method, message, code, error?["data"]?.DeepClone()));
    }

    /// <summary>The session ended: fails every request in flight and every later one.</summary>
    public void Close()
    {
        List<(string Method, TaskCompletionSource<JsonNode?> Answer)> pending;
        lock (_gate)
        {
            _closed = true;
            pending = [.. _pending.Values];
            _pending.Clear();
        }

        foreach (var (method, answer) in pending)
        {
            answer.TrySetException(Disconnected(method));
        }
    }

    private (string Method, TaskCompletionSource<JsonNode?> Answer)? Take(long id)
    {
        lock (_gate)
        {
            return _pending.Remove(id, out var pending) ? pending : null;
        }
    }

    private static ElectronMainException Disconnected(string method) =>
        new(ElectronMainFailure.Disconnected, method, $"Electron's main process disconnected before it answered {method}.");
}
