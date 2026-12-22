using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T36: MaTextButton honours HorizontalContentAlignment / VerticalContentAlignment.</summary>
public sealed class MaTextButtonTests
{
    [Test]
    public void Content_is_centred_by_default() => Sta(() =>
    {
        var (window, button) = Show(null);
        try
        {
            var presenter = Presenter(button);
            Assert.That(button.HorizontalContentAlignment, Is.EqualTo(HorizontalAlignment.Center));
            Assert.That(button.VerticalContentAlignment, Is.EqualTo(VerticalAlignment.Center));
            Assert.That(presenter.HorizontalAlignment, Is.EqualTo(HorizontalAlignment.Center));
            Assert.That(presenter.VerticalAlignment, Is.EqualTo(VerticalAlignment.Center));
            Assert.That(LeftOffset(button, presenter) > 50, Is.True); // sits in the middle of a 400px-wide button
        }
        finally { window.Close(); }
    });

    [Test]
    public void A_fill_width_button_can_left_align_its_content() => Sta(() =>
    {
        var (window, button) = Show(b =>
        {
            b.HorizontalContentAlignment = HorizontalAlignment.Left;
            b.VerticalContentAlignment = VerticalAlignment.Top;
        });
        try
        {
            var presenter = Presenter(button);
            Assert.That(presenter.HorizontalAlignment, Is.EqualTo(HorizontalAlignment.Left));
            Assert.That(presenter.VerticalAlignment, Is.EqualTo(VerticalAlignment.Top));
            // Flush against the left padding (14px) plus the 1px focus border, not centred.
            Assert.That(LeftOffset(button, presenter), Is.InRange(0, 20));
        }
        finally { window.Close(); }
    });

    // ---- harness ----

    private static (Window, MaButton) Show(Action<MaButton>? configure)
    {
        var button = new MaButton { Content = "short", HorizontalAlignment = HorizontalAlignment.Stretch, Width = 400 };
        var window = OffScreenWindow.Create(600, 200, new Grid { Children = { button } });
        button.Style = (Style)window.FindResource("MaTextButton");
        configure?.Invoke(button);
        OffScreenWindow.Show(window);
        Pump();
        return (window, button);
    }

    private static ContentPresenter Presenter(MaButton button)
    {
        button.ApplyTemplate();
        return Find<ContentPresenter>(button) ?? throw new InvalidOperationException("no ContentPresenter");
    }

    private static double LeftOffset(MaButton button, ContentPresenter presenter) =>
        presenter.TransformToAncestor(button).Transform(new Point(0, 0)).X;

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
