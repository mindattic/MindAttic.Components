namespace MindAttic.Components.Electron.Host;

/// <summary>The WebSocket close codes the host sends (PROTOCOL.md sections 3 and 9).</summary>
public static class HostCloseCodes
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
