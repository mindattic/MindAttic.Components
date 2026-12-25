using Microsoft.AspNetCore.Http;

namespace MindAttic.Components.Electron.Host;

/// <summary>
/// Settings for the Electron host (docs/electron/PROTOCOL.md). Every value has the protocol's default;
/// <see cref="AppName"/> is the only one most apps set.
/// </summary>
public sealed class ElectronHostOptions
{
    /// <summary>
    /// The app's name: the folder under <c>%LOCALAPPDATA%\MindAttic</c> that holds the discovery file. Defaults
    /// to the entry assembly's name without a trailing <c>.UiHost</c>.
    /// </summary>
    public string AppName { get; set; } = "";

    /// <summary>The host name reported in hello and the discovery file, e.g. <c>Gallery.UiHost</c>.</summary>
    public string HostName { get; set; } = "";

    /// <summary>The host build's version, reported in hello and the discovery file.</summary>
    public string HostVersion { get; set; } = "";

    /// <summary>
    /// The loopback port. 0 (the default) takes <c>MINDATTIC_UIHOST_PORT</c> when set, else a free port.
    /// </summary>
    public int Port { get; set; }

    /// <summary>The WebSocket path.</summary>
    public string Path { get; set; } = "/bridge";

    /// <summary>How long a new connection has to send <c>session.hello</c> before it is closed with 4408.</summary>
    public TimeSpan HelloTimeout { get; set; } = TimeSpan.FromSeconds(10);

    /// <summary>How often the host pings each socket.</summary>
    public TimeSpan KeepAliveInterval { get; set; } = TimeSpan.FromSeconds(15);

    /// <summary>How long a ping may go unanswered before the socket is dropped.</summary>
    public TimeSpan KeepAliveTimeout { get; set; } = TimeSpan.FromSeconds(30);

    /// <summary>The largest text frame the host accepts; a larger one closes the socket with 1009.</summary>
    public int MaxFrameBytes { get; set; } = 4 * 1024 * 1024;

    /// <summary>How many app calls one session may run at once; further calls wait their turn.</summary>
    public int MaxConcurrentCallsPerSession { get; set; } = 16;

    /// <summary>
    /// How many state pushes (patches and events) may wait for one session before its pending patches are
    /// dropped and its paths are sent fresh snapshots instead.
    /// </summary>
    public int SendQueueCapacity { get; set; } = 1024;

    /// <summary>How many patches per state path are kept for <c>state.resume</c>.</summary>
    public int PatchWindow { get; set; } = 256;

    /// <summary>
    /// How long the host may run with no UI session open before it shuts itself down (reason <c>idle</c>, no
    /// restart). The window starts when the host starts listening and again each time the last session closes; a
    /// session that opens inside it cancels it. Null (the default) never exits for idleness.
    /// </summary>
    public TimeSpan? IdleExitAfter { get; set; }

    /// <summary>
    /// One host per <see cref="AppName"/> and user (off by default). On, the host takes a per-user named mutex
    /// before it listens; a second host finds it held, and its <c>app.Run()</c> logs why and returns without
    /// starting any hosted service or listening, so it exits 0 and leaves the live host's discovery files alone
    /// (<see cref="IElectronHostInfo.IsPrimary"/> is false in it).
    /// </summary>
    public bool SingleInstance { get; set; }

    /// <summary>Whether the host logs into MindAttic.Log (on by default).</summary>
    public bool UseMindAtticLog { get; set; } = true;

    /// <summary>
    /// The app's <c>MindAttic.Log.db</c>. Defaults to MindAttic.Log's folder,
    /// <c>%APPDATA%\MindAttic\Logging\&lt;AppName&gt;\MindAttic.Log.db</c> (see <see cref="HostLogging.DefaultDbPath"/>).
    /// </summary>
    public string? LogDbPath { get; set; }

    /// <summary>
    /// With <see cref="UseMindAtticLog"/>, a <c>Component</c> property on every row the host's <c>ILogger</c>
    /// writes, e.g. <c>UiHost</c>, so one app's rows from several processes tell apart. Null (the default) adds none.
    /// </summary>
    public string? LogComponent { get; set; }

    /// <summary>
    /// With <see cref="UseMindAtticLog"/>, whether the <c>ILogger</c> providers registered before
    /// <c>AddElectronHost</c> (the builder's console and debug, or the app's own sink) keep receiving logs beside
    /// MindAttic.Log (the default). False makes MindAttic.Log the only provider at that point; providers the app
    /// adds afterwards are kept either way.
    /// </summary>
    public bool KeepAppProviders { get; set; } = true;

    /// <summary>
    /// Extra <c>Origin</c> values allowed to open a socket, beside no Origin, <c>app://&lt;appname&gt;</c> and the
    /// host's own loopback origin.
    /// </summary>
    public IList<string> AllowedOrigins { get; } = [];

