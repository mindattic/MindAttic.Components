using __APP__.Contract;
using MindAttic.Components.Electron.Host;

namespace __APP__.UiHost;

/// <summary>The contract's methods (contract.ts in the Electron app); <c>app.greet</c> counts into <c>app.status</c>.</summary>
public sealed class AppMethods(IElectronState state) : I__CONTRACT__Methods
{
    public Task<AppGreetResult> AppGreetAsync(AppGreetParams parameters, CancellationToken cancellationToken)
    {
        state.Update<AppStatusState>(__CONTRACT__StatePaths.AppStatus, status =>
            status is null
                ? new AppStatusState(DateTimeOffset.UtcNow.ToString("O"), 1)
                : status with { Greetings = status.Greetings + 1 });
        return Task.FromResult(new AppGreetResult($"Hello, {parameters.Name}."));
    }
}
