using Echo.Contract;
using MindAttic.Components.Electron.Host;

namespace Echo.UiHost;

/// <summary>
/// The echo contract's methods. <c>echo.say</c> takes one second per <c>repeat</c>, so a client can cancel it or
/// let it time out; each said message is appended to <c>echo.history</c> and published as the <c>said</c> event.
/// </summary>
public sealed class EchoMethods(IElectronState state, IElectronEvents events, TimeProvider time) : IEchoMethods
{
    public async Task<EchoMessage> SayAsync(EchoSayParams parameters, CancellationToken cancellationToken)
    {
        for (var i = 0; i < (parameters.Repeat ?? 0); i++)
        {
            await Task.Delay(TimeSpan.FromSeconds(1), time, cancellationToken);
        }

        EchoMessage? message = null;
        state.Update<EchoHistoryState>(EchoStatePaths.History, history =>
        {
            var current = history ?? new EchoHistoryState(0, []);
            message = new EchoMessage(
                $"m{current.Count + 1}",
                parameters.Text,
                (EchoMessageLevel)(int)(parameters.Level ?? EchoSayParamsLevel.Info),
                time.GetUtcNow().ToString("yyyy-MM-ddTHH:mm:ssZ", System.Globalization.CultureInfo.InvariantCulture),
                parameters.Repeat);
            return new EchoHistoryState(current.Count + 1, [.. current.Messages, message]);
        });
        events.Publish(EchoEventNames.Said, new SaidEvent(message!.Id, message.Text));
        return message;
    }

    public Task<EchoHistoryClearResult> HistoryClearAsync(EchoHistoryClearParams parameters, CancellationToken cancellationToken)
    {
        var cleared = state.Get<EchoHistoryState>(EchoStatePaths.History)?.Count ?? 0;
        state.Set(EchoStatePaths.History, new EchoHistoryState(0, []));
        return Task.FromResult(new EchoHistoryClearResult(cleared));
    }

    public Task<EchoStatsGetResult> StatsGetAsync(EchoStatsGetParams parameters, CancellationToken cancellationToken)
    {
        var messages = state.Get<EchoHistoryState>(EchoStatePaths.History)?.Messages ?? [];
        var byLevel = messages
            .GroupBy(m => m.Level.ToString().ToLowerInvariant())
            .ToDictionary(g => g.Key, g => (long)g.Count());
        var ratio = messages.Count == 0 ? 0 : (double)byLevel.GetValueOrDefault("info") / messages.Count;
        return Task.FromResult(new EchoStatsGetResult(messages.Count, byLevel, ratio, true, 1));
    }
}
