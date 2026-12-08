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
        if (!IsAllowedOrigin(origin, options, context.Connection.LocalPort))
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
public sealed class HostSessions
{
    private readonly Lock _gate = new();
    private readonly List<HostSession> _sessions = [];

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

    internal void Add(HostSession session)
    {
        lock (_gate)
        {
            _sessions.Add(session);
        }
    }

    internal void Remove(HostSession session)
    {
        lock (_gate)
        {
            _sessions.Remove(session);
        }
    }
}
