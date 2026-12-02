using System.IO;
using System.Runtime.ExceptionServices;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T53: the light palette, the live switch between it and the dark default, high contrast still
/// winning, and the MaToggleIcon sun/moon switch (IsThemeToggle).</summary>
public sealed class MaThemeTests
{
    // ---- the palettes ----

    private static string Source(string relative)
    {
        var root = AppContext.BaseDirectory;
        while (!Path.Exists(Path.Combine(root, ".git")))
            root = Path.GetDirectoryName(root) ?? throw new InvalidOperationException("no repo root above the tests");
        return File.ReadAllText(Path.Combine(root, "dotnet", "src", "MindAttic.Components.Wpf", relative));
    }

    private static List<string> BrushKeys(string xaml) =>
        Regex.Matches(xaml, @"<SolidColorBrush x:Key=""(\w+)""").Select(m => m.Groups[1].Value).ToList();

    [Test]
    public void The_light_palette_has_every_dark_key_and_no_other_and_the_theme_has_no_hard_coded_colours()
    {
        var theme = Source("Theme.xaml");
        var dark = BrushKeys(theme);
        var light = BrushKeys(Source(Path.Combine("Themes", "Light.xaml")));

        Assert.That(light.Order(), Is.EqualTo(dark.Order()));
        Assert.That(light, Does.Contain("MaChartGrid"));
        // Outside the palette's own brushes, every colour in a style is a palette key, so it follows the switch.
        var styles = Regex.Replace(theme, @"<SolidColorBrush x:Key=""\w+"" Color=""#[0-9A-Fa-f]+"" />", "");
        styles = Regex.Replace(styles, "<!--.*?-->", "", RegexOptions.Singleline);
        Assert.That(styles, Does.Not.Match(@"""#[0-9A-Fa-f]{6,8}"""));
        Assert.That(MaHighContrast.Keys.Except(light), Is.Empty);
    }

    [TestCase(MaThemeMode.Dark)]
    [TestCase(MaThemeMode.Light)]
    public void Both_palettes_meet_the_same_contrast_standard(MaThemeMode mode) => Sta(() =>
    {
        var window = OffScreenWindow.Create();
        try
        {
            MaTheme.Set(window.Resources, mode);
            Assert.That(MaTheme.Get(window), Is.EqualTo(mode));
            foreach (var surface in new[] { "MaChrome", "MaSurface" })
            {
                foreach (var text in new[] { "MaText", "MaMuted", "MaRec", "MaBad", "MaLink" })
                    Assert.That(Contrast(window, text, surface) >= 4.5, Is.True, $"{mode}: {text} on {surface} is {Contrast(window, text, surface):0.00}");
                foreach (var mark in new[] { "MaFieldBorder", "MaFocus", "MaGood", "MaWarn", "MaOther", "MaStar" })
                    Assert.That(Contrast(window, mark, surface) >= 3, Is.True, $"{mode}: {mark} on {surface} is {Contrast(window, mark, surface):0.00}");
            }
            Assert.That(Contrast(window, "MaControlBorder", "MaChrome") >= 3, Is.True, $"{mode}: MaControlBorder");
            Assert.That(Contrast(window, "MaChartGrid", "MaChrome") >= 3, Is.True, $"{mode}: MaChartGrid");
            foreach (var fill in new[] { "MaAccent", "MaAccentHover", "MaTileHover" })
                Assert.That(Contrast(window, "MaOnAccent", fill) >= 4.5, Is.True, $"{mode}: MaOnAccent on {fill}");
        }
        finally { window.Close(); }
    });

    // ---- switching ----

