using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.Logging;

namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// The client's copy of the host's state paths (PROTOCOL.md section 5), the .NET counterpart of electron-bridge's
/// StateMirror: a path is subscribed while something watches it and unsubscribed after its last watcher goes; each is
/// kept from its <c>state.snapshot</c> and the RFC 6902 <c>state.patch</c>es that follow it in seq order. A patch that
/// skips a seq or does not apply asks for a fresh snapshot and later patches are dropped until it comes; the last value
/// stays readable meanwhile. Watchers hear of changes on a pool thread, at most once per
/// <see cref="BridgeClientOptions.StateBatchInterval"/>. The epoch and each path's seq are kept for <c>state.resume</c>.
/// </summary>
public sealed class StateMirror
{
    private sealed class Entry
    {
        public readonly List<Action> Watchers = [];
        public JsonNode? Value;
        public long Seq;
        public bool Held;
        public bool AwaitingSnapshot = true;
        public object? Typed;
    }

    private readonly BridgeClient _client;
    private readonly BridgeClientOptions _options;
    private readonly ILogger _logger;
    private readonly object _gate = new();
    private readonly Dictionary<string, Entry> _entries = new(StringComparer.Ordinal);
    private readonly HashSet<string> _dirty = new(StringComparer.Ordinal);
    private readonly Timer _flush;
    private bool _armed;

    internal StateMirror(BridgeClient client, BridgeClientOptions options, ILogger logger)
    {
        _client = client;
        _options = options;
        _logger = logger;
        _flush = new Timer(_ => Flush(), null, Timeout.Infinite, Timeout.Infinite);
    }

    /// <summary>The epoch of the host the held values came from; null while none is held.</summary>
    public string? Epoch { get; private set; }

    /// <summary>Every path watched now.</summary>
    public IReadOnlyList<string> Paths
    {
        get { lock (_gate) return [.. _entries.Keys]; }
    }

    /// <summary>
    /// Watches <paramref name="path"/> until the result is disposed: the first watcher sends <c>state.subscribe</c>
    /// (now, or when the client connects), the last one's dispose sends <c>state.unsubscribe</c>.
    /// <paramref name="changed"/> runs on a pool thread after each batch the path changed in, and once soon after
    /// watching when a value is already held.
    /// </summary>
    public IDisposable Watch(string path, Action changed)
    {
        ArgumentException.ThrowIfNullOrEmpty(path);
        ArgumentNullException.ThrowIfNull(changed);
        bool first;
        lock (_gate)
        {
            first = !_entries.TryGetValue(path, out var entry);
            if (first) _entries[path] = entry = new Entry();
            entry!.Watchers.Add(changed);
            if (entry.Held) Dirty(path);
        }
        if (first && _client.IsConnected) Send("state.subscribe", [path]);
        return new Watching(this, path, changed);
    }

    /// <summary>The path's value read with the client's JSON options; default before its first snapshot or when nothing watches it.</summary>
    public T? Get<T>(string path)
    {
        lock (_gate)
        {
            if (!_entries.TryGetValue(path, out var entry) || !entry.Held) return default;
            if (entry.Typed is T typed) return typed;
            var value = entry.Value.Deserialize<T>(_options.Json);
            entry.Typed = value;
            return value;
        }
    }

    /// <summary>The path's seq, or null when no value is held.</summary>
    public long? Seq(string path)
    {
        lock (_gate) return _entries.TryGetValue(path, out var entry) && entry.Held ? entry.Seq : null;
    }

    /// <summary>Subscribes every watched path on a new connection.</summary>
    internal void Connected()
    {
        string[] paths;
        lock (_gate)
        {
            foreach (var entry in _entries.Values) entry.AwaitingSnapshot = true;
            paths = [.. _entries.Keys];
        }
        if (paths.Length > 0) Send("state.subscribe", paths);
    }

