using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// The host's WebSocket endpoint (PROTOCOL.md section 1): refuses non-WebSocket requests and foreign
/// <c>Origin</c>s, accepts the upgrade with the keepalive and runs one <see cref="HostSession"/> per socket.
/// </summary>
internal static class HostSocketEndpoint
{
    public static IEndpointConventionBuilder Map(IEndpointRouteBuilder endpoints, ElectronHostOptions options) =>
        endpoints.Map(options.Path, HandleAsync);

    private static async Task HandleAsync(HttpContext context)
    {
        var services = context.RequestServices;
        var options = services.GetRequiredService<ElectronHostOptions>();
        var logger = services.GetRequiredService<ILogger<HostSession>>();

        if (!context.WebSockets.IsWebSocketRequest)
        {
            context.Response.StatusCode = StatusCodes.Status400BadRequest;
            return;
        }

        var origin = context.Request.Headers.Origin.ToString();
        if (!IsAllowedOrigin(origin, options, context.Connection.LocalPort)
            && !(options.BrowserSessions.Enabled && BridgeSessionEndpoint.IsSameOrigin(origin, context.Request, options)))
        {
            logger.LogWarning("Refused a socket from origin {Origin}", origin);
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }

        using var socket = await context.WebSockets.AcceptWebSocketAsync(new WebSocketAcceptContext
        {
            KeepAliveInterval = options.KeepAliveInterval,
            KeepAliveTimeout = options.KeepAliveTimeout,
        });

        var session = ActivatorUtilities.CreateInstance<HostSession>(services, socket);
        session.Main = services.GetRequiredService<ElectronMain>();
        var sessions = services.GetRequiredService<HostSessions>();
        sessions.Add(session);
        try
        {
            await session.RunAsync(context.RequestAborted);
        }
        finally
        {
            sessions.Remove(session);
        }
    }

    internal static bool IsAllowedOrigin(string origin, ElectronHostOptions options, int localPort)
    {
        if (string.IsNullOrEmpty(origin))
        {
            return true;
        }

        if (string.Equals(origin, "app://" + options.AppName, StringComparison.OrdinalIgnoreCase)
            || string.Equals(origin, $"http://127.0.0.1:{localPort}", StringComparison.OrdinalIgnoreCase)
            || string.Equals(origin, $"http://localhost:{localPort}", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        return options.AllowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase);
    }
}

/// <summary>The sessions that are open right now.</summary>
public sealed class HostSessions(ILogger<HostSessions> logger)
{
    private readonly Lock _gate = new();
    private readonly List<HostSession> _sessions = [];

    /// <summary>
    /// Raised after a session opens or closes, outside the lock, on the thread that opened or closed it; a
    /// handler that throws does not stop the others or the session.
    /// </summary>
    public event EventHandler<HostSessionsChangedEventArgs>? SessionsChanged;

    /// <summary>A copy of the open sessions.</summary>
    public IReadOnlyList<HostSession> All
    {
        get
        {
            lock (_gate)
            {
                return [.. _sessions];
            }
        }
    }

    /// <summary>How many sessions are open right now.</summary>
    public int Count
    {
        get
        {
            lock (_gate)
            {
                return _sessions.Count;
            }
        }
    }

    internal void Add(HostSession session)
    {
        int count;
        lock (_gate)
        {
            _sessions.Add(session);
            count = _sessions.Count;
        }

        Raise(new HostSessionsChangedEventArgs(session, opened: true, count));
    }

    internal void Remove(HostSession session)
    {
        int count;
        lock (_gate)
        {
            if (!_sessions.Remove(session))
            {
                return;
            }

            count = _sessions.Count;
        }

        Raise(new HostSessionsChangedEventArgs(session, opened: false, count));
    }

    private void Raise(HostSessionsChangedEventArgs args)
    {
        if (SessionsChanged is not { } handlers)
        {
            return;
        }

        foreach (var handler in handlers.GetInvocationList().Cast<EventHandler<HostSessionsChangedEventArgs>>())
        {
            try
            {
                handler(this, args);
            }
            catch (Exception ex)
            {
                logger.LogError(ex, "A SessionsChanged handler failed for session {SessionId}", args.Session.Id);
            }
        }
    }
}

/// <summary>A session opened or closed; <see cref="Count"/> is how many are open after the change.</summary>
public sealed class HostSessionsChangedEventArgs(HostSession session, bool opened, int count) : EventArgs
{
    /// <summary>The session that opened or closed.</summary>
    public HostSession Session { get; } = session;

    /// <summary>True when <see cref="Session"/> opened, false when it closed.</summary>
    public bool Opened { get; } = opened;

    /// <summary>How many sessions are open after this change.</summary>
    public int Count { get; } = count;
}
