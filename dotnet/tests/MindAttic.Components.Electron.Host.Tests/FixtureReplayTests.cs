using System.Net.WebSockets;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using MindAttic.Components.Electron.Host.Testing;
using NUnit.Framework;

namespace MindAttic.Components.Electron.Host.Tests;

/// <summary>
/// Replays every golden fixture of the Bridge (protocol/fixtures, PROTOCOL.md) against an in-memory host. Client
/// frames are sent as written; server frames are compared as JSON values under the fixture README's matching rules
/// (varying keys ignored, errors by code and data keys, patches by their effect). A server frame no client frame
/// causes (an event, a state change, a restart) is first made to happen on the host.
/// </summary>
[TestFixture]
public sealed class FixtureReplayTests
{
    private static readonly string FixtureDirectory = Path.Combine(AppContext.BaseDirectory, "fixtures");

    private static readonly HashSet<string> VaryingKeys = ["pid", "sessionId", "epoch", "hostVersion", "startedAt", "port", "tokenHash"];

    /// <summary>Fixtures that show client rules a correct host never produces.</summary>
    private static readonly Dictionary<string, string> ClientOnly = new()
    {
        ["state-gap-resnapshot"] = "the host never sends a gap; the client's gap rule is checked on the Bridge side",
        ["too-far-behind"] = "needs a reader that stops draining; TestServer sockets buffer without back-pressure",
    };

    private static readonly TimeSpan FrameTimeout = TimeSpan.FromSeconds(5);

    public static IEnumerable<TestCaseData> SocketFixtures() =>
        Directory.EnumerateFiles(FixtureDirectory, "*.json")
            .Select(path => (Name: Path.GetFileNameWithoutExtension(path), Json: JsonNode.Parse(File.ReadAllText(path))!))
            .Where(f => f.Json["frames"] is JsonArray)
            .OrderBy(f => f.Name, StringComparer.Ordinal)
            .Select(f => new TestCaseData(f.Name).SetName($"Replay({f.Name})"));

    [TestCaseSource(nameof(SocketFixtures))]
    public async Task Replay(string name)
    {
        if (ClientOnly.TryGetValue(name, out var reason))
        {
            Assert.Ignore(reason);
        }

        var fixture = JsonNode.Parse(await File.ReadAllTextAsync(Path.Combine(FixtureDirectory, name + ".json")))!;
        var frames = fixture["frames"]!.AsArray().Cast<JsonObject>().ToList();
        var arrangement = Arrangements.GetValueOrDefault(name) ?? new Arrangement();

        await using var host = await ElectronTestHost.StartAsync(
            configure: arrangement.Options,
            build: builder => builder.Services.AddScoped<GalleryMethods>(),
            map: app => app.MapHostMethods<GalleryMethods>());
        var state = host.Service<IElectronState>();
        arrangement.Seed?.Invoke(state);

        using var socket = await host.ConnectAsync();
        var actualEpoch = host.Service<IElectronHostInfo>().Epoch;
        var fixtureEpoch = (string?)frames.FirstOrDefault(f => f["message"]?["result"]?["epoch"] is not null)?["message"]?["result"]?["epoch"];
        var mirror = new Dictionary<string, JsonNode?>(arrangement.ClientHolds ?? [], StringComparer.Ordinal);
        var methods = new Dictionary<string, string>(StringComparer.Ordinal);
        var replaying = false;

        foreach (var frame in frames)
        {
            if ((string)frame["from"]! == "client")
            {
                replaying = false;
                if (frame["raw"] is { } raw)
                {
                    await ElectronTestHost.SendAsync(socket, (string)raw!);
                    continue;
                }

                var message = frame["message"]!.DeepClone();
                if (message is JsonObject request && request["id"] is { } id && request["method"] is { } method)
                {
                    methods[id.ToJsonString()] = (string)method!;
                }

                var text = message.ToJsonString();
                if (fixtureEpoch is not null)
                {
                    text = text.Replace($"\"{fixtureEpoch}\"", $"\"{actualEpoch}\"", StringComparison.Ordinal);
                }

                await ElectronTestHost.SendAsync(socket, text);
                continue;
            }

            if (frame["close"] is JsonObject close)
            {
                var closed = await NextAsync(socket);
                Assert.That(closed.CloseCode, Is.EqualTo((int)close["code"]!), $"{name}: close code");
                if ((int)close["code"]! == HostCloseCodes.ProtocolMismatch)
                {
                    Assert.That(JsonNode.DeepEquals(JsonNode.Parse(closed.CloseReason!), JsonNode.Parse((string)close["reason"]!)), Is.True, $"{name}: 4426 reason");
                }

                continue;
            }

            var expected = (JsonObject)frame["message"]!;
            Trigger(expected, replaying, host, state);
            var received = await NextAsync(socket);
            Assert.That(received.Message, Is.Not.Null, $"{name}: expected {expected.ToJsonString()} but the socket closed ({received.CloseCode})");
            var actual = (JsonObject)received.Message!;

            if (expected["id"] is { } responseId && methods.TryGetValue(responseId.ToJsonString(), out var answered) && answered == "state.resume")
            {
                replaying = true;
            }

            Compare(name, expected, actual, mirror);
        }
    }

