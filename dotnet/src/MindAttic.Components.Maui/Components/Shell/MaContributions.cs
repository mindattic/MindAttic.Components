using Microsoft.AspNetCore.Components;

namespace MindAttic.Components.Maui;

/// <summary>
/// What every contribution has, as Contribution in the Electron Shell: an id unique among contributions of its kind
/// across the app and every plugin. A contribution is a plain object, so a feature folder or a plugin adds a page or
/// panel without editing the definition's file.
/// </summary>
public abstract record MaContribution
{
    /// <summary>Unique among contributions of its kind.</summary>
    public required string Id { get; init; }

    /// <summary>Sorts within its kind, lowest first; equal orders keep contribution order (the app, then each plugin).</summary>
    public int Order { get; init; }
}

/// <summary>What a routed page receives, as PageProps: its params and the navigator.</summary>
/// <param name="Params">The route's parameters: <c>:name</c> segments of the page's path, then the query string.</param>
/// <param name="Navigator">Moves the shell to another page or location.</param>
public sealed record MaPageContext(IReadOnlyDictionary<string, string> Params, MaNavigator Navigator);

/// <summary>A page: a sidebar entry and a route, as PageContribution.</summary>
public sealed record MaPageContribution : MaContribution
{
    public required string Title { get; init; }

    /// <summary>An icon-font glyph for the sidebar.</summary>
    public string? Icon { get; init; }

    /// <summary>The route, e.g. "/projects/:id"; <c>:name</c> segments become params. Default "/" + id.</summary>
    public string? Path { get; init; }

    /// <summary>List it in the sidebar. Default true; a detail page reached by Navigate sets false.</summary>
    public bool Sidebar { get; init; } = true;

    /// <summary>The id of the area it belongs to; its path is then under the area's path. Default: the first area, path unprefixed.</summary>
    public string? AreaId { get; init; }

    /// <summary>Stay mounted, hidden and inert, while another page shows. Default false: unmounted.</summary>
    public bool KeepAlive { get; init; }

    /// <summary>The page's content, given its params and the navigator.</summary>
    public required RenderFragment<MaPageContext> Component { get; init; }
}

/// <summary>A panel the user opens beside or below the page area, as PanelContribution.</summary>
public sealed record MaPanelContribution : MaContribution
{
    public required string Title { get; init; }

    /// <summary>An icon-font glyph for its status bar toggle; without one the toggle shows the title.</summary>
    public string? Icon { get; init; }

    /// <summary>Default Side.</summary>
    public MaPanelArea Area { get; init; } = MaPanelArea.Side;

    /// <summary>Open on first start. Default false.</summary>
    public bool DefaultOpen { get; init; }

    /// <summary>The id of the area it belongs to. Default: the first area.</summary>
    public string? AreaId { get; init; }

    public required RenderFragment Component { get; init; }
}

/// <summary>Which end of the status bar a status item sits at.</summary>
public enum MaStatusAlign
{
    Start,
    End,
}

/// <summary>An item in the status bar, as StatusItemContribution.</summary>
public sealed record MaStatusItemContribution : MaContribution
{
    /// <summary>Default Start.</summary>
    public MaStatusAlign Align { get; init; }

    public required RenderFragment Component { get; init; }
}

/// <summary>
/// A top-level area, as AreaConfig: a tab in the strip above the sidebar, with its own sidebar pages and panels. Its
/// pages' routes are under its path, so an address of one opens the area.
/// </summary>
public sealed record MaAreaContribution : MaContribution
{
    public required string Title { get; init; }

    /// <summary>An icon-font glyph before the tab's title.</summary>
    public string? Icon { get; init; }

    /// <summary>Switches to the area, in Electron's grammar, e.g. "CmdOrCtrl+1"; the "Go to &lt;title&gt;" command carries it and the tab's tooltip names it.</summary>
    public string? Accelerator { get; init; }

    /// <summary>The route prefix of its pages, e.g. "/code". Default "/" + id.</summary>
    public string? Path { get; init; }

    /// <summary>The id of the page the area opens on first. Default: its page at the area's path, else its first sidebar page.</summary>
    public string? DefaultPage { get; init; }

    /// <summary>Show the sidebar with the area's pages. Default true.</summary>
    public bool Sidebar { get; init; } = true;

    /// <summary>Once opened, stay mounted, hidden and inert, while another area shows, on the page it last showed. Default false.</summary>
    public bool KeepAlive { get; init; }

    /// <summary>Its pages; each takes this area's id as AreaId.</summary>
    public IReadOnlyList<MaPageContribution> Pages { get; init; } = [];

    /// <summary>Its panels; each takes this area's id as AreaId.</summary>
    public IReadOnlyList<MaPanelContribution> Panels { get; init; } = [];
}

/// <summary>Everything an app or a plugin can contribute, as Contributions.</summary>
public record MaContributions
{
    /// <summary>Top-level areas; without any the app has one sidebar and no tab strip.</summary>
    public IReadOnlyList<MaAreaContribution> Areas { get; init; } = [];

    public IReadOnlyList<MaPageContribution> Pages { get; init; } = [];

    /// <summary>Commands any component runs by id through MaCommandRegistry; one with an Accelerator runs on its key.</summary>
    public IReadOnlyList<MaCommand> Commands { get; init; } = [];

    public IReadOnlyList<MaPanelContribution> Panels { get; init; } = [];

    public IReadOnlyList<MaStatusItemContribution> StatusItems { get; init; } = [];

    /// <summary>Sections of the Settings page; MaSettings keeps their fields' values.</summary>
    public IReadOnlyList<MaSettingsSection> Settings { get; init; } = [];
}

/// <summary>A plugin's contributions, as ShellPlugin; Name is how a duplicate-id error names it.</summary>
public sealed record MaShellPlugin : MaContributions
{
    public required string Name { get; init; }
}
