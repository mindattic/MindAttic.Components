namespace MindAttic.Components.Maui;

/// <summary>One app area in MaAreaTabs, as an area the Electron Shell's AreaTabs lists.</summary>
/// <param name="Id">The area's key, given back by SelectedIdChanged.</param>
/// <param name="Title">The tab's text.</param>
/// <param name="Icon">An icon-font glyph before the title.</param>
/// <param name="Shortcut">The key that opens the area as shown, e.g. "Ctrl+1"; the tab's tooltip is "Title (Shortcut)".</param>
public sealed record MaAreaTab(string Id, string Title, string? Icon = null, string? Shortcut = null);

/// <summary>One link in MaSidebarNav, as a page the Electron Shell's SidebarNav lists.</summary>
/// <param name="Id">The link's key, given back by ActiveIdChanged.</param>
/// <param name="Title">The link's text and tooltip.</param>
/// <param name="Icon">An icon-font glyph before the title.</param>
/// <param name="Href">The link's address. Default "#" and the id.</param>
/// <param name="Group">The heading the link is listed under; links with the same group run together.</param>
public sealed record MaNavLink(string Id, string Title, string? Icon = null, string? Href = null, string? Group = null);

/// <summary>A status item's colour, as StatusBarItem's tone in the React kit.</summary>
public enum MaStatusTone
{
    /// <summary>The bar's own text colour.</summary>
    Default,

    /// <summary>Secondary text.</summary>
    Muted,

    /// <summary>A good state: the icon in --ma-good.</summary>
    Good,

    /// <summary>A warning: the icon in --ma-warn.</summary>
    Warn,

    /// <summary>A fault: the item in --ma-bad.</summary>
    Bad,
}
