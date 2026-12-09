namespace MindAttic.Components.Maui;

/// <summary>The connection MaConnectionBanner shows, as the Bridge connection's states.</summary>
public enum MaConnectionState
{
    /// <summary>Open: the banner shows nothing.</summary>
    Connected,

    /// <summary>The first connect: shown only once it has taken longer than the grace period.</summary>
    Connecting,

    /// <summary>Lost and retrying: the attempt, a countdown to the next one and Retry now.</summary>
    Reconnecting,

    /// <summary>Given up: the message as its tooltip and Retry.</summary>
    Down,
}
