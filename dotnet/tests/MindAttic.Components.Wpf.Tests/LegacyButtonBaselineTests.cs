using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T298 (child of M.COMP-T255): rasterizes the legacy button styles' triggered states, in both
/// themes, against committed PNG baselines under Baselines/&lt;StyleKey&gt;/. MaButton, MaPrimaryButton,
/// MaTileButton, MaStatCard, MaSmallStat, MaPillChoice and MaPinToggle were added by M.COMP-T301.</summary>
public sealed class LegacyButtonBaselineTests
{
    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("disabled", false)] [TestCase("disabled", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaButton_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var button = h.Show(new MaButton
        {
            Content = "Retry", Style = (Style)h.Window.FindResource("MaButton"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        ApplyButtonState(button, state);
        h.Pump();
        VisualBaseline.AssertMatchesBaseline(button, "MaButton", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("disabled", false)] [TestCase("disabled", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaPrimaryButton_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var button = h.Show(new MaButton
        {
            Content = "Apply", Style = (Style)h.Window.FindResource("MaPrimaryButton"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        ApplyButtonState(button, state);
        h.Pump();
        VisualBaseline.AssertMatchesBaseline(button, "MaPrimaryButton", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("pressed", false)] [TestCase("pressed", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaTileButton_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var button = h.Show(new MaButton
        {
            Content = "Agents", Style = (Style)h.Window.FindResource("MaTileButton"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        ApplyPressableButtonState(button, state);
        h.Pump();
        VisualBaseline.AssertMatchesBaseline(button, "MaTileButton", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("pressed", false)] [TestCase("pressed", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaStatCard_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var button = h.Show(new MaButton
        {
            Content = "12", Style = (Style)h.Window.FindResource("MaStatCard"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        ApplyPressableButtonState(button, state);
        h.Pump();
        VisualBaseline.AssertMatchesBaseline(button, "MaStatCard", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("pressed", false)] [TestCase("pressed", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaSmallStat_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var button = h.Show(new MaButton
        {
            Content = "12", Style = (Style)h.Window.FindResource("MaSmallStat"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        ApplyPressableButtonState(button, state);
        h.Pump();
        VisualBaseline.AssertMatchesBaseline(button, "MaSmallStat", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("checked", false)] [TestCase("checked", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaPillChoice_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var list = h.Show(new ListBox
        {
            ItemsSource = new[] { "Linear", "Front-loaded", "Off" },
            Style = (Style)h.Window.FindResource("MaPillChoice"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        h.Pump();
        switch (state)
        {
            case "hover":
            {
                var container = (ListBoxItem)list.ItemContainerGenerator.ContainerFromIndex(0)!;
                VisualBaseline.Force(container, UIElement.IsMouseOverProperty, true);
                break;
            }
            case "focus":
            {
                var container = (ListBoxItem)list.ItemContainerGenerator.ContainerFromIndex(0)!;
                VisualBaseline.Force(container, UIElement.IsKeyboardFocusedProperty, true);
                break;
            }
            case "checked": list.SelectedIndex = 0; break;
        }

        h.Pump();
        VisualBaseline.AssertMatchesBaseline(list, "MaPillChoice", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    public void MaPinToggle_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var toggle = h.Show(new ToggleButton
        {
            Content = "Pin", Style = (Style)h.Window.FindResource("MaPinToggle"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        if (state == "hover") VisualBaseline.Force(toggle, UIElement.IsMouseOverProperty, true);
        h.Pump();
        VisualBaseline.AssertMatchesBaseline(toggle, "MaPinToggle", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("disabled", false)] [TestCase("disabled", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaToolButton_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var button = h.Show(new MaButton
        {
            Content = "", Style = (Style)h.Window.FindResource("MaToolButton"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        ApplyButtonState(button, state);
        h.Pump();
        VisualBaseline.AssertMatchesBaseline(button, "MaToolButton", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("disabled", false)] [TestCase("disabled", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaTextButton_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var button = h.Show(new MaButton
        {
            Content = "Save", Style = (Style)h.Window.FindResource("MaTextButton"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        ApplyButtonState(button, state);
        h.Pump();
        VisualBaseline.AssertMatchesBaseline(button, "MaTextButton", state, light);
    });

    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("checked", false)] [TestCase("checked", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaPillToggle_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var toggle = h.Show(new ToggleButton
        {
            Content = "Autopilot", Style = (Style)h.Window.FindResource("MaPillToggle"), HorizontalAlignment = HorizontalAlignment.Left,
        });
        switch (state)
        {
            case "hover": VisualBaseline.Force(toggle, UIElement.IsMouseOverProperty, true); break;
            case "checked": toggle.IsChecked = true; break;
            case "focus": VisualBaseline.Force(toggle, UIElement.IsKeyboardFocusedProperty, true); break;
        }

        h.Pump();
        VisualBaseline.AssertMatchesBaseline(toggle, "MaPillToggle", state, light);
    });

    private static void ApplyButtonState(ButtonBase button, string state)
    {
        switch (state)
        {
            case "hover": VisualBaseline.Force(button, UIElement.IsMouseOverProperty, true); break;
            case "disabled": button.IsEnabled = false; break;
            case "focus": VisualBaseline.Force(button, UIElement.IsKeyboardFocusedProperty, true); break;
        }
    }

    private static void ApplyPressableButtonState(ButtonBase button, string state)
    {
        switch (state)
        {
            case "hover": VisualBaseline.Force(button, UIElement.IsMouseOverProperty, true); break;
            case "pressed": VisualBaseline.Force(button, ButtonBase.IsPressedProperty, true); break;
            case "focus": VisualBaseline.Force(button, UIElement.IsKeyboardFocusedProperty, true); break;
        }
    }
}
