using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T32: MaProgressBar, the thin rounded progress bar style.</summary>
public sealed class MaProgressBarTests
{
    [Test]
    public void Is_a_thin_rounded_track_with_a_coloured_fill() => Sta((window, bar) =>
    {
        var track = (Border)bar.Template.FindName("TrackBorder", bar);
        var fill = (Border)bar.Template.FindName("PART_Indicator", bar);

        Assert.That(bar.ActualHeight, Is.EqualTo(6));
        Assert.That(track.Background, Is.EqualTo(window.FindResource("MaSurface")));
        Assert.That(track.BorderBrush, Is.EqualTo(window.FindResource("MaControlBorder")));
        Assert.That(track.CornerRadius.TopLeft > 0, Is.True);
        Assert.That(fill.Background, Is.EqualTo(window.FindResource("MaAccent")));

        var budget = new SolidColorBrush(Colors.Orange);
        bar.Foreground = budget;
        Pump();
        Assert.That(fill.Background, Is.SameAs(budget)); // a host's colour (e.g. a budget brush) reaches the fill
    });

    [Test]
    public void Determinate_fills_the_values_share_of_the_track() => Sta((window, bar) =>
    {
        var track = (FrameworkElement)bar.Template.FindName("PART_Track", bar);
        var fill = (FrameworkElement)bar.Template.FindName("PART_Indicator", bar);

        bar.Value = 40;
        Pump();
        Assert.That(fill.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(fill.ActualWidth, Is.EqualTo(track.ActualWidth * 0.4).Within(1e-1));

        bar.Minimum = 0;
        bar.Maximum = 1; // a 0..1 fraction, the way the Orchestrator's budget fill is expressed
        bar.Value = 0.75;
        Pump();
        Assert.That(fill.ActualWidth, Is.EqualTo(track.ActualWidth * 0.75).Within(1e-1));

        bar.Value = 0;
        Pump();
        Assert.That(fill.ActualWidth, Is.EqualTo(0).Within(1e-1));
    });

    [Test]
    public void Indeterminate_sweeps_a_segment_instead_of_a_fill() => Sta((window, bar) =>
    {
        var fill = (FrameworkElement)bar.Template.FindName("PART_Indicator", bar);
        var sweep = (Border)bar.Template.FindName("IndeterminateFill", bar);
        Assert.That(sweep.Visibility, Is.EqualTo(Visibility.Collapsed));

        bar.IsIndeterminate = true;
        Pump();
        Assert.That(fill.Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(sweep.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(((TranslateTransform)sweep.OpacityMask.RelativeTransform).HasAnimatedProperties, Is.True);

        bar.IsIndeterminate = false;
        Pump();
        Assert.That(fill.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(sweep.Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(((TranslateTransform)sweep.OpacityMask.RelativeTransform).HasAnimatedProperties, Is.False);
    });

    [Test]
    public void Starts_indeterminate_when_set_before_it_is_shown() => Sta((window, bar) =>
    {
        var fresh = new ProgressBar { IsIndeterminate = true, Width = 200, Style = (Style)window.FindResource("MaProgressBar") };
        ((StackPanel)window.Content).Children.Add(fresh);
        Pump();
        var sweep = (Border)fresh.Template.FindName("IndeterminateFill", fresh);
        Assert.That(sweep.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(((TranslateTransform)sweep.OpacityMask.RelativeTransform).HasAnimatedProperties, Is.True);
    });

    // ---- harness ----

    private static void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.ContextIdle, () => { });

    private static void Sta(Action<Window, ProgressBar> test)
    {
        ExceptionDispatchInfo? failure = null;
        var thread = new Thread(() =>
        {
            Window? window = null;
            try
            {
                window = OffScreenWindow.Create(400, 200);
                var bar = new ProgressBar { Width = 300, Style = (Style)window.FindResource("MaProgressBar") };
                window.Content = new StackPanel { Children = { bar } };
                OffScreenWindow.Show(window);
                Pump();
                test(window, bar);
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
