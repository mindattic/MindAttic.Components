using System.Net.WebSockets;
using System.Text.Json.Nodes;
using MindAttic.Components.Electron.Host.Testing;
using NUnit.Framework;

namespace MindAttic.Components.Electron.Host.Tests;

/// <summary>PROTOCOL.md section 4.3: which calls a session may make, and host.shutdown from a browser session.</summary>
[TestFixture]
public sealed class HostCallAccessTests
{
    private static readonly string[] EveryFlag = ["cancel", "state", "state.patch", "state.resume", "events", "shutdown"];

    [Test]
    public async Task Without_a_hook_a_launch_session_is_offered_everything()
    {
        await using var host = await StartAsync(null);
        var (socket, flags) = await OpenAsync(host, HostTokenKind.Launch);
        using var closing = socket;

        Assert.That(flags, Is.EqualTo(EveryFlag));
        Assert.That(await CallAsync(socket, "host.info"), Is.Null);
        Assert.That(await CallAsync(socket, "gallery.nope"), Is.EqualTo(JsonRpcErrorCodes.MethodNotFound));
        Assert.That(await CallAsync(socket, "host.shutdown"), Is.Null);
    }

    [Test]
    public async Task A_browser_session_cannot_shut_the_host_down_even_when_the_hook_allows_all()
    {
        await using var host = await StartAsync(_ => ValueTask.FromResult(true));
        var (socket, flags) = await OpenAsync(host, HostTokenKind.Browser);
        using var closing = socket;

        Assert.That(flags, Is.EqualTo(EveryFlag.Except(["shutdown"])));
        Assert.That(await CallAsync(socket, "host.shutdown"), Is.EqualTo(JsonRpcErrorCodes.Forbidden));
        Assert.That(await CallAsync(socket, "gallery.items.list"), Is.Null, "the host still runs");
    }

    [Test]
    public async Task AllowShutdown_leaves_a_browser_shutdown_to_the_hook()
    {
        await using var host = await StartAsync(call => ValueTask.FromResult(call.Method != "host.shutdown"), allowShutdown: true);
        var (socket, _) = await OpenAsync(host, HostTokenKind.Browser);
        using var closing = socket;
        Assert.That(await CallAsync(socket, "host.shutdown"), Is.EqualTo(JsonRpcErrorCodes.Forbidden));

        await using var open = await StartAsync(null, allowShutdown: true);
        var (allowed, flags) = await OpenAsync(open, HostTokenKind.Browser);
        using var closingToo = allowed;
        Assert.That(flags, Is.EqualTo(EveryFlag));
        Assert.That(await CallAsync(allowed, "host.shutdown"), Is.Null);
    }

    [Test]
    public async Task A_deny_by_default_hook_refuses_the_kits_own_methods_and_unknown_names()
    {
        await using var host = await StartAsync(call => ValueTask.FromResult(
            call.Session.TokenKind == HostTokenKind.Launch || call.Method is "gallery.items.list"));
        host.Service<IElectronState>().Set("gallery.items", new JsonObject());

        var (browser, flags) = await OpenAsync(host, HostTokenKind.Browser);
        using var closing = browser;
        Assert.That(flags, Is.EqualTo(new[] { "cancel" }));
        foreach (var method in new[]
        {
            "host.info", "host.shutdown", "state.subscribe", "state.unsubscribe", "state.resume", "gallery.export", "gallery.nope", "event.*",
        })
        {
            Assert.That(await CallAsync(browser, method), Is.EqualTo(JsonRpcErrorCodes.Forbidden), method);
        }

        host.Service<IElectronEvents>().Publish("toast");
        Assert.That(await CallAsync(browser, "gallery.items.list"), Is.Null, "the listed method runs, and no event came before its answer");

        var (launch, launchFlags) = await OpenAsync(host, HostTokenKind.Launch);
        using var closingToo = launch;
        Assert.That(launchFlags, Is.EqualTo(EveryFlag));
        Assert.That(await CallAsync(launch, "host.info"), Is.Null);
    }

