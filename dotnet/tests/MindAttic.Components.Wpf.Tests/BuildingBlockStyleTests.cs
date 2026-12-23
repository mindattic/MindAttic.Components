using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Threading;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T12: the building blocks the Orchestrator had to define itself are theme styles now.</summary>
public sealed class BuildingBlockStyleTests
{
    [Test]
    public void A_pill_choice_row_wraps_its_items_and_fills_the_chosen_one_with_the_accent() => Sta(() =>
    {
        var list = new ListBox { ItemsSource = new[] { "Linear", "Front-loaded", "Off" }, SelectedIndex = 1 };
        var window = Show(list, "MaPillChoice");
        try
        {
            Assert.That(((SolidColorBrush)list.Background).Color, Is.EqualTo(Brushes.Transparent.Color));
            Assert.That(Find<WrapPanel>(list), Is.TypeOf<WrapPanel>());
            var chosen = (ListBoxItem)list.ItemContainerGenerator.ContainerFromIndex(1);
            var other = (ListBoxItem)list.ItemContainerGenerator.ContainerFromIndex(0);
            Assert.That(Pill(chosen).Background, Is.EqualTo(window.FindResource("MaAccent")));
            Assert.That(Pill(other).Background, Is.EqualTo(window.FindResource("MaChrome")));
            Assert.That(Pill(chosen).CornerRadius, Is.EqualTo(new CornerRadius(14)));
            Assert.That(other.FocusVisualStyle, Is.SameAs(window.FindResource("MaFocusRing")));
            Assert.That(other.MinHeight >= 32, Is.True);
        }
        finally { window.Close(); }
    });

    [Test]
    public void A_pill_toggle_fills_with_the_accent_when_on() => Sta(() =>
    {
        var toggle = new Controls.MaButton { Content = "Autopilot" };
        var window = Show(toggle, "MaPillToggle");
        try
        {
            Assert.That(toggle.IsToggle, Is.True);
            Assert.That(toggle.EffectiveBackground, Is.EqualTo(window.FindResource("MaSurface")));
            toggle.IsChecked = true;
            Pump();
            Assert.That(toggle.EffectiveBackground, Is.EqualTo(window.FindResource("MaAccent")));
            Assert.That(toggle.FocusVisualStyle, Is.SameAs(window.FindResource("MaFocusRing")));
        }
        finally { window.Close(); }
    });

    [TestCase("MaPillToggle")]
    [TestCase("MaPinToggle")]
    public void Pill_and_pin_toggles_are_MaButton_presets_with_no_template_of_their_own(string key) => Sta(() =>
    {
        var window = OffScreenWindow.Create();
        try
        {
            var style = (Style)window.FindResource(key);
            Assert.That(style.TargetType, Is.EqualTo(typeof(Controls.MaButton)));
            Assert.That(style.Setters.OfType<Setter>().Select(s => s.Property), Does.Not.Contain(Control.TemplateProperty));
        }
        finally { window.Close(); }
    });

    [Test]
    public void A_card_is_a_raised_bordered_surface() => Sta(() =>
    {
        var card = new Border();
        var window = Show(card, "MaCard");
        try
        {
            Assert.That(card.Background, Is.EqualTo(window.FindResource("MaSurface")));
            Assert.That(card.BorderBrush, Is.EqualTo(window.FindResource("MaChromeBorder")));
            Assert.That(card.CornerRadius, Is.EqualTo(new CornerRadius(6)));
        }
        finally { window.Close(); }
    });

    [Test]
    public void A_chip_is_a_small_outlined_pill_whose_outline_a_based_on_style_can_colour() => Sta(() =>
    {
        var chip = new Border { Child = new TextBlock { Text = "Approved" } };
        var window = Show(chip, "MaChip");
        try
        {
            Assert.That(chip.BorderBrush, Is.EqualTo(window.FindResource("MaControlBorder")));
            Assert.That(chip.BorderThickness, Is.EqualTo(new Thickness(1)));
            Assert.That(chip.CornerRadius, Is.EqualTo(new CornerRadius(9)));
            Assert.That(chip.Padding, Is.EqualTo(new Thickness(7, 1, 7, 1)));

            var state = new Style(typeof(Border), (Style)window.FindResource("MaChip"));
            state.Setters.Add(new Setter(Border.BorderBrushProperty, new DynamicResourceExtension("MaGood")));
            chip.Style = state;
            Pump();
            Assert.That(chip.BorderBrush, Is.EqualTo(window.FindResource("MaGood")));
            Assert.That(chip.CornerRadius, Is.EqualTo(new CornerRadius(9)));
        }
        finally { window.Close(); }
    });

