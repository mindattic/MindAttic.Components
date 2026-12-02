using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>MaCalloutToolTip (M.COMP-T167): the pure placement rules, the DIP/device-pixel step, the chrome's layout
/// and outline, the template and the MaCallout attached properties.</summary>
public sealed class MaCalloutToolTipTests
{
    // A 1920x1080 screen with a 40px taskbar; a 300x60 bubble; the control's defaults.
    private static readonly Rect Work = new(0, 0, 1920, 1040);
    private static readonly Size Bubble = new(300, 60);
    private const double Gap = 2, Arrow = 7, Radius = 4;
    private const double Reach = Gap + Arrow;
    private const double MinArrow = Radius + Arrow, MaxArrow = 60 - Radius - Arrow;

    private static CalloutPlacementResult Place(Rect target, MaCalloutSide preferred = MaCalloutSide.Right, Rect? work = null) =>
        CalloutPlacement.Compute(target, Bubble, work ?? Work, preferred, Gap, Arrow, Radius);

    [Test]
    public void Preferred_side_that_fits_is_kept_with_the_arrow_tip_a_gap_from_the_targets_edge()
    {
        var p = Place(new Rect(0, 100, 200, 40));
        Assert.That(p.Side, Is.EqualTo(MaCalloutSide.Right));
        Assert.That(p.BubbleOrigin.X, Is.EqualTo(200 + Reach));
        Assert.That(p.BubbleOrigin.Y, Is.EqualTo(120 - 30)); // centred on the target
        Assert.That(p.ArrowOffset, Is.EqualTo(30));          // pointing at the target's centre
    }

    [Test]
    public void Flips_to_the_left_at_the_right_screen_edge()
    {
        var p = Place(new Rect(1800, 100, 100, 40));
        Assert.That(p.Side, Is.EqualTo(MaCalloutSide.Left));
        Assert.That(p.BubbleOrigin.X, Is.EqualTo(1800 - Reach - 300));
    }

    [Test]
    public void Flips_to_the_right_at_the_left_screen_edge()
    {
        var p = Place(new Rect(10, 100, 100, 40), MaCalloutSide.Left);
        Assert.That(p.Side, Is.EqualTo(MaCalloutSide.Right));
        Assert.That(p.BubbleOrigin.X, Is.EqualTo(110 + Reach));
    }

    [Test]
    public void Flips_between_top_and_bottom_on_the_vertical_axis()
    {
        var below = Place(new Rect(500, 100, 100, 30), MaCalloutSide.Bottom);
        Assert.That(below.Side, Is.EqualTo(MaCalloutSide.Bottom));
        Assert.That(below.BubbleOrigin.Y, Is.EqualTo(130 + Reach));
        Assert.That(below.BubbleOrigin.X, Is.EqualTo(550 - 150));
        Assert.That(below.ArrowOffset, Is.EqualTo(150));

        var flipped = Place(new Rect(500, 1000, 100, 30), MaCalloutSide.Bottom);
        Assert.That(flipped.Side, Is.EqualTo(MaCalloutSide.Top));
        Assert.That(flipped.BubbleOrigin.Y, Is.EqualTo(1000 - Reach - 60));

        var up = Place(new Rect(500, 20, 100, 30), MaCalloutSide.Top);
        Assert.That(up.Side, Is.EqualTo(MaCalloutSide.Bottom));
    }

    [Test]
    public void Shifts_up_to_stay_above_the_bottom_of_the_work_area()
    {
        var p = Place(new Rect(0, 1000, 200, 30));
        Assert.That(p.Side, Is.EqualTo(MaCalloutSide.Right));
        Assert.That(p.BubbleOrigin.Y, Is.EqualTo(1040 - 60));
        Assert.That(p.ArrowOffset, Is.EqualTo(1015 - 980)); // still at the target's centre
    }

    [Test]
    public void Shifts_down_to_stay_below_the_top_of_the_work_area()
    {
        var p = Place(new Rect(0, 0, 200, 30), work: new Rect(0, 0, 1920, 1040));
        Assert.That(p.BubbleOrigin.Y, Is.EqualTo(0));
        Assert.That(p.ArrowOffset, Is.EqualTo(15));
    }

