using System.Windows.Controls;

namespace MindAttic.Components.Wpf.Controls;

/// <summary>
/// A themed right-click menu with the look of <see cref="DropdownMenu"/>. Assign it to any element's
/// <c>ContextMenu</c> and fill it with plain <see cref="MenuItem"/>s and <see cref="Separator"/>s: Theme.xaml's
/// implicit style themes them at every depth, bound items included, so none needs a style of its own. A
/// <see cref="MenuItem"/>'s string <see cref="MenuItem.Icon"/> is drawn as an icon-font glyph. Everything else is
/// <see cref="ContextMenu"/>'s own: it opens at the pointer, or by Shift+F10 or the menu key, works by the arrow
/// keys, and closes before a picked item's <c>Click</c> runs.
/// </summary>
/// <remarks>To show items that depend on what was clicked, refill <c>Items</c> in the element's
/// <c>ContextMenuOpening</c>. The name keeps the Ma prefix because a second <c>ContextMenu</c> would be ambiguous in
/// any file that also uses <c>System.Windows.Controls</c>.</remarks>
public class MaContextMenu : ContextMenu
{
}
