using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Shapes;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T228: the MaSlider slider style.</summary>
public sealed class MaSliderTests
{
    private static Slider Slider(StaHost h, Orientation orientation = Orientation.Horizontal)
    {
        var slider = new Slider { Style = (Style)h.Window.FindResource("MaSlider"), Orientation = orientation, Maximum = 100, Value = 40 };
        if (orientation == Orientation.Horizontal) slider.Width = 300;
        else slider.Height = 200;
        return h.Show(slider);
    }

    private static T Part<T>(Slider slider, string name) where T : class => (T)slider.Template.FindName(name, slider);

    private static Thumb Thumb(Slider slider) => Part<Track>(slider, "PART_Track").Thumb;

    private static Ellipse ThumbPart(Slider slider, string name) => (Ellipse)Thumb(slider).Template.FindName(name, Thumb(slider));

    [Test]
    public void Horizontal_is_a_thin_surface_rail_filled_in_the_accent_up_to_the_thumb() => StaHost.Run(h =>
    {
        var slider = Slider(h);
        var rail = Part<Border>(slider, "PART_Rail");
        var track = Part<Track>(slider, "PART_Track");

        Assert.That(rail.ActualHeight, Is.EqualTo(4d));
        Assert.That(rail.Background, Is.SameAs(h.Window.FindResource("MaSurface")));
        Assert.That(rail.BorderBrush, Is.SameAs(h.Window.FindResource("MaControlBorder")));
        Assert.That(track.DecreaseRepeatButton.Background, Is.SameAs(h.Window.FindResource("MaAccent")));
        Assert.That(ThumbPart(slider, "Dot").Fill, Is.SameAs(h.Window.FindResource("MaText")));
        Assert.That(Thumb(slider).ActualWidth, Is.EqualTo(14d));
        Assert.That(track.DecreaseRepeatButton.ActualWidth < track.IncreaseRepeatButton.ActualWidth, Is.True);
    });

    [Test]
    public void Vertical_runs_the_rail_up_the_middle() => StaHost.Run(h =>
    {
        var slider = Slider(h, Orientation.Vertical);
        var rail = Part<Border>(slider, "PART_Rail");
        var track = Part<Track>(slider, "PART_Track");

        Assert.That(rail.ActualWidth, Is.EqualTo(4d));
        Assert.That(track.Orientation, Is.EqualTo(Orientation.Vertical));
        Assert.That(track.DecreaseRepeatButton.ActualHeight < track.IncreaseRepeatButton.ActualHeight, Is.True);
    });

    [Test]
    public void A_host_foreground_reaches_the_fill() => StaHost.Run(h =>
    {
        var slider = Slider(h);
        var brush = new SolidColorBrush(Colors.Orange);
        slider.Foreground = brush;
        h.Pump();
        Assert.That(Part<Track>(slider, "PART_Track").DecreaseRepeatButton.Background, Is.SameAs(brush));
    });

    [Test]
    public void Keyboard_focus_rings_the_thumb_in_MaFocus() => StaHost.Run(h =>
    {
        var slider = Slider(h);
        var ring = ThumbPart(slider, "Ring");
        Assert.That(ring.Visibility, Is.EqualTo(Visibility.Collapsed));

        Assert.That(slider.Focus(), Is.True);
        h.Pump();
        Assert.That(ring.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(ring.Stroke, Is.SameAs(h.Window.FindResource("MaFocus")));
    });

    [Test]
    public void Switching_theme_recolours_it_live() => StaHost.Run(h =>
    {
        var slider = Slider(h);
        var rail = Part<Border>(slider, "PART_Rail");
        var darkSurface = ((SolidColorBrush)rail.Background).Color;

        MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        h.Pump();
        var lightSurface = ((SolidColorBrush)h.Window.FindResource("MaSurface")).Color;
        Assert.That(lightSurface, Is.Not.EqualTo(darkSurface));
        Assert.That(((SolidColorBrush)rail.Background).Color, Is.EqualTo(lightSurface));
    });

    [Test]
    public void Disabled_is_dimmed() => StaHost.Run(h =>
    {
        var slider = Slider(h);
        slider.IsEnabled = false;
        h.Pump();
        Assert.That(slider.Opacity, Is.EqualTo(0.5));
    });
}
