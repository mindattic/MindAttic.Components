using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>The token a session proved in <c>session.hello</c>. Unlike <see cref="HostSession.Role"/>, the client cannot choose it.</summary>
public enum HostTokenKind
{
    /// <summary>No token accepted yet: the session has not said hello.</summary>
    None,

    /// <summary>The per-launch token: this app's Electron shell, or another process of the same user.</summary>
    Launch,

    /// <summary>A single-use browser token (<see cref="BrowserSessionOptions"/>).</summary>
    Browser,
}

/// <summary>Whether a session may call a method (PROTOCOL.md section 4.3), asked before every handler, the kit's own included.</summary>
internal static class HostCallAccess
{
    public const string Shutdown = "host.shutdown";

    /// <summary>
    /// False when <c>host.shutdown</c> comes from anything but a launch-token session (unless
    /// <see cref="BrowserSessionOptions.AllowShutdown"/>), or when <see cref="ElectronHostOptions.AuthorizeCall"/>
    /// answers false or throws.
    /// </summary>
    public static async ValueTask<bool> IsAllowedAsync(HostCallContext context, ElectronHostOptions options, ILogger logger)
    {
        if (context.Method == Shutdown
            && context.Session.TokenKind != HostTokenKind.Launch
            && !options.BrowserSessions.AllowShutdown)
        {
            return false;
        }

        if (options.AuthorizeCall is not { } authorize)
        {
            return true;
        }

        try
        {
            return await authorize(context);
        }
        catch (OperationCanceledException) when (context.CancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (HostMethodException ex) when (ex.Code == JsonRpcErrorCodes.Forbidden)
        {
            // RequireRole inside the hook: an ordinary refusal.
            return false;
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "AuthorizeCall failed for {Method} in session {SessionId}; the call is refused", context.Method, context.Session.Id);
            return false;
        }
    }
}
