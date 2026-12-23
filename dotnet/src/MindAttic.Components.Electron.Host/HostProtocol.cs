namespace MindAttic.Components.Electron.Host;

/// <summary>The protocol versions and capability flags this host speaks (PROTOCOL.md section 3).</summary>
public static class HostProtocol
{
    /// <summary>The newest protocol version the host speaks.</summary>
    public const int Version = 1;

    /// <summary>The oldest protocol version the host speaks.</summary>
    public const int MinVersion = 1;

    /// <summary>
    /// The flag of Main's own connection (PROTOCOL.md section 4.1). Listed only in the answer to a hello that offers it
    /// with the launch token, so it is not in <see cref="Capabilities"/>.
    /// </summary>
    public const string MainRequests = "main.requests";

    /// <summary>Every capability flag the host supports for any client.</summary>
    public static IReadOnlyList<string> Capabilities { get; } =
        ["cancel", "state", "state.patch", "state.resume", "events", "shutdown"];
}