    [Test]
    public void Stat_tiles_are_tile_buttons_with_the_focus_ring_and_the_small_one_speaks_its_tooltip() => Sta(() =>
    {
        var small = new Controls.MaButton { Content = "12", ToolTip = "Twelve agents working" };
        var window = Show(small, "MaSmallStat");
        try
        {
            var stat = (Style)window.FindResource("MaStatCard");
            Assert.That(stat.BasedOn, Is.SameAs(window.FindResource("MaTileButton")));
            Assert.That(small.Style.BasedOn, Is.SameAs(stat));
            Assert.That(small.ActualHeight >= 74, Is.True);
            Assert.That(small.MinWidth, Is.EqualTo(0));
            Assert.That(small.FocusVisualStyle, Is.SameAs(window.FindResource("MaFocusRing")));
            Assert.That(AutomationProperties.GetHelpText(small), Is.EqualTo("Twelve agents working"));
        }
        finally { window.Close(); }
    });

    [Test]
    public void Text_styles_are_headings_where_they_should_be() => Sta(() =>
    {
        var heading = new TextBlock { Text = "Repos" };
        var window = Show(heading, "MaHeading");
        try
        {
            Assert.That(AutomationProperties.GetHeadingLevel(heading), Is.EqualTo(AutomationHeadingLevel.Level2));
            // In the window, as in an app: the theme's brushes are dynamic and resolve from the tree (M.COMP-T11).
            var label = new TextBlock { Style = (Style)window.FindResource("MaSectionLabel") };
            var muted = new TextBlock { Style = (Style)window.FindResource("MaMutedText") };
            ((Grid)window.Content).Children.Add(label);
            ((Grid)window.Content).Children.Add(muted);
            Pump();
            Assert.That(AutomationProperties.GetHeadingLevel(label), Is.EqualTo(AutomationHeadingLevel.Level3));
            Assert.That(label.Foreground, Is.EqualTo(window.FindResource("MaMuted")));
            Assert.That(muted.Foreground, Is.EqualTo(window.FindResource("MaMuted")));
            Assert.That(muted.TextTrimming, Is.EqualTo(TextTrimming.CharacterEllipsis));
        }
        finally { window.Close(); }
    });

    [Test]
    public void The_focus_ring_is_a_2px_McFocus_outline_just_outside_the_control() => Sta(() =>
    {
        var window = Show(new Border(), "MaCard");
        try
        {
            var ring = (Style)window.FindResource("MaFocusRing");
            var template = (ControlTemplate)((Setter)ring.Setters.Single()).Value;
            var outline = (Border)template.LoadContent();
            ((Grid)window.Content).Children.Add(outline); // its MaFocus is dynamic and resolves from the tree (M.COMP-T11)
            Pump();
            Assert.That(outline.BorderThickness, Is.EqualTo(new Thickness(2)));
            Assert.That(outline.Margin, Is.EqualTo(new Thickness(-3)));
            Assert.That(((SolidColorBrush)outline.BorderBrush).Color, Is.EqualTo(((SolidColorBrush)window.FindResource("MaFocus")).Color));
        }
        finally { window.Close(); }
    });

    // ---- harness ----

    private static Window Show(FrameworkElement element, string styleKey)
    {
        var window = OffScreenWindow.Create(600, 300, new Grid { Children = { element } });
        element.Style = (Style)window.FindResource(styleKey);
        OffScreenWindow.Show(window);
        Pump();
        return window;
    }

    private static Border Pill(Control control)
    {
        control.ApplyTemplate();
        return (Border)control.Template.FindName("Bd", control);
    }

    private static T? Find<T>(DependencyObject root) where T : DependencyObject
    {
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(root); i++)
        {
            var child = VisualTreeHelper.GetChild(root, i);
            if (child is T match) return match;
            if (Find<T>(child) is { } deeper) return deeper;
        }
        return null;
    }

    private static void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.SystemIdle, () => { });

    private static void Sta(Action test)
    {
        ExceptionDispatchInfo? failure = null;
        var thread = new Thread(() =>
        {
            try { test(); }
            catch (Exception ex) { failure = ExceptionDispatchInfo.Capture(ex); }
            finally { Dispatcher.CurrentDispatcher.InvokeShutdown(); }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        failure?.Throw();
    }
}
