// Says hello to a Bridge host (the Electron.Host sample, MindAttic.Components.Electron.Host.Sample), calls echo.say and
// prints its answer and the "said" event it raises, then makes a call the host refuses and prints the code. All the while
// it watches the host's echo.history state path and prints it on each change, until it stops watching.
//
// Given the host's port and token (its uihost.json and uihost.token under %LOCALAPPDATA%\MindAttic\Echo.Sample), it
// connects to that host:
//   dotnet run --project dotnet/samples/MindAttic.Components.Bridge.Client.Sample -- <port> <token>
// Without them a BackendSupervisor finds the host: it reuses a running one, else starts the Electron.Host sample's exe
// (its build beside this sample's, or --exe <path>). --watch <seconds> keeps it running that long and prints each
// state change, so a killed host is seen restarting.
//   dotnet run --project dotnet/samples/MindAttic.Components.Bridge.Client.Sample -- [--exe <path>] [--watch <seconds>]
using System.Text.Json;
using MindAttic.Components.Bridge.Client;

var clientOptions = new BridgeClientOptions { ClientName = "bridge-client-sample", Role = "sample" };

if (args.Length == 2 && int.TryParse(args[0], out var port))
{
    var client = new BridgeClient(clientOptions);
    await using (client)
    {
        PrintHello(await client.ConnectAsync(port, args[1]), client);
        await DemoAsync(client);
    }
    return 0;
}

string? exe = null;
var watch = TimeSpan.Zero;
for (var i = 0; i < args.Length; i++)
{
    if (args[i] == "--exe" && i + 1 < args.Length) exe = args[++i];
    else if (args[i] == "--watch" && i + 1 < args.Length && int.TryParse(args[++i], out var seconds)) watch = TimeSpan.FromSeconds(seconds);
    else
    {
        Console.Error.WriteLine("usage: MindAttic.Components.Bridge.Client.Sample <port> <token>");
        Console.Error.WriteLine("       MindAttic.Components.Bridge.Client.Sample [--exe <path>] [--watch <seconds>]");
        return 2;
    }
}

const string echoHost = "MindAttic.Components.Electron.Host.Sample";
var exeName = OperatingSystem.IsWindows() ? echoHost + ".exe" : echoHost;
var backendOptions = new BackendOptions("Echo.Sample")
{
    ExeCandidates = exe is not null
        ? [exe]
        : [.. new[] { "Debug", "Release" }.Select(configuration => Path.Combine("..", "..", "..", "..", echoHost, "bin", configuration, "net10.0", exeName))],
};

var supervised = new BridgeClient(clientOptions);
var supervisor = new BackendSupervisor(backendOptions, supervised);
await using (supervisor)
{
    var running = new TaskCompletionSource<BackendState>(TaskCreationOptions.RunContinuationsAsynchronously);
    supervisor.StateChanged += state =>
    {
        Console.WriteLine($"state: {state}{(supervisor.LastError is { } why && state != BackendState.Running ? $" ({why})" : "")}");
        if (state == BackendState.Running && supervised.Hello is { } hello) PrintHello(hello, supervised);
        if (state is BackendState.Running or BackendState.Down) running.TrySetResult(state);
    };
    supervisor.Start();

    if (await running.Task.WaitAsync(TimeSpan.FromSeconds(60)) == BackendState.Down) return 1;
    await DemoAsync(supervised);
    if (watch > TimeSpan.Zero)
    {
        Console.WriteLine($"watching for {watch.TotalSeconds:0} s");
        await Task.Delay(watch);
    }
}
return 0;

static void PrintHello(BridgeHello hello, BridgeClient client)
{
    Console.WriteLine($"hello: {hello.Host} {hello.HostVersion}, protocol {hello.ProtocolVersion} (min {hello.MinProtocolVersion}), pid {hello.Pid}, session {hello.SessionId}, epoch {hello.Epoch}");
    Console.WriteLine($"capabilities: {string.Join(", ", client.Capabilities)}");
}

static async Task DemoAsync(BridgeClient client)
{
    var watching = WatchHistory(client);
    await Task.Delay(TimeSpan.FromMilliseconds(300));
    var said = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
    using (client.On("said", payload => said.TrySetResult(payload)))
    {
        var answer = await client.CallAsync<JsonElement>("echo.say", new { text = "hello from .NET" });
        Console.WriteLine($"echo.say: {answer}");
        var payload = await said.Task.WaitAsync(TimeSpan.FromSeconds(5));
        Console.WriteLine($"event said: {payload}");
    }

    try
    {
        await client.CallAsync<JsonElement>("echo.nope");
        Console.WriteLine("echo.nope: answered (not expected)");
    }
    catch (BridgeCallException e)
    {
        Console.WriteLine($"echo.nope refused: {e.Kind} ({e.RpcCode}) {e.Message}");
    }

    try
    {
        await client.CallAsync<JsonElement>("echo.say", new { text = "slow", repeat = 3 }, TimeSpan.FromMilliseconds(500));
    }
    catch (BridgeCallException e)
    {
        Console.WriteLine($"echo.say with a 500 ms timeout: {e.Kind} {e.Message}");
    }

    await Task.Delay(TimeSpan.FromSeconds(4));
    watching.Dispose();
    Console.WriteLine("stopped watching echo.history");
    await client.CallAsync<JsonElement>("echo.say", new { text = "said after the watcher is disposed" });
    await Task.Delay(TimeSpan.FromSeconds(1));
}

static IDisposable WatchHistory(BridgeClient client) =>
    client.State.Watch("echo.history", () =>
    {
        var history = client.State.Get<JsonElement>("echo.history");
        var messages = history.GetProperty("messages");
        var last = messages.GetArrayLength() > 0 ? messages[messages.GetArrayLength() - 1].GetProperty("text").GetString() : null;
        Console.WriteLine($"echo.history (seq {client.State.Seq("echo.history")}, epoch {client.State.Epoch}): count {history.GetProperty("count")}, last {last ?? "(none)"}");
    });
