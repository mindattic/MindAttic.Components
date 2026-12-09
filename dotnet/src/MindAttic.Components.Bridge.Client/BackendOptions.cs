namespace MindAttic.Components.Bridge.Client;

/// <summary>
/// What a <see cref="BackendSupervisor"/> finds, starts and watches (PROTOCOL.md sections 2.1 to 2.3): the app's names
/// and exe candidates, and every wait with the Electron kit's default. A second backend (a chat host) is a second
/// supervisor with its own options.
/// </summary>
public sealed record BackendOptions
{
    /// <summary>The options of the app named <paramref name="appName"/>: its files are under <c>%LOCALAPPDATA%\MindAttic\&lt;appName&gt;</c>.</summary>
    public BackendOptions(string appName)
    {
        ArgumentException.ThrowIfNullOrEmpty(appName);
        AppName = appName;
        DiscoveryFolder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MindAttic", appName);
    }

    /// <summary>The app's name, which names its discovery folder.</summary>
    public string AppName { get; }

    /// <summary>The folder holding the discovery and token files.</summary>
    public string DiscoveryFolder { get; init; }

    /// <summary>The discovery file the host writes when it listens: <c>uihost.json</c>, or <c>chathost.json</c> for a second backend.</summary>
    public string DiscoveryFileName { get; init; } = "uihost.json";

    /// <summary>The token file beside it; the discovery file's name with <c>.token</c> when not set.</summary>
    public string? TokenFileName { get; init; }

    /// <summary>The paths searched for the host's exe, in order; a relative path is from the app's own folder.</summary>
    public IReadOnlyList<string> ExeCandidates { get; init; } = [];

    /// <summary>The arguments a started host gets. Never the token.</summary>
    public IReadOnlyList<string> Arguments { get; init; } = [];

    /// <summary>The variable a started host reads its fresh token from (PROTOCOL.md 2.1).</summary>
    public string TokenEnvironmentVariable { get; init; } = "MINDATTIC_UIHOST_TOKEN";

    /// <summary>The variable that fixes the host's port; cleared for a started host so it picks a free one, unless <see cref="Port"/> is set.</summary>
    public string PortEnvironmentVariable { get; init; } = "MINDATTIC_UIHOST_PORT";

    /// <summary>The loopback port a started host is asked for; 0 lets it pick.</summary>
    public int Port { get; init; }

    /// <summary>How long a reuse probe's or a started host's <c>session.hello</c> may take.</summary>
    public TimeSpan HelloTimeout { get; init; } = TimeSpan.FromSeconds(5);

    /// <summary>How long a started host has to write its discovery file.</summary>
    public TimeSpan DiscoveryTimeout { get; init; } = TimeSpan.FromSeconds(20);

    /// <summary>How often the discovery file is read while a started host comes up.</summary>
    public TimeSpan DiscoveryPoll { get; init; } = TimeSpan.FromMilliseconds(200);

    /// <summary>How often the host's process is checked while connected.</summary>
    public TimeSpan WatchInterval { get; init; } = TimeSpan.FromSeconds(2);

    /// <summary>The delays before finding or starting the host again.</summary>
    public Backoff Backoff { get; init; } = new();

    /// <summary>More than this many losses within <see cref="CrashLoopWindow"/> is a crash loop: restarts stop.</summary>
    public int CrashLoopMaxRestarts { get; init; } = 5;

    /// <summary>The window <see cref="CrashLoopMaxRestarts"/> counts in.</summary>
    public TimeSpan CrashLoopWindow { get; init; } = TimeSpan.FromSeconds(60);

    /// <summary>Disposing the supervisor asks the host to shut down. Off by default: hosts outlive the UI by design.</summary>
    public bool StopHostOnDispose { get; init; }

    /// <summary>How long a stop waits after <c>host.shutdown</c> before it kills the host.</summary>
    public TimeSpan ShutdownGrace { get; init; } = TimeSpan.FromSeconds(5);

    internal string TokenFile => TokenFileName ?? Path.ChangeExtension(DiscoveryFileName, ".token");
}
