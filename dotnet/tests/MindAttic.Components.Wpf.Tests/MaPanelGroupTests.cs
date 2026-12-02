using System.Collections.ObjectModel;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Input;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T223: MaPanelGroup stacks MaPanels at their desired heights, gives the leftover height to the
/// FillsRemainingSpace panel wherever it sits, and nests inside a panel. M.COMP-T224: draggable panels reorder around
/// fixed slots, by MovePanel or Alt+Up/Down, reporting each move through OrderChanged.</summary>
public sealed class MaPanelGroupTests
{
    private static MaPanel Panel(string title, double contentHeight) =>
        new() { Title = title, Content = new Border { Height = contentHeight } };

    private static double TopIn(UIElement relativeTo, UIElement element) => element.TranslatePoint(new Point(0, 0), relativeTo).Y;

    [TestCase(0)]
    [TestCase(1)]
    [TestCase(2)]
    public void Auto_panels_take_their_desired_height_and_the_fill_panel_the_rest(int fillIndex) => StaHost.Run(h =>
    {
        var panels = new[] { Panel("A", 20), Panel("B", 30), Panel("C", 40) };
        MaPanelGroup.SetFillsRemainingSpace(panels[fillIndex], true);
        var group = new MaPanelGroup { Height = 300 };
        foreach (var p in panels) group.Items.Add(p);
        h.Show(group);
        h.Pump();

        var autoTotal = 0.0;
        for (var i = 0; i < panels.Length; i++)
        {
            if (i == fillIndex) continue;
            Assert.That(panels[i].ActualHeight, Is.EqualTo(panels[i].DesiredSize.Height).Within(1e-3));
            autoTotal += panels[i].ActualHeight;
        }
        Assert.That(panels[fillIndex].ActualHeight, Is.EqualTo(300 - autoTotal).Within(1e-3));

        var y = 0.0;
        foreach (var p in panels)
        {
            Assert.That(TopIn(group, p), Is.EqualTo(y).Within(1e-3));
            y += p.ActualHeight;
        }
        Assert.That(y, Is.EqualTo(300).Within(1e-3));
    });

    [Test]
    public void Without_a_fill_panel_every_panel_takes_its_desired_height() => StaHost.Run(h =>
    {
        var a = Panel("A", 20);
        var b = Panel("B", 30);
        var group = h.Show(new MaPanelGroup { Items = { a, b } });
        h.Pump();

        Assert.That(a.ActualHeight, Is.EqualTo(a.DesiredSize.Height).Within(1e-3));
        Assert.That(b.ActualHeight, Is.EqualTo(b.DesiredSize.Height).Within(1e-3));
        Assert.That(group.ActualHeight, Is.EqualTo(a.ActualHeight + b.ActualHeight).Within(1e-3));
    });

    [Test]
    public void FillsRemainingSpace_outside_a_group_has_no_effect() => StaHost.Run(h =>
    {
        var panel = Panel("A", 20);
        MaPanelGroup.SetFillsRemainingSpace(panel, true);
        h.Show(panel);

        Assert.That(panel.ActualHeight, Is.EqualTo(panel.DesiredSize.Height).Within(1e-3));
    });

    [Test]
    public void A_nested_group_lays_out_inside_its_parent_panel() => StaHost.Run(h =>
    {
        var innerAuto = Panel("Idle", 20);
        var innerFill = Panel("Busy", 10);
        MaPanelGroup.SetFillsRemainingSpace(innerFill, true);
        var inner = new MaPanelGroup { Items = { innerAuto, innerFill } };
        var host = new MaPanel { Title = "Sessions", Content = inner };
        MaPanelGroup.SetFillsRemainingSpace(host, true);
        var top = Panel("Usage", 30);
        var outer = new MaPanelGroup { Height = 300, Items = { top, host } };
        h.Show(outer);
        h.Pump();

        Assert.That(host.ActualHeight, Is.EqualTo(300 - top.ActualHeight).Within(1e-3));
        Assert.That(innerAuto.IsNested, Is.True);
        Assert.That(innerAuto.ActualHeight, Is.EqualTo(innerAuto.DesiredSize.Height).Within(1e-3));
        Assert.That(innerFill.ActualHeight, Is.EqualTo(inner.ActualHeight - innerAuto.ActualHeight).Within(1e-3));
        Assert.That(innerFill.ActualHeight > innerFill.DesiredSize.Height, Is.True);
        Assert.That(TopIn(outer, inner) >= TopIn(outer, host), Is.True);
        Assert.That(TopIn(outer, inner) + inner.ActualHeight <= TopIn(outer, host) + host.ActualHeight + 0.001, Is.True);
    });