    [Test]
    public void Shifts_sideways_to_stay_inside_the_right_edge_when_above_or_below()
    {
        var p = Place(new Rect(1880, 500, 30, 30), MaCalloutSide.Bottom);
        Assert.That(p.BubbleOrigin.X, Is.EqualTo(1920 - 300));
        Assert.That(p.ArrowOffset, Is.EqualTo(1895 - 1620));
    }

    [Test]
    public void Arrow_is_clamped_clear_of_the_corners_at_both_ends()
    {
        var top = Place(new Rect(0, 0, 200, 4));
        Assert.That(top.BubbleOrigin.Y, Is.EqualTo(0));
        Assert.That(top.ArrowOffset, Is.EqualTo(MinArrow));

        var bottom = Place(new Rect(0, 1036, 200, 4));
        Assert.That(bottom.BubbleOrigin.Y, Is.EqualTo(980));
        Assert.That(bottom.ArrowOffset, Is.EqualTo(MaxArrow));
    }

    [Test]
    public void Arrow_is_centred_when_the_edge_is_too_short_for_its_base()
    {
        Assert.That(CalloutPlacement.ClampArrow(3, 20, Arrow, Radius), Is.EqualTo(10));
        Assert.That(CalloutPlacement.ClampArrow(double.NaN, 20, Arrow, Radius), Is.EqualTo(10));
        Assert.That(CalloutPlacement.ClampArrow(0, 60, Arrow, Radius), Is.EqualTo(MinArrow));
    }

    [Test]
    public void Neither_side_fits_takes_the_roomier_one_and_stays_inside_the_work_area()
    {
        var narrow = new Rect(0, 0, 400, 1040);
        var roomierRight = Place(new Rect(100, 100, 100, 40), MaCalloutSide.Left, narrow); // 200 right vs 100 left
        Assert.That(roomierRight.Side, Is.EqualTo(MaCalloutSide.Right));
        Assert.That(roomierRight.BubbleOrigin.X, Is.EqualTo(400 - 300));

        var roomierLeft = Place(new Rect(200, 100, 100, 40), MaCalloutSide.Right, narrow); // 100 right vs 200 left
        Assert.That(roomierLeft.Side, Is.EqualTo(MaCalloutSide.Left));
        Assert.That(roomierLeft.BubbleOrigin.X, Is.EqualTo(0));

        var tie = Place(new Rect(150, 100, 100, 40), MaCalloutSide.Right, narrow);
        Assert.That(tie.Side, Is.EqualTo(MaCalloutSide.Right)); // a tie keeps the preferred side
    }

    [Test]
    public void Target_partly_off_screen_flips_and_clamps_the_arrow()
    {
        var offRight = Place(new Rect(1880, 100, 100, 40)); // runs 60px past the right edge
        Assert.That(offRight.Side, Is.EqualTo(MaCalloutSide.Left));
        Assert.That(offRight.BubbleOrigin.X, Is.EqualTo(1880 - Reach - 300));

        var offBottom = Place(new Rect(0, 1020, 200, 60)); // centre (1050) below the work area
        Assert.That(offBottom.BubbleOrigin.Y, Is.EqualTo(980));
        Assert.That(offBottom.ArrowOffset, Is.EqualTo(MaxArrow));
    }

    [Test]
    public void Monitor_with_a_non_zero_origin_is_respected()
    {
        var second = new Rect(1920, -200, 1280, 984); // a monitor to the right, higher up
        var p = Place(new Rect(3100, -195, 80, 20), work: second);
        Assert.That(p.Side, Is.EqualTo(MaCalloutSide.Left));
        Assert.That(p.BubbleOrigin.Y, Is.EqualTo(-200));
        Assert.That(p.ArrowOffset, Is.EqualTo(-185 - -200));
    }

