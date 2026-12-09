namespace MindAttic.Components.Maui;

/// <summary>
/// The app's commands, run by id, as runCommand in the Electron Shell: the definition's commands plus a "Go to
/// &lt;title&gt;" command per area (id "shell.area.&lt;id&gt;", category "View"). MaShell makes one, binds its keys
/// through MaShortcuts and gives it to every component under it as a cascading MaCommandRegistry.
/// </summary>
public sealed class MaCommandRegistry
{
    /// <summary>The definition's commands and its areas' commands, run through <paramref name="navigator"/>.</summary>
    public MaCommandRegistry(MaAppDefinition app, MaNavigator navigator)
    {
        var areas = app.Areas.Select(area => new MaCommand
        {
            Id = MaAppDefinition.AreaCommandId(area),
            Title = $"Go to {area.Title}",
            Category = "View",
            Icon = area.Icon,
            Accelerator = area.Accelerator,
            Order = area.Order,
            Run = () =>
            {
                navigator.OpenArea(area.Id);
                return Task.CompletedTask;
            },
        });
        Commands = [.. areas, .. app.Commands];
        Shortcuts = app.Shortcuts;
    }

    /// <summary>Every command: the areas' first, then the contributed ones in order.</summary>
    public IReadOnlyList<MaCommand> Commands { get; }

    /// <summary>Every key, as the definition binds them.</summary>
    public IReadOnlyList<MaShortcutBinding> Shortcuts { get; }

    /// <summary>Raised when a run is refused because the command is disabled, with the reason.</summary>
    public event Action<MaCommandResult>? Refused;

    /// <summary>The command with the id, or null.</summary>
    public MaCommand? Find(string id) => Commands.FirstOrDefault(command => command.Id == id);

    /// <summary>Whether the command is enabled now.</summary>
    public static bool IsEnabled(MaCommand command) => command.Enabled?.Invoke() != false;

    /// <summary>Why the command is disabled: its DisabledReason, else "&lt;Title&gt; is not available now."</summary>
    public static string DisabledReasonOf(MaCommand command) => command.DisabledReason?.Invoke() ?? $"{command.Title} is not available now.";

    /// <summary>
    /// Runs the command: NotFound for an unknown id, NotApplicable when its When is false, Disabled (with the reason,
    /// also raised as Refused) when it is disabled, else Ran once its Run has finished. A Run that throws throws here.
    /// </summary>
    public async Task<MaCommandResult> RunAsync(string id)
    {
        if (Find(id) is not { } command) return new(id, MaCommandStatus.NotFound);
        if (command.When?.Invoke() == false) return new(id, MaCommandStatus.NotApplicable);
        if (!IsEnabled(command))
        {
            var refused = new MaCommandResult(id, MaCommandStatus.Disabled, DisabledReasonOf(command));
            Refused?.Invoke(refused);
            return refused;
        }
        await command.Run();
        return new(id, MaCommandStatus.Ran);
    }
}
