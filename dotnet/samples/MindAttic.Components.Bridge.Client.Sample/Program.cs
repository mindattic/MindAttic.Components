// Says hello to a running Bridge host (the Electron.Host sample, MindAttic.Components.Electron.Host.Sample), calls
// echo.say and prints its answer and the "said" event it raises, then makes a call the host refuses and prints the
// code. The host's port is in its uihost.json and the token in its uihost.token, both under
// %LOCALAPPDATA%\MindAttic\Echo.Sample.
//   dotnet run --project dotnet/samples/MindAttic.Components.Bridge.Client.Sample -- <port> <token>
using System.Text.Json;
using MindAttic.Components.Bridge.Client;

if (args.Length != 2 || !int.TryParse(args[0], out var port))
{
    Console.Error.WriteLine("usage: MindAttic.Components.Bridge.Client.Sample <port> <token>");
    return 2;
}

var client = new BridgeClient(new BridgeClientOptions { ClientName = "bridge-client-sample", Role = "sample" });
await using (client)
{
    var hello = await client.ConnectAsync(port, args[1]);
    Console.WriteLine($"hello: {hello.Host} {hello.HostVersion}, protocol {hello.ProtocolVersion} (min {hello.MinProtocolVersion}), pid {hello.Pid}, session {hello.SessionId}, epoch {hello.Epoch}");
    Console.WriteLine($"capabilities: {string.Join(", ", client.Capabilities)}");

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
}
return 0;
