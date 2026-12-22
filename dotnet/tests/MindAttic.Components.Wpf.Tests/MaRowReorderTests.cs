using System.Collections.ObjectModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T200: MaRowList rows reorder by drag (driven through the internal Begin/Update/End seams) and by
/// Alt+Up/Down once MaRowList.AllowReorder is set.</summary>
public sealed class MaRowReorderTests
{
    private static ItemsControl Rows(StaHost h, System.Collections.IEnumerable source, Type? rowType = null)
    {
        var factory = new FrameworkElementFactory(rowType ?? typeof(Border));
        factory.SetValue(FrameworkElement.HeightProperty, 20d);
        var list = new ItemsControl
        {
            Style = (Style)h.Window.FindResource("MaRowList"),
            ItemsSource = source,
            ItemTemplate = new DataTemplate { VisualTree = factory },
        };
        MaRowList.SetAllowReorder(list, true);
        h.Show(list);
        h.Pump();
        return list;
    }

    private static UIElement Row(ItemsControl list, int index) => (UIElement)list.ItemContainerGenerator.ContainerFromIndex(index);

    private static MaRowReorder Reorder(ItemsControl list) => MaRowList.GetReorder(list)!;

    // Rows are 20px tall and 8px apart: row i spans 28i to 28i + 20.
    private static Point Y(double y) => new(10, y);

    [Test]
    public void A_drag_moves_the_row_in_its_source_and_raises_Reordered_once() => StaHost.Run(h =>
    {
        var source = new ObservableCollection<string> { "a", "b", "c", "d" };
        var list = Rows(h, source);
        var raised = new List<RowReorderedEventArgs>();
        MaRowList.AddReorderedHandler(list, (_, e) => raised.Add(e));
        var reorder = Reorder(list);

        Assert.That(reorder.BeginDrag(Row(list, 0), Y(10)), Is.True);
        reorder.UpdateDrag(Y(11));
        Assert.That(reorder.IsDragging, Is.False); // under the drag threshold
        reorder.UpdateDrag(Y(70));
        Assert.That(reorder.IsDragging, Is.True);
        Assert.That(reorder.DropIndex, Is.EqualTo(2));
        Assert.That(reorder.EndDrag(Y(70)), Is.True);

        Assert.That(source, Is.EqualTo(new[] { "b", "c", "a", "d" }));
        Assert.That(raised, Has.Count.EqualTo(1));
        Assert.That((raised[0].Item, raised[0].OldIndex, raised[0].NewIndex, raised[0].IsApplied), Is.EqualTo(((object)"a", 0, 2, true)));
        Assert.That(reorder.IsDragging, Is.False);
    });

    [Test]
    public void A_cancelled_drag_and_a_press_that_never_moves_change_nothing() => StaHost.Run(h =>
    {
        var source = new ObservableCollection<string> { "a", "b" };
        var list = Rows(h, source);
        var reorder = Reorder(list);

        reorder.BeginDrag(Row(list, 0), Y(10));
        reorder.UpdateDrag(Y(45));
        reorder.CancelDrag();
        Assert.That(reorder.EndDrag(Y(45)), Is.False);

        reorder.BeginDrag(Row(list, 0), Y(10));
        Assert.That(reorder.EndDrag(Y(10)), Is.False);
        Assert.That(source, Is.EqualTo(new[] { "a", "b" }));
    });

    [Test]
    public void A_drag_follows_its_row_when_the_list_refreshes_and_ends_when_the_row_goes() => StaHost.Run(h =>
    {
        var source = new ObservableCollection<string> { "a", "b", "c" };
        var list = Rows(h, source);
        var reorder = Reorder(list);
        reorder.BeginDrag(Row(list, 1), Y(38));
        reorder.UpdateDrag(Y(60));
        source.Insert(0, "new");
        h.Pump();
        Assert.That(reorder.EndDrag(Y(1)), Is.True);
        Assert.That(source, Is.EqualTo(new[] { "b", "new", "a", "c" }));

        reorder.BeginDrag(Row(list, 0), Y(10));
        reorder.UpdateDrag(Y(60));
        source.Remove("b");
        Assert.That(reorder.EndDrag(Y(60)), Is.False);
        Assert.That(source, Is.EqualTo(new[] { "new", "a", "c" }));
    });

