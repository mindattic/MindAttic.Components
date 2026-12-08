using System.Text.Json.Nodes;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// Computes the RFC 6902 operations that turn one JSON value into another: objects by key, arrays by index
/// (appends as <c>/-</c>, trailing removals from the end), anything else as <c>replace</c>.
/// </summary>
public static class JsonPatchDiff
{
    /// <summary>The operations that turn <paramref name="from"/> into <paramref name="to"/>; empty when they are equal.</summary>
    public static JsonArray Diff(JsonNode? from, JsonNode? to)
    {
        var ops = new JsonArray();
        Diff(from, to, "", ops);
        return ops;
    }

    /// <summary>A JSON Pointer reference token: <c>~</c> as <c>~0</c> and <c>/</c> as <c>~1</c>.</summary>
    public static string Escape(string token) => token.Replace("~", "~0", StringComparison.Ordinal).Replace("/", "~1", StringComparison.Ordinal);

    private static void Diff(JsonNode? from, JsonNode? to, string path, JsonArray ops)
    {
        if (JsonNode.DeepEquals(from, to))
        {
            return;
        }

        if (from is JsonObject fromObject && to is JsonObject toObject)
        {
            foreach (var (key, _) in fromObject)
            {
                if (!toObject.ContainsKey(key))
                {
                    ops.Add(Op("remove", path + "/" + Escape(key)));
                }
            }

            foreach (var (key, value) in toObject)
            {
                var child = path + "/" + Escape(key);
                if (fromObject.TryGetPropertyValue(key, out var old))
                {
                    Diff(old, value, child, ops);
                }
                else
                {
                    ops.Add(Op("add", child, value));
                }
            }

            return;
        }

        if (from is JsonArray fromArray && to is JsonArray toArray)
        {
            var common = Math.Min(fromArray.Count, toArray.Count);
            for (var i = 0; i < common; i++)
            {
                Diff(fromArray[i], toArray[i], path + "/" + i, ops);
            }

            for (var i = common; i < toArray.Count; i++)
            {
                ops.Add(Op("add", path + "/-", toArray[i]));
            }

            for (var i = fromArray.Count - 1; i >= common; i--)
            {
                ops.Add(Op("remove", path + "/" + i));
            }

            return;
        }

        ops.Add(Op("replace", path, to));
    }

    private static JsonObject Op(string op, string path) => new() { ["op"] = op, ["path"] = path };

    private static JsonObject Op(string op, string path, JsonNode? value) =>
        new() { ["op"] = op, ["path"] = path, ["value"] = value?.DeepClone() };
}
