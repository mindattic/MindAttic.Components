using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Media;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T201: the MaGridHeader and MaGridRow styles of a ListView's GridView.</summary>
public sealed class MaGridStyleTests
{
    private sealed record Row(string Id, string Name);

    private static ListView Grid(StaHost h)
    {
        var view = new GridView { ColumnHeaderContainerStyle = (Style)h.Window.FindResource("MaGridHeader") };
        view.Columns.Add(new GridViewColumn { Header = "ID", Width = 100, DisplayMemberBinding = new Binding("Id") });
        view.Columns.Add(new GridViewColumn { Header = "Name", Width = 200, DisplayMemberBinding = new Binding("Name") });
        return h.Show(new ListView
        {
            View = view,
            ItemContainerStyle = (Style)h.Window.FindResource("MaGridRow"),
            ItemsSource = new[] { new Row("T1", "First"), new Row("T2", "Second") },
        });
    }

    private static GridViewColumnHeader Header(ListView list, string label) =>
        StaHost.Descendants<GridViewColumnHeader>(list).Single(x => Equals(x.Content, label));

    private static ListViewItem Row0(ListView list) => (ListViewItem)list.ItemContainerGenerator.ContainerFromIndex(0);

    private static Border Outline(Control control) => (Border)control.Template.FindName("Bd", control);

    [Test]
    public void A_header_is_a_muted_label_on_the_chrome_over_a_rule() => StaHost.Run(h =>
    {
        var header = Header(Grid(h), "Name");
        var border = Outline(header);

        Assert.That(border.Background, Is.SameAs(h.Window.FindResource("MaChrome")));
        Assert.That(border.BorderBrush, Is.SameAs(h.Window.FindResource("MaChromeBorder")));
        Assert.That(border.BorderThickness, Is.EqualTo(new Thickness(0, 0, 0, 1)));
        Assert.That(header.Foreground, Is.SameAs(h.Window.FindResource("MaMuted")));
        Assert.That(header.ActualHeight, Is.GreaterThanOrEqualTo(24d));
    });

    [Test]
    public void Dragging_a_headers_right_edge_resizes_its_column() => StaHost.Run(h =>
    {
        var list = Grid(h);
        var header = Header(list, "ID");
        var gripper = (Thumb)header.Template.FindName("PART_HeaderGripper", header);

        gripper.RaiseEvent(new DragStartedEventArgs(0, 0));
        gripper.RaiseEvent(new DragDeltaEventArgs(40, 0));
        gripper.RaiseEvent(new DragCompletedEventArgs(40, 0, false));
        h.Pump();

        Assert.That(((GridView)list.View).Columns[0].Width, Is.EqualTo(140d));
    });

    [Test]
    public void The_filler_after_the_last_column_has_no_gripper() => StaHost.Run(h =>
    {
        var filler = StaHost.Descendants<GridViewColumnHeader>(Grid(h)).Single(x => x.Role == GridViewColumnHeaderRole.Padding);
        Assert.That(StaHost.Descendants<Thumb>(filler), Is.Empty);
    });

    [Test]
    public void A_row_shows_a_cell_per_column_lined_up_with_its_header() => StaHost.Run(h =>
    {
        var list = Grid(h);
        var row = Row0(list);
        var cells = StaHost.Descendants<TextBlock>(row).ToList();
        var label = StaHost.Descendants<TextBlock>(Header(list, "Name")).Single();

        Assert.That(cells.Select(c => c.Text), Is.EqualTo(new[] { "T1", "First" }));
        Assert.That(row.ActualHeight, Is.GreaterThanOrEqualTo(30d));
        Assert.That(row.Foreground, Is.SameAs(h.Window.FindResource("MaText")));
        Assert.That(cells[1].TranslatePoint(default, list).X, Is.EqualTo(label.TranslatePoint(default, list).X).Within(0.5));
    });

    [Test]
    public void The_selected_row_is_a_surface_with_an_outline_and_focus_shows_in_MaFocus() => StaHost.Run(h =>
    {
        var list = Grid(h);
        var row = Row0(list);
        row.IsSelected = true;
        h.Pump();
        Assert.That(Outline(row).Background, Is.SameAs(h.Window.FindResource("MaSurface")));
        Assert.That(Outline(row).BorderBrush, Is.SameAs(h.Window.FindResource("MaControlBorder")));

        Assert.That(row.Focus(), Is.True);
        h.Pump();
        Assert.That(Outline(row).BorderBrush, Is.SameAs(h.Window.FindResource("MaFocus")));
    });

    [Test]
    public void Switching_theme_recolours_the_grid_live() => StaHost.Run(h =>
    {
        var header = Header(Grid(h), "Name");
        var dark = ((SolidColorBrush)Outline(header).Background).Color;
        MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        h.Pump();
        Assert.That(((SolidColorBrush)Outline(header).Background).Color, Is.Not.EqualTo(dark));
        Assert.That(Outline(header).Background, Is.SameAs(h.Window.FindResource("MaChrome")));
    });
}
