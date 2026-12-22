using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T120: the MaCombo ComboBox style. No test opens the drop-down: its popup is its own top-level window,
/// which would land on the user's screen.</summary>
public sealed class MaComboTests
{
    private static ComboBox Combo(StaHost h, bool editable = false) => h.Show(new ComboBox
    {
        Style = (Style)h.Window.FindResource("MaCombo"), ItemsSource = new[] { "Any", "Open", "Closed" },
        SelectedIndex = 1, IsEditable = editable, Width = 200,
    });

    private static T Part<T>(Control control, string name) where T : class => (T)control.Template.FindName(name, control);

    [Test]
    public void Closed_it_is_a_surface_box_with_the_chosen_option_and_a_chevron() => StaHost.Run(h =>
    {
        var combo = Combo(h);
        var toggle = Part<ToggleButton>(combo, "Toggle");
        var chevron = Part<TextBlock>(combo, "Chevron");

        Assert.That(toggle.Background, Is.SameAs(h.Window.FindResource("MaSurface")));
        Assert.That(toggle.BorderBrush, Is.SameAs(h.Window.FindResource("MaFieldBorder")));
        Assert.That(Part<ContentPresenter>(combo, "SelectionBox").Content, Is.EqualTo("Open"));
        Assert.That(chevron.Text, Is.EqualTo("\uE70D"));
        Assert.That(chevron.FontFamily.Source, Is.EqualTo("Segoe Fluent Icons, Segoe MDL2 Assets"));
        Assert.That(Part<TextBox>(combo, "PART_EditableTextBox").Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(combo.ItemContainerStyle, Is.SameAs(h.Window.FindResource("MaComboItem")));
    });

    [Test]
    public void Editable_shows_a_text_box_whose_text_picks_the_option() => StaHost.Run(h =>
    {
        var combo = Combo(h, editable: true);
        var box = Part<TextBox>(combo, "PART_EditableTextBox");

        Assert.That(box.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(Part<ContentPresenter>(combo, "SelectionBox").Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(box.Text, Is.EqualTo("Open"));

        box.Text = "Closed";
        h.Pump();
        Assert.That(combo.SelectedItem, Is.EqualTo("Closed"));
    });

    [Test]
    public void Keyboard_focus_outlines_it_in_MaFocus() => StaHost.Run(h =>
    {
        var combo = Combo(h);
        Assert.That(combo.Focus(), Is.True);
        h.Pump();
        var toggle = Part<ToggleButton>(combo, "Toggle");
        Assert.That(toggle.BorderBrush, Is.SameAs(h.Window.FindResource("MaFocus")));
        Assert.That(toggle.BorderThickness, Is.EqualTo(new Thickness(2)));
    });

    [Test]
    public void The_chosen_option_is_marked_by_a_bar_and_weight_not_colour_alone() => StaHost.Run(h =>
    {
        var item = h.Show(new ComboBoxItem { Style = (Style)h.Window.FindResource("MaComboItem"), Content = "Open" });
        var bar = Part<Border>(item, "SelectedBar");
        Assert.That(bar.Visibility, Is.EqualTo(Visibility.Hidden));

        item.IsSelected = true;
        h.Pump();
        Assert.That(bar.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(item.FontWeight, Is.EqualTo(FontWeights.SemiBold));
    });

    [Test]
    public void Switching_theme_recolours_it_live() => StaHost.Run(h =>
    {
        var toggle = Part<ToggleButton>(Combo(h), "Toggle");
        var dark = ((SolidColorBrush)toggle.Background).Color;

        MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        h.Pump();
        var light = ((SolidColorBrush)h.Window.FindResource("MaSurface")).Color;
        Assert.That(light, Is.Not.EqualTo(dark));
        Assert.That(((SolidColorBrush)toggle.Background).Color, Is.EqualTo(light));
    });

    [Test]
    public void Disabled_is_dimmed() => StaHost.Run(h =>
    {
        var combo = Combo(h);
        combo.IsEnabled = false;
        h.Pump();
        Assert.That(combo.Opacity, Is.EqualTo(0.5));
    });
}
