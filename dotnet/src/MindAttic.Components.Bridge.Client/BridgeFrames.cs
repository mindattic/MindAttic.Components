using System.Text.Json;
using System.Text.Json.Nodes;

namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// The protocol version and capability flags this client speaks (PROTOCOL.md section 3). Named after the protocol
/// document; the host's own copy (HostProtocol) sits behind an ASP.NET reference this package must not carry.
/// </summary>
public static class BridgeProtocol
{
    /// <summary>The protocol version this client speaks.</summary>
    public const int Version = 1;

    /// <summary>Every capability flag protocol 1 defines.</summary>
    public static IReadOnlyList<string> Capabilities { get; } =
        ["cancel", "state", "state.patch", "state.resume", "events", "shutdown"];

    /// <summary>The <c>$/cancel</c> notification.</summary>
    public const string CancelMethod = "$/cancel";

    /// <summary>The hello request.</summary>
    public const string HelloMethod = "session.hello";

    /// <summary>The prefix of a named event's notification.</summary>
    public const string EventPrefix = "event.";

    /// <summary>The capability a protocol method needs, or null for an app method.</summary>
    public static string? CapabilityOf(string method) => method switch
    {
        "state.subscribe" or "state.unsubscribe" => "state",
        "state.resume" => "state.resume",
        "host.shutdown" => "shutdown",
        _ => null,
    };
}

/// <summary>The host's answer to <c>session.hello</c> (PROTOCOL.md section 3).</summary>
public sealed record BridgeHello(
    int ProtocolVersion,
    int MinProtocolVersion,
    string Host,
    string HostVersion,
    int Pid,
    string SessionId,
    string Epoch,
    IReadOnlyList<string> Capabilities);

/// <summary>Builds and reads the JSON-RPC 2.0 frames of PROTOCOL.md section 1.</summary>
internal static class BridgeFrames
{
    public static string Request(long id, string method, JsonObject parameters) =>
        new JsonObject { ["jsonrpc"] = "2.0", ["id"] = id, ["method"] = method, ["params"] = parameters }.ToJsonString();

    public static string Notification(string method, JsonObject parameters) =>
        new JsonObject { ["jsonrpc"] = "2.0", ["method"] = method, ["params"] = parameters }.ToJsonString();

    public static JsonObject Hello(string token, BridgeClientOptions options)
    {
        var hello = new JsonObject
        {
            ["token"] = token,
            ["protocolVersion"] = BridgeProtocol.Version,
            ["client"] = options.ClientName,
            ["clientVersion"] = options.ClientVersion,
            ["capabilities"] = new JsonArray([.. options.Capabilities.Select(flag => (JsonNode)flag)]),
        };
        if (options.Role is not null) hello["role"] = options.Role;
        return hello;
    }

    /// <summary>A frame the host sent: a response (Id set) or a notification (Method set).</summary>
    public readonly record struct Incoming(long? Id, string? Method, JsonElement Params, JsonElement? Result, int? ErrorCode, string? ErrorMessage, JsonElement? ErrorData);

    /// <summary>Reads one frame; null when it is not a JSON object of the protocol's shape.</summary>
    public static Incoming? Read(string text)
    {
        try
        {
            using var document = JsonDocument.Parse(text);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return null;

            if (root.TryGetProperty("method", out var method) && method.ValueKind == JsonValueKind.String)
            {
                var parameters = root.TryGetProperty("params", out var p) ? p.Clone() : default;
                long? requestId = root.TryGetProperty("id", out var i) && i.TryGetInt64(out var n) ? n : null;
                return new Incoming(requestId, method.GetString(), parameters, null, null, null, null);
            }

            if (!root.TryGetProperty("id", out var idElement) || !idElement.TryGetInt64(out var id)) return null;
            if (root.TryGetProperty("error", out var error) && error.ValueKind == JsonValueKind.Object)
            {
                var code = error.TryGetProperty("code", out var c) && c.TryGetInt32(out var n) ? n : BridgeErrorCodes.Internal;
                var message = error.TryGetProperty("message", out var m) && m.ValueKind == JsonValueKind.String ? m.GetString() : null;
                JsonElement? data = error.TryGetProperty("data", out var d) ? d.Clone() : null;
                return new Incoming(id, null, default, null, code, message ?? "The host answered with an error.", data);
            }
            JsonElement? result = root.TryGetProperty("result", out var r) ? r.Clone() : null;
            return new Incoming(id, null, default, result, null, null, null);
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
