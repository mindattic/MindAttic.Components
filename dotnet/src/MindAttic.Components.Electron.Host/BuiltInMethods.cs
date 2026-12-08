using System.Reflection;
using System.Text.Json.Nodes;

namespace MindAttic.Components.Electron.Host;

/// <summary>The protocol's <c>host.info</c> and <c>host.shutdown</c> methods.</summary>
internal static class BuiltInMethods
{
    /// <summary>This kit's version, as the package was built.</summary>
    public static string KitVersion { get; } =
        typeof(BuiltInMethods).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion.Split('+')[0]
        ?? typeof(BuiltInMethods).Assembly.GetName().Version?.ToString(3)
        ?? "0.0.0";

    public static void Map(MethodRegistry registry, IElectronHostInfo info, HostLifetime lifetime)
    {
        registry.MapBuiltIn("host.info", (_, _) => ValueTask.FromResult<JsonNode?>(new JsonObject
        {
            ["appName"] = info.AppName,
            ["appVersion"] = info.HostVersion,
            ["host"] = info.HostName,
            ["kitVersion"] = KitVersion,
            ["protocolVersion"] = HostProtocol.Version,
            ["minProtocolVersion"] = HostProtocol.MinVersion,
            ["pid"] = info.Pid,
            ["epoch"] = info.Epoch,
        }));

        registry.MapBuiltIn("host.shutdown", (context, parameters) =>
        {
            StateMethods.RequireCapability(context, "shutdown");
            var reason = parameters["reason"] is JsonValue value && value.TryGetValue<string>(out var text) ? text : "requested";
            context.AfterResponse(() => lifetime.ShutdownFrom(context.Session, reason));
            return ValueTask.FromResult<JsonNode?>(new JsonObject());
        });
    }
}
