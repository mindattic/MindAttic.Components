using System.Net.WebSockets;
using System.Text.Json.Nodes;
using MindAttic.Components.Electron.Host.Testing;
using NUnit.Framework;

namespace MindAttic.Components.Electron.Host.Tests;

/// <summary>Requests from the host to Electron's main process (PROTOCOL.md section 4.1).</summary>
[TestFixture]
public sealed class ElectronMainTests
{
    private static readonly TimeSpan Wait = TimeSpan.FromSeconds(5);

    [Test]
    public async Task MainAnswersARequest()
    {
        await using var host = await ElectronTestHost.StartAsync();
        using var main = await ConnectMainAsync(host);

        var asked = host.Service<IElectronMain>().RequestAsync<string>("gallery.file.pick", new { title = "Open" });
        var request = await ReceiveAsync(main);
        Assert.That((string?)request["method"], Is.EqualTo("gallery.file.pick"));
        Assert.That((string?)request["params"]!["title"], Is.EqualTo("Open"));
        await ElectronTestHost.SendAsync(main, $$"""{"jsonrpc":"2.0","id":{{request["id"]}},"result":"a.png"}""");

        Assert.That(await asked, Is.EqualTo("a.png"));
    }

    [Test]
    public async Task MainsErrorReachesTheCaller()
    {
        await using var host = await ElectronTestHost.StartAsync();
        using var main = await ConnectMainAsync(host);

        var asked = host.Service<IElectronMain>().RequestAsync("gallery.nope");
        var request = await ReceiveAsync(main);
        await ElectronTestHost.SendAsync(main, $$$"""{"jsonrpc":"2.0","id":{{{request["id"]}}},"error":{"code":-32601,"message":"no"}}""");

        var error = Assert.ThrowsAsync<ElectronMainException>(() => asked)!;
        Assert.That(error.Failure, Is.EqualTo(ElectronMainFailure.Failed));
        Assert.That(error.Code, Is.EqualTo(JsonRpcErrorCodes.MethodNotFound));
    }

    [Test]
    public async Task AnotherSessionCannotAnswer()
    {
        await using var host = await ElectronTestHost.StartAsync();
        using var main = await ConnectMainAsync(host);
        var (renderer, _) = await host.HelloAsync();
        using (renderer)
        {
            var asked = host.Service<IElectronMain>().RequestAsync<string>("gallery.file.pick");
            var id = (await ReceiveAsync(main))["id"];
            await ElectronTestHost.SendAsync(renderer, $$"""{"jsonrpc":"2.0","id":{{id}},"result":"forged"}""");
            var refused = await ReceiveAsync(renderer);
            Assert.That((int)refused["error"]!["code"]!, Is.EqualTo(JsonRpcErrorCodes.InvalidRequest));
            Assert.That(asked.IsCompleted, Is.False);

            await ElectronTestHost.SendAsync(main, $$"""{"jsonrpc":"2.0","id":{{id}},"result":"real"}""");
            Assert.That(await asked, Is.EqualTo("real"));
        }
    }

    [Test]
    public async Task AnOrdinaryClientIsNotMain()
    {
        await using var host = await ElectronTestHost.StartAsync(options => options.Main.ConnectTimeout = TimeSpan.FromMilliseconds(100));
        var (renderer, hello) = await host.HelloAsync();
        using (renderer)
        {
            Assert.That(hello["capabilities"]!.AsArray().Select(c => (string?)c), Does.Not.Contain(HostProtocol.MainRequests));

            var error = Assert.ThrowsAsync<ElectronMainException>(() => host.Service<IElectronMain>().RequestAsync("gallery.file.pick"))!;
            Assert.That(error.Failure, Is.EqualTo(ElectronMainFailure.NotConnected));
        }
    }

    [Test]
    public async Task ATimeoutTellsMainToStop()
    {
        await using var host = await ElectronTestHost.StartAsync(options => options.Main.Timeouts["gallery.slow"] = TimeSpan.FromMilliseconds(300));
        using var main = await ConnectMainAsync(host);

        var asked = host.Service<IElectronMain>().RequestAsync("gallery.slow");
        var id = (long)(await ReceiveAsync(main))["id"]!;

        var error = Assert.ThrowsAsync<ElectronMainException>(() => asked)!;
        Assert.That(error.Failure, Is.EqualTo(ElectronMainFailure.Timeout));
        var cancel = await ReceiveAsync(main);
        Assert.That((string?)cancel["method"], Is.EqualTo("$/cancel"));
        Assert.That((long)cancel["params"]!["id"]!, Is.EqualTo(id));
    }

    [Test]
    public async Task ADisconnectFailsTheRequest()
    {
        await using var host = await ElectronTestHost.StartAsync();
        using var main = await ConnectMainAsync(host);

        var asked = host.Service<IElectronMain>().RequestAsync("gallery.file.pick");
        await ReceiveAsync(main);
        await main.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "", CancellationToken.None);

        var error = Assert.ThrowsAsync<ElectronMainException>(() => asked)!;
        Assert.That(error.Failure, Is.EqualTo(ElectronMainFailure.Disconnected));
        Assert.That(host.Service<IElectronMain>().IsConnected, Is.False);
    }

    private static async Task<WebSocket> ConnectMainAsync(ElectronTestHost host)
    {
        var socket = await host.ConnectAsync();
        await ElectronTestHost.SendAsync(socket, new JsonObject
        {
            ["jsonrpc"] = "2.0",
            ["id"] = 1,
            ["method"] = "session.hello",
            ["params"] = new JsonObject
            {
                ["token"] = host.Token,
                ["protocolVersion"] = 1,
                ["client"] = "electron-main",
                ["clientVersion"] = "1.0.0",
                ["capabilities"] = new JsonArray("cancel", HostProtocol.MainRequests),
            },
        }.ToJsonString());
        var hello = await ReceiveAsync(socket);
        Assert.That(hello["result"]!["capabilities"]!.AsArray().Select(c => (string?)c), Does.Contain(HostProtocol.MainRequests));
        return socket;
    }

    private static async Task<JsonNode> ReceiveAsync(WebSocket socket) => (await ElectronTestHost.ReceiveAsync(socket, Wait)).Message!;
}
