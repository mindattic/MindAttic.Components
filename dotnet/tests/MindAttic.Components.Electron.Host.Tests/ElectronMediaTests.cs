using System.Net.WebSockets;
using System.Text.Json.Nodes;
using MindAttic.Components.Electron.Host.Testing;
using NUnit.Framework;

namespace MindAttic.Components.Electron.Host.Tests;

/// <summary>The approved media list (PROTOCOL.md section 4.2).</summary>
[TestFixture]
public sealed class ElectronMediaTests
{
    [Test]
    public async Task ApproveSendsTheWholeListAndReturnsWhatMainRefused()
    {
        await using var host = await ElectronTestHost.StartAsync();
        using var main = await ConnectMainAsync(host);

        var asked = host.Service<IElectronMedia>().ApproveAsync([@"C:\Pics", @"X:\Gone"], [@"\\nas\media\a b#.png"]);
        var request = await ReceiveAsync(main);
        Assert.That((string?)request["method"], Is.EqualTo("main.media.set"));
        Assert.That(request["params"]!["folders"]!.AsArray().Select(p => (string?)p), Is.EqualTo(new[] { @"C:\Pics", @"X:\Gone" }));
        Assert.That(request["params"]!["files"]!.AsArray().Select(p => (string?)p), Is.EqualTo(new[] { @"\\nas\media\a b#.png" }));
        await AnswerAsync(main, request, """{"refused":["X:\\Gone"]}""");

        Assert.That(await asked, Is.EqualTo(new[] { @"X:\Gone" }));
    }

    [Test]
    public async Task ANewConnectionGetsTheLastListAgain()
    {
        await using var host = await ElectronTestHost.StartAsync();
        var media = host.Service<IElectronMedia>();
        long revision;
        using (var first = await ConnectMainAsync(host))
        {
            var one = media.ApproveAsync([@"C:\One"]);
            var request = await ReceiveAsync(first);
            await AnswerAsync(first, request, """{"refused":[]}""");
            await one;
            var two = media.ApproveAsync([@"C:\Two"]);
            var next = await ReceiveAsync(first);
            await AnswerAsync(first, next, """{"refused":[]}""");
            await two;
            revision = (long)next["params"]!["revision"]!;
            Assert.That(revision, Is.GreaterThan((long)request["params"]!["revision"]!));
        }

        using var second = await ConnectMainAsync(host);
        var again = await ReceiveAsync(second);
        Assert.That((string?)again["params"]!["folders"]![0], Is.EqualTo(@"C:\Two"));
        Assert.That((long)again["params"]!["revision"]!, Is.EqualTo(revision));
    }

    /// <summary>
    /// Connects as Main and waits until every Connected handler has run: that is when the last list is sent again, and
    /// on a slow machine it could otherwise land between a test's own requests.
    /// </summary>
    private static async Task<WebSocket> ConnectMainAsync(ElectronTestHost host)
    {
        host.Service<IElectronMedia>(); // subscribes to Connected, so its handler runs before the one below
        var electronMain = host.Service<IElectronMain>();
        var connected = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        void OnConnected(object? sender, EventArgs e) => connected.TrySetResult();
        electronMain.Connected += OnConnected;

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
        await ReceiveAsync(socket);
        await connected.Task.WaitAsync(TimeSpan.FromSeconds(30));
        electronMain.Connected -= OnConnected;
        return socket;
    }

    private static Task AnswerAsync(WebSocket main, JsonNode request, string result) =>
        ElectronTestHost.SendAsync(main, $$"""{"jsonrpc":"2.0","id":{{request["id"]}},"result":{{result}}}""");

    private static async Task<JsonNode> ReceiveAsync(WebSocket socket) =>
        (await ElectronTestHost.ReceiveAsync(socket, TimeSpan.FromSeconds(5))).Message!;
}
