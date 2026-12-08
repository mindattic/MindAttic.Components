using System.Text.Json.Nodes;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// Fans every state change out to the sessions subscribed to its path (PROTOCOL.md section 5): a
/// <c>state.patch</c>, or a full <c>state.snapshot</c> at the new seq for a session without <c>state.patch</c>.
/// Every patch is also kept in the <see cref="ResumeBuffer"/> for <c>state.resume</c>.
/// </summary>
internal sealed class PatchPublisher
{
    private readonly HostSessions _sessions;
    private readonly IElectronHostInfo _info;
    private readonly ResumeBuffer _buffer;

    public PatchPublisher(StateStore store, HostSessions sessions, IElectronHostInfo info, ResumeBuffer buffer)
    {
        _sessions = sessions;
        _info = info;
        _buffer = buffer;
        store.Changed += OnChanged;
    }

    private void OnChanged(StateChange change)
    {
        _buffer.Add(change.Path, change.Seq, change.Ops);

        string? patch = null;
        string? snapshot = null;
        foreach (var session in _sessions.All)
        {
            if (!session.IsSubscribed(change.Path))
            {
                continue;
            }

            var frame = session.Has("state.patch")
                ? patch ??= PatchMessage(change.Path, change.Seq, change.Ops).ToJsonString()
                : snapshot ??= JsonRpcFrames.Notification(
                    "state.snapshot", StateMethods.Snapshot(change.Path, _info.Epoch, change.Seq, change.Value?.DeepClone())).ToJsonString();
            session.Push(frame, change.Path);
        }
    }

    internal static JsonObject PatchMessage(string path, long seq, JsonArray ops) =>
        JsonRpcFrames.Notification("state.patch", new JsonObject
        {
            ["path"] = path,
            ["seq"] = seq,
            ["ops"] = ops.DeepClone(),
        });
}

/// <summary>The protocol's <c>state.resume</c> method (PROTOCOL.md section 6).</summary>
internal static class ResumeMethod
{
    public static void Map(MethodRegistry registry, StateStore store, ResumeBuffer buffer, IElectronHostInfo info)
    {
        registry.MapBuiltIn("state.resume", (context, parameters) =>
        {
            StateMethods.RequireCapability(context, "state.resume");
            if (parameters["epoch"] is not JsonValue epochValue
                || !epochValue.TryGetValue<string>(out var epoch)
                || parameters["paths"] is not JsonObject pathSeqs
                || pathSeqs.Any(p => p.Value is not JsonValue v || !v.TryGetValue<long>(out _)))
            {
                throw new ParamsBindingException(["epoch", "paths"], "epoch must be a string; paths must map each path to its last seq.");
            }

            var requested = pathSeqs.ToDictionary(p => p.Key, p => p.Value!.GetValue<long>(), StringComparer.Ordinal);
            var unknown = requested.Keys.Where(path => !store.Contains(path)).ToList();
            if (unknown.Count > 0)
            {
                throw new HostMethodException(
                    JsonRpcErrorCodes.NotFound, $"There is no state path {string.Join(", ", unknown)}.", new { paths = unknown });
            }

            var replayed = new List<string>();
            var snapshots = new List<string>();
            lock (store.Gate)
            {
                foreach (var (path, seq) in requested)
                {
                    var canReplay = epoch == info.Epoch && buffer.TryGetSince(path, seq, store.Seq(path), out _);
                    (canReplay ? replayed : snapshots).Add(path);
                }
            }

            context.AfterResponse(() => Replay(context.Session, store, buffer, info, requested, replayed, snapshots));
            return ValueTask.FromResult<JsonNode?>(new JsonObject
            {
                ["replayed"] = StateMethods.ToArray(replayed),
                ["snapshots"] = StateMethods.ToArray(snapshots),
            });
        });
    }

    private static void Replay(
        HostSession session,
        StateStore store,
        ResumeBuffer buffer,
        IElectronHostInfo info,
        Dictionary<string, long> requested,
        List<string> replayed,
        List<string> snapshots)
    {
        lock (store.Gate)
        {
            var fallback = new List<string>();
            foreach (var path in replayed)
            {
                if (!buffer.TryGetSince(path, requested[path], store.Seq(path), out var patches))
                {
                    fallback.Add(path);
                    continue;
                }

                foreach (var (seq, ops) in patches)
                {
                    session.Send(PatchPublisher.PatchMessage(path, seq, ops));
                }

                session.Subscribe(path);
            }

            StateMethods.SendSnapshots(session, store, info, [.. fallback, .. snapshots]);
        }
    }
}
