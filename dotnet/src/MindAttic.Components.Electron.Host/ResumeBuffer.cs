using System.Text.Json.Nodes;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// The last <see cref="ElectronHostOptions.PatchWindow"/> patches of every state path, so a reconnecting client
/// can be replayed what it missed (PROTOCOL.md section 6). Used under the state store's gate.
/// </summary>
internal sealed class ResumeBuffer(ElectronHostOptions options)
{
    private readonly Dictionary<string, Queue<(long Seq, JsonArray Ops)>> _paths = new(StringComparer.Ordinal);

    public void Add(string path, long seq, JsonArray ops)
    {
        if (!_paths.TryGetValue(path, out var window))
        {
            _paths[path] = window = new Queue<(long, JsonArray)>();
        }

        window.Enqueue((seq, ops));
        while (window.Count > Math.Max(0, options.PatchWindow))
        {
            window.Dequeue();
        }
    }

    /// <summary>
    /// The patches after <paramref name="afterSeq"/> up to <paramref name="currentSeq"/>, when the window still holds
    /// every one of them; false when the client must take a snapshot instead.
    /// </summary>
    public bool TryGetSince(string path, long afterSeq, long currentSeq, out List<(long Seq, JsonArray Ops)> patches)
    {
        patches = [];
        if (afterSeq == currentSeq)
        {
            return true;
        }

        if (afterSeq > currentSeq || afterSeq < 1 || !_paths.TryGetValue(path, out var window))
        {
            return false;
        }

        patches = [.. window.Where(p => p.Seq > afterSeq)];
        return patches.Count == currentSeq - afterSeq && patches[0].Seq == afterSeq + 1;
    }
}