    [Test]
    public void View_models_in_ItemsSource_get_MaPanel_containers_in_order() => StaHost.Run(h =>
    {
        var group = h.Show(new MaPanelGroup { ItemsSource = new[] { "one", "two" } });
        h.Pump();

        var first = (MaPanel)group.ItemContainerGenerator.ContainerFromIndex(0);
        Assert.That(first, Is.TypeOf<MaPanel>());
        var second = (MaPanel)group.ItemContainerGenerator.ContainerFromIndex(1);
        Assert.That(second, Is.TypeOf<MaPanel>());
        Assert.That(first.Content, Is.EqualTo("one"));
        Assert.That(second.Content, Is.EqualTo("two"));
        Assert.That(TopIn(group, first) < TopIn(group, second), Is.True);
    });

    private static MaPanel Movable(string key, bool draggable = true)
    {
        var panel = Panel(key, 10);
        MaPanelGroup.SetPanelKey(panel, key);
        MaPanelGroup.SetIsDraggable(panel, draggable);
        return panel;
    }

    private static string?[] Keys(MaPanelGroup group) =>
        group.Items.Cast<MaPanel>().Select(MaPanelGroup.GetPanelKey).ToArray();

    [Test]
    public void MovePanel_reorders_a_draggable_panel_and_raises_OrderChanged_with_the_keys() => StaHost.Run(h =>
    {
        var a = Movable("a");
        var b = Movable("b");
        var c = Movable("c");
        var group = h.Show(new MaPanelGroup { Items = { a, b, c } });
        PanelOrderChangedEventArgs? args = null;
        group.OrderChanged += (_, e) => args = e;

        Assert.That(group.MovePanel(a, 2), Is.True);

        Assert.That(Keys(group), Is.EqualTo(new[] { "b", "c", "a" }));
        Assert.That(args, Is.Not.Null);
        Assert.That(args!.MovedItem, Is.SameAs(a));
        Assert.That(args.OldIndex, Is.EqualTo(0));
        Assert.That(args.NewIndex, Is.EqualTo(2));
        Assert.That(args.PanelKeys, Is.EqualTo(new[] { "b", "c", "a" }));
    });

    [Test]
    public void Fixed_panels_keep_their_slots_and_cannot_be_moved_or_landed_on() => StaHost.Run(h =>
    {
        var a = Movable("a");
        var pinned = Movable("pinned", draggable: false);
        var c = Movable("c");
        var d = Movable("d");
        var group = h.Show(new MaPanelGroup { Items = { a, pinned, c, d } });
        var raised = 0;
        group.OrderChanged += (_, _) => raised++;

        Assert.That(group.MovePanel(pinned, 0), Is.False);
        Assert.That(group.MovePanel(a, 1), Is.False);
        Assert.That(raised, Is.EqualTo(0));

        Assert.That(group.MovePanel(a, 3), Is.True);
        Assert.That(Keys(group), Is.EqualTo(new[] { "c", "pinned", "d", "a" }));
        Assert.That(raised, Is.EqualTo(1));
    });

    [Test]
    public void Alt_Up_and_Down_on_a_header_move_the_panel_past_fixed_slots_and_announce_it() => StaHost.Run(h =>
    {
        var a = Movable("a");
        var pinned = Movable("pinned", draggable: false);
        var c = Movable("c");
        var group = h.Show(new MaPanelGroup { Items = { a, pinned, c } });
        h.Pump();
        var header = (UIElement)c.Template.FindName(MaPanel.PartHeader, c);

        Assert.That(group.HandleReorderKey(header, Key.Up, ModifierKeys.None), Is.False);
        Assert.That(group.HandleReorderKey(c, Key.Up, ModifierKeys.Alt), Is.False);
        Assert.That(group.HandleReorderKey(header, Key.Up, ModifierKeys.Alt), Is.True);
        Assert.That(Keys(group), Is.EqualTo(new[] { "c", "pinned", "a" }));
        Assert.That(group.LastAnnouncement, Is.EqualTo("c moved to position 1 of 3"));

        Assert.That(group.HandleReorderKey(header, Key.Up, ModifierKeys.Alt), Is.False);
        Assert.That(group.HandleReorderKey(header, Key.Down, ModifierKeys.Alt), Is.True);
        Assert.That(Keys(group), Is.EqualTo(new[] { "a", "pinned", "c" }));
    });

    [Test]
    public void An_ItemsSource_list_has_its_item_moved() => StaHost.Run(h =>
    {
        var source = new ObservableCollection<string> { "one", "two", "three" };
        var style = new Style(typeof(MaPanel));
        style.Setters.Add(new Setter(MaPanelGroup.IsDraggableProperty, true));
        style.Setters.Add(new Setter(MaPanelGroup.PanelKeyProperty, new Binding()));
        var group = h.Show(new MaPanelGroup { ItemsSource = source, ItemContainerStyle = style });
        h.Pump();
        PanelOrderChangedEventArgs? args = null;
        group.OrderChanged += (_, e) => args = e;

        var first = (MaPanel)group.ItemContainerGenerator.ContainerFromIndex(0);
        Assert.That(group.MovePanel(first, 2), Is.True);

        Assert.That(source, Is.EqualTo(new[] { "two", "three", "one" }));
        Assert.That(args!.MovedItem, Is.EqualTo("one"));
        Assert.That(args.PanelKeys, Is.EqualTo(new[] { "two", "three", "one" }));
    });

