using System.Text.Json.Nodes;

namespace MindAttic.Components.Electron.Host.Testing;

/// <summary>Applies RFC 6902 operations, to compare patches by their effect; the Bridge client's applier.</summary>
public static class JsonPatch
{
    /// <summary>Returns a copy of <paramref name="document"/> with <paramref name="ops"/> applied; the input is not changed.</summary>
    /// <exception cref="InvalidOperationException">A <c>test</c> failed, an op is unknown or a target is missing.</exception>
    public static JsonNode? Apply(JsonNode? document, JsonArray ops) => Bridge.Client.JsonPatch.Apply(document, ops);
}
