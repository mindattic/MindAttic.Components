using System.Text.Json;

namespace MindAttic.Components.WebView2.Host;

/// <summary>
/// One app stream the page opened (stream_open): frames flow to the page, which acks them, and a send waits while
/// <see cref="WebShellOptions.StreamWindow"/> frames are unacknowledged, so the host never runs ahead of the page.
/// Safe to use from any thread.
/// </summary>
public sealed class WebShellStream
{
    private readonly WebShellHost _host;
    private readonly long _id;
    private readonly SemaphoreSlim _credit;
    private readonly CancellationTokenSource _over = new();
    private readonly Lock _gate = new();
    private long _sent;
    private long _acked;

    internal WebShellStream(WebShellHost host, long id, string name, JsonElement? args, int window)
    {
        _host = host;
        _id = id;
        Name = name;
        Args = args;
        _credit = new SemaphoreSlim(Math.Max(1, window), int.MaxValue);
    }

    /// <summary>The name the page opened the stream by.</summary>
    public string Name { get; }

    /// <summary>The args the page opened it with, if any.</summary>
    public JsonElement? Args { get; }

    /// <summary>Cancelled once the stream is over: ended here, cancelled by the page, its document gone or the host disposed.</summary>
    public CancellationToken Over => _over.Token;

    /// <summary>Sends one frame to the page, first waiting while the window of unacknowledged frames is full.</summary>
    public async Task SendAsync(object? data, CancellationToken cancellationToken = default)
    {
        using var linked = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken, _over.Token);
        await _credit.WaitAsync(linked.Token).ConfigureAwait(false);
        lock (_gate)
        {
            if (_over.IsCancellationRequested) return;
            _host.Send(new { mindattic = WebShellProtocol.Version, type = WebShellProtocol.Stream, stream = _id, seq = ++_sent, data });
        }
    }

    /// <summary>Sends the last frame (with <paramref name="data"/> when given); nothing follows it.</summary>
    public void End(object? data = null) => Finish(data, null);

    /// <summary>Ends the stream as failed, with a refusal the page reports.</summary>
    public void Fail(string refusal) => Finish(null, refusal);

    private void Finish(object? data, string? refusal)
    {
        lock (_gate)
        {
            if (_over.IsCancellationRequested) return;
            _host.Send(new { mindattic = WebShellProtocol.Version, type = WebShellProtocol.Stream, stream = _id, seq = ++_sent, data, end = true, refusal });
            _over.Cancel();
        }
        _host.Forget(this, _id);
    }

    internal void Acked(long seq)
    {
        int release;
        lock (_gate)
        {
            if (seq <= _acked) return;
            release = (int)(Math.Min(seq, _sent) - _acked);
            _acked += release;
        }
        if (release > 0) _credit.Release(release);
    }

    /// <summary>Stops the stream without telling the page (it cancelled, or its document is gone).</summary>
    internal void Drop()
    {
        lock (_gate)
        {
            if (_over.IsCancellationRequested) return;
            _over.Cancel();
        }
        _host.Forget(this, _id);
    }
}