    [Test]
    public async Task Resume_is_not_offered_when_subscribing_is_refused()
    {
        await using var host = await StartAsync(call => ValueTask.FromResult(call.Method != "state.subscribe"));
        var (socket, flags) = await OpenAsync(host, HostTokenKind.Launch);
        using var closing = socket;

        Assert.That(flags, Is.EqualTo(new[] { "cancel", "events", "shutdown" }));
        Assert.That(await CallAsync(socket, "state.resume"), Is.EqualTo(JsonRpcErrorCodes.MethodNotFound));
    }

    [Test]
    public async Task The_role_is_known_when_the_capabilities_are_decided()
    {
        await using var host = await StartAsync(call => ValueTask.FromResult(call.Role != "remote" || call.Method != "host.shutdown"));
        var (remote, flags) = await OpenAsync(host, HostTokenKind.Launch, "remote");
        using var closing = remote;

        Assert.That(flags, Is.EqualTo(EveryFlag.Except(["shutdown"])));
        Assert.That(await CallAsync(remote, "host.shutdown"), Is.EqualTo(JsonRpcErrorCodes.Forbidden));
    }

    [Test]
    public async Task A_hook_that_throws_refuses_the_call()
    {
        await using var host = await StartAsync(call => call.Method switch
        {
            "gallery.items.list" => throw new InvalidOperationException("broken"),
            "host.info" => RequireRole(call),
            _ => ValueTask.FromResult(true),
        });
        var (socket, _) = await OpenAsync(host, HostTokenKind.Launch);
        using var closing = socket;

        Assert.That(await CallAsync(socket, "gallery.items.list"), Is.EqualTo(JsonRpcErrorCodes.Forbidden));
        Assert.That(await CallAsync(socket, "host.info"), Is.EqualTo(JsonRpcErrorCodes.Forbidden));
    }

    private static ValueTask<bool> RequireRole(HostCallContext call)
    {
        call.RequireRole("admin");
        return ValueTask.FromResult(true);
    }

    private static Task<ElectronTestHost> StartAsync(Func<HostCallContext, ValueTask<bool>>? authorize, bool allowShutdown = false) =>
        ElectronTestHost.StartAsync(
            configure: options =>
            {
                options.AuthorizeCall = authorize;
                options.BrowserSessions.Enabled = true;
                options.BrowserSessions.AllowShutdown = allowShutdown;
            },
            map: app => app.MapHostMethods<GalleryMethods>());

    /// <summary>Says hello with that kind of token and returns the capabilities the host offered.</summary>
    private static async Task<(WebSocket Socket, string[] Flags)> OpenAsync(
        ElectronTestHost host, HostTokenKind kind, string role = "electron")
    {
        var token = kind == HostTokenKind.Browser ? host.Service<IBridgeSessionIssuer>().Issue("visitor").Token : host.Token;
        var socket = await host.ConnectAsync();
        var hello = await RequestAsync(socket, "session.hello", new JsonObject
        {
            ["token"] = token,
            ["protocolVersion"] = 1,
            ["client"] = "test",
            ["clientVersion"] = "1.0.0",
            ["role"] = role,
            ["capabilities"] = new JsonArray([.. EveryFlag.Select(flag => (JsonNode)flag)]),
        });
        return (socket, [.. hello["result"]!["capabilities"]!.AsArray().Select(flag => (string)flag!)]);
    }

    /// <summary>The error code the call answered, or null for a result.</summary>
    private static async Task<int?> CallAsync(WebSocket socket, string method) =>
        (int?)(await RequestAsync(socket, method, []))["error"]?["code"];

    private static async Task<JsonObject> RequestAsync(WebSocket socket, string method, JsonObject parameters)
    {
        await ElectronTestHost.SendAsync(
            socket, new JsonObject { ["jsonrpc"] = "2.0", ["id"] = 1, ["method"] = method, ["params"] = parameters }.ToJsonString());
        var received = await ElectronTestHost.ReceiveAsync(socket, TimeSpan.FromSeconds(5));
        Assert.That(received.Message?["id"], Is.Not.Null, $"{method} got {received.Message?.ToJsonString() ?? $"close {received.CloseCode}"}");
        return (JsonObject)received.Message!;
    }
}
