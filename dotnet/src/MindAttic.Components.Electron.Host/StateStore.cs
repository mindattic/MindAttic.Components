using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// The host's state, by path (PROTOCOL.md section 5). Every change is diffed into RFC 6902 operations under the
/// path's next seq and reaches every subscribed session.
/// </summary>
public interface IElectronState
{
    /// <summary>Every path that holds a value.</summary>
    IReadOnlyCollection<string> Paths { get; }

    /// <summary>True when <paramref name="path"/> holds a value.</summary>
    bool Contains(string path);

    /// <summary>Sets the whole value at <paramref name="path"/>, creating the path at seq 1.</summary>
    void Set<T>(string path, T value);

    /// <summary>Replaces the value at <paramref name="path"/> with what <paramref name="change"/> returns for a copy of it.</summary>
    void Update(string path, Func<JsonNode?, JsonNode?> change);

    /// <summary>Replaces the value at <paramref name="path"/> with what <paramref name="change"/> returns for it.</summary>
    void Update<T>(string path, Func<T?, T> change);

    /// <summary>A copy of the value at <paramref name="path"/>, or null when there is none.</summary>
    JsonNode? Get(string path);

    /// <summary>The value at <paramref name="path"/> as <typeparamref name="T"/>.</summary>
    T? Get<T>(string path);

    /// <summary>The path's current seq; 0 when it does not exist.</summary>
    long Seq(string path);
}

/// <summary>One committed change: the ops that turn the value at <c>Seq - 1</c> into <see cref="Value"/>.</summary>
internal sealed record StateChange(string Path, long Seq, JsonArray Ops, JsonNode? Value);

/// <summary>The <see cref="IElectronState"/> every host registers.</summary>
public sealed partial class StateStore : IElectronState
{
    private readonly Dictionary<string, Entry> _entries = new(StringComparer.Ordinal);

    /// <summary>Held while a change commits and fans out; take it to read a snapshot in step with the patches.</summary>
    internal Lock Gate { get; } = new();

    /// <summary>Raised under <see cref="Gate"/> for every change; handlers must not block.</summary>
    internal event Action<StateChange>? Changed;

    /// <inheritdoc />
    public IReadOnlyCollection<string> Paths
    {
        get
        {
            lock (Gate)
            {
                return [.. _entries.Keys];
            }
        }
    }

    /// <summary>True when <paramref name="path"/> is a valid state path: segments of <c>[A-Za-z0-9_-]+</c> joined by dots.</summary>
    public static bool IsValidPath(string? path) => path is not null && PathPattern().IsMatch(path);

    /// <inheritdoc />
    public bool Contains(string path)
    {
        lock (Gate)
        {
            return _entries.ContainsKey(path);
        }
    }

    /// <inheritdoc />
    public void Set<T>(string path, T value) => Commit(path, _ => JsonSerializer.SerializeToNode(value, HostJson.Options));

    /// <inheritdoc />
    public void Update(string path, Func<JsonNode?, JsonNode?> change)
    {
        ArgumentNullException.ThrowIfNull(change);
        Commit(path, current => change(current?.DeepClone()));
    }

    /// <inheritdoc />
    public void Update<T>(string path, Func<T?, T> change)
    {
        ArgumentNullException.ThrowIfNull(change);
        Commit(path, current => JsonSerializer.SerializeToNode(change(Deserialize<T>(current)), HostJson.Options));
    }

    /// <inheritdoc />
    public JsonNode? Get(string path)
    {
        lock (Gate)
        {
            return _entries.TryGetValue(path, out var entry) ? entry.Value?.DeepClone() : null;
        }
    }

    /// <inheritdoc />
    public T? Get<T>(string path)
    {
        lock (Gate)
        {
            return _entries.TryGetValue(path, out var entry) ? Deserialize<T>(entry.Value) : default;
        }
    }

    /// <inheritdoc />
    public long Seq(string path)
    {
        lock (Gate)
        {
            return _entries.TryGetValue(path, out var entry) ? entry.Seq : 0;
        }
    }

    /// <summary>The value and seq of <paramref name="path"/>; call under <see cref="Gate"/> to stay in step with patches.</summary>
    internal bool TrySnapshot(string path, out long seq, out JsonNode? value)
    {
        lock (Gate)
        {
            if (_entries.TryGetValue(path, out var entry))
            {
                seq = entry.Seq;
                value = entry.Value?.DeepClone();
                return true;
            }

            seq = 0;
            value = null;
            return false;
        }
    }

