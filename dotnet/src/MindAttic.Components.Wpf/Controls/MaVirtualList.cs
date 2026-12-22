using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;

namespace MindAttic.Components.Wpf.Controls;

/// <summary>
/// A vertical list that scrolls its own items and builds only the ones on screen and a page either side (M.COMP-T55),
/// for a list too long for <c>MaRowList</c>, which builds every row. Its scroll view is <c>MaBodyScroll</c>, scrolled by
/// pixel, and a row scrolled away is recycled. Set <see cref="MaList.SpacingProperty"/> (8),
/// <see cref="MaList.MaxItemWidthProperty"/> (no limit) and <see cref="MaScrollArea.GutterProperty"/> on it.
/// <code>
/// &lt;ctl:MaVirtualList ItemsSource="{Binding Queue}" ctl:MaList.MaxItemWidth="1100" /&gt;
/// </code>
/// It needs a bounded height (a <c>*</c> row, a DockPanel's fill): in a StackPanel, an Auto row or another scroll view
/// it is as tall as its items and builds them all. As with <c>MaRowList</c>, the list owns the gaps, so use the
/// margin-less card styles in its item template.
/// </summary>
public class MaVirtualList : ItemsControl
{
    // Every item gets a container, an element too, so the gap never overwrites an item's own margin and all rows recycle.
    protected override bool IsItemItsOwnContainerOverride(object item) => false;

    protected override void PrepareContainerForItemOverride(DependencyObject element, object item)
    {
        base.PrepareContainerForItemOverride(element, item);
        SetGap(element, ItemContainerGenerator.IndexFromContainer(element), MaList.GetSpacing(this));
    }

    /// <summary>Puts the gap above a row, so there is none before the first or after the last.</summary>
    internal static void SetGap(DependencyObject container, int index, double spacing) =>
        container.SetValue(MarginProperty, new Thickness(0, index > 0 ? spacing : 0, 0, 0));
}

/// <summary>
/// <see cref="MaVirtualList"/>'s panel: a <see cref="VirtualizingStackPanel"/> with a <see cref="Spacing"/> between its
/// rows, as wide as it is given (up to its MaxWidth) rather than as its widest built row, which changes on scrolling.
/// </summary>
public class MaVirtualStackPanel : VirtualizingStackPanel
{
    public static readonly DependencyProperty SpacingProperty = DependencyProperty.Register(
        nameof(Spacing), typeof(double), typeof(MaVirtualStackPanel),
        new FrameworkPropertyMetadata(0d, FrameworkPropertyMetadataOptions.AffectsMeasure,
            (d, _) => ((MaVirtualStackPanel)d)._gapsStale = true));

    private bool _gapsStale;

    /// <summary>The gap between two rows.</summary>
    public double Spacing { get => (double)GetValue(SpacingProperty); set => SetValue(SpacingProperty, value); }

    protected override void OnItemsChanged(object sender, ItemsChangedEventArgs args)
    {
        _gapsStale = true; // an insert, removal or move can change which built row is first
        base.OnItemsChanged(sender, args);
    }

    protected override Size MeasureOverride(Size constraint)
    {
        if (_gapsStale)
        {
            _gapsStale = false;
            var generator = ItemsControl.GetItemsOwner(this)?.ItemContainerGenerator;
            foreach (UIElement child in InternalChildren)
            {
                var index = generator?.IndexFromContainer(child) ?? -1;
                if (index >= 0) MaVirtualList.SetGap(child, index, Spacing);
            }
        }
        var size = base.MeasureOverride(constraint);
        return double.IsInfinity(constraint.Width) ? size : new Size(constraint.Width, size.Height);
    }
}
