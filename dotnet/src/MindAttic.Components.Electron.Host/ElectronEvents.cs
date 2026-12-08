using System.Text.Json;
using System.Text.Json.Nodes;

namespace MindAttic.Components.Electron.Host;

/// <summary>Named events every UI receives (PROTOCOL.md section 7). Events are not replayed after a reconnect.</summary>
public interface IElectronEvents
{
    /// <summary>
    /// Sends <c>event.&lt;name&gt;</c> with <paramref name="payload"/> (an object, or null for <c>{}</c>) to every
    /// session that has the <c>events</c> capability.
    /// </summary>
    void Publish(string name, object? payload = null);
}

internal sealed class ElectronEvents(HostSessions sessions) : IElectronEvents
{
    public void Publish(string name, object? payload = null)
    {
        if (!StateStore.IsValidPath(name))
        {
            throw new ArgumentException($"'{name}' is not an event name (segments of [A-Za-z0-9_-]+ joined by dots).", nameof(name));
        }

        var parameters = payload is null
            ? new JsonObject()
            : JsonSerializer.SerializeToNode(payload, payload.GetType(), HostJson.Options) as JsonObject
                ?? throw new ArgumentException("An event payload must serialize to a JSON object.", nameof(payload));

        var frame = JsonRpcFrames.Notification("event." + name, parameters).ToJsonString();
        foreach (var session in sessions.All)
        {
            if (session.Has("events"))
            {
                session.Push(frame, path: null);
            }
        }
    }
}
