using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T33: MaSpinner, the busy ring that turns on its own thread (as the Orchestrator's loader spinner does,
/// M.ORCH-T200), so it keeps turning while the UI thread is blocked.</summary>
public sealed class MaSpinnerTests
{
    [Test]
    public void It_keeps_turning_while_the_ui_thread_is_blocked_and_stops_its_thread_when_hidden() => Sta(root =>
    {
        var spinner = new MaSpinner { Width = 44, Height = 44 };
        root.Children.Add(spinner);
        Pump();

        Assert.That(spinner.IsSpinning, Is.True);
        Assert.That(spinner.SpinnerThread, Is.Not.Null);
        Assert.That(spinner.SpinnerThread, Is.Not.SameAs(Thread.CurrentThread));

        // This thread now does nothing but block, as a window's thread does applying a big result; the ring still turns.
        var angles = new List<double>();
        for (var i = 0; i < 4; i++)
        {
            angles.Add(spinner.Angle ?? double.NaN);
            Thread.Sleep(150);
        }
        Assert.That(angles.Distinct().Count(), Is.GreaterThan(1), $"angles while blocked: {string.Join(", ", angles)}");

        var ring = spinner.SpinnerThread!;
        spinner.Visibility = Visibility.Collapsed;
        Assert.That(spinner.IsSpinning, Is.False);
        Assert.That(spinner.Angle, Is.Null);
        Assert.That(ring.Join(TimeSpan.FromSeconds(5)), Is.True, "the ring's thread ends once the spinner is hidden");

        spinner.Visibility = Visibility.Visible;
        Assert.That(spinner.IsSpinning, Is.True);
        Assert.That(spinner.SpinnerThread, Is.Not.SameAs(ring));
    });

    [Test]
    public void Removing_it_from_the_window_ends_its_thread() => Sta(root =>
    {
        var spinner = new MaSpinner();
        root.Children.Add(spinner);
        Pump();
        var ring = spinner.SpinnerThread!;

        root.Children.Remove(spinner);
        Pump();
        Assert.That(spinner.IsSpinning, Is.False);
        Assert.That(ring.Join(TimeSpan.FromSeconds(5)), Is.True);
    });

    [Test]
    public void A_spinner_that_starts_hidden_starts_no_thread() => Sta(root =>
    {
        var spinner = new MaSpinner { Visibility = Visibility.Collapsed };
        root.Children.Add(spinner);
        Pump();
        Assert.That(spinner.IsSpinning, Is.False);
        Assert.That(spinner.SpinnerThread, Is.Null);
    });

    [Test]
    public void The_theme_draws_it_in_McAccent_unless_the_host_sets_a_stroke() => Sta(root =>
    {
        var themed = new MaSpinner();
        var red = new MaSpinner { Stroke = Brushes.Red };
        root.Children.Add(themed);
        root.Children.Add(red);
        Pump();

        Assert.That(themed.Stroke, Is.SameAs(root.FindResource("MaAccent")));
        Assert.That(red.Stroke, Is.SameAs(Brushes.Red));
    });

    [Test]
    public void Changing_its_look_while_it_turns_restarts_the_ring() => Sta(root =>
    {
        var spinner = new MaSpinner();
        root.Children.Add(spinner);
        Pump();
        var first = spinner.SpinnerThread!;

        spinner.Stroke = Brushes.Orange;
        Assert.That(spinner.IsSpinning, Is.True);
        Assert.That(spinner.SpinnerThread, Is.Not.SameAs(first));
        Assert.That(first.Join(TimeSpan.FromSeconds(5)), Is.True);
    });

    [Test]
    public void The_glyph_kind_turns_on_its_own_thread_too_and_defaults_to_the_ring() => Sta(root =>
    {
        Assert.That(new MaSpinner().Kind, Is.EqualTo(MaSpinnerKind.Ring));

        var spinner = new MaSpinner { Kind = MaSpinnerKind.Glyph, Width = 16, Height = 16 };
        root.Children.Add(spinner);
        Pump();
        Assert.That(spinner.IsSpinning, Is.True);

        var angles = new List<double>();
        for (var i = 0; i < 4; i++)
        {
            angles.Add(spinner.Angle ?? double.NaN);
            Thread.Sleep(150);
        }
        Assert.That(angles.Distinct().Count(), Is.GreaterThan(1), $"angles while blocked: {string.Join(", ", angles)}");

        var first = spinner.SpinnerThread!;
        spinner.Kind = MaSpinnerKind.Ring;
        Assert.That(spinner.IsSpinning, Is.True, "switching kind while it turns restarts it rather than stopping it");
        Assert.That(spinner.SpinnerThread, Is.Not.SameAs(first));
        Assert.That(first.Join(TimeSpan.FromSeconds(5)), Is.True);
    });

    [Test]
    public void The_infinity_kind_draws_on_its_own_thread_and_stops_when_hidden() => Sta(root =>
    {
        var spinner = new MaSpinner { Kind = MaSpinnerKind.Infinity, Width = 14, Height = 14, StrokeThickness = 1.4 };
        root.Children.Add(spinner);
        Pump();
        Assert.That(spinner.IsSpinning, Is.True);

        spinner.Visibility = Visibility.Collapsed;
        Pump();
        Assert.That(spinner.IsSpinning, Is.False);
    });

    [Test]
    public void It_is_44_square_by_default_and_takes_its_width_and_height() => Sta(root =>
    {
        var plain = new MaSpinner { HorizontalAlignment = HorizontalAlignment.Left };
        var small = new MaSpinner { Width = 20, Height = 20, HorizontalAlignment = HorizontalAlignment.Left };
        root.Children.Add(plain);
        root.Children.Add(small);
        Pump();

        Assert.That(plain.RenderSize, Is.EqualTo(new Size(44, 44)));
        Assert.That(small.RenderSize, Is.EqualTo(new Size(20, 20)));
    });

    [Test]
    public void It_reads_as_a_progress_bar_named_Loading_and_is_never_a_tab_stop() => Sta(root =>
    {
        var plain = new MaSpinner();
        var named = new MaSpinner();
        AutomationProperties.SetName(named, "Loading the workspace");
        root.Children.Add(plain);
        root.Children.Add(named);
        Pump();

        var peer = UIElementAutomationPeer.CreatePeerForElement(plain);
        Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.ProgressBar));
        Assert.That(peer.GetName(), Is.EqualTo("Loading"));
        Assert.That(peer.GetClassName(), Is.EqualTo(nameof(MaSpinner)));
        Assert.That(peer.IsKeyboardFocusable(), Is.False);
        Assert.That(plain.Focusable, Is.False);
        Assert.That(UIElementAutomationPeer.CreatePeerForElement(named).GetName(), Is.EqualTo("Loading the workspace"));
    });

    // ---- harness ----

    private static void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.ContextIdle, () => { });

    private static void Sta(Action<StackPanel> test)
    {
        ExceptionDispatchInfo? failure = null;
        var thread = new Thread(() =>
        {
            Window? window = null;
            try
            {
                var root = new StackPanel();
                window = OffScreenWindow.Show(200, 200, root);
                Pump();
                test(root);
            }
            catch (Exception ex)
            {
                failure = ExceptionDispatchInfo.Capture(ex);
            }
            finally
            {
                window?.Close();
                Dispatcher.CurrentDispatcher.InvokeShutdown();
            }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        failure?.Throw();
    }
}
