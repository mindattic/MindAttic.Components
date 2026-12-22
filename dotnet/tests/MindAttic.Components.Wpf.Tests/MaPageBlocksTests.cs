using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using MindAttic.Components.Wpf.Mvvm;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T52: the page building blocks the Orchestrator dashboard needs to go library-only: the body scroll
/// area with its gutter, the list styles and their panels, the card / row / bar / divider Border styles, the stat
/// value text and the accent tile.</summary>
public sealed class MaPageBlocksTests
{
    // ---- scroll areas ----

    [Test]
    public void The_body_scroll_pads_by_its_gutter_and_puts_its_bar_inside_the_right_gutter_once_it_scrolls() => Sta(h =>
    {
        var filler = new Border { Height = 60 };
        var scroll = new ScrollViewer { Style = h.Style("MaBodyScroll"), Height = 120, Content = filler };
        h.Show(scroll);

        Assert.That(scroll.VerticalScrollBarVisibility, Is.EqualTo(ScrollBarVisibility.Auto));
        Assert.That(scroll.HorizontalScrollBarVisibility, Is.EqualTo(ScrollBarVisibility.Disabled));
        Assert.That(scroll.Focusable, Is.False);
        Assert.That(scroll.ComputedVerticalScrollBarVisibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(scroll.Padding, Is.EqualTo(new Thickness(24, 0, 24, 16)));

        filler.Height = 600;
        h.Pump();
        Assert.That(scroll.ComputedVerticalScrollBarVisibility, Is.EqualTo(Visibility.Visible));
        Assert.That(scroll.Padding, Is.EqualTo(new Thickness(24, 0, 24 - MaScrollArea.ScrollBarWidth, 16)));

        MaScrollArea.SetGutter(scroll, new Thickness(16, 0, 16, 12));
        h.Pump();
        Assert.That(scroll.Padding, Is.EqualTo(new Thickness(16, 0, 6, 12)));
    });

    [Test]
    public void The_pane_scroll_is_the_body_scroll_with_a_20px_gutter() => Sta(h =>
    {
        var scroll = new ScrollViewer { Style = h.Style("MaPaneScroll"), Height = 100, Content = new Border { Height = 500 } };
        h.Show(scroll);
        Assert.That(MaScrollArea.GetGutter(scroll), Is.EqualTo(new Thickness(20, 16, 20, 20)));
        Assert.That(scroll.Padding, Is.EqualTo(new Thickness(20, 16, 10, 20)));
        Assert.That(MaScrollArea.PaddingFor(new Thickness(5, 1, 4, 2), Visibility.Visible), Is.EqualTo(new Thickness(5, 1, 0, 2)));
        Assert.That(MaScrollArea.PaddingFor(new Thickness(5, 1, 4, 2), Visibility.Collapsed), Is.EqualTo(new Thickness(5, 1, 4, 2)));
    });

    // ---- lists ----

    [TestCase("MaList", 0)]
    [TestCase("MaRowList", 8)]
    public void A_row_list_stacks_its_items_with_its_spacing_between_and_none_after_the_last(string style, double gap) => Sta(h =>
    {
        var list = new ItemsControl
        {
            Style = h.Style(style),
            ItemsSource = new[] { "a", "b", "c" },
            ItemTemplate = Template(typeof(Border), Border.HeightProperty, 20d),
        };
        h.Show(list);

        Assert.That(list.Focusable, Is.False);
        var panel = (MaStackPanel)VisualTreeHelper.GetParent(list.ItemContainerGenerator.ContainerFromIndex(0));
        Assert.That(panel, Is.TypeOf<MaStackPanel>());
        Assert.That(panel.Spacing, Is.EqualTo(gap));
        var tops = Enumerable.Range(0, 3).Select(i => Top(list, i)).ToArray();
        Assert.That(tops, Is.EqualTo([0, 20 + gap, 40 + 2 * gap]));
        Assert.That(list.ActualHeight, Is.EqualTo(60 + 2 * gap));

        MaList.SetSpacing(list, 3);
        h.Pump();
        Assert.That(Top(list, 1), Is.EqualTo(23d));
    });

    [Test]
    public void A_virtual_list_builds_only_the_rows_near_its_viewport() => Sta(h =>
    {
        var list = VirtualList(Enumerable.Range(0, 761));
        h.Show(list);

        var panel = VirtualPanel(list);
        Assert.That(list.Focusable, Is.False);
        Assert.That(panel.Children.Count, Is.InRange(5, 40));
        Assert.That(panel.ScrollOwner.ScrollableHeight, Is.GreaterThan(20000));

        panel.ScrollOwner.ScrollToEnd();
        h.Pump();
        Assert.That(list.ItemContainerGenerator.ContainerFromIndex(760), Is.Not.Null);
        Assert.That(list.ItemContainerGenerator.ContainerFromIndex(0), Is.Null);
        Assert.That(panel.Children.Count, Is.InRange(5, 40));
        Assert.That(Top(list, 760) - Top(list, 759), Is.EqualTo(28d).Within(0.01));
    });

    [Test]
    public void A_virtual_list_keeps_its_spacing_between_rows_when_the_first_row_changes() => Sta(h =>
    {
        var items = new System.Collections.ObjectModel.ObservableCollection<int> { 1, 2, 3 };
        var list = VirtualList(items);
        h.Show(list);
        void Rows(double gap)
        {
            h.Pump();
            var tops = Enumerable.Range(0, items.Count).Select(i => Row(list, i).TranslatePoint(default, list).Y);
            Assert.That(tops, Is.EqualTo(Enumerable.Range(0, items.Count).Select(i => i * (20 + gap))));
        }

        Rows(8);
        items.Insert(0, 0);
        Rows(8);
        items.RemoveAt(0);
        Rows(8);
        items.Move(0, 2);
        Rows(8);
        MaList.SetSpacing(list, 3);
        Rows(3);
        Assert.That(VirtualPanel(list).ScrollOwner.ExtentHeight, Is.EqualTo(66d)); // no gap after the last
    });

    [Test]
    public void A_virtual_lists_rows_fill_its_width_up_to_the_max_item_width_on_the_left() => Sta(h =>
    {
        var list = VirtualList(Enumerable.Range(0, 3));
        list.Width = 400;
        MaScrollArea.SetGutter(list, new Thickness(10, 0, 10, 0));
        h.Show(list);
        Assert.That(Row(list, 0).ActualWidth, Is.EqualTo(380d));

        MaList.SetMaxItemWidth(list, 250);
        h.Pump();
        Assert.That(Row(list, 0).ActualWidth, Is.EqualTo(250d));
        Assert.That(Row(list, 0).TranslatePoint(default, list).X, Is.EqualTo(10d));
    });

    private static MaVirtualList VirtualList(System.Collections.IEnumerable items) => new()
    {
        Height = 200,
        ItemsSource = items,
        ItemTemplate = Template(typeof(Border), Border.HeightProperty, 20d),
    };

    private static MaVirtualStackPanel VirtualPanel(MaVirtualList list) =>
        (MaVirtualStackPanel)VisualTreeHelper.GetParent(list.ItemContainerGenerator.ContainerFromIndex(0));

    /// <summary>A built row's own element, inside the container that carries the gap.</summary>
    private static FrameworkElement Row(MaVirtualList list, int index) =>
        (FrameworkElement)VisualTreeHelper.GetChild(list.ItemContainerGenerator.ContainerFromIndex(index), 0);

    [Test]
    public void A_tile_list_with_a_min_item_width_fills_the_row_with_equal_columns() => Sta(h =>
    {
        var list = new ItemsControl
        {
            Style = h.Style("MaTileList"),
            Width = 400,
            ItemsSource = Enumerable.Range(0, 5).ToArray(),
            ItemTemplate = Template(typeof(Border), Border.HeightProperty, 30d),
        };
        MaList.SetMinItemWidth(list, 120);
        h.Show(list);

        var grid = (MaTileGrid)VisualTreeHelper.GetParent(list.ItemContainerGenerator.ContainerFromIndex(0));
        Assert.That(grid, Is.TypeOf<MaTileGrid>());
        Assert.That(grid.Spacing, Is.EqualTo(10d));
        Assert.That(grid.RowSpacing, Is.EqualTo(10d));
        Assert.That(grid.MinItemWidth, Is.EqualTo(120d));
        var first = (FrameworkElement)list.ItemContainerGenerator.ContainerFromIndex(0);
        var third = (FrameworkElement)list.ItemContainerGenerator.ContainerFromIndex(2);
        var fourth = (FrameworkElement)list.ItemContainerGenerator.ContainerFromIndex(3);
        Assert.That(first.ActualWidth, Is.EqualTo((400 - 20) / 3d).Within(1e-3));
        Assert.That(third.TranslatePoint(new Point(third.ActualWidth, 0), list).X, Is.EqualTo(400d).Within(1e-3)); // the last column ends on the edge
        Assert.That(fourth.TranslatePoint(default, list).Y, Is.EqualTo(40d)); // a second row, 10px down
        Assert.That(list.ActualHeight, Is.EqualTo(70d));
    });

    [Test]
    public void A_tile_list_with_no_min_item_width_flows_its_tiles_at_their_own_widths() => Sta(h =>
    {
        var list = new ItemsControl
        {
            Style = h.Style("MaTileList"),
            Width = 400,
            ItemsSource = new[] { 1, 2, 3 },
            ItemTemplate = Template(typeof(Border), Border.WidthProperty, 150d, Border.HeightProperty, 40d),
        };
        h.Show(list);

        var points = Enumerable.Range(0, 3)
            .Select(i => ((FrameworkElement)list.ItemContainerGenerator.ContainerFromIndex(i)).TranslatePoint(default, list)).ToArray();
        Assert.That(points[0], Is.EqualTo(new Point(0, 0)));
        Assert.That(points[1], Is.EqualTo(new Point(160, 0)));
        Assert.That(points[2], Is.EqualTo(new Point(0, 50)));
    });

    [Test]
    public void A_balanced_tile_grid_spreads_its_tiles_evenly_over_the_fewest_rows()
    {
        Assert.That(MaTileGrid.ColumnsFor(1000, 8, 150, 10, balanced: false), Is.EqualTo(6));
        Assert.That(MaTileGrid.ColumnsFor(1000, 8, 150, 10, balanced: true), Is.EqualTo(4));
        Assert.That(MaTileGrid.ColumnsFor(100, 3, 150, 10, balanced: false), Is.EqualTo(1));
        Assert.That(MaTileGrid.ItemWidth(200, 2, 10), Is.EqualTo(95d));
    }

    [Test]
    public void Uniform_rows_make_every_row_as_tall_as_the_tallest_tile() => Sta(h =>
    {
        var grid = new MaTileGrid { Width = 300, MinItemWidth = 140, UniformRows = true };
        grid.Children.Add(new Border { Height = 20 });
        grid.Children.Add(new Border { Height = 50 });
        grid.Children.Add(new Border { Height = 10 });
        grid.Children.Add(new Border { Height = 10, Visibility = Visibility.Collapsed });
        h.Show(grid);
        Assert.That(grid.ActualHeight, Is.EqualTo(110d)); // two rows of 50 and the 10px row gap; the collapsed one takes nothing
        Assert.That(LayoutInformation.GetLayoutSlot((FrameworkElement)grid.Children[2]), Is.EqualTo(new Rect(0, 60, 145, 50))); // a full-height slot on row 2
    });

    // ---- Border styles and text ----

    [Test]
    public void The_card_styles_are_MaCard_without_the_margin_a_list_owns() => Sta(h =>
    {
        var list = Shown<Border>(h, "MaListCard");
        Assert.That(list.Margin, Is.EqualTo(new Thickness(0)));
        Assert.That(list.Padding, Is.EqualTo(new Thickness(12, 10, 12, 10)));
        Assert.That(list.Background, Is.SameAs(h.Window.FindResource("MaSurface")));
        Assert.That(list.BorderBrush, Is.SameAs(h.Window.FindResource("MaChromeBorder")));
        Assert.That(list.CornerRadius, Is.EqualTo(new CornerRadius(6)));

        Assert.That(Shown<Border>(h, "MaRowCard").Padding, Is.EqualTo(new Thickness(10, 8, 10, 8)));
        Assert.That(Shown<Border>(h, "MaAccentCard").Padding, Is.EqualTo(new Thickness(0)));

        var inset = Shown<Border>(h, "MaInsetCard");
        Assert.That(inset.Background, Is.SameAs(h.Window.FindResource("MaChrome")));
        Assert.That(inset.Margin, Is.EqualTo(new Thickness(0, 10, 0, 0)));
    });

    [Test]
    public void The_bar_divider_pane_status_bar_veil_and_cover_draw_in_theme_tokens() => Sta(h =>
    {
        var bar = Shown<Border>(h, "MaAccentBar");
        Assert.That(bar.Width, Is.EqualTo(5d));
        Assert.That(DockPanel.GetDock(bar), Is.EqualTo(Dock.Left));
        Assert.That(bar.Background, Is.SameAs(h.Window.FindResource("MaAccent")));

        var divider = Shown<Border>(h, "MaDivider");
        Assert.That(divider.ActualHeight, Is.EqualTo(1d));
        Assert.That(divider.Background, Is.SameAs(h.Window.FindResource("MaChromeBorder")));
        Assert.That(divider.IsHitTestVisible, Is.False);

        var pane = Shown<Border>(h, "MaSidePane");
        Assert.That(pane.BorderThickness, Is.EqualTo(new Thickness(1, 0, 0, 0)));
        Assert.That(pane.Background, Is.SameAs(h.Window.FindResource("MaChrome")));

        var status = Shown<Border>(h, "MaStatusBar");
        Assert.That(status.BorderThickness, Is.EqualTo(new Thickness(0, 1, 0, 0)));
        Assert.That(status.Padding, Is.EqualTo(new Thickness(24, 6, 24, 6)));

        var veil = Shown<Border>(h, "MaVeil");
        Assert.That(veil.Opacity, Is.EqualTo(0.82).Within(1e-3));
        Assert.That(veil.Background, Is.SameAs(h.Window.FindResource("MaSurface")));

        var cover = Shown<Border>(h, "MaCover");
        Assert.That(Panel.GetZIndex(cover), Is.EqualTo(100));
        Assert.That(cover.Background, Is.SameAs(h.Window.FindResource("MaChrome")));
    });

    [Test]
    public void A_stat_value_is_24px_SemiBold_with_tabular_figures() => Sta(h =>
    {
        var value = Shown<TextBlock>(h, "MaStatValue");
        Assert.That(value.FontSize, Is.EqualTo(24d));
        Assert.That(value.FontWeight, Is.EqualTo(FontWeights.SemiBold));
        Assert.That(Typography.GetNumeralAlignment(value), Is.EqualTo(FontNumeralAlignment.Tabular));
    });

    // ---- tiles ----

    [Test]
    public void An_accent_tile_draws_its_left_bar_in_its_own_accent() => Sta(h =>
    {
        var tile = new MaAccentTile { Content = new TextBlock { Text = "MindAttic.Components" }, Width = 240 };
        h.Show(tile);
        var bar = (Border)tile.Template.FindName(MaAccentTile.PartAccentBar, tile);

        Assert.That(bar.Background, Is.SameAs(h.Window.FindResource("MaAccent")));
        Assert.That(bar.ActualWidth, Is.EqualTo(4d));
        Assert.That(tile.ActualHeight >= 64, Is.True);
        Assert.That(tile.Margin, Is.EqualTo(new Thickness(0)));
        Assert.That(tile.Background, Is.SameAs(h.Window.FindResource("MaSurface")));
        Assert.That(tile.FocusVisualStyle, Is.SameAs(h.Window.FindResource("MaFocusRing")));

        tile.Accent = Brushes.Orange;
        tile.AccentWidth = 6;
        h.Pump();
        Assert.That(bar.Background, Is.SameAs(Brushes.Orange));
        Assert.That(bar.ActualWidth, Is.EqualTo(6d));
    });

    [Test]
    public void An_accent_tile_is_a_button_a_screen_reader_can_invoke() => Sta(h =>
    {
        var clicked = 0;
        var tile = new MaAccentTile { Content = "Repo", Command = new RelayCommand(() => clicked++) };
        AutomationProperties.SetName(tile, "MindAttic.Components");
        h.Show(tile);

        var peer = UIElementAutomationPeer.CreatePeerForElement(tile);
        Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.Button));
        Assert.That(peer.GetClassName(), Is.EqualTo(nameof(MaAccentTile)));
        Assert.That(peer.GetName(), Is.EqualTo("MindAttic.Components"));
        Assert.That(tile.Focusable, Is.True);
        ((IInvokeProvider)peer.GetPattern(PatternInterface.Invoke)).Invoke();
        h.Pump();
        Assert.That(clicked, Is.EqualTo(1));
    });

    [Test]
    public void A_selected_tile_is_outlined_in_its_selected_brush_and_reads_Selected() => Sta(h =>
    {
        var tile = new MaAccentTile { Content = "Repo" };
        var stat = new MaButton { Style = h.Style("MaSmallStat"), Content = "3" };
        h.Show(tile);
        h.Show(stat);
        Assert.That(tile.BorderThickness, Is.EqualTo(new Thickness(1)));

        MaTile.SetIsSelected(tile, true);
        MaTile.SetIsSelected(stat, true);
        MaTile.SetSelectedBrush(stat, (Brush)h.Window.FindResource("MaWarn"));
        h.Pump();
        Assert.That(tile.BorderBrush, Is.SameAs(h.Window.FindResource("MaFocus")));
        Assert.That(tile.BorderThickness, Is.EqualTo(new Thickness(2)));
        Assert.That(stat.BorderBrush, Is.SameAs(h.Window.FindResource("MaWarn")));
        Assert.That(stat.StrokeThickness, Is.EqualTo(2d));
        Assert.That(UIElementAutomationPeer.CreatePeerForElement(tile).GetItemStatus(), Is.EqualTo(MaTile.SelectedStatus));

        MaTile.SetIsSelected(tile, false);
        h.Pump();
        Assert.That(tile.BorderBrush, Is.SameAs(h.Window.FindResource("MaControlBorder")));
        Assert.That(tile.ReadLocalValue(AutomationProperties.ItemStatusProperty), Is.EqualTo(DependencyProperty.UnsetValue));

        AutomationProperties.SetItemStatus(stat, "Filtering");
        MaTile.SetIsSelected(stat, false);
        Assert.That(AutomationProperties.GetItemStatus(stat), Is.EqualTo("Filtering"));
    });

    [Test]
    public void The_new_pieces_follow_high_contrast_live() => Sta(h =>
    {
        var tile = new MaAccentTile { Content = "Repo" };
        var card = Shown<Border>(h, "MaListCard");
        var bar = Shown<Border>(h, "MaAccentBar");
        h.Show(tile);

        MaHighContrast.Apply(h.Window.Resources, on: true);
        h.Pump();
        Assert.That(((SolidColorBrush)tile.Background).Color, Is.EqualTo(SystemColors.WindowBrush.Color));
        Assert.That(((SolidColorBrush)card.Background).Color, Is.EqualTo(SystemColors.WindowBrush.Color));
        Assert.That(((SolidColorBrush)bar.Background).Color, Is.EqualTo(SystemColors.HighlightBrush.Color));
        Assert.That(((SolidColorBrush)((Border)tile.Template.FindName(MaAccentTile.PartAccentBar, tile)).Background).Color, Is.EqualTo(SystemColors.HighlightBrush.Color));

        MaHighContrast.Apply(h.Window.Resources, on: false);
        h.Pump();
        Assert.That(tile.Background, Is.SameAs(h.Window.FindResource("MaSurface")));
    });

    // ---- harness ----

    private static DataTemplate Template(Type type, params object[] propertyValues)
    {
        var factory = new FrameworkElementFactory(type);
        for (var i = 0; i < propertyValues.Length; i += 2)
            factory.SetValue((DependencyProperty)propertyValues[i], propertyValues[i + 1]);
        return new DataTemplate { VisualTree = factory };
    }

    private static double Top(ItemsControl list, int index) =>
        ((FrameworkElement)list.ItemContainerGenerator.ContainerFromIndex(index)).TranslatePoint(default, list).Y;

    private static T Shown<T>(Host h, string style) where T : FrameworkElement, new()
    {
        var element = new T { Style = h.Style(style) };
        h.Show(element);
        return element;
    }

    private sealed class Host
    {
        private readonly StackPanel _root = new();
        public Window Window { get; }

        public Host()
        {
            Window = OffScreenWindow.Show(600, 400, _root);
            Pump();
        }

        public Style Style(string key) => (Style)Window.FindResource(key);

        public void Show(FrameworkElement element)
        {
            _root.Children.Add(element);
            Pump();
            element.ApplyTemplate();
            Pump();
        }

        public void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.ContextIdle, () => { });
    }

    private static void Sta(Action<Host> test)
    {
        ExceptionDispatchInfo? failure = null;
        var thread = new Thread(() =>
        {
            Host? host = null;
            try
            {
                host = new Host();
                test(host);
            }
            catch (Exception ex)
            {
                failure = ExceptionDispatchInfo.Capture(ex);
            }
            finally
            {
                host?.Window.Close();
                Dispatcher.CurrentDispatcher.InvokeShutdown();
            }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        failure?.Throw();
    }
}
