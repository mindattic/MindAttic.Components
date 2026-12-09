namespace MindAttic.Components.Maui;

/// <summary>
/// A command, as CommandContribution in the Electron Shell: anything the app can do by id, from a shortcut, a button
/// or another component through MaCommandRegistry.
/// </summary>
public sealed record MaCommand : MaContribution
{
    /// <summary>The command's name, e.g. "Save"; the default disabled reason names it.</summary>
    public required string Title { get; init; }

    /// <summary>Groups commands, e.g. "File".</summary>
    public string? Category { get; init; }

    /// <summary>An icon-font glyph.</summary>
    public string? Icon { get; init; }

    /// <summary>The key that runs it, in Electron's grammar, e.g. "CmdOrCtrl+Shift+P".</summary>
    public string? Accelerator { get; init; }

    /// <summary>Where the accelerator fires: "global" (the window), "page" (focus in the page area) or "panel:&lt;id&gt;". Default "global".</summary>
    public string Scope { get; init; } = "global";

    /// <summary>Let a plain key fire while a text field has focus; a chord with Ctrl, Cmd or Alt always does. Default false.</summary>
    public bool AllowInInputs { get; init; }

    /// <summary>What the command does.</summary>
    public required Func<Task> Run { get; init; }

    /// <summary>Default: always enabled. A disabled command does not run; running it is refused with DisabledReason.</summary>
    public Func<bool>? Enabled { get; init; }

    /// <summary>Why the command is disabled, said when running it is refused. Default: "&lt;Title&gt; is not available now."</summary>
    public Func<string>? DisabledReason { get; init; }

    /// <summary>Whether the command applies now; when false its accelerator does nothing. Default: always.</summary>
    public Func<bool>? When { get; init; }
}

/// <summary>A key bound to a command: the command's own accelerator or a key map entry, with the command's scope.</summary>
/// <param name="CommandId">The command it runs.</param>
/// <param name="Accelerator">As written, in Electron's grammar.</param>
/// <param name="Scope">"global", "page" or "panel:&lt;id&gt;".</param>
/// <param name="AllowInInputs">Fires while a text field has focus.</param>
public sealed record MaShortcutBinding(string CommandId, string Accelerator, string Scope, bool AllowInInputs);

/// <summary>Thrown by Define when two keys claim one chord in one scope, naming both commands.</summary>
public sealed class MaDuplicateShortcutException(string accelerator, string scope, string first, string second)
    : InvalidOperationException($"Duplicate accelerator \"{accelerator}\" in scope \"{scope}\": claimed by command \"{first}\" and by command \"{second}\".");

/// <summary>Thrown by Define when a key map entry names a command no contribution declares.</summary>
public sealed class MaUnknownCommandException(string accelerator, string commandId)
    : InvalidOperationException($"The key map binds \"{accelerator}\" to the command \"{commandId}\", which no contribution declares.");

/// <summary>What running a command did.</summary>
public enum MaCommandStatus
{
    /// <summary>It ran.</summary>
    Ran,

    /// <summary>It is disabled; Reason says why.</summary>
    Disabled,

    /// <summary>Its When is false, so it does not apply now.</summary>
    NotApplicable,

    /// <summary>No command has the id.</summary>
    NotFound,
}

/// <summary>The outcome of MaCommandRegistry.RunAsync.</summary>
/// <param name="CommandId">The id asked for.</param>
/// <param name="Status">What happened.</param>
/// <param name="Reason">Why it did not run, for Disabled.</param>
public sealed record MaCommandResult(string CommandId, MaCommandStatus Status, string? Reason = null);