    [Test]
    public void A_read_only_ItemsSource_is_left_to_the_host() => StaHost.Run(h =>
    {
        var source = new[] { "one", "two" };
        var style = new Style(typeof(MaPanel));
        style.Setters.Add(new Setter(MaPanelGroup.IsDraggableProperty, true));
        var group = h.Show(new MaPanelGroup { ItemsSource = source, ItemContainerStyle = style });
        h.Pump();
        PanelOrderChangedEventArgs? args = null;
        group.OrderChanged += (_, e) => args = e;

        Assert.That(group.MovePanel((MaPanel)group.ItemContainerGenerator.ContainerFromIndex(1), 0), Is.True);

        Assert.That(source, Is.EqualTo(new[] { "one", "two" }));
        Assert.That(args!.MovedItem, Is.EqualTo("two"));
        Assert.That(args.NewIndex, Is.EqualTo(0));
    });

    [Test]
    public void A_move_updates_Order_and_a_new_group_restores_it_without_OrderChanged() => StaHost.Run(h =>
    {
        var group = h.Show(new MaPanelGroup { Items = { Movable("a"), Movable("b"), Movable("c") } });
        IList<string>? seenInHandler = null;
        group.OrderChanged += (_, _) => seenInHandler = group.Order;

        Assert.That(group.MovePanel((MaPanel)group.Items[0], 2), Is.True);
        Assert.That(group.Order, Is.EqualTo(new[] { "b", "c", "a" }));
        Assert.That(seenInHandler, Is.EqualTo(new[] { "b", "c", "a" }));

        var restored = new MaPanelGroup { Items = { Movable("a"), Movable("b"), Movable("c") } };
        var raised = 0;
        restored.OrderChanged += (_, _) => raised++;
        restored.ApplyOrder(group.Order!);

        Assert.That(Keys(restored), Is.EqualTo(new[] { "b", "c", "a" }));
        Assert.That(restored.Order, Is.EqualTo(new[] { "b", "c", "a" }));
        Assert.That(raised, Is.EqualTo(0));
    });

    [Test]
    public void Unknown_keys_are_ignored_and_unlisted_panels_keep_their_place() => StaHost.Run(h =>
    {
        var group = h.Show(new MaPanelGroup { Items = { Movable("a"), Movable("b"), Movable("new"), Movable("c") } });

        group.ApplyOrder(new[] { "gone", "c", "b", "a" });

        Assert.That(Keys(group), Is.EqualTo(new[] { "c", "b", "new", "a" }));
    });

    [Test]
    public void Applying_an_order_leaves_fixed_panels_in_their_slots() => StaHost.Run(h =>
    {
        var group = h.Show(new MaPanelGroup { Items = { Movable("a"), Movable("pinned", draggable: false), Movable("c") } });

        group.ApplyOrder(new[] { "pinned", "c", "a" });

        Assert.That(Keys(group), Is.EqualTo(new[] { "c", "pinned", "a" }));
    });

    [Test]
    public void A_bound_Order_set_before_the_panels_arrive_arranges_them() => StaHost.Run(h =>
    {
        var group = new MaPanelGroup();
        var raised = 0;
        group.OrderChanged += (_, _) => raised++;
        group.SetBinding(MaPanelGroup.OrderProperty,
            new Binding("Saved") { Source = new SavedOrder { Saved = new List<string> { "c", "a", "b" } } });

        foreach (var key in new[] { "a", "b", "c" }) group.Items.Add(Movable(key));
        h.Show(group);

        Assert.That(Keys(group), Is.EqualTo(new[] { "c", "a", "b" }));
        Assert.That(raised, Is.EqualTo(0));
    });

    [Test]
    public void A_user_move_writes_the_new_order_back_to_the_bound_setting() => StaHost.Run(h =>
    {
        var saved = new SavedOrder { Saved = new List<string> { "b", "a" } };
        var group = new MaPanelGroup { Items = { Movable("a"), Movable("b") } };
        group.SetBinding(MaPanelGroup.OrderProperty, new Binding("Saved") { Source = saved });
        h.Show(group);
        Assert.That(Keys(group), Is.EqualTo(new[] { "b", "a" }));

        Assert.That(group.MovePanel((MaPanel)group.Items[1], 0), Is.True);

        Assert.That(saved.Saved, Is.EqualTo(new[] { "a", "b" }));
    });

    public sealed class SavedOrder
    {
        public List<string> Saved { get; set; } = [];
    }
}
