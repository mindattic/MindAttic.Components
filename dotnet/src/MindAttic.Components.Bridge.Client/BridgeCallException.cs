using System.Text.Json;

namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// A Bridge call the host answered with an error, or that failed on this side (PROTOCOL.md section 10).
/// <see cref="Exception.Message"/> is the host's plain English, or this client's.
/// </summary>
public sealed class BridgeCallException : Exception
{
    /// <summary>A failure of the given kind.</summary>
    public BridgeCallException(BridgeErrorKind kind, string message, string? method = null, int? rpcCode = null, JsonElement? data = null, Exception? inner = null)
        : base(message, inner)
    {
        Kind = kind;
        Method = method;
        RpcCode = rpcCode;
        ErrorData = data;
    }

    /// <summary>What went wrong.</summary>
    public BridgeErrorKind Kind { get; }

    /// <summary>The method the call named, when there was one.</summary>
    public string? Method { get; }

    /// <summary>The numeric wire code, when the error came from the host.</summary>
    public int? RpcCode { get; }

    /// <summary>The error's <c>data</c>, when it carried any.</summary>
    public JsonElement? ErrorData { get; }

    /// <summary>The error for a wire <c>error</c> object answering <paramref name="method"/>.</summary>
    public static BridgeCallException FromRpc(int code, string message, string? method, JsonElement? data) =>
        new(BridgeErrorCodes.KindOf(code), message, method, code, data);

    /// <summary>The error for a close that is a failure of its own (4400, 4401, 4426); null for any other close.</summary>
    public static BridgeCallException? FromClose(int? code, string? reason, string? method) => code switch
    {
        BridgeCloseCodes.Unauthorized => new(BridgeErrorKind.Unauthorized, "The host refused the token.", method),
        BridgeCloseCodes.BadHello => new(BridgeErrorKind.BadHello, $"The host refused the hello ({reason}).", method),
        BridgeCloseCodes.ProtocolMismatch => new(BridgeErrorKind.ProtocolMismatch, "The host does not speak this protocol version.", method, data: VersionReason(reason)),
        _ => null,
    };

    private static JsonElement? VersionReason(string? reason)
    {
        if (string.IsNullOrEmpty(reason)) return null;
        try
        {
            using var document = JsonDocument.Parse(reason);
            return document.RootElement.ValueKind == JsonValueKind.Object ? document.RootElement.Clone() : null;
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
