using System.Globalization;
using System.Text.Json.Nodes;

namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// Applies RFC 6902 operations (PROTOCOL.md section 5: <c>add</c>, <c>remove</c>, <c>replace</c>, <c>move</c>,
/// <c>copy</c>, <c>test</c>), the .NET counterpart of electron-bridge's jsonPatch.ts. The one applier of the kit's
/// .NET code: <see cref="StateMirror"/> keeps slices with it and Electron.Host.Testing compares patches with it.
/// </summary>
public static class JsonPatch
{
    /// <summary>Returns a copy of <paramref name="document"/> with <paramref name="ops"/> applied; the input is not changed.</summary>
    /// <exception cref="InvalidOperationException">A <c>test</c> failed, an op is unknown or malformed, or a target is missing.</exception>
    public static JsonNode? Apply(JsonNode? document, JsonArray ops)
    {
        ArgumentNullException.ThrowIfNull(ops);
        var root = document?.DeepClone();
        foreach (var item in ops)
        {
            var op = item as JsonObject ?? throw new InvalidOperationException("A patch operation is not an object.");
            var path = Text(op, "path");
            switch (Text(op, "op"))
            {
                case "add":
                    root = Add(root, path, op["value"]?.DeepClone());
                    break;
                case "remove":
                    root = Remove(root, path, out _);
                    break;
                case "replace":
                    root = Add(Remove(root, path, out _), path, op["value"]?.DeepClone());
                    break;
                case "move":
                    root = Remove(root, Text(op, "from"), out var moved);
                    root = Add(root, path, moved);
                    break;
                case "copy":
                    root = Add(root, path, Get(root, Text(op, "from"))?.DeepClone());
                    break;
                case "test":
                    if (!JsonNode.DeepEquals(Get(root, path), op["value"])) throw new InvalidOperationException($"The test at {path} failed.");
                    break;
                default:
                    throw new InvalidOperationException($"Unknown patch operation {op["op"]}.");
            }
        }
        return root;
    }

    private static string Text(JsonObject op, string name) =>
        op[name] is JsonValue value && value.TryGetValue<string>(out var text)
            ? text
            : throw new InvalidOperationException($"A patch operation has no {name}.");

    private static string[] Tokens(string pointer)
    {
        if (pointer.Length == 0) return [];
        if (pointer[0] != '/') throw new InvalidOperationException($"{pointer} is not a JSON pointer.");
        return [.. pointer[1..].Split('/').Select(token => token.Replace("~1", "/").Replace("~0", "~"))];
    }

    private static JsonNode? Get(JsonNode? root, string pointer) => Walk(root, Tokens(pointer), pointer);

    private static JsonNode? Walk(JsonNode? root, IEnumerable<string> tokens, string pointer)
    {
        var node = root;
        foreach (var token in tokens)
        {
            node = node switch
            {
                JsonObject o when o.TryGetPropertyValue(token, out var child) => child,
                JsonArray a when Index(token, a.Count - 1) is var i => a[i],
                _ => throw new InvalidOperationException($"Nothing is at {pointer}."),
            };
        }
        return node;
    }

    private static JsonNode? Add(JsonNode? root, string pointer, JsonNode? value)
    {
        var tokens = Tokens(pointer);
        if (tokens.Length == 0) return value;
        switch (Walk(root, tokens[..^1], pointer))
        {
            case JsonArray array when tokens[^1] == "-":
                array.Add(value);
                break;
            case JsonArray array:
                array.Insert(Index(tokens[^1], array.Count), value);
                break;
            case JsonObject parent:
                parent[tokens[^1]] = value;
                break;
            default:
                throw new InvalidOperationException($"Nothing holds {pointer}.");
        }
        return root;
    }

    private static JsonNode? Remove(JsonNode? root, string pointer, out JsonNode? removed)
    {
        var tokens = Tokens(pointer);
        if (tokens.Length == 0)
        {
            removed = root;
            return null;
        }
        switch (Walk(root, tokens[..^1], pointer))
        {
            case JsonArray array:
                var index = Index(tokens[^1], array.Count - 1);
                removed = array[index];
                array.RemoveAt(index);
                break;
            case JsonObject parent when parent.TryGetPropertyValue(tokens[^1], out removed):
                parent.Remove(tokens[^1]);
                break;
            default:
                throw new InvalidOperationException($"Nothing is at {pointer}.");
        }
        return root;
    }

    private static int Index(string token, int max) =>
        int.TryParse(token, NumberStyles.None, CultureInfo.InvariantCulture, out var index) && index <= max
            ? index
            : throw new InvalidOperationException($"{token} is not an index of the array.");
}