    /// <summary>
    /// Browser sessions (PROTOCOL.md section 2.5): single-use tokens for a signed-in browser or a gateway. Off by
    /// default, so desktop-only apps are unchanged.
    /// </summary>
    public BrowserSessionOptions BrowserSessions { get; } = new();

    /// <summary>
    /// Asked before every method a client calls, the kit's own <c>host.*</c> and <c>state.*</c> and unknown names
    /// included; false, or an exception, answers <see cref="JsonRpcErrorCodes.Forbidden"/> and runs nothing. Null (the
    /// default) allows every call. List what is allowed and answer false for the rest, so a method added later is
    /// refused until it is listed:
    /// <code>
    /// options.AuthorizeCall = call => ValueTask.FromResult(
    ///     call.Session.TokenKind == HostTokenKind.Launch || call.Method is "app.info");
    /// </code>
    /// <para>
    /// Judge by <see cref="HostSession.TokenKind"/> and <see cref="HostSession.User"/>; the client picks its own
    /// <see cref="HostSession.Role"/>. Also asked at hello for <c>state.subscribe</c>, <c>state.resume</c>,
    /// <c>host.shutdown</c> and <see cref="HostProtocol.EventsMethod"/>, to offer only the capabilities the session may
    /// use; those stay as they are until it reconnects, and so do its state subscriptions. Calls run at the same time,
    /// so it must be thread-safe, and quick, since hello waits for it. It can only refuse: it does not open
    /// <c>host.shutdown</c> to a browser session (<see cref="BrowserSessionOptions.AllowShutdown"/>).
    /// </para>
    /// </summary>
    public Func<HostCallContext, ValueTask<bool>>? AuthorizeCall { get; set; }

    /// <summary>How long requests to Electron's main process (<see cref="IElectronMain"/>) may take.</summary>
    public ElectronMainOptions Main { get; } = new();
}

/// <summary>Time limits for <see cref="IElectronMain"/>. Every request has one; none waits forever.</summary>
public sealed class ElectronMainOptions
{
    /// <summary>The limit of a method with none of its own.</summary>
    public TimeSpan DefaultTimeout { get; set; } = TimeSpan.FromSeconds(30);

    /// <summary>
    /// Limits by method. Give a method that opens a dialog as long as a person may take, e.g.
    /// <c>options.Main.Timeouts["gallery.file.pick"] = TimeSpan.FromMinutes(30)</c>.
    /// </summary>
    public IDictionary<string, TimeSpan> Timeouts { get; } = new Dictionary<string, TimeSpan>(StringComparer.Ordinal);

    /// <summary>
    /// How much of its limit a request may spend waiting for Main to connect, which it does just after the host starts.
    /// </summary>
    public TimeSpan ConnectTimeout { get; set; } = TimeSpan.FromSeconds(5);
}

/// <summary>Settings for browser sessions: the <c>POST /bridge/session</c> endpoint and its single-use tokens.</summary>
public sealed class BrowserSessionOptions
{
    /// <summary>
    /// Whether the host issues single-use tokens (through the endpoint and <see cref="IBridgeSessionIssuer"/>) and
    /// accepts them in <c>session.hello</c> beside the launch token. Off by default.
    /// </summary>
    public bool Enabled { get; set; }

    /// <summary>
    /// Whether <c>MapElectronHost</c> maps <see cref="Path"/> when <see cref="Enabled"/> (the default). False leaves
    /// issuing to a gateway that calls <see cref="IBridgeSessionIssuer"/>.
    /// </summary>
    public bool MapEndpoint { get; set; } = true;

    /// <summary>
    /// Whether a browser session may call <c>host.shutdown</c> and so stop the host for everyone. Off by default; when
    /// on, <see cref="ElectronHostOptions.AuthorizeCall"/> still decides.
    /// </summary>
    public bool AllowShutdown { get; set; }

    /// <summary>The endpoint's path. Defaults to <see cref="ElectronHostOptions.Path"/> plus <c>/session</c>.</summary>
    public string Path { get; set; } = "";

    /// <summary>How long an issued token can be redeemed.</summary>
    public TimeSpan TokenLifetime { get; set; } = TimeSpan.FromSeconds(60);

    /// <summary>
    /// An authorization policy the caller must satisfy (needs <c>services.AddAuthorization()</c>). With neither this
    /// nor <see cref="Authorize"/>, the caller must be authenticated.
    /// </summary>
    public string? AuthorizationPolicy { get; set; }

    /// <summary>A check the caller must also pass, e.g. the app's own sign-in; false answers 401.</summary>
    public Func<HttpContext, ValueTask<bool>>? Authorize { get; set; }
}
