namespace MindAttic.Components.Electron.Host;

/// <summary>The protocol versions and capability flags this host speaks (PROTOCOL.md section 3).</summary>
public static class HostProtocol
{
    /// <summary>The newest protocol version the host speaks.</summary>
    public const int Version = 1;

    /// <summary>The oldest protocol version the host speaks.</summary>
    public const int MinVersion = 1;

    /// <summary>Every capability flag the host supports.</summary>
    public static IReadOnlyList<string> Capabilities { get; } =
        ["cancel", "state", "state.patch", "state.resume", "events", "shutdown"];
}
