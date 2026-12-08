using System.Text.Json.Nodes;

namespace MindAttic.Components.Electron.Host.Testing;

/// <summary>Applies RFC 6902 operations, to compare patches by their effect.</summary>
public static class JsonPatch
{
    /// <summary>Returns a copy of <paramref name="document"/> with <paramref name="ops"/> applied; the input is not changed.</summary>
    /// <exception cref="InvalidOperationException">A <c>test</c> op failed or an op is unknown.</exception>
    public static JsonNode? Apply(JsonNode? document, JsonArray ops)
    {
        var root = document?.DeepClone();
        foreach (var op in ops.Cast<JsonObject>())
        {
            var path = (string)op["path"]!;
            switch ((string)op["op"]!)
            {
                case "add":
                    root = Add(root, path, op["value"]?.DeepClone());
                    break;
                case "remove":
                    root = Remove(root, path);
                    break;
                case "replace":
                    root = Add(Remove(root, path), path, op["value"]?.DeepClone());
                    break;
                case "move":
                    var moved = Get(root, (string)op["from"]!)?.DeepClone();
                    root = Add(Remove(root, (string)op["from"]!), path, moved);
                    break;
                case "copy":
                    root = Add(root, path, Get(root, (string)op["from"]!)?.DeepClone());
                    break;
                case "test":
                    if (!JsonNode.DeepEquals(Get(root, path), op["value"]))
                    {
                        throw new InvalidOperationException($"test failed at {path}");
                    }

                    break;
                default:
                    throw new InvalidOperationException($"unknown op {op["op"]}");
            }
        }

        return root;
    }

    private static string[] Tokens(string pointer) =>
        pointer.Length == 0 ? [] : [.. pointer[1..].Split('/').Select(t => t.Replace("~1", "/").Replace("~0", "~"))];

    private static JsonNode? Get(JsonNode? root, string pointer)
    {
        var node = root;
        foreach (var token in Tokens(pointer))
        {
            node = node is JsonArray array ? array[int.Parse(token)] : node![token];
        }

        return node;
    }

    private static JsonNode? Add(JsonNode? root, string pointer, JsonNode? value)
    {
        var tokens = Tokens(pointer);
        if (tokens.Length == 0)
        {
            return value;
        }

        var parent = Parent(root, tokens);
        var last = tokens[^1];
        if (parent is JsonArray array)
        {
            if (last == "-")
            {
                array.Add(value);
            }
            else
            {
                array.Insert(int.Parse(last), value);
            }
        }
        else
        {
            parent![last] = value;
        }

        return root;
    }

    private static JsonNode? Remove(JsonNode? root, string pointer)
    {
        var tokens = Tokens(pointer);
        if (tokens.Length == 0)
        {
            return null;
        }

        var parent = Parent(root, tokens);
        if (parent is JsonArray array)
        {
            array.RemoveAt(int.Parse(tokens[^1]));
        }
        else
        {
            ((JsonObject)parent!).Remove(tokens[^1]);
        }

        return root;
    }

    private static JsonNode? Parent(JsonNode? root, string[] tokens) =>
        tokens.Length == 1
            ? root
            : Get(root, "/" + string.Join('/', tokens[..^1].Select(t => t.Replace("~", "~0").Replace("/", "~1"))));
}
