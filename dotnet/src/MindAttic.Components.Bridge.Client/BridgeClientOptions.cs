using System.Text.Json;

namespace MindAttic.Components.Bridge.Client;

/// <summary>How a <see cref="BridgeClient"/> introduces itself and how long it waits. The token is not an option: it is handed to <see cref="BridgeClient.ConnectAsync(IBridgeTransport, string, CancellationToken)"/>.</summary>
public sealed class BridgeClientOptions
{
    /// <summary>The hello's <c>client</c>: this client's name, for the host's logs.</summary>
    public string ClientName { get; set; } = "bridge-client-dotnet";

    /// <summary>The hello's <c>clientVersion</c>.</summary>
    public string ClientVersion { get; set; } = typeof(BridgeClientOptions).Assembly.GetName().Version?.ToString(3) ?? "1.0.0";

    /// <summary>The hello's <c>role</c>, e.g. <c>electron</c>; left out when null.</summary>
    public string? Role { get; set; }

    /// <summary>The flags this client offers; every flag of <see cref="BridgeProtocol.Capabilities"/> by default.</summary>
    public IReadOnlyList<string> Capabilities { get; set; } = BridgeProtocol.Capabilities;

    /// <summary>The timeout of a call that names none (PROTOCOL.md section 4: 30 s).</summary>
    public TimeSpan CallTimeout { get; set; } = TimeSpan.FromSeconds(30);

    /// <summary>How long the hello may take before the connection fails.</summary>
    public TimeSpan HelloTimeout { get; set; } = TimeSpan.FromSeconds(10);

    /// <summary>How often, at most, a <see cref="StateMirror"/> watcher hears of changes (16 ms, as in the Electron kit).</summary>
    public TimeSpan StateBatchInterval { get; set; } = TimeSpan.FromMilliseconds(16);

    /// <summary>How params are written and results and events read; the caller's, web defaults when not set.</summary>
    public JsonSerializerOptions Json { get; set; } = new(JsonSerializerDefaults.Web);
}
