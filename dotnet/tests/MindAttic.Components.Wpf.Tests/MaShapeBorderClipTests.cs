using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T185: MaShapeBorder.ClipToShape clips the child to the frame's outline.</summary>
public sealed class MaShapeBorderClipTests
{
    [Test]
    public void A_chamfer_clips_its_child_to_the_cut_corners() => StaHost.Run(h =>
    {
        var child = new Border { Background = Brushes.Red };
        var frame = new MaShapeBorder { Shape = MaShape.Chamfer, Chamfer = 20, ClipToShape = true, Width = 200, Height = 100, Child = child };
        h.Show(frame);

        Assert.That(child.Clip, Is.Not.Null);
        Assert.That(child.Clip!.FillContains(new Point(2, 2)), Is.False, "the top-left cut is outside the clip");
        Assert.That(child.Clip.FillContains(new Point(198, 98)), Is.False, "the bottom-right cut is outside the clip");
        Assert.That(child.Clip.FillContains(new Point(100, 50)), Is.True);
        Assert.That(child.Clip.FillContains(new Point(198, 2)), Is.True, "the top-right corner is square");
    });

    [Test]
    public void Padding_shifts_the_clip_into_the_childs_coordinates() => StaHost.Run(h =>
    {
        var child = new Border();
        var frame = new MaShapeBorder { Shape = MaShape.Chamfer, Chamfer = 20, ClipToShape = true, Padding = new Thickness(10), Width = 200, Height = 100, Child = child };
        h.Show(frame);

        // The child starts 10 px in, so the frame's (12,12), inside the cut's reach, is the child's (2,2).
        Assert.That(child.Clip!.FillContains(new Point(2, 2)), Is.False);
        Assert.That(child.Clip.FillContains(new Point(90, 40)), Is.True);
    });

    [Test]
    public void The_clip_follows_a_new_chamfer_and_leaves_a_swapped_out_child() => StaHost.Run(h =>
    {
        var child = new Border();
        var frame = new MaShapeBorder { Shape = MaShape.Chamfer, Chamfer = 10, ClipToShape = true, Width = 200, Height = 100, Child = child };
        h.Show(frame);
        Assert.That(child.Clip!.FillContains(new Point(12, 2)), Is.True, "inside a 10 px cut's reach");

        frame.Chamfer = 30;
        frame.UpdateLayout();
        Assert.That(child.Clip!.FillContains(new Point(12, 2)), Is.False, "now inside the deeper 30 px cut");

        frame.Child = new Border();
        frame.UpdateLayout();
        Assert.That(child.Clip, Is.Null);
    });

    [Test]
    public void ChamferCorners_cuts_only_the_corners_asked_for() => StaHost.Run(h =>
    {
        var child = new Border();
        var frame = new MaShapeBorder { Shape = MaShape.Chamfer, Chamfer = 20, ChamferCorners = MaCorners.TopLeft, ClipToShape = true, Width = 200, Height = 100, Child = child };
        h.Show(frame);

        Assert.That(child.Clip!.FillContains(new Point(2, 2)), Is.False, "top-left is cut");
        Assert.That(child.Clip.FillContains(new Point(198, 98)), Is.True, "bottom-right stays square");
        Assert.That(child.Clip.FillContains(new Point(198, 2)), Is.True, "top-right stays square");
        Assert.That(child.Clip.FillContains(new Point(2, 98)), Is.True, "bottom-left stays square");
        Assert.That(new MaShapeBorder().ChamferCorners, Is.EqualTo(MaCorners.Diagonal));
    });

    [Test]
    public void Off_by_default_and_turning_it_off_removes_only_its_own_clip() => StaHost.Run(h =>
    {
        var child = new Border();
        var frame = new MaShapeBorder { Shape = MaShape.Chamfer, Width = 200, Height = 100, Child = child };
        h.Show(frame);
        Assert.That(child.Clip, Is.Null);

        frame.ClipToShape = true;
        frame.UpdateLayout();
        Assert.That(child.Clip, Is.Not.Null);

        frame.ClipToShape = false;
        frame.UpdateLayout();
        Assert.That(child.Clip, Is.Null);

        var own = new RectangleGeometry(new Rect(0, 0, 5, 5));
        child.Clip = own;
        frame.InvalidateArrange();
        frame.UpdateLayout();
        Assert.That(child.Clip, Is.SameAs(own));
    });
}
