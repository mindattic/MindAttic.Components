namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// One open connection that carries the protocol's text frames (PROTOCOL.md section 1). A transport is used once;
/// reconnecting opens a new one.
/// </summary>
public interface IBridgeTransport : IAsyncDisposable
{
    /// <summary>Sends one text frame. Calls are not concurrent: the client sends one frame at a time.</summary>
    Task SendAsync(string text, CancellationToken cancellationToken);

    /// <summary>
    /// The next text frame, or the close once the connection has ended. Throws only when
    /// <paramref name="cancellationToken"/> fires; a dropped connection is a close with no code.
    /// </summary>
    Task<BridgeTransportFrame> ReceiveAsync(CancellationToken cancellationToken);

    /// <summary>Closes the connection with a close code and reason.</summary>
    Task CloseAsync(int code, string reason, CancellationToken cancellationToken);
}

/// <summary>What <see cref="IBridgeTransport.ReceiveAsync"/> read: a text frame, or the close.</summary>
/// <param name="Text">The frame's text; null for the close.</param>
/// <param name="CloseCode">The close code, when the peer sent one.</param>
/// <param name="CloseReason">The close reason, or why the connection dropped.</param>
public readonly record struct BridgeTransportFrame(string? Text, int? CloseCode = null, string? CloseReason = null)
{
    /// <summary>True when the connection has ended.</summary>
    public bool IsClose => Text is null;

    /// <summary>A text frame.</summary>
    public static BridgeTransportFrame Message(string text) => new(text);

    /// <summary>The connection's end.</summary>
    public static BridgeTransportFrame Closed(int? code, string? reason) => new(null, code, reason);
}