    [Test]
    public void Dark_is_the_default_and_a_switch_restyles_controls_live_and_back() => Sta(() =>
    {
        var box = new TextBox();
        var tabs = new MaTabControl { Items = { new MaTabItem { Header = "One" } } };
        var light = new MaStatusLight { Status = MaStatus.Good };
        var chart = new MaLineChart { Width = 200, Height = 100 };
        var window = OffScreenWindow.Create(content: new StackPanel { Children = { box, tabs, light, chart } });
        try
        {
            box.Style = (Style)window.FindResource("MaTextBox");
            OffScreenWindow.Show(window);
            Pump();
            Assert.That(MaTheme.Get(window.Resources), Is.EqualTo(MaThemeMode.Dark));
            Assert.That(MaTheme.Get(box), Is.EqualTo(MaThemeMode.Dark));
            var darkText = ((SolidColorBrush)box.Foreground).Color;
            var darkGood = ((SolidColorBrush)light.Foreground).Color;

            var changes = new List<MaThemeChangedEventArgs>();
            EventHandler<MaThemeChangedEventArgs> onChanged = (_, e) => { if (e.Resources == window.Resources) changes.Add(e); };
            MaTheme.Changed += onChanged;
            try
            {
                MaTheme.Set(window.Resources, MaThemeMode.Light);
                MaTheme.Set(window.Resources, MaThemeMode.Light); // already light: nothing
                Pump();
                Assert.That(MaTheme.Get(window.Resources), Is.EqualTo(MaThemeMode.Light));
                Assert.That(MaTheme.Get(box), Is.EqualTo(MaThemeMode.Light));
                Assert.That(((SolidColorBrush)box.Foreground).Color, Is.EqualTo(Color.FromRgb(0x1E, 0x1F, 0x24)));
                Assert.That(((SolidColorBrush)light.Foreground).Color, Is.EqualTo(Color.FromRgb(0x1B, 0x7A, 0x43)));
                Assert.That(light.Foreground, Is.SameAs(window.FindResource("MaGood")));
                Assert.That(changes, Has.Exactly(1).Items);
                Assert.That(changes[0].Theme, Is.EqualTo(MaThemeMode.Light));

                MaTheme.Set(window.Resources, MaThemeMode.Dark);
                Pump();
                Assert.That(((SolidColorBrush)box.Foreground).Color, Is.EqualTo(darkText));
                Assert.That(((SolidColorBrush)light.Foreground).Color, Is.EqualTo(darkGood));
                Assert.That(changes.Count, Is.EqualTo(2));
                Assert.That(window.Resources.MergedDictionaries, Has.Exactly(1).Items); // the light palette is gone, Theme.xaml stays
            }
            finally { MaTheme.Changed -= onChanged; }
        }
        finally { window.Close(); }
    });

    [Test]
    public void The_light_palette_goes_just_after_the_theme_so_an_app_dictionary_merged_later_still_wins() => Sta(() =>
    {
        var window = OffScreenWindow.Create();
        try
        {
            var brand = new SolidColorBrush(Colors.OrangeRed);
            window.Resources.MergedDictionaries.Add(new ResourceDictionary { ["MaAccent"] = brand });
            MaTheme.Set(window.Resources, MaThemeMode.Light);

            Assert.That(window.Resources.MergedDictionaries.Count, Is.EqualTo(3));
            Assert.That(window.Resources.MergedDictionaries[1].Source.OriginalString, Does.EndWith("Themes/Light.xaml"));
            Assert.That(window.FindResource("MaAccent"), Is.SameAs(brand));
            Assert.That(((SolidColorBrush)window.FindResource("MaChrome")).Color, Is.EqualTo(Color.FromRgb(0xF3, 0xF4, 0xF7)));
        }
        finally { window.Close(); }
    });

    [Test]
    public void High_contrast_wins_over_the_light_theme_and_the_light_theme_returns_after_it() => Sta(() =>
    {
        var box = new TextBox();
        var window = OffScreenWindow.Create(content: box);
        try
        {
            box.Style = (Style)window.FindResource("MaTextBox");
            OffScreenWindow.Show(window);
            MaTheme.Set(window.Resources, MaThemeMode.Light);
            Pump();
            var lightBorder = box.BorderBrush;

            MaHighContrast.Apply(window.Resources, on: true);
            MaTheme.Set(window.Resources, MaThemeMode.Dark);
            MaTheme.Set(window.Resources, MaThemeMode.Light);
            Pump();
            Assert.That(box.BorderBrush, Is.SameAs(SystemColors.WindowTextBrush));
            Assert.That(window.FindResource("MaChrome"), Is.SameAs(SystemColors.WindowBrush));

            MaHighContrast.Apply(window.Resources, on: false);
            Pump();
            Assert.That(((SolidColorBrush)box.BorderBrush).Color, Is.EqualTo(((SolidColorBrush)lightBorder).Color));
        }
        finally { window.Close(); }
    });

