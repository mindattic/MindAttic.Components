using System.Text.Json.Nodes;
using Echo.Contract;
using MindAttic.Components.Electron.Host.Testing;
using NUnit.Framework;

namespace MindAttic.Components.Electron.Host.Tests;

/// <summary>The generated echo contract (Echo.Contract.g.cs and Echo.Methods.g.cs, from samples/echo.contract.ts) bound to the host.</summary>
[TestFixture]
public sealed class ContractBindingTests
{
    [Test]
    public void EveryContractMethodHasItsWireName()
    {
        var names = ContractBinding.MethodNames(typeof(IEchoMethods));

        Assert.That(names.Keys, Is.EquivalentTo(new[] { EchoMethodNames.Say, EchoMethodNames.HistoryClear, EchoMethodNames.StatsGet }));
        Assert.That(names[EchoMethodNames.Say].Name, Is.EqualTo(nameof(IEchoMethods.SayAsync)));
        Assert.That(names[EchoMethodNames.HistoryClear].Name, Is.EqualTo(nameof(IEchoMethods.HistoryClearAsync)));
        Assert.That(names[EchoMethodNames.StatsGet].Name, Is.EqualTo(nameof(IEchoMethods.StatsGetAsync)));
    }

    [Test]
    public async Task AddContractRegistersEveryMethod()
    {
        await using var host = await StartEchoHostAsync();

        Assert.That(host.Service<MethodRegistry>().Names, Is.SupersetOf(new[] { "echo.say", "echo.history.clear", "echo.stats.get" }));
    }

    [Test]
    public async Task ContractCallReturnsItsTypedResult()
    {
        await using var host = await StartEchoHostAsync();
        var (socket, _) = await host.HelloAsync();
        using (socket)
        {
            await ElectronTestHost.SendAsync(socket, """{"jsonrpc":"2.0","id":2,"method":"echo.say","params":{"text":"hi","level":"warning"}}""");
            var response = (await ElectronTestHost.ReceiveAsync(socket, TimeSpan.FromSeconds(5))).Message!;

            Assert.That((int)response["id"]!, Is.EqualTo(2));
            Assert.That((string?)response["result"]!["text"], Is.EqualTo("hi"));
            Assert.That((string?)response["result"]!["level"], Is.EqualTo("warning"));
            Assert.That(response["result"]!.AsObject().ContainsKey("repeat"), Is.False, "a null optional field is not written");
        }
    }

    [Test]
    public async Task ContractParamsAreChecked()
    {
        await using var host = await StartEchoHostAsync();
        var (socket, _) = await host.HelloAsync();
        using (socket)
        {
            await ElectronTestHost.SendAsync(socket, """{"jsonrpc":"2.0","id":2,"method":"echo.say","params":{"text":5}}""");
            var error = (await ElectronTestHost.ReceiveAsync(socket, TimeSpan.FromSeconds(5))).Message!["error"]!;

            Assert.That((int)error["code"]!, Is.EqualTo(JsonRpcErrorCodes.InvalidParams));
            Assert.That(error["data"]!["fields"]!.AsArray().Select(f => (string?)f), Is.EqualTo(new[] { "text" }));
        }
    }

    private static Task<ElectronTestHost> StartEchoHostAsync() =>
        ElectronTestHost.StartAsync(build: builder => builder.AddContract<IEchoMethods, EchoMethods>());

    private sealed class EchoMethods : IEchoMethods
    {
        public Task<EchoMessage> SayAsync(EchoSayParams parameters, CancellationToken cancellationToken) =>
            Task.FromResult(new EchoMessage(
                "m-1",
                parameters.Text,
                (EchoMessageLevel)(int)(parameters.Level ?? EchoSayParamsLevel.Info),
                "2026-12-07T10:00:00Z",
                parameters.Repeat));

        public Task<EchoHistoryClearResult> HistoryClearAsync(EchoHistoryClearParams parameters, CancellationToken cancellationToken) =>
            Task.FromResult(new EchoHistoryClearResult(0));

        public Task<EchoStatsGetResult> StatsGetAsync(EchoStatsGetParams parameters, CancellationToken cancellationToken) =>
            Task.FromResult(new EchoStatsGetResult(1, new Dictionary<string, long> { ["info"] = 1 }, 1.0, true, 1));
    }
}