    [Test]
    public void Screen_placement_converts_between_device_pixels_and_dips_at_150_percent()
    {
        // A 300x40 DIP target at 150% (450x60 device pixels); a 300x60 DIP bubble measured with its arrow on the left.
        const double s = 1.5;
        var target = new Rect(300, 150, 450, 60);
        var popup = new Size((300 + Arrow) * s, 60 * s);
        var (side, origin, arrowDip) = MaCalloutToolTip.PlaceOnScreen(target, popup, MaCalloutSide.Right,
            new Rect(0, 0, 2880, 1560), MaCalloutSide.Right, Gap, Arrow, Radius, s, s);
        Assert.That(side, Is.EqualTo(MaCalloutSide.Right));
        Assert.That(origin.X, Is.EqualTo(750 + Gap * s).Within(1e-6));   // the popup (arrow strip included) starts a gap past the target
        Assert.That(origin.Y, Is.EqualTo(180 - 45).Within(1e-6));        // bubble centred on the target in device pixels
        Assert.That(arrowDip, Is.EqualTo(30).Within(1e-6));              // the template gets DIPs

        // Measured while it was still laid out for Top (arrow strip at the bottom): the same bubble, the same answer.
        var (side2, origin2, arrow2) = MaCalloutToolTip.PlaceOnScreen(target, new Size(300 * s, (60 + Arrow) * s), MaCalloutSide.Top,
            new Rect(0, 0, 2880, 1560), MaCalloutSide.Right, Gap, Arrow, Radius, s, s);
        Assert.That((side2, origin2.X, origin2.Y, arrow2), Is.EqualTo((side, origin.X, origin.Y, arrowDip)));
    }

    [Test]
    public void Screen_placement_puts_the_popup_origin_at_the_arrow_strip_for_left_and_top()
    {
        var target = new Rect(1800, 500, 100, 40);
        var popup = new Size(300 + Arrow, 60);
        var (side, origin, _) = MaCalloutToolTip.PlaceOnScreen(target, popup, MaCalloutSide.Right, Work, MaCalloutSide.Right, Gap, Arrow, Radius, 1, 1);
        Assert.That(side, Is.EqualTo(MaCalloutSide.Left));
        Assert.That(origin.X, Is.EqualTo(1800 - Reach - 300)); // the bubble's left; the arrow strip is on its right

        var below = MaCalloutToolTip.PlaceOnScreen(new Rect(500, 100, 100, 30), new Size(300, 60 + Arrow), MaCalloutSide.Bottom,
            Work, MaCalloutSide.Bottom, Gap, Arrow, Radius, 1, 1);
        Assert.That(below.PopupOrigin.Y, Is.EqualTo(130 + Gap)); // the arrow strip is on top, so the popup starts at the arrow tip
    }

    [TestCase(MaCalloutSide.Right, 7, 0)]
    [TestCase(MaCalloutSide.Left, 7, 0)]
    [TestCase(MaCalloutSide.Top, 0, 7)]
    [TestCase(MaCalloutSide.Bottom, 0, 7)]
    public void Chrome_reserves_the_arrow_strip_on_the_facing_edge_only(MaCalloutSide side, double extraW, double extraH) => StaHost.Run(h =>
    {
        var child = new Border { Width = 100, Height = 20 };
        var chrome = h.Show(new MaCalloutChrome
        {
            Side = side, ArrowSize = 7, BorderThickness = new Thickness(1), Padding = new Thickness(8, 5, 8, 5),
            Child = child, HorizontalAlignment = HorizontalAlignment.Left,
        });
        h.Pump();
        Assert.That(chrome.ActualWidth, Is.EqualTo(100 + 18 + extraW).Within(1e-3));
        Assert.That(chrome.ActualHeight, Is.EqualTo(20 + 12 + extraH).Within(1e-3));
        var at = child.TranslatePoint(new Point(0, 0), chrome);
        Assert.That(at.X, Is.EqualTo(side == MaCalloutSide.Right ? 7 + 9 : 9).Within(1e-3));
        Assert.That(at.Y, Is.EqualTo(side == MaCalloutSide.Bottom ? 7 + 6 : 6).Within(1e-3));
    });

    [TestCase(MaCalloutSide.Right)]
    [TestCase(MaCalloutSide.Left)]
    [TestCase(MaCalloutSide.Top)]
    [TestCase(MaCalloutSide.Bottom)]
    public void Chrome_outline_reaches_the_arrow_tip_on_the_facing_edge(MaCalloutSide side)
    {
        var bounds = new Rect(0, 0, 120, 40);
        var g = MaCalloutChrome.BuildGeometry(bounds, side, 7, 20, 4, 1)!;
        var box = g.Bounds;
        // The tip touches the outer edge (inset by half the pen); the other edges are the bubble's.
        Assert.That(side switch
        {
            MaCalloutSide.Right => box.Left,
            MaCalloutSide.Left => bounds.Right - box.Right,
            MaCalloutSide.Bottom => box.Top,
            _ => bounds.Bottom - box.Bottom,
        }, Is.EqualTo(0.5).Within(1e-6));
        var tip = side switch
        {
            MaCalloutSide.Right => new Point(0.5, 20),
            MaCalloutSide.Left => new Point(119.5, 20),
            MaCalloutSide.Bottom => new Point(20, 0.5),
            _ => new Point(20, 39.5),
        };
        Assert.That(g.FillContains(tip, 0.01, System.Windows.Media.ToleranceType.Absolute) || g.StrokeContains(new System.Windows.Media.Pen(null, 1), tip), Is.True);
        // Beside the tip, outside the bubble, is empty (it's a point, not a strip).
        var beside = side switch
        {
            MaCalloutSide.Right => new Point(2, 4),
            MaCalloutSide.Left => new Point(118, 4),
            MaCalloutSide.Bottom => new Point(4, 2),
            _ => new Point(4, 38),
        };
        Assert.That(g.FillContains(beside), Is.False);
    }