    [Test]
    public void A_source_the_list_cannot_write_is_left_to_the_host() => StaHost.Run(h =>
    {
        var source = new[] { "a", "b", "c" };
        var list = Rows(h, source);
        RowReorderedEventArgs? raised = null;
        MaRowList.AddReorderedHandler(list, (_, e) => raised = e);

        Assert.That(MaRowList.MoveItem(list, 2, 0), Is.True);
        Assert.That(raised!.IsApplied, Is.False);
        Assert.That(source, Is.EqualTo(new[] { "a", "b", "c" }));
        Assert.That(MaRowList.MoveItem(list, 0, 3), Is.False);
        Assert.That(MaRowList.MoveItem(list, 1, 1), Is.False);
    });

    [Test]
    public void A_control_in_a_row_keeps_its_press_and_a_row_that_is_a_button_drags() => StaHost.Run(h =>
    {
        var buttons = Rows(h, new ObservableCollection<string> { "a", "b" }, typeof(Button));
        var button = VisualTreeHelper.GetChild(Row(buttons, 0), 0);
        Assert.That(button, Is.TypeOf<Button>());
        Assert.That(Reorder(buttons).BeginDrag(button, Y(10)), Is.True);

        var boxes = Rows(h, new ObservableCollection<string> { "a", "b" }, typeof(TextBox));
        Assert.That(Reorder(boxes).BeginDrag(VisualTreeHelper.GetChild(Row(boxes, 0), 0), Y(10)), Is.False);
    });

    [Test]
    public void Alt_Up_and_Down_move_a_row_and_announce_its_position() => StaHost.Run(h =>
    {
        var source = new ObservableCollection<string> { "a", "b", "c" };
        var list = Rows(h, source);
        var reorder = Reorder(list);

        Assert.That(reorder.HandleReorderKey(Row(list, 0), Key.Down, ModifierKeys.Alt), Is.True);
        Assert.That(source, Is.EqualTo(new[] { "b", "a", "c" }));
        Assert.That(reorder.LastAnnouncement, Is.EqualTo("a moved to position 2 of 3"));
        h.Pump();
        Assert.That(reorder.HandleReorderKey(Row(list, 0), Key.Up, ModifierKeys.Alt), Is.False);
        Assert.That(reorder.HandleReorderKey(Row(list, 0), Key.Down, ModifierKeys.None), Is.False);
        Assert.That(source, Is.EqualTo(new[] { "b", "a", "c" }));
    });

    [Test]
    public void Only_rows_with_nothing_focusable_become_tab_stops_and_only_while_reorderable() => StaHost.Run(h =>
    {
        var plain = Rows(h, new[] { "a" });
        var buttons = Rows(h, new[] { "a" }, typeof(Button));
        Assert.That(Row(plain, 0).Focusable, Is.True);
        Assert.That(Row(buttons, 0).Focusable, Is.False);

        MaRowList.SetAllowReorder(plain, false);
        Assert.That(Row(plain, 0).Focusable, Is.False);
        Assert.That(MaRowList.GetReorder(plain), Is.Null);
    });

    [TestCase(0, 5, 0)]
    [TestCase(0, 45, 1)]
    [TestCase(0, 500, 3)]
    [TestCase(3, -20, 1)] // row 0 isn't built, so the first built row's slot is the highest
    [TestCase(2, 75, 2)]
    public void The_drop_index_counts_the_built_rows_above_the_pointer(int dragged, double y, int expected)
    {
        double[] midpoints = [dragged == 3 ? double.NaN : 10, 38, 66, 94];
        Assert.That(MaRowReorder.ComputeDropIndex(midpoints, dragged, y), Is.EqualTo(expected));
    }
}
