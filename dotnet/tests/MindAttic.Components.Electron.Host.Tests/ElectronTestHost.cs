using System.Net.WebSockets;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace MindAttic.Components.Electron.Host.Tests;

/// <summary>An in-memory Electron host (TestServer) named as the fixtures name it, with the fixture token.</summary>
internal sealed class ElectronTestHost : IAsyncDisposable
{
    public const string Token = "FIXTURE_TOKEN_not_a_secret_0123456789abcdef";

    private ElectronTestHost(WebApplication app) => App = app;

    public WebApplication App { get; }

    public T Service<T>() where T : notnull => App.Services.GetRequiredService<T>();

    public static async Task<ElectronTestHost> StartAsync(
        Action<ElectronHostOptions>? configure = null,
        Action<WebApplicationBuilder>? build = null,
        Action<WebApplication>? map = null)
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.AddElectronHost(options =>
        {
            options.AppName = "Gallery";
            options.HostName = "Gallery.UiHost";
            options.HostVersion = "1.0.0";
            options.UseMindAtticLog = false;
            options.HelloTimeout = TimeSpan.FromMilliseconds(500);
            configure?.Invoke(options);
        });
        builder.Services.AddSingleton(LaunchToken.FromValue(Token));
        build?.Invoke(builder);

        var app = builder.Build();
        app.MapElectronHost();
        map?.Invoke(app);
        await app.StartAsync();
        return new ElectronTestHost(app);
    }

    public Task<WebSocket> ConnectAsync() =>
        App.GetTestServer().CreateWebSocketClient().ConnectAsync(new Uri("ws://localhost/bridge"), CancellationToken.None);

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

    /// <summary>Connects and completes the fixture hello; returns the socket and the hello result.</summary>
    public async Task<(WebSocket Socket, JsonObject Hello)> HelloAsync()
    {
        var socket = await ConnectAsync();
        await SendAsync(socket, $$$"""{"jsonrpc":"2.0","id":1,"method":"session.hello","params":{"token":"{{{Token}}}","protocolVersion":1,"client":"electron-bridge","clientVersion":"1.0.0","capabilities":["cancel","state","state.patch","state.resume","events","shutdown"]}}""");
        var received = await ReceiveAsync(socket, TimeSpan.FromSeconds(5));
        return (socket, (JsonObject)received.Message!["result"]!);
    }

    public async ValueTask DisposeAsync()
    {
        await App.StopAsync();
        await App.DisposeAsync();
    }

    internal sealed record Received(JsonNode? Message, int? CloseCode, string? CloseReason);
}

/// <summary>Applies RFC 6902 operations, to compare patches by their effect.</summary>
internal static class JsonPatch
{
    public static JsonNode? Apply(JsonNode? document, JsonArray ops)
    {
        var root = document?.DeepClone();
        foreach (var op in ops.Cast<JsonObject>())
        {
            var path = (string)op["path"]!;
            switch ((string)op["op"]!)
            {
                case "add":
                    root = Add(root, path, op["value"]?.DeepClone());
                    break;
                case "remove":
                    root = Remove(root, path);
                    break;
                case "replace":
                    root = Add(Remove(root, path), path, op["value"]?.DeepClone());
                    break;
                case "move":
                    var moved = Get(root, (string)op["from"]!)?.DeepClone();
                    root = Add(Remove(root, (string)op["from"]!), path, moved);
                    break;
                case "copy":
                    root = Add(root, path, Get(root, (string)op["from"]!)?.DeepClone());
                    break;
                case "test":
                    if (!JsonNode.DeepEquals(Get(root, path), op["value"]))
                    {
                        throw new InvalidOperationException($"test failed at {path}");
                    }

                    break;
                default:
                    throw new InvalidOperationException($"unknown op {op["op"]}");
            }
        }

        return root;
    }

    private static string[] Tokens(string pointer) =>
        pointer.Length == 0 ? [] : [.. pointer[1..].Split('/').Select(t => t.Replace("~1", "/").Replace("~0", "~"))];

    private static JsonNode? Get(JsonNode? root, string pointer)
    {
        var node = root;
        foreach (var token in Tokens(pointer))
        {
            node = node is JsonArray array ? array[int.Parse(token)] : node![token];
        }

        return node;
    }

    private static JsonNode? Add(JsonNode? root, string pointer, JsonNode? value)
    {
        var tokens = Tokens(pointer);
        if (tokens.Length == 0)
        {
            return value;
        }

        var parent = Parent(root, tokens);
        var last = tokens[^1];
        if (parent is JsonArray array)
        {
            if (last == "-")
            {
                array.Add(value);
            }
            else
            {
                array.Insert(int.Parse(last), value);
            }
        }
        else
        {
            parent![last] = value;
        }

        return root;
    }

    private static JsonNode? Remove(JsonNode? root, string pointer)
    {
        var tokens = Tokens(pointer);
        if (tokens.Length == 0)
        {
            return null;
        }

        var parent = Parent(root, tokens);
        if (parent is JsonArray array)
        {
            array.RemoveAt(int.Parse(tokens[^1]));
        }
        else
        {
            ((JsonObject)parent!).Remove(tokens[^1]);
        }

        return root;
    }

    private static JsonNode? Parent(JsonNode? root, string[] tokens) =>
        tokens.Length == 1
            ? root
            : Get(root, "/" + string.Join('/', tokens[..^1].Select(t => t.Replace("~", "~0").Replace("/", "~1"))));
}
