using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace MindAttic.Components.Electron.Host.Testing;

/// <summary>
/// An in-memory Electron host: <see cref="ElectronHostExtensions.AddElectronHost"/> and
/// <see cref="ElectronHostExtensions.MapElectronHost"/> on a TestServer, with a launch token the test knows.
/// Its defaults are the protocol fixtures' values (Gallery, Gallery.UiHost, <see cref="FixtureToken"/>, a 500 ms
/// hello timeout); an app's UiHost test overrides them through <c>configure</c> and <c>token</c>.
/// </summary>
public sealed class ElectronTestHost : IAsyncDisposable
{
    /// <summary>The launch token the protocol fixtures use, the default for <see cref="StartAsync"/>.</summary>
    public const string FixtureToken = "FIXTURE_TOKEN_not_a_secret_0123456789abcdef";

    /// <summary>The fixtures' app name, the default <see cref="ElectronHostOptions.AppName"/>.</summary>
    public const string FixtureAppName = "Gallery";

    /// <summary>The fixtures' host name, the default <see cref="ElectronHostOptions.HostName"/>.</summary>
    public const string FixtureHostName = "Gallery.UiHost";

    /// <summary>The default <see cref="ElectronHostOptions.HelloTimeout"/>, short so hello-timeout tests finish fast.</summary>
    public static readonly TimeSpan FixtureHelloTimeout = TimeSpan.FromMilliseconds(500);

    private ElectronTestHost(WebApplication app, string token)
    {
        App = app;
        Token = token;
    }

    /// <summary>The running application.</summary>
    public WebApplication App { get; }

    /// <summary>The launch token clients authenticate with in <c>session.hello</c>.</summary>
    public string Token { get; }

    /// <summary>The options the host was built with, after <c>configure</c>.</summary>
    public ElectronHostOptions Options => Service<ElectronHostOptions>();

    /// <summary>A service from the host's container.</summary>
    public T Service<T>() where T : notnull => App.Services.GetRequiredService<T>();

    /// <summary>
    /// Builds and starts the host. <paramref name="configure"/> runs after the fixture defaults, so it can set
    /// <see cref="ElectronHostOptions.AppName"/>, <see cref="ElectronHostOptions.HostName"/>,
    /// <see cref="ElectronHostOptions.HelloTimeout"/> or any other option; <paramref name="build"/> registers the
    /// app's services (contracts, handlers); <paramref name="map"/> maps its methods after
    /// <see cref="ElectronHostExtensions.MapElectronHost"/>.
    /// </summary>
    public static async Task<ElectronTestHost> StartAsync(
        Action<ElectronHostOptions>? configure = null,
        Action<WebApplicationBuilder>? build = null,
        Action<WebApplication>? map = null,
        string token = FixtureToken)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.AddElectronHost(options =>
        {
            options.AppName = FixtureAppName;
            options.HostName = FixtureHostName;
            options.HostVersion = "1.0.0";
            options.UseMindAtticLog = false;
            options.HelloTimeout = FixtureHelloTimeout;
            configure?.Invoke(options);
        });
        builder.Services.AddSingleton(LaunchToken.FromValue(token));
        build?.Invoke(builder);

        var app = builder.Build();
        app.MapElectronHost();
        map?.Invoke(app);
        await app.StartAsync();
        return new ElectronTestHost(app, token);
    }

    /// <summary>Opens a WebSocket to the host's bridge path; nothing is sent yet.</summary>
    public Task<WebSocket> ConnectAsync() =>
        App.GetTestServer().CreateWebSocketClient().ConnectAsync(new Uri("ws://localhost" + Options.Path), CancellationToken.None);

    /// <summary>Sends one text frame.</summary>
    public static Task SendAsync(WebSocket socket, string text) =>
        socket.SendAsync(Encoding.UTF8.GetBytes(text), WebSocketMessageType.Text, true, CancellationToken.None);

    /// <summary>The next text frame as JSON, or the close the host sent.</summary>
    public static async Task<Received> ReceiveAsync(WebSocket socket, TimeSpan timeout)
    {
        using var cancellation = new CancellationTokenSource(timeout);
        var buffer = new byte[64 * 1024];
        using var message = new MemoryStream();
        while (true)
        {
            var result = await socket.ReceiveAsync(buffer, cancellation.Token);
            if (result.MessageType == WebSocketMessageType.Close)
            {
                return new Received(null, (int?)result.CloseStatus, result.CloseStatusDescription);
            }

            message.Write(buffer, 0, result.Count);
            if (result.EndOfMessage)
            {
                return new Received(JsonNode.Parse(message.ToArray()), null, null);
            }
        }
    }

    /// <summary>
    /// Connects and completes <c>session.hello</c> with <see cref="Token"/>; returns the socket and the hello result.
    /// <paramref name="role"/> is the hello <c>role</c> the session declares (e.g. <c>electron</c>, <c>chathost</c>,
    /// <c>test</c>), which <see cref="IHostCallContextAccessor"/> and <c>RequireRole</c> see; null sends none.
    /// </summary>
    public async Task<(WebSocket Socket, JsonObject Hello)> HelloAsync(string? role = null, string client = "electron-bridge")
    {
        var parameters = new JsonObject
        {
            ["token"] = Token,
            ["protocolVersion"] = 1,
            ["client"] = client,
            ["clientVersion"] = "1.0.0",
            ["capabilities"] = new JsonArray("cancel", "state", "state.patch", "state.resume", "events", "shutdown"),
        };
        if (role is not null)
        {
            parameters["role"] = role;
        }

        var socket = await ConnectAsync();
        var hello = new JsonObject { ["jsonrpc"] = "2.0", ["id"] = 1, ["method"] = "session.hello", ["params"] = parameters };
        await SendAsync(socket, hello.ToJsonString());
        var received = await ReceiveAsync(socket, TimeSpan.FromSeconds(5));
        return (socket, (JsonObject)received.Message!["result"]!);
    }

    /// <summary>Stops and disposes the host.</summary>
    public async ValueTask DisposeAsync()
    {
        await App.StopAsync();
        await App.DisposeAsync();
    }

    /// <summary>One frame read by <see cref="ReceiveAsync"/>: a JSON message, or the close code and reason.</summary>
    /// <param name="Message">The text frame parsed as JSON, or null when the host closed the socket.</param>
    /// <param name="CloseCode">The close code, when the host closed the socket.</param>
    /// <param name="CloseReason">The close reason, when the host closed the socket.</param>
    public sealed record Received(JsonNode? Message, int? CloseCode, string? CloseReason);
}
