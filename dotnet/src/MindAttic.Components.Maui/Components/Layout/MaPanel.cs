using Microsoft.AspNetCore.Components;

namespace MindAttic.Components.Maui;

/// <summary>Where MaPanelHost lays a panel: beside the page or below it, as the Electron Shell's PanelArea.</summary>
public enum MaPanelArea
{
    /// <summary>To the right of the page.</summary>
    Side,

    /// <summary>Under the page.</summary>
    Bottom,
}

/// <summary>A panel MaPanelHost can show, as a panel contribution in the Electron Shell.</summary>
/// <param name="Id">The panel's key: what SideOpen or BottomOpen names to show it.</param>
/// <param name="Title">Its header text and accessible name.</param>
/// <param name="Content">Its body.</param>
/// <param name="Area">Beside the page (the default) or below it.</param>
/// <param name="Icon">An icon-font glyph for a toggle that shows it.</param>
public sealed record MaPanel(string Id, string Title, RenderFragment Content, MaPanelArea Area = MaPanelArea.Side, string? Icon = null);
