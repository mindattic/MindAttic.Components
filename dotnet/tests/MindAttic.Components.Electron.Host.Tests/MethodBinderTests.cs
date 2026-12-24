using System.Reflection;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using NUnit.Framework;

namespace MindAttic.Components.Electron.Host.Tests;

/// <summary>Binding params to a .NET method's own parameters, by name.</summary>
[TestFixture]
public sealed class MethodBinderTests
{
    [Test]
    public void CallsMadeAtTheSameTimeAllBind()
    {
        const int threads = 16;
        using var services = new ServiceCollection().BuildServiceProvider();
        var context = new HostCallContext(null!, "test", services, CancellationToken.None);
        var failures = new System.Collections.Concurrent.ConcurrentQueue<Exception>();

        // Freshly bound each round: only a method's first calls can race.
        for (var round = 0; round < 100; round++)
        {
            var handlers = new[] { nameof(Join), nameof(JoinOptional), nameof(JoinReversed) }
                .Select(name => MethodBinder.Bind(MethodOf(name), _ => null, services))
                .ToArray();
            using var start = new Barrier(threads);
            var workers = Enumerable.Range(0, threads).Select(i => new Thread(() =>
            {
                start.SignalAndWait();
                try
                {
                    var result = handlers[i % handlers.Length](context, new JsonObject { ["a"] = "1", ["b"] = "2" });
                    Assert.That((string?)result.AsTask().GetAwaiter().GetResult(), Is.EqualTo("12"));
                }
                catch (Exception ex)
                {
                    failures.Enqueue(ex);
                }
            })).ToArray();
            Array.ForEach(workers, w => w.Start());
            Array.ForEach(workers, w => w.Join());
        }

        Assert.That(failures, Is.Empty);
    }

    [Test]
    public async Task OnlyANullableParameterMayBeNullOrMissing()
    {
        using var services = new ServiceCollection().BuildServiceProvider();
        var context = new HostCallContext(null!, "test", services, CancellationToken.None);
        var handler = MethodBinder.Bind(MethodOf(nameof(JoinOptional)), _ => null, services);

        Assert.That((string?)await handler(context, new JsonObject { ["a"] = "1", ["b"] = null }), Is.EqualTo("1"));
        Assert.That((string?)await handler(context, new JsonObject { ["a"] = "1" }), Is.EqualTo("1"));
        var isNull = Assert.ThrowsAsync<ParamsBindingException>(async () => await handler(context, new JsonObject { ["a"] = null }));
        var isMissing = Assert.ThrowsAsync<ParamsBindingException>(async () => await handler(context, new JsonObject()));
        Assert.That(isNull!.Fields, Is.EqualTo(new[] { "a" }));
        Assert.That(isMissing!.Fields, Is.EqualTo(new[] { "a" }));
    }

    private static MethodInfo MethodOf(string name) =>
        typeof(MethodBinderTests).GetMethod(name, BindingFlags.NonPublic | BindingFlags.Static)!;

    private static string Join(string a, string b) => a + b;

    private static string JoinOptional(string a, string? b) => a + b;

    private static string JoinReversed(string? a, string b) => a + b;
}
