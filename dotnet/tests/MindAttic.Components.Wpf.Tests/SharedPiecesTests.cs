using System.Collections.ObjectModel;
using System.ComponentModel;
using System.IO;
using System.Runtime.ExceptionServices;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using MindAttic.Components.Wpf.Mvvm;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T11: the pieces the Orchestrator and Workflow Desktop each kept a copy of: the Mvvm helpers, zoom,
/// persistent tooltips, the WCAG AA palette fixes and the high-contrast brush swap.</summary>
public sealed class SharedPiecesTests
{
    // ---- Mvvm ----

    private sealed class Person : ObservableObject
    {
        private string name = "";
        public string Name { get => name; set { if (Set(ref name, value)) Raise(nameof(Greeting)); } }
        public string Greeting => $"Hi {Name}";
    }

    [Test]
    public void Set_raises_property_changed_only_when_the_value_changes()
    {
        var person = new Person();
        var raised = new List<string?>();
        ((INotifyPropertyChanged)person).PropertyChanged += (_, e) => raised.Add(e.PropertyName);

        person.Name = "Ada";
        person.Name = "Ada";

        Assert.That(raised, Is.EqualTo(["Name", "Greeting"]));
    }

    [Test]
    public void A_relay_command_runs_its_delegate_and_asks_its_predicate()
    {
        var ran = 0;
        var allowed = false;
        var command = new RelayCommand(() => ran++, () => allowed);
        Assert.That(command.CanExecute(null), Is.False);
        allowed = true;
        Assert.That(command.CanExecute(null), Is.True);
        command.Execute(null);

        object? seen = null;
        var withParameter = new RelayCommand(p => seen = p);
        Assert.That(withParameter.CanExecute("x"), Is.True);
        withParameter.Execute("x");

        Assert.That(ran, Is.EqualTo(1));
        Assert.That(seen, Is.EqualTo("x"));
    }

    private sealed class Row(string key) { public string Key { get; } = key; public int Value { get; set; } }

    [Test]
    public void Reorder_moves_the_same_instances_rather_than_re_adding_them()
    {
        Row a = new("a"), b = new("b"), c = new("c"), d = new("d");
        var target = new ObservableCollection<Row> { a, b, c };
        var actions = new List<string>();
        target.CollectionChanged += (_, e) => actions.Add(e.Action.ToString());

        target.ReorderTo([c, a, d]);

        Assert.That(target, Is.EqualTo([c, a, d]));
        Assert.That(actions, Does.Not.Contain("Reset"));
        Assert.That(actions, Does.Contain("Move"));
    }

    [Test]
    public void Sync_by_key_reuses_surviving_rows_creates_new_ones_drops_the_rest_and_keeps_a_repeated_key_once()
    {
        Row a = new("a"), b = new("b");
        var target = new ObservableCollection<Row> { a, b };

        target.SyncBy([("c", 3), ("a", 1), ("c", 9)], s => s.Item1, r => r.Key,
            s => new Row(s.Item1) { Value = s.Item2 }, (r, s) => r.Value = s.Item2);

        Assert.That(target.Select(r => r.Key), Is.EqualTo(["c", "a"]));
        Assert.That(target[1], Is.SameAs(a));
        Assert.That(a.Value, Is.EqualTo(1));
        Assert.That(target[0].Value, Is.EqualTo(3));
    }

    // ---- zoom ----

    [Test]
    public void Zoom_steps_by_ten_percent_clamps_to_80_to_200_and_reports_only_when_zoomed()
    {
        var saved = new List<double>();
        var zoom = new ZoomLevel(1.3, saved.Add);
        Assert.That(zoom.Scale, Is.EqualTo(1.3));
        Assert.That(zoom.Text, Is.EqualTo("130%"));

        zoom.ResetCommand.Execute(null);
        Assert.That(zoom.Text, Is.EqualTo(""));
        for (var i = 0; i < 20; i++) zoom.InCommand.Execute(null);
        Assert.That(zoom.Scale, Is.EqualTo(ZoomLevel.Max));
        for (var i = 0; i < 20; i++) zoom.OutCommand.Execute(null);
        Assert.That(zoom.Scale, Is.EqualTo(ZoomLevel.Min));
        zoom.InCommand.Execute(null);
        Assert.That(zoom.Scale, Is.EqualTo(0.9)); // rounded, no floating-point drift

        Assert.That(saved[0], Is.EqualTo(1.0)); // the initial level isn't a change
        Assert.That(saved[^1], Is.EqualTo(0.9));
        Assert.That(saved.Zip(saved.Skip(1)).Count(p => p.First != p.Second) + 1, Is.EqualTo(saved.Count)); // only real changes
        Assert.That(new ZoomLevel(double.NaN).Scale, Is.EqualTo(1));
        Assert.That(new ZoomLevel(5).Scale, Is.EqualTo(ZoomLevel.Max));
    }

    [Test]
    public void Attach_scales_the_content_and_binds_the_zoom_keys_to_the_window() => Sta(() =>
    {
        var content = new Border { Width = 100, Height = 50 };
        var window = OffScreenWindow.Show(400, 400, content);
        try
        {
            var zoom = new ZoomLevel();
            zoom.Attach(content, window);
            zoom.Scale = 1.5;
            Pump();

            var transform = (ScaleTransform)content.LayoutTransform;
            Assert.That(transform, Is.TypeOf<ScaleTransform>());
            Assert.That(transform.ScaleX, Is.EqualTo(1.5));
            Assert.That(transform.ScaleY, Is.EqualTo(1.5));
            var keys = window.InputBindings.OfType<KeyBinding>().ToList();
            Assert.That(keys.Count, Is.EqualTo(6));
            foreach (var k in keys) Assert.That(k.Modifiers, Is.EqualTo(ModifierKeys.Control));
            Assert.That(keys.Where(k => k.Command == zoom.InCommand).Select(k => k.Key), Is.EqualTo([Key.OemPlus, Key.Add]));
            Assert.That(keys.Where(k => k.Command == zoom.OutCommand).Select(k => k.Key), Is.EqualTo([Key.OemMinus, Key.Subtract]));
            Assert.That(keys.Where(k => k.Command == zoom.ResetCommand).Select(k => k.Key), Is.EqualTo([Key.D0, Key.NumPad0]));
        }
        finally { window.Close(); }
    });