    [Test]
    public async Task DiscoveryFileMatchesFixture()
    {
        var fixture = JsonNode.Parse(await File.ReadAllTextAsync(Path.Combine(FixtureDirectory, "discovery-file.json")))!;
        var content = (JsonObject)fixture["file"]!["content"]!;
        var document = new DiscoveryDocument(1, 1, "Gallery.UiHost", "1.0.0", 4242, "2026-12-07T10:00:00Z", 51234, "/bridge", "e7f3a9c1",
            LaunchToken.ComputeHash(ElectronTestHost.FixtureToken));

        var written = JsonSerializer.SerializeToNode(document, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.That(JsonNode.DeepEquals(written, content), Is.True, written!.ToJsonString());
        Assert.That(LaunchToken.FromValue(ElectronTestHost.FixtureToken).Verify(ElectronTestHost.FixtureToken), Is.True);
    }

    /// <summary>Makes a server frame that no client frame causes happen on the host.</summary>
    private static void Trigger(JsonObject expected, bool replaying, ElectronTestHost host, IElectronState state)
    {
        if (expected.ContainsKey("id"))
        {
            return;
        }

        var method = (string)expected["method"]!;
        var parameters = expected["params"]!.AsObject();
        if (method.StartsWith("event.", StringComparison.Ordinal))
        {
            host.Service<IElectronEvents>().Publish(method["event.".Length..], parameters.DeepClone());
        }
        else if (method == "host.shuttingDown")
        {
            host.Service<IElectronHostLifetime>().Shutdown((string)parameters["reason"]!, (bool)parameters["restart"]!);
        }
        else if (method == "state.patch" && !replaying)
        {
            var path = (string)parameters["path"]!;
            state.Set(path, JsonPatch.Apply(state.Get(path), parameters["ops"]!.AsArray()));
        }
    }

    private static void Compare(string name, JsonObject expected, JsonObject actual, Dictionary<string, JsonNode?> mirror)
    {
        if (expected["error"] is JsonObject expectedError)
        {
            var actualError = actual["error"] as JsonObject;
            Assert.That(actualError, Is.Not.Null, $"{name}: expected an error, got {actual.ToJsonString()}");
            Assert.That(JsonNode.DeepEquals(actual["id"], expected["id"]), Is.True, $"{name}: error id");
            Assert.That((int)actualError!["code"]!, Is.EqualTo((int)expectedError["code"]!), $"{name}: error code");
            Assert.That(Keys(actualError["data"]), Is.EqualTo(Keys(expectedError["data"])), $"{name}: error data keys");
            return;
        }

        var method = (string?)expected["method"];
        if (method == "state.patch")
        {
            Assert.That((string?)actual["method"], Is.EqualTo("state.patch"), $"{name}: {actual.ToJsonString()}");
            var path = (string)expected["params"]!["path"]!;
            Assert.That((string?)actual["params"]!["path"], Is.EqualTo(path), $"{name}: patch path");
            Assert.That((long)actual["params"]!["seq"]!, Is.EqualTo((long)expected["params"]!["seq"]!), $"{name}: patch seq");
            var before = mirror.GetValueOrDefault(path);
            var wanted = JsonPatch.Apply(before, expected["params"]!["ops"]!.AsArray());
            var got = JsonPatch.Apply(before, actual["params"]!["ops"]!.AsArray());
            Assert.That(JsonNode.DeepEquals(got, wanted), Is.True, $"{name}: patch {actual.ToJsonString()} does not have the effect of {expected.ToJsonString()}");
            mirror[path] = wanted;
            return;
        }

        if (method == "state.snapshot")
        {
            mirror[(string)expected["params"]!["path"]!] = expected["params"]!["value"]!.DeepClone();
        }

        var normalizedExpected = Normalize(expected);
        var normalizedActual = Normalize(actual);
        Assert.That(JsonNode.DeepEquals(normalizedActual, normalizedExpected), Is.True,
            $"{name}: expected {normalizedExpected!.ToJsonString()} but got {normalizedActual!.ToJsonString()}");
    }

    private static JsonNode? Normalize(JsonNode? node)
    {
        switch (node)
        {
            case JsonObject obj:
                var copy = new JsonObject();
                foreach (var (key, value) in obj)
                {
                    if (!VaryingKeys.Contains(key))
                    {
                        copy[key] = Normalize(value);
                    }
                }

                return copy;
            case JsonArray array:
                return new JsonArray([.. array.Select(Normalize)]);
            default:
                return node?.DeepClone();
        }
    }

    private static string[] Keys(JsonNode? data) =>
        data is JsonObject obj ? [.. obj.Select(p => p.Key).Order(StringComparer.Ordinal)] : [];

    private static async Task<ElectronTestHost.Received> NextAsync(WebSocket socket) =>
        await ElectronTestHost.ReceiveAsync(socket, FrameTimeout);

    /// <summary>Host state and settings a fixture assumes before its first frame.</summary>
    private sealed record Arrangement(
        Action<ElectronHostOptions>? Options = null,
        Action<IElectronState>? Seed = null,
        Dictionary<string, JsonNode?>? ClientHolds = null);

    private static readonly JsonNode ItemsAtSix = JsonNode.Parse("""{"count":2,"items":[{"id":"i-1","name":"First"},{"id":"i-2","name":"Two"}]}""")!;

    private static readonly Dictionary<string, Arrangement> Arrangements = new()
    {
        ["state-subscribe"] = new(Seed: state =>
            SeedTo(state, "gallery.items", 4, """{"count":1,"items":[{"id":"i-1","name":"One"}]}""")),
        ["state-unsubscribe"] = new(Seed: state =>
            SeedTo(state, "gallery.items", 1, """{"count":0,"items":[]}""")),
        ["resume"] = new(
            Options: options => options.PatchWindow = 2,
            Seed: state =>
            {
                SeedTo(state, "gallery.items", 6, ItemsAtSix.ToJsonString());
                state.Set("gallery.items", JsonNode.Parse("""{"count":1,"items":[{"id":"i-1","name":"First"}]}"""));
                state.Set("gallery.items", JsonNode.Parse("""{"count":2,"items":[{"id":"i-1","name":"First"},{"id":"i-1","name":"First"}]}"""));
                SeedTo(state, "gallery.settings", 40, """{"theme":"cyberspace","density":"compact"}""");
            },
            ClientHolds: new() { ["gallery.items"] = ItemsAtSix.DeepClone() }),
        ["resume-new-epoch"] = new(Seed: state =>
            SeedTo(state, "gallery.items", 1, """{"count":1,"items":[{"id":"i-1","name":"First"}]}""")),
    };

    /// <summary>Drives <paramref name="path"/> through placeholder values so <paramref name="json"/> lands at <paramref name="seq"/>.</summary>
    private static void SeedTo(IElectronState state, string path, long seq, string json)
    {
        for (var step = 1; step < seq; step++)
        {
            state.Set(path, new JsonObject { ["seed"] = step });
        }

        state.Set(path, JsonNode.Parse(json));
        Assert.That(state.Seq(path), Is.EqualTo(seq));
    }
}

/// <summary>The Gallery methods the fixtures call.</summary>
public sealed class GalleryMethods
{
    [HostMethod("gallery.items.rename")]
    public object Rename(string itemId, string name) =>
        itemId == "i-404"
            ? throw new HostMethodException(JsonRpcErrorCodes.NotFound, $"There is no item {itemId}.", new { itemId })
            : new { itemId, name };

    [HostMethod("gallery.items.list")]
    public object List() => new { items = Array.Empty<object>() };

    [HostMethod("gallery.export")]
    public async Task<object> ExportAsync(string format, CancellationToken cancellationToken)
    {
        await Task.Delay(Timeout.Infinite, cancellationToken);
        return new { format };
    }
}
