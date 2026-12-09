namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// The JSON-RPC error codes on the wire (PROTOCOL.md section 10). The host's own copy lives in
/// MindAttic.Components.Electron.Host, which carries an ASP.NET reference this package must not, so the codes are
/// named here after the protocol document.
/// </summary>
public static class BridgeErrorCodes
{
    /// <summary>The frame is not JSON.</summary>
    public const int ParseError = -32700;

    /// <summary>Not a JSON-RPC request, a batch, or a second hello.</summary>
    public const int InvalidRequest = -32600;

    /// <summary>No handler for the method.</summary>
    public const int MethodNotFound = -32601;

    /// <summary>The params do not bind.</summary>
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

    /// <summary>The caller is not authenticated, or its hello role may not call the method.</summary>
    public const int Forbidden = 1006;

    /// <summary>The first code an app may define for its own errors.</summary>
    public const int AppErrorMin = 2000;

    /// <summary>The kind a wire code maps to; <see cref="BridgeErrorKind.Remote"/> for any code the protocol does not name.</summary>
    public static BridgeErrorKind KindOf(int code) => code switch
    {
        ParseError => BridgeErrorKind.ParseError,
        InvalidRequest => BridgeErrorKind.InvalidRequest,
        MethodNotFound => BridgeErrorKind.MethodNotFound,
        InvalidParams => BridgeErrorKind.InvalidParams,
        Internal => BridgeErrorKind.Internal,
        Cancelled => BridgeErrorKind.Cancelled,
        HostUnavailable => BridgeErrorKind.HostUnavailable,
        NotFound => BridgeErrorKind.NotFound,
        Conflict => BridgeErrorKind.Conflict,
        Refused => BridgeErrorKind.Refused,
        Busy => BridgeErrorKind.Busy,
        Forbidden => BridgeErrorKind.Forbidden,
        _ => BridgeErrorKind.Remote,
    };
}

/// <summary>
/// The WebSocket close codes (PROTOCOL.md sections 3 and 9). Named here after the protocol document for the same reason
/// as <see cref="BridgeErrorCodes"/>.
/// </summary>
public static class BridgeCloseCodes
{
    /// <summary>The client chose to close.</summary>
    public const int Normal = 1000;

    /// <summary>The host shut down; the client does not reconnect.</summary>
    public const int GoingAway = 1001;

    /// <summary>A binary frame arrived.</summary>
    public const int UnsupportedData = 1003;

    /// <summary>A frame was over the host's size cap.</summary>
    public const int TooBig = 1009;

    /// <summary>No pong arrived in time.</summary>
    public const int KeepaliveTimeout = 1011;

    /// <summary>The host is restarting; the client reconnects and resumes.</summary>
    public const int ServiceRestart = 1012;

    /// <summary>The first frame was not a well-formed <c>session.hello</c>.</summary>
    public const int BadHello = 4400;

    /// <summary>Wrong, missing, expired or spent token.</summary>
    public const int Unauthorized = 4401;

    /// <summary>No hello within the hello timeout.</summary>
    public const int HelloTimeout = 4408;

    /// <summary>The client's protocol version is outside the host's range.</summary>
    public const int ProtocolMismatch = 4426;

    /// <summary>The session's send queue overflowed past recovery.</summary>
    public const int TooFarBehind = 4429;
}

/// <summary>
/// Every way a Bridge call fails (PROTOCOL.md section 10): the wire errors by name, <see cref="Remote"/> for an app's
/// own code, and the client-side failures that never appear on the wire.
/// </summary>
public enum BridgeErrorKind
{
    /// <summary>Wire -32700.</summary>
    ParseError,

    /// <summary>Wire -32600.</summary>
    InvalidRequest,

    /// <summary>Wire -32601.</summary>
    MethodNotFound,

    /// <summary>Wire -32602.</summary>
    InvalidParams,

    /// <summary>Wire -32603.</summary>
    Internal,

    /// <summary>Wire -32800: the host stopped the handler after <c>$/cancel</c>.</summary>
    Cancelled,

    /// <summary>Wire 1001.</summary>
    HostUnavailable,

    /// <summary>Wire 1002.</summary>
    NotFound,

    /// <summary>Wire 1003.</summary>
    Conflict,

    /// <summary>Wire 1004.</summary>
    Refused,

    /// <summary>Wire 1005.</summary>
    Busy,

    /// <summary>Wire 1006.</summary>
    Forbidden,

    /// <summary>A wire code the protocol does not name, such as an app's own from 2000 up.</summary>
    Remote,

    /// <summary>The call's timeout passed.</summary>
    Timeout,

    /// <summary>A call was made while not connected.</summary>
    NotConnected,

    /// <summary>The socket closed with the call pending.</summary>
    ConnectionClosed,

    /// <summary>Close 4426, or a hello result with another version.</summary>
    ProtocolMismatch,

    /// <summary>Close 4401.</summary>
    Unauthorized,

    /// <summary>Close 4400.</summary>
    BadHello,

    /// <summary>The call needs a capability that is not effective.</summary>
    CapabilityMissing,
}