    // ---- tooltips ----

    [Test]
    public void Tooltips_stay_open_until_dismissed_once_kept_open() => Sta(() =>
    {
        MaToolTips.KeepOpen();
        MaToolTips.KeepOpen(); // a second call is harmless

        Assert.That(ToolTipService.GetShowDuration(new Button()), Is.EqualTo(int.MaxValue));
        Assert.That(ToolTipService.GetShowDuration(new TextBlock()), Is.EqualTo(int.MaxValue));
        var own = new Button();
        ToolTipService.SetShowDuration(own, 3000);
        Assert.That(ToolTipService.GetShowDuration(own), Is.EqualTo(3000));
    });

    // ---- WCAG AA palette ----

    [Test]
    public void A_text_fields_outline_is_3_to_1_and_red_text_is_4_5_to_1_on_every_surface() => Sta(() =>
    {
        var box = new TextBox();
        var window = OffScreenWindow.Create(content: box);
        try
        {
            box.Style = (Style)window.FindResource("MaTextBox");
            OffScreenWindow.Show(window);
            Pump();

            Assert.That(box.BorderBrush, Is.SameAs(window.FindResource("MaFieldBorder")));
            foreach (var surface in new[] { "MaChrome", "MaSurface" })
            {
                Assert.That(Contrast(window, "MaFieldBorder", surface) >= 3, Is.True, $"MaFieldBorder on {surface}");
                Assert.That(Contrast(window, "MaRec", surface) >= 4.5, Is.True, $"MaRec on {surface}");
            }
        }
        finally { window.Close(); }
    });

    [Test]
    public void Every_style_references_the_palette_dynamically_so_an_app_or_high_contrast_can_re_key_it()
    {
        var root = AppContext.BaseDirectory;
        while (!Path.Exists(Path.Combine(root, ".git")))
            root = Path.GetDirectoryName(root) ?? throw new InvalidOperationException("no repo root above the tests");
        var theme = File.ReadAllText(Path.Combine(root, "dotnet", "src", "MindAttic.Components.Wpf", "Theme.xaml"));
        var brushes = Regex.Matches(theme, @"<SolidColorBrush x:Key=""(\w+)""").Select(m => m.Groups[1].Value).ToList();

        Assert.That(brushes, Does.Contain("MaFieldBorder"));
        Assert.That(brushes, Does.Contain("MaOnAccent"));
        Assert.That(brushes.Any(b => theme.Contains("{StaticResource " + b + "}")), Is.False);
        Assert.That(MaHighContrast.Keys.Except(brushes), Is.Empty);
    }

    // ---- high contrast ----

    [Test]
    public void High_contrast_swaps_the_system_colours_into_library_controls_live_and_puts_the_app_overrides_back() => Sta(() =>
    {
        var box = new TextBox();
        var toggle = new ToggleButton { Content = "On", IsChecked = true };
        var window = OffScreenWindow.Create(content: new StackPanel { Children = { box, toggle } });
        try
        {
            box.Style = (Style)window.FindResource("MaTextBox");
            toggle.Style = (Style)window.FindResource("MaPillToggle");
            var appRed = new SolidColorBrush(Colors.OrangeRed);
            window.Resources["MaRec"] = appRed; // an app's own override of a theme key
            OffScreenWindow.Show(window);
            Pump();
            var themeBorder = box.BorderBrush;

            MaHighContrast.Apply(window.Resources, on: true, foregrounds: ["AppState"]);
            Pump();
            Assert.That(box.BorderBrush, Is.SameAs(SystemColors.WindowTextBrush));
            Assert.That(Pill(toggle).Background, Is.SameAs(SystemColors.HighlightBrush));
            Assert.That(toggle.Foreground, Is.SameAs(SystemColors.HighlightTextBrush));
            Assert.That(window.Resources["AppState"], Is.SameAs(SystemColors.WindowTextBrush));
            Assert.That(window.Resources["MaRec"], Is.SameAs(SystemColors.WindowTextBrush));

            MaHighContrast.Apply(window.Resources, on: false, foregrounds: ["AppState"]);
            Pump();
            Assert.That(box.BorderBrush, Is.SameAs(themeBorder));
            Assert.That(Pill(toggle).Background, Is.SameAs(window.FindResource("MaAccent")));
            Assert.That(window.Resources["MaRec"], Is.SameAs(appRed));
            Assert.That(window.Resources.Keys.Cast<object>(), Does.Not.Contain("AppState"));
            Assert.That(window.Resources.Keys.Cast<object>(), Does.Not.Contain("MaText")); // the theme's own is back in charge
        }
        finally { window.Close(); }
    });

    [Test]
    public void Forced_high_contrast_applies_without_following_the_system() => Sta(() =>
    {
        var window = OffScreenWindow.Create();
        try
        {
            using (MaHighContrast.Track(window.Resources, window.Dispatcher, force: true))
                Assert.That(window.Resources["MaChrome"], Is.SameAs(SystemColors.WindowBrush));
        }
        finally { window.Close(); }
    });

    // ---- harness ----

    private static Border Pill(Control control) => (Border)control.Template.FindName("Bd", control);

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