    [Test]
    public void A_saved_setting_parses_to_a_theme_with_dark_as_the_fallback()
    {
        Assert.That(MaTheme.Parse("light"), Is.EqualTo(MaThemeMode.Light));
        Assert.That(MaTheme.Parse(" Light "), Is.EqualTo(MaThemeMode.Light));
        Assert.That(MaTheme.Parse("Dark"), Is.EqualTo(MaThemeMode.Dark));
        Assert.That(MaTheme.Parse(null), Is.EqualTo(MaThemeMode.Dark));
        Assert.That(MaTheme.Parse("sepia"), Is.EqualTo(MaThemeMode.Dark));
        Assert.That(MaTheme.Parse("7"), Is.EqualTo(MaThemeMode.Dark));
        Assert.That(MaTheme.Opposite(MaThemeMode.Dark), Is.EqualTo(MaThemeMode.Light));
    }

    [Test]
    public void A_themed_title_bar_follows_the_theme() => Sta(() =>
    {
        var window = OffScreenWindow.Create();
        try
        {
            MaWindow.SetThemedTitleBar(window, true);
            Assert.That(MaWindow.GetDarkTitleBar(window), Is.True);
            MaTheme.Set(window.Resources, MaThemeMode.Light);
            Pump();
            Assert.That(MaWindow.GetDarkTitleBar(window), Is.False);
            MaTheme.Set(window.Resources, MaThemeMode.Dark);
            Pump();
            Assert.That(MaWindow.GetDarkTitleBar(window), Is.True);
        }
        finally { window.Close(); }
    });

    // ---- MaToggleIcon ----