    /// <summary>Takes a <c>state.snapshot</c> or <c>state.patch</c>; every other notification is ignored.</summary>
    internal void Receive(string method, JsonElement parameters)
    {
        if (method is not ("state.snapshot" or "state.patch") || parameters.ValueKind != JsonValueKind.Object) return;
        if (!parameters.TryGetProperty("path", out var p) || p.GetString() is not { } path) return;
        if (!parameters.TryGetProperty("seq", out var s) || !s.TryGetInt64(out var seq)) return;

        if (method == "state.snapshot")
        {
            if (!parameters.TryGetProperty("epoch", out var e) || e.GetString() is not { } epoch) return;
            var value = parameters.TryGetProperty("value", out var v) ? JsonNode.Parse(v.GetRawText()) : null;
            Snapshot(path, epoch, seq, value);
        }
        else if (parameters.TryGetProperty("ops", out var o) && o.ValueKind == JsonValueKind.Array)
        {
            Patch(path, seq, JsonNode.Parse(o.GetRawText())!.AsArray());
        }
    }

    private void Snapshot(string path, string epoch, long seq, JsonNode? value)
    {
        lock (_gate)
        {
            if (!_entries.TryGetValue(path, out var entry)) return;
            if (Epoch != epoch)
            {
                foreach (var other in _entries.Values) other.AwaitingSnapshot = true;
                Epoch = epoch;
            }
            entry.Value = value;
            entry.Seq = seq;
            entry.Held = true;
            entry.AwaitingSnapshot = false;
            entry.Typed = null;
            Dirty(path);
        }
    }

    private void Patch(string path, long seq, JsonArray ops)
    {
        lock (_gate)
        {
            if (!_entries.TryGetValue(path, out var entry) || !entry.Held || entry.AwaitingSnapshot || seq <= entry.Seq) return;
            if (seq == entry.Seq + 1)
            {
                try
                {
                    entry.Value = JsonPatch.Apply(entry.Value, ops);
                    entry.Seq = seq;
                    entry.Typed = null;
                    Dirty(path);
                    return;
                }
                catch (InvalidOperationException e)
                {
                    _logger.LogDebug("A patch of {Path} at seq {Seq} did not apply: {Why}", path, seq, e.Message);
                }
            }
            else
            {
                _logger.LogDebug("A patch of {Path} skipped from seq {Held} to {Seq}.", path, entry.Seq, seq);
            }
            entry.AwaitingSnapshot = true;
        }
        Send("state.subscribe", [path]);
    }

    private void Send(string method, string[] paths)
    {
        _ = SendAsync();

        async Task SendAsync()
        {
            try
            {
                await _client.CallAsync<JsonElement>(method, new { paths }).ConfigureAwait(false);
            }
            catch (BridgeCallException e)
            {
                _logger.LogWarning("{Method} of {Paths} failed: {Why}", method, string.Join(", ", paths), e.Message);
            }
        }
    }

    private void Dirty(string path)
    {
        _dirty.Add(path);
        if (_armed) return;
        _armed = true;
        _flush.Change(_options.StateBatchInterval < TimeSpan.Zero ? TimeSpan.Zero : _options.StateBatchInterval, Timeout.InfiniteTimeSpan);
    }

    private void Flush()
    {
        List<Action> watchers;
        lock (_gate)
        {
            _armed = false;
            watchers = [.. _dirty.SelectMany(path => _entries.TryGetValue(path, out var entry) ? entry.Watchers : [])];
            _dirty.Clear();
        }
        foreach (var watcher in watchers)
        {
            try
            {
                watcher();
            }
            catch (Exception e)
            {
                _logger.LogWarning(e, "A state watcher threw.");
            }
        }
    }

    private void Unwatch(string path, Action changed)
    {
        lock (_gate)
        {
            if (!_entries.TryGetValue(path, out var entry) || !entry.Watchers.Remove(changed) || entry.Watchers.Count > 0) return;
            _entries.Remove(path);
            _dirty.Remove(path);
            if (_entries.Count == 0) Epoch = null;
        }
        if (_client.IsConnected) Send("state.unsubscribe", [path]);
    }

    private sealed class Watching(StateMirror mirror, string path, Action changed) : IDisposable
    {
        private int _done;

        public void Dispose()
        {
            if (Interlocked.Exchange(ref _done, 1) == 0) mirror.Unwatch(path, changed);
        }
    }
}