    private void Commit(string path, Func<JsonNode?, JsonNode?> next)
    {
        if (!IsValidPath(path))
        {
            throw new ArgumentException($"'{path}' is not a state path (segments of [A-Za-z0-9_-]+ joined by dots).", nameof(path));
        }

        lock (Gate)
        {
            if (!_entries.TryGetValue(path, out var entry))
            {
                _entries[path] = new Entry(1, next(null));
                return;
            }

            var value = next(entry.Value);
            var ops = JsonPatchDiff.Diff(entry.Value, value);
            if (ops.Count == 0)
            {
                return;
            }

            var seq = entry.Seq + 1;
            _entries[path] = new Entry(seq, value);
            Changed?.Invoke(new StateChange(path, seq, ops, value));
        }
    }

    private static T? Deserialize<T>(JsonNode? node) => node is null ? default : node.Deserialize<T>(HostJson.Options);

    [GeneratedRegex("^[A-Za-z0-9_-]+(\\.[A-Za-z0-9_-]+)*$")]
    private static partial Regex PathPattern();

    private sealed record Entry(long Seq, JsonNode? Value);
}

/// <summary>The protocol's <c>state.subscribe</c> and <c>state.unsubscribe</c> methods.</summary>
internal static class StateMethods
{
    public static void Map(MethodRegistry registry, StateStore store, IElectronHostInfo info)
    {
        registry.MapBuiltIn("state.subscribe", (context, parameters) =>
        {
            var paths = RequireState(context, parameters, store);
            context.AfterResponse(() => SendSnapshots(context.Session, store, info, paths));
            return ValueTask.FromResult<JsonNode?>(new JsonObject { ["paths"] = ToArray(paths) });
        });

        registry.MapBuiltIn("state.unsubscribe", (context, parameters) =>
        {
            RequireCapability(context, "state");
            foreach (var path in ReadPaths(parameters))
            {
                context.Session.Unsubscribe(path);
            }

            return ValueTask.FromResult<JsonNode?>(new JsonObject());
        });
    }

    /// <summary>Sends one snapshot per path and subscribes the session, in step with the store's patches.</summary>
    internal static void SendSnapshots(HostSession session, StateStore store, IElectronHostInfo info, IEnumerable<string> paths)
    {
        lock (store.Gate)
        {
            foreach (var path in paths)
            {
                if (store.TrySnapshot(path, out var seq, out var value))
                {
                    session.Notify("state.snapshot", Snapshot(path, info.Epoch, seq, value));
                    session.Subscribe(path);
                }
            }
        }
    }

    internal static JsonObject Snapshot(string path, string epoch, long seq, JsonNode? value) => new()
    {
        ["path"] = path,
        ["epoch"] = epoch,
        ["seq"] = seq,
        ["value"] = value,
    };

    /// <summary>The params' paths after the capability and unknown-path checks (1002 names the unknown ones).</summary>
    internal static List<string> RequireState(HostCallContext context, JsonObject parameters, StateStore store)
    {
        RequireCapability(context, "state");
        var paths = ReadPaths(parameters);
        var unknown = paths.Where(path => !store.Contains(path)).ToList();
        if (unknown.Count > 0)
        {
            var noun = unknown.Count == 1 ? "There is no state path" : "There are no state paths";
            throw new HostMethodException(JsonRpcErrorCodes.NotFound, $"{noun} {string.Join(", ", unknown)}.", new { paths = unknown });
        }

        return paths;
    }

    internal static void RequireCapability(HostCallContext context, string capability)
    {
        if (!context.Session.Has(capability))
        {
            throw new HostMethodException(
                JsonRpcErrorCodes.MethodNotFound, $"Unknown method {context.Method}.", new { method = context.Method });
        }
    }

    internal static JsonArray ToArray(IEnumerable<string> values) => new([.. values.Select(v => (JsonNode)v)]);

    private static List<string> ReadPaths(JsonObject parameters)
    {
        if (parameters["paths"] is not JsonArray array
            || array.Any(item => item is not JsonValue value || !value.TryGetValue<string>(out _)))
        {
            throw new ParamsBindingException(["paths"], "paths must be an array of strings.");
        }

        return [.. array.Select(item => item!.GetValue<string>()).Distinct(StringComparer.Ordinal)];
    }
}