    [Test]
    public void The_toggle_shows_a_sun_in_dark_mode_and_a_moon_in_light_mode_and_is_named_for_the_theme_it_switches_to() => Sta(() =>
    {
        var toggle = new MaToggleIcon { IsThemeToggle = true };
        var window = OffScreenWindow.Show(content: toggle);
        try
        {
            Pump();
            Assert.That(toggle.Theme, Is.EqualTo(MaThemeMode.Dark));
            Assert.That(toggle.TargetTheme, Is.EqualTo(MaThemeMode.Light));
            Assert.That(toggle.Glyph, Is.EqualTo(MaToggleIcon.SunGlyph));
            Assert.That(toggle.Content, Is.EqualTo(MaToggleIcon.SunGlyph));
            Assert.That(toggle.ToolTip, Is.EqualTo("Switch to light theme"));
            Assert.That(toggle.Focusable, Is.True);
            Assert.That(toggle.IsTabStop, Is.True);
            var peer = UIElementAutomationPeer.CreatePeerForElement(toggle);
            Assert.That(peer.GetName(), Is.EqualTo("Switch to light theme"));
            Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.Button));
            Assert.That(peer.GetClassName(), Is.EqualTo(nameof(MaToggleIcon)));

            MaTheme.Set(window.Resources, MaThemeMode.Light);
            Pump();
            Assert.That(toggle.Theme, Is.EqualTo(MaThemeMode.Light));
            Assert.That(toggle.Glyph, Is.EqualTo(MaToggleIcon.MoonGlyph));
            Assert.That(peer.GetName(), Is.EqualTo("Switch to dark theme"));
            Assert.That(toggle.ToolTip, Is.EqualTo("Switch to dark theme"));

            AutomationProperties.SetName(toggle, "Theme");
            Assert.That(peer.GetName(), Is.EqualTo("Theme"));
        }
        finally { window.Close(); }
    });

    [Test]
    public void Invoking_the_toggle_switches_the_theme_raises_ThemeChanged_and_runs_its_command() => Sta(() =>
    {
        var toggle = new MaToggleIcon { IsThemeToggle = true };
        var label = new TextBlock();
        var host = new StackPanel { Children = { toggle, label } };
        var window = OffScreenWindow.Show(content: host);
        try
        {
            label.SetResourceReference(TextBlock.ForegroundProperty, "MaText");
            var seen = new List<MaThemeMode>();
            host.AddHandler(MaToggleIcon.ThemeChangedEvent, new EventHandler<MaThemeChangedEventArgs>((_, e) => seen.Add(e.Theme)));
            var ran = 0;
            toggle.Command = new Mvvm.RelayCommand(() => ran++);
            Pump();

            var invoke = (IInvokeProvider)UIElementAutomationPeer.CreatePeerForElement(toggle).GetPattern(PatternInterface.Invoke);
            invoke.Invoke();
            Pump();
            Assert.That(MaTheme.Get(window.Resources), Is.EqualTo(MaThemeMode.Light)); // the window's dictionary carries the theme
            Assert.That(toggle.Theme, Is.EqualTo(MaThemeMode.Light));
            Assert.That(((SolidColorBrush)label.Foreground).Color, Is.EqualTo(Color.FromRgb(0x1E, 0x1F, 0x24)));
            Assert.That(seen, Is.EqualTo([MaThemeMode.Light]));
            Assert.That(ran, Is.EqualTo(1));

            invoke.Invoke();
            Pump();
            Assert.That(MaTheme.Get(window.Resources), Is.EqualTo(MaThemeMode.Dark));
            Assert.That(toggle.Glyph, Is.EqualTo(MaToggleIcon.SunGlyph));
            Assert.That(seen, Is.EqualTo([MaThemeMode.Light, MaThemeMode.Dark]));
        }
        finally { window.Close(); }
    });

    [Test]
    public void The_toggle_answers_the_keyboard() => Sta(() =>
    {
        var toggle = new MaToggleIcon { IsThemeToggle = true };
        var window = OffScreenWindow.Show(content: toggle);
        try
        {
            Pump();
            toggle.RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice, PresentationSource.FromVisual(toggle), 0, Key.Enter)
            {
                RoutedEvent = Keyboard.KeyDownEvent,
            });
            Pump();
            Assert.That(toggle.Theme, Is.EqualTo(MaThemeMode.Light));
            Assert.That(MaTheme.Get(window.Resources), Is.EqualTo(MaThemeMode.Light));
        }
        finally { window.Close(); }
    });

    [Test]
    public void A_plain_toggle_icon_flips_its_glyph_and_name_and_raises_Toggled_without_touching_the_theme() => Sta(() =>
    {
        var toggle = new MaToggleIcon { OffGlyph = "", OnGlyph = "", OffText = "Switch to phone layout", OnText = "Switch to desktop layout" };
        var window = OffScreenWindow.Show(content: toggle);
        try
        {
            var toggled = 0;
            toggle.Toggled += (_, _) => toggled++;
            Pump();
            Assert.That(toggle.IsChecked, Is.False);
            Assert.That(toggle.Content, Is.EqualTo(""));
            Assert.That(toggle.ToolTip, Is.EqualTo("Switch to phone layout"));
            var peer = UIElementAutomationPeer.CreatePeerForElement(toggle);
            Assert.That(peer.GetName(), Is.EqualTo("Switch to phone layout"));

            ((IInvokeProvider)peer.GetPattern(PatternInterface.Invoke)).Invoke();
            Pump();
            Assert.That(toggle.IsChecked, Is.True);
            Assert.That(toggle.Glyph, Is.EqualTo(""));
            Assert.That(peer.GetName(), Is.EqualTo("Switch to desktop layout"));
            Assert.That(toggled, Is.EqualTo(1));
            Assert.That(MaTheme.Get(window.Resources), Is.EqualTo(MaThemeMode.Dark));

            toggle.IsChecked = false; // set from outside (a binding): the look follows, no Toggled
            Assert.That(toggle.Glyph, Is.EqualTo(""));
            Assert.That(toggled, Is.EqualTo(1));
        }
        finally { window.Close(); }
    });

    // ---- harness ----

    private static double Contrast(FrameworkElement scope, string a, string b)
    {
        static double Luminance(Color c)
        {
            static double Channel(byte v) { var s = v / 255.0; return s <= 0.03928 ? s / 12.92 : Math.Pow((s + 0.055) / 1.055, 2.4); }
            return 0.2126 * Channel(c.R) + 0.7152 * Channel(c.G) + 0.0722 * Channel(c.B);
        }
        var (la, lb) = (Luminance(((SolidColorBrush)scope.FindResource(a)).Color), Luminance(((SolidColorBrush)scope.FindResource(b)).Color));
        return (Math.Max(la, lb) + 0.05) / (Math.Min(la, lb) + 0.05);
    }

    private static void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.ContextIdle, () => { });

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
