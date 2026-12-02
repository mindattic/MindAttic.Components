using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Shapes;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T121: the MaCheck check box style.</summary>
public sealed class MaCheckTests
{
    private static CheckBox Check(StaHost h, object? content = null, bool? isChecked = false) =>
        h.Show(new CheckBox { Style = (Style)h.Window.FindResource("MaCheck"), Content = content, IsChecked = isChecked });

    private static T Part<T>(CheckBox box, string name) where T : class => (T)box.Template.FindName(name, box);

    [Test]
    public void Unchecked_is_an_outlined_surface_box_with_no_mark() => StaHost.Run(h =>
    {
        var box = Check(h, "Dark theme");
        var square = Part<Border>(box, "PART_Box");

        Assert.That(square.Background, Is.SameAs(h.Window.FindResource("MaSurface")));
        Assert.That(square.BorderBrush, Is.SameAs(h.Window.FindResource("MaFieldBorder")));
        Assert.That(Part<TextBlock>(box, "PART_Glyph").Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(Part<Rectangle>(box, "PART_Dash").Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(box.Foreground, Is.SameAs(h.Window.FindResource("MaText")));
        Assert.That(square.ActualWidth, Is.EqualTo(18d));
    });

    [Test]
    public void Checked_fills_with_the_accent_and_shows_the_icon_font_check_mark() => StaHost.Run(h =>
    {
        var box = Check(h, "Dark theme", true);
        var square = Part<Border>(box, "PART_Box");
        var glyph = Part<TextBlock>(box, "PART_Glyph");

        Assert.That(square.Background, Is.SameAs(h.Window.FindResource("MaAccent")));
        Assert.That(glyph.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(glyph.Text, Is.EqualTo(""));
        Assert.That(glyph.FontFamily.Source, Is.EqualTo("Segoe Fluent Icons, Segoe MDL2 Assets"));
        Assert.That(glyph.Foreground, Is.SameAs(h.Window.FindResource("MaOnAccent")));
    });

    [Test]
    public void Indeterminate_shows_a_bar_instead_of_the_mark() => StaHost.Run(h =>
    {
        var box = Check(h, "Some", null);
        box.IsThreeState = true;
        h.Pump();
        Assert.That(Part<Rectangle>(box, "PART_Dash").Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(Part<TextBlock>(box, "PART_Glyph").Visibility, Is.EqualTo(Visibility.Collapsed));
    });

    [Test]
    public void Toggling_through_automation_checks_and_unchecks_it() => StaHost.Run(h =>
    {
        var box = Check(h, "Enabled");
        var peer = UIElementAutomationPeer.CreatePeerForElement(box);
        var toggle = (IToggleProvider)peer.GetPattern(PatternInterface.Toggle);

        toggle.Toggle();
        h.Pump();
        Assert.That(box.IsChecked, Is.True);
        Assert.That(Part<TextBlock>(box, "PART_Glyph").Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(peer.GetName(), Is.EqualTo("Enabled"));

        toggle.Toggle();
        h.Pump();
        Assert.That(box.IsChecked, Is.False);
    });

    [Test]
    public void Keyboard_focus_outlines_the_box_in_MaFocus() => StaHost.Run(h =>
    {
        var box = Check(h, "Enabled");
        Assert.That(box.Focus(), Is.True);
        h.Pump();
        Assert.That(Part<Border>(box, "PART_Box").BorderBrush, Is.SameAs(h.Window.FindResource("MaFocus")));
    });

    [Test]
    public void Switching_theme_recolours_it_live() => StaHost.Run(h =>
    {
        var box = Check(h, "Enabled", true);
        var square = Part<Border>(box, "PART_Box");
        var darkSurface = ((SolidColorBrush)h.Window.FindResource("MaSurface")).Color;

        box.IsChecked = false;
        h.Pump();
        Assert.That(((SolidColorBrush)square.Background).Color, Is.EqualTo(darkSurface));

        MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        h.Pump();
        var lightSurface = ((SolidColorBrush)h.Window.FindResource("MaSurface")).Color;
        Assert.That(lightSurface, Is.Not.EqualTo(darkSurface));
        Assert.That(((SolidColorBrush)square.Background).Color, Is.EqualTo(lightSurface));
        Assert.That(((SolidColorBrush)box.Foreground).Color, Is.EqualTo(((SolidColorBrush)h.Window.FindResource("MaText")).Color));
    });

    [Test]
    public void Disabled_is_dimmed() => StaHost.Run(h =>
    {
        var box = Check(h, "Enabled");
        box.IsEnabled = false;
        h.Pump();
        Assert.That(box.Opacity, Is.EqualTo(0.5));
    });
}
