using System.Buffers;
using System.Net.WebSockets;
using System.Text;

namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// The desktop transport (PROTOCOL.md section 1): one WebSocket to <c>ws://127.0.0.1:&lt;port&gt;/bridge</c>. It sends no
/// <c>Origin</c> header, and the token never goes in the URL: it is sent only in <c>session.hello</c>.
/// </summary>
public sealed class WebSocketBridgeTransport : IBridgeTransport
{
    private readonly WebSocket _socket;
    private readonly ArrayBufferWriter<byte> _frame = new();

    /// <summary>A transport over a WebSocket that is already open.</summary>
    public WebSocketBridgeTransport(WebSocket socket)
    {
        ArgumentNullException.ThrowIfNull(socket);
        _socket = socket;
    }

    /// <summary>The loopback endpoint of a host listening on <paramref name="port"/>.</summary>
    public static Uri LoopbackUri(int port) => new($"ws://127.0.0.1:{port}/bridge");

    /// <summary>Opens a WebSocket to the host on loopback <paramref name="port"/>.</summary>
    public static Task<WebSocketBridgeTransport> ConnectAsync(int port, CancellationToken cancellationToken = default) =>
        ConnectAsync(LoopbackUri(port), cancellationToken);

    /// <summary>Opens a WebSocket to <paramref name="uri"/>.</summary>
    public static async Task<WebSocketBridgeTransport> ConnectAsync(Uri uri, CancellationToken cancellationToken = default)
    {
        var socket = new ClientWebSocket();
        try
        {
            await socket.ConnectAsync(uri, cancellationToken).ConfigureAwait(false);
            return new WebSocketBridgeTransport(socket);
        }
        catch
        {
            socket.Dispose();
            throw;
        }
    }

    /// <inheritdoc />
    public Task SendAsync(string text, CancellationToken cancellationToken) =>
        _socket.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, cancellationToken);

    /// <inheritdoc />
    public async Task<BridgeTransportFrame> ReceiveAsync(CancellationToken cancellationToken)
    {
        try
        {
            for (;;)
            {
                _frame.ResetWrittenCount();
                ValueWebSocketReceiveResult read;
                do
                {
                    read = await _socket.ReceiveAsync(_frame.GetMemory(8192), cancellationToken).ConfigureAwait(false);
                    _frame.Advance(read.Count);
                }
                while (!read.EndOfMessage);

                if (read.MessageType == WebSocketMessageType.Close)
                    return BridgeTransportFrame.Closed((int?)_socket.CloseStatus, _socket.CloseStatusDescription);
                if (read.MessageType == WebSocketMessageType.Text)
                    return BridgeTransportFrame.Message(Encoding.UTF8.GetString(_frame.WrittenSpan));
            }
        }
        catch (Exception e) when (!cancellationToken.IsCancellationRequested && e is WebSocketException or IOException or ObjectDisposedException or InvalidOperationException)
        {
            return BridgeTransportFrame.Closed(null, e.Message);
        }
    }

    /// <inheritdoc />
    public async Task CloseAsync(int code, string reason, CancellationToken cancellationToken)
    {
        if (_socket.State is not (WebSocketState.Open or WebSocketState.CloseReceived)) return;
        try
        {
            await _socket.CloseOutputAsync((WebSocketCloseStatus)code, reason, cancellationToken).ConfigureAwait(false);
        }
        catch (Exception e) when (e is WebSocketException or IOException or ObjectDisposedException)
        {
        }
    }

    /// <inheritdoc />
    public ValueTask DisposeAsync()
    {
        _socket.Dispose();
        return ValueTask.CompletedTask;
    }
}
