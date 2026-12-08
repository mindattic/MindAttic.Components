using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>One call in flight: its session, method, cancellation and the services of its DI scope.</summary>
public sealed class HostCallContext
{
    private List<Action>? _afterResponse;

    internal HostCallContext(HostSession session, string method, IServiceProvider services, CancellationToken cancellationToken)
    {
        Session = session;
        Method = method;
        Services = services;
        CancellationToken = cancellationToken;
    }

    /// <summary>The session that made the call.</summary>
    public HostSession Session { get; }

    /// <summary>The JSON-RPC method name.</summary>
    public string Method { get; }

    /// <summary>The role the calling session declared in hello, or "" (<see cref="HostSession.Role"/>).</summary>
    public string Role => Session.Role;

    /// <summary>The call's DI scope.</summary>
    public IServiceProvider Services { get; }

    /// <summary>Cancelled by <c>$/cancel</c> or when the session closes.</summary>
    public CancellationToken CancellationToken { get; }

    /// <summary>
    /// Throws <see cref="HostMethodException"/> with <see cref="JsonRpcErrorCodes.Forbidden"/> unless the calling
    /// session declared one of <paramref name="roles"/> (compared ignoring case).
    /// </summary>
    public void RequireRole(params string[] roles)
    {
        if (!roles.Contains(Role, StringComparer.OrdinalIgnoreCase))
        {
            throw new HostMethodException(
                JsonRpcErrorCodes.Forbidden,
                $"{Method} is not allowed for this caller.",
                new { role = Role, allowed = roles });
        }
    }

    /// <summary>Runs <paramref name="action"/> right after the response is queued, so its notifications follow it.</summary>
    internal void AfterResponse(Action action) => (_afterResponse ??= []).Add(action);

    internal void RunAfterResponse() => _afterResponse?.ForEach(action => action());
}

/// <summary>
/// The call a scoped service runs for: a contract implementation (<c>AddContract&lt;TMethods, TImpl&gt;</c>) or any
/// service resolved from the call's scope takes this in its constructor to reach the calling session and its role.
/// </summary>
public interface IHostCallContextAccessor
{
    /// <summary>The call this scope serves; null in a scope that is not a host call's.</summary>
    HostCallContext? Context { get; }
}

internal sealed class HostCallContextAccessor : IHostCallContextAccessor
{
    public HostCallContext? Context { get; set; }
}

/// <summary>
/// Answers one session's requests (PROTOCOL.md section 4): looks the method up, binds params, runs the handler
/// with a per-call cancellation token linked to the session, at most
/// <see cref="ElectronHostOptions.MaxConcurrentCallsPerSession"/> at once, and answers with a result or a typed error.
/// </summary>
internal sealed class JsonRpcDispatcher
{
    private readonly HostSession _session;
    private readonly MethodRegistry _registry;
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger _logger;
    private readonly SemaphoreSlim _slots;
    private readonly Dictionary<string, CancellationTokenSource> _pending = new(StringComparer.Ordinal);
    private readonly Lock _gate = new();

    public JsonRpcDispatcher(HostSession session, MethodRegistry registry, IServiceScopeFactory scopes, ElectronHostOptions options, ILogger logger)
    {
        _session = session;
        _registry = registry;
        _scopes = scopes;
        _logger = logger;
        _slots = new SemaphoreSlim(Math.Max(1, options.MaxConcurrentCallsPerSession));
    }

    public void Dispatch(JsonObject message, string method)
    {
        var id = message["id"];
        var parameters = message["params"];

        if (method == "$/cancel")
        {
            if (_session.Has("cancel") && parameters is JsonObject cancel && cancel["id"] is { } target)
            {
                Cancel(target);
            }

            return;
        }

        if (id is null)
        {
            return;
        }

        if (!_registry.TryGet(method, out var handler))
        {
            Reply(JsonRpcFrames.Error(id, JsonRpcErrorCodes.MethodNotFound, $"Unknown method {method}.", new JsonObject { ["method"] = method }));
            return;
        }

        if (parameters is not null and not JsonObject)
        {
            Reply(JsonRpcFrames.Error(id, JsonRpcErrorCodes.InvalidParams, "params must be an object.", new JsonObject { ["fields"] = new JsonArray() }));
            return;
        }

        var key = id.ToJsonString();
        var cancellation = CancellationTokenSource.CreateLinkedTokenSource(_session.Closed);
        lock (_gate)
        {
            if (!_pending.TryAdd(key, cancellation))
            {
                cancellation.Dispose();
                Reply(JsonRpcFrames.Error(id, JsonRpcErrorCodes.InvalidRequest, $"The id {key} is already in flight."));
                return;
            }
        }

        var parameterObject = parameters as JsonObject ?? [];
        _ = Task.Run(() => RunAsync(id.DeepClone(), key, method, handler, parameterObject, cancellation));
    }

    private async Task RunAsync(JsonNode id, string key, string method, HostMethodHandler handler, JsonObject parameters, CancellationTokenSource cancellation)
    {
        var token = cancellation.Token;
        try
        {
            await _slots.WaitAsync(token);
            try
            {
                await using var scope = _scopes.CreateAsyncScope();
                var context = new HostCallContext(_session, method, scope.ServiceProvider, token);
                if (scope.ServiceProvider.GetService<HostCallContextAccessor>() is { } accessor)
                {
                    accessor.Context = context;
                }
                var result = await handler(context, parameters);
                Reply(JsonRpcFrames.Result(id, result));
                context.RunAfterResponse();
            }
            finally
            {
                _slots.Release();
            }
        }
        catch (ParamsBindingException ex)
        {
            var fields = new JsonArray([.. ex.Fields.Select(f => (JsonNode)f)]);
            Reply(JsonRpcFrames.Error(id, JsonRpcErrorCodes.InvalidParams, ex.Message, new JsonObject { ["fields"] = fields }));
        }
        catch (HostMethodException ex)
        {
            var data = ex.ErrorData is null ? null : JsonSerializer.SerializeToNode(ex.ErrorData, ex.ErrorData.GetType(), HostJson.Options);
            Reply(JsonRpcFrames.Error(id, ex.Code, ex.Message, data));
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested)
        {
            Reply(JsonRpcFrames.Error(id, JsonRpcErrorCodes.Cancelled, "Cancelled."));
        }
        catch (Exception ex)
        {
            var correlationId = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(6));
            _logger.LogError(ex, "Host method {Method} failed in session {SessionId} (correlation id {CorrelationId})", method, _session.Id, correlationId);
            Reply(JsonRpcFrames.Error(
                id,
                JsonRpcErrorCodes.Internal,
                $"The host hit an unexpected error (correlation id {correlationId}).",
                new JsonObject { ["correlationId"] = correlationId }));
        }
        finally
        {
            lock (_gate)
            {
                _pending.Remove(key);
            }

            cancellation.Dispose();
        }
    }

    private void Cancel(JsonNode target)
    {
        CancellationTokenSource? cancellation;
        lock (_gate)
        {
            _pending.TryGetValue(target.ToJsonString(), out cancellation);
        }

        try
        {
            cancellation?.Cancel();
        }
        catch (ObjectDisposedException)
        {
        }
    }

    private void Reply(JsonObject message) => _session.Send(message);
}
