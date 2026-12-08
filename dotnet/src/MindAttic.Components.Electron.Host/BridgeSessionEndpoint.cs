using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// <c>POST /bridge/session</c> (PROTOCOL.md section 2.5): a same-origin, signed-in browser gets a single-use bridge
/// token as <c>{"token", "expiresInSeconds"}</c> with <c>Cache-Control: no-store</c>. A foreign or missing
/// <c>Origin</c> gets 403, a caller the sign-in check refuses gets 401.
/// </summary>
internal static class BridgeSessionEndpoint
{
    public static IEndpointConventionBuilder Map(IEndpointRouteBuilder endpoints, ElectronHostOptions options) =>
        endpoints.MapPost(options.BrowserSessions.Path, HandleAsync);

    private static async Task HandleAsync(HttpContext context)
    {
        var services = context.RequestServices;
        var options = services.GetRequiredService<ElectronHostOptions>();
        var logger = services.GetRequiredService<ILogger<BridgeSessionTokens>>();
        context.Response.Headers.CacheControl = "no-store";

        var origin = context.Request.Headers.Origin.ToString();
        if (!IsSameOrigin(origin, context.Request, options))
        {
            logger.LogWarning("Refused a bridge session request from origin {Origin}", origin);
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return;
        }

        if (!await IsAuthorizedAsync(context, options.BrowserSessions))
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        var issued = services.GetRequiredService<IBridgeSessionIssuer>().Issue(context.User.Identity?.Name);
        await context.Response.WriteAsJsonAsync(new JsonObject
        {
            ["token"] = issued.Token,
            ["expiresInSeconds"] = (int)issued.ExpiresIn.TotalSeconds,
        });
    }

    internal static bool IsSameOrigin(string origin, HttpRequest request, ElectronHostOptions options) =>
        !string.IsNullOrEmpty(origin)
        && (string.Equals(origin, $"{request.Scheme}://{request.Host}", StringComparison.OrdinalIgnoreCase)
            || options.AllowedOrigins.Contains(origin, StringComparer.OrdinalIgnoreCase));

    private static async Task<bool> IsAuthorizedAsync(HttpContext context, BrowserSessionOptions settings)
    {
        if (settings.AuthorizationPolicy is { } policy)
        {
            var authorization = context.RequestServices.GetService<IAuthorizationService>()
                ?? throw new InvalidOperationException("BrowserSessions.AuthorizationPolicy needs services.AddAuthorization().");
            if (!(await authorization.AuthorizeAsync(context.User, policy)).Succeeded)
            {
                return false;
            }
        }

        if (settings.Authorize is { } authorize)
        {
            return await authorize(context);
        }

        return settings.AuthorizationPolicy is not null || context.User.Identity?.IsAuthenticated == true;
    }
}