    [Test]
    public void Template_draws_with_theme_brushes_and_follows_the_side() => StaHost.Run(h =>
    {
        var tip = Themed(new MaCalloutToolTip { Content = "Cutoffs: 98% / 90%" });
        var chrome = (MaCalloutChrome)tip.Template.FindName("PART_Chrome", tip);
        Assert.That(chrome, Is.TypeOf<MaCalloutChrome>());
        Assert.That(chrome.Background, Is.SameAs(tip.FindResource("MaSurface")));
        Assert.That(chrome.BorderBrush, Is.SameAs(tip.FindResource("MaChromeBorder")));
        Assert.That(tip.Foreground, Is.SameAs(tip.FindResource("MaText")));
        Assert.That(tip.MaxWidth, Is.EqualTo(420));
        Assert.That(tip.Placement, Is.EqualTo(PlacementMode.Custom));
        Assert.That(tip.CustomPopupPlacementCallback, Is.Not.Null);
        Assert.That(chrome.Side, Is.EqualTo(MaCalloutSide.Right));

        tip.PreferredSide = MaCalloutSide.Bottom; // closed: the template shows the preferred side
        Assert.That(tip.Side, Is.EqualTo(MaCalloutSide.Bottom));
        Assert.That(chrome.Side, Is.EqualTo(MaCalloutSide.Bottom));
    });

    [Test]
    public void Callout_text_wraps_at_the_tooltip_width() => StaHost.Run(_ =>
    {
        var tip = Themed(new MaCalloutToolTip { Content = string.Join(" ", Enumerable.Repeat("weekly reset Friday 9:00", 30)) });
        Assert.That(tip.DesiredSize.Width <= 420.5, Is.True, $"{tip.DesiredSize.Width}");
        Assert.That(tip.DesiredSize.Height > 40, Is.True, $"{tip.DesiredSize.Height}");
    });

    /// <summary>A ToolTip can't sit in a panel (WPF only parents it to its popup), so a test themes and lays one out
    /// on its own: Theme.xaml in its own resources, its implicit style applied, measured and arranged.</summary>
    internal static MaCalloutToolTip Themed(MaCalloutToolTip tip, params Uri[] extra)
    {
        _ = typeof(MaTheme);
        tip.Resources.MergedDictionaries.Add(new ResourceDictionary { Source = new Uri("pack://application:,,,/MindAttic.Components.Wpf;component/Theme.xaml") });
        foreach (var uri in extra) tip.Resources.MergedDictionaries.Add(new ResourceDictionary { Source = uri });
        tip.Style = (Style)tip.FindResource(typeof(MaCalloutToolTip));
        tip.ApplyTemplate();
        tip.Measure(new Size(2000, 2000));
        tip.Arrange(new Rect(tip.DesiredSize));
        tip.UpdateLayout();
        return tip;
    }

    [Test]
    public void Attached_tooltip_becomes_a_callout_and_follows_its_value_and_placement() => StaHost.Run(h =>
    {
        var button = h.Show(new Button { Content = "x" });
        MaCallout.SetToolTip(button, "first");
        var callout = (MaCalloutToolTip)button.ToolTip;
        Assert.That(callout, Is.TypeOf<MaCalloutToolTip>());
        Assert.That(callout.Content, Is.EqualTo("first"));
        Assert.That(callout.PreferredSide, Is.EqualTo(MaCalloutSide.Right));

        MaCallout.SetToolTip(button, "second");
        Assert.That(button.ToolTip, Is.SameAs(callout)); // one callout per element, its content kept live
        Assert.That(callout.Content, Is.EqualTo("second"));

        MaCallout.SetPlacement(button, MaCalloutSide.Top);
        Assert.That(callout.PreferredSide, Is.EqualTo(MaCalloutSide.Top));

        MaCallout.SetToolTip(button, "");
        Assert.That(button.ToolTip, Is.Null);
        MaCallout.SetToolTip(button, "back");
        Assert.That(button.ToolTip, Is.SameAs(callout));
        MaCallout.SetToolTip(button, null);
        Assert.That(button.ToolTip, Is.Null);
    });

