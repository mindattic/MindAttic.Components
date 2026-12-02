using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T298 (child of M.COMP-T255): rasterizes a first slice of the legacy button styles' triggered
/// states, in both themes, against committed PNG baselines under Baselines/&lt;StyleKey&gt;/. MaButton (style),
/// MaPrimaryButton, MaTileButton, MaStatCard, MaSmallStat, MaPillChoice and MaPinToggle are left for a follow-up
/// ticket.</summary>
public sealed class LegacyButtonBaselineTests
{
    [TestCase("rest", false)] [TestCase("rest", true)]
    [TestCase("hover", false)] [TestCase("hover", true)]
    [TestCase("disabled", false)] [TestCase("disabled", true)]
    [TestCase("focus", false)] [TestCase("focus", true)]
    public void MaToolButton_matches_its_baseline(string state, bool light) => StaHost.Run(h =>
    {
        if (light) MaTheme.Set(h.Window.Resources, MaThemeMode.Light);
        var button = h.Show(new Button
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
        var button = h.Show(new Button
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
}
