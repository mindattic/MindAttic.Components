using System.Windows;
using System.Windows.Controls;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T225: a draggable MaPanel in an MaPanelGroup drags by its header grip, driven here through the
/// internal Begin/Update/End seams: it lands past fixed slots via MovePanel, cancels with no change, and a nested
/// group's drag never moves the outer group's panels.</summary>
public sealed class MaPanelDragTests
{
    private static MaPanel Movable(string key, bool draggable = true)
    {
        var panel = new MaPanel { Title = key, Content = new Border { Height = 10 } };
        MaPanelGroup.SetPanelKey(panel, key);
        MaPanelGroup.SetIsDraggable(panel, draggable);
        return panel;
    }

    private static string?[] Keys(MaPanelGroup group) =>
        group.Items.Cast<MaPanel>().Select(MaPanelGroup.GetPanelKey).ToArray();

    private static double TopIn(UIElement relativeTo, UIElement element) => element.TranslatePoint(new Point(0, 0), relativeTo).Y;

    private static Point MidOf(UIElement group, MaPanel panel) => new(10, TopIn(group, panel) + panel.ActualHeight / 2);

    private static Point Below(UIElement group, MaPanel panel) => new(10, TopIn(group, panel) + panel.ActualHeight + 1);

    [Test]
    public void A_drag_lands_past_fixed_slots_and_raises_OrderChanged_once() => StaHost.Run(h =>
    {
        var a = Movable("a");
        var pinned = Movable("pinned", draggable: false);
        var c = Movable("c");
        var d = Movable("d");
        var group = h.Show(new MaPanelGroup { Items = { a, pinned, c, d } });
        h.Pump();
        var raised = 0;
        group.OrderChanged += (_, _) => raised++;

        Assert.That(a.BeginDrag(group, MidOf(group, a)), Is.True);
        a.UpdateDrag(MidOf(group, pinned));
        Assert.That(a.IsDragging, Is.True);
        Assert.That(a.DropIndex, Is.EqualTo(0));
        a.UpdateDrag(Below(group, c));
        Assert.That(a.DropIndex, Is.EqualTo(2));
        Assert.That(a.EndDrag(Below(group, c)), Is.True);

        Assert.That(Keys(group), Is.EqualTo(new[] { "c", "pinned", "a", "d" }));
        Assert.That(raised, Is.EqualTo(1));
        Assert.That(a.IsDragging, Is.False);
    });

    [Test]
    public void A_cancelled_drag_drops_nothing() => StaHost.Run(h =>
    {
        var a = Movable("a");
        var b = Movable("b");
        var group = h.Show(new MaPanelGroup { Items = { a, b } });
        h.Pump();
        var raised = 0;
        group.OrderChanged += (_, _) => raised++;

        Assert.That(a.BeginDrag(group, MidOf(group, a)), Is.True);
        a.UpdateDrag(Below(group, b));
        Assert.That(a.DropIndex, Is.EqualTo(1));
        a.CancelDrag();

        Assert.That(a.IsDragging, Is.False);
        Assert.That(a.EndDrag(Below(group, b)), Is.False);
        Assert.That(Keys(group), Is.EqualTo(new[] { "a", "b" }));
        Assert.That(raised, Is.EqualTo(0));
    });

    [Test]
    public void A_press_that_never_passes_the_threshold_moves_nothing() => StaHost.Run(h =>
    {
        var a = Movable("a");
        var b = Movable("b");
        var group = h.Show(new MaPanelGroup { Items = { a, b } });
        h.Pump();

        Assert.That(a.BeginDrag(group, MidOf(group, a)), Is.True);
        Assert.That(a.EndDrag(Below(group, b)), Is.False);
        Assert.That(Keys(group), Is.EqualTo(new[] { "a", "b" }));
    });

    [Test]
    public void A_drag_in_a_nested_group_never_moves_the_outer_groups_panels() => StaHost.Run(h =>
    {
        var innerA = Movable("ia");
        var innerB = Movable("ib");
        var inner = new MaPanelGroup { Items = { innerA, innerB } };
        var outerA = Movable("oa");
        outerA.Content = inner;
        var outerB = Movable("ob");
        var outer = h.Show(new MaPanelGroup { Items = { outerA, outerB } });
        h.Pump();
        var outerRaised = 0;
        outer.OrderChanged += (_, _) => outerRaised++;

        Assert.That(innerA.BeginDrag(outer, MidOf(outer, innerA)), Is.False);
        Assert.That(innerA.BeginDrag(inner, MidOf(inner, innerA)), Is.True);
        innerA.UpdateDrag(Below(inner, innerB));
        Assert.That(innerA.EndDrag(Below(inner, innerB)), Is.True);

        Assert.That(Keys(inner), Is.EqualTo(new[] { "ib", "ia" }));
        Assert.That(Keys(outer), Is.EqualTo(new[] { "oa", "ob" }));
        Assert.That(outerRaised, Is.EqualTo(0));
        Assert.That(outerA.IsDragging, Is.False);
    });

    [Test]
    public void The_grip_shows_and_the_header_takes_focus_only_on_a_draggable_panel_in_a_group() => StaHost.Run(h =>
    {
        var draggable = Movable("a");
        var pinned = Movable("pinned", draggable: false);
        var loose = Movable("loose");
        h.Show(new StackPanel { Children = { new MaPanelGroup { Items = { draggable, pinned } }, loose } });
        h.Pump();

        static UIElement Part(MaPanel p, string name) => (UIElement)p.Template.FindName(name, p);
        Assert.That(draggable.CanDrag, Is.True);
        Assert.That(Part(draggable, MaPanel.PartGrip).Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(Part(draggable, MaPanel.PartHeader).Focusable, Is.True);
        Assert.That(pinned.CanDrag, Is.False);
        Assert.That(Part(pinned, MaPanel.PartGrip).Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(Part(pinned, MaPanel.PartHeader).Focusable, Is.False);
        Assert.That(loose.CanDrag, Is.False);
        Assert.That(Part(loose, MaPanel.PartGrip).Visibility, Is.EqualTo(Visibility.Collapsed));

        MaPanelGroup.SetIsDraggable(pinned, true);
        Assert.That(pinned.CanDrag, Is.True);
    });
}