    [Test]
    public void Attached_tooltip_in_a_style_gives_each_element_its_own_bound_callout() => StaHost.Run(h =>
    {
        var style = new Style(typeof(Button));
        style.Setters.Add(new Setter(MaCallout.PlacementProperty, MaCalloutSide.Left));
        style.Setters.Add(new Setter(MaCallout.ToolTipProperty, new Binding("Tip")));
        style.Setters.Add(new Setter(ToolTipService.InitialShowDelayProperty, 0));
        var a = h.Show(new Button { Style = style, DataContext = new { Tip = "alpha" } });
        var b = h.Show(new Button { Style = style, DataContext = new { Tip = "beta" } });
        h.Pump();
        var ca = (MaCalloutToolTip)a.ToolTip;
        Assert.That(ca, Is.TypeOf<MaCalloutToolTip>());
        var cb = (MaCalloutToolTip)b.ToolTip;
        Assert.That(cb, Is.TypeOf<MaCalloutToolTip>());
        Assert.That(cb, Is.Not.SameAs(ca));
        Assert.That((ca.Content, cb.Content), Is.EqualTo(("alpha", "beta")));
        Assert.That(ca.PreferredSide, Is.EqualTo(MaCalloutSide.Left));
        Assert.That(ToolTipService.GetInitialShowDelay(a), Is.EqualTo(0)); // the owner's ToolTipService settings still apply
    });

    [Test]
    public void Attached_tooltip_template_draws_rich_content_in_either_order_and_goes_back_to_text() => StaHost.Run(h =>
    {
        // M.COMP-T193: a callout can draw its value with a DataTemplate (a chart, say), not only as a text line.
        var template = new DataTemplate { VisualTree = new FrameworkElementFactory(typeof(System.Windows.Shapes.Rectangle)) };
        var first = h.Show(new Button { Content = "x" });
        MaCallout.SetToolTip(first, new object());
        var callout = (MaCalloutToolTip)first.ToolTip;
        Assert.That(callout, Is.TypeOf<MaCalloutToolTip>());
        Assert.That(callout.ReadLocalValue(ContentControl.ContentTemplateProperty), Is.EqualTo(DependencyProperty.UnsetValue)); // the style's text line
        MaCallout.SetToolTipTemplate(first, template);
        Assert.That(callout.ContentTemplate, Is.SameAs(template));
        MaCallout.SetToolTipTemplate(first, null);
        Assert.That(callout.ReadLocalValue(ContentControl.ContentTemplateProperty), Is.EqualTo(DependencyProperty.UnsetValue));

        var second = h.Show(new Button { Content = "y" });
        MaCallout.SetToolTipTemplate(second, template); // template before the value
        MaCallout.SetToolTip(second, new object());
        Assert.That(second.ToolTip, Is.TypeOf<MaCalloutToolTip>());
        Assert.That(((MaCalloutToolTip)second.ToolTip).ContentTemplate, Is.SameAs(template));

        var third = h.Show(new Button { Content = "z" });
        var element = new Border();
        MaCallout.SetToolTip(third, element); // an element is shown as itself, not as its type name
        var own = (MaCalloutToolTip)third.ToolTip;
        Assert.That(own, Is.TypeOf<MaCalloutToolTip>());
        Assert.That(own.Content, Is.SameAs(element));
        Assert.That(own.ContentTemplate, Is.Null);
    });

    [Test]
    public void Placement_callback_without_a_target_falls_back_beside_it() => StaHost.Run(_ =>
    {
        // WPF never calls it without a target on screen, but it mustn't throw if it did.
        var tip = new MaCalloutToolTip();
        var placed = tip.CustomPopupPlacementCallback(new Size(100, 30), new Size(50, 20), new Point()).Single();
        Assert.That(placed.Point, Is.EqualTo(new Point(50, 0)));
    });
}
