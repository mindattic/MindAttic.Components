using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T31: MaBadge, the outlined state pill, and its plain MaTag variant.</summary>
public sealed class MaBadgeTests
{
    private static readonly SolidColorBrush Running = Frozen(new SolidColorBrush(Color.FromRgb(0x3F, 0xB9, 0x50)));

    private static SolidColorBrush Frozen(SolidColorBrush brush) { brush.Freeze(); return brush; }

    [Test]
    public void A_state_badge_draws_glyph_word_and_outline_in_its_state_colour() => Sta(h =>
    {
        var badge = new MaBadge { Glyph = "\uE768", Content = "Running", Foreground = Running };
        h.Show(badge);

        var border = (Border)badge.Template.FindName("PART_Border", badge);
        var glyph = (TextBlock)badge.Template.FindName("PART_Glyph", badge);

        Assert.That(border.BorderBrush, Is.SameAs(Running));
        Assert.That(border.CornerRadius, Is.EqualTo(new CornerRadius(10)));
        Assert.That(border.BorderThickness, Is.EqualTo(new Thickness(1)));
        Assert.That(glyph.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(glyph.Text, Is.EqualTo("\uE768"));
        Assert.That(glyph.FontFamily.Source, Is.EqualTo("Segoe MDL2 Assets"));
        Assert.That(glyph.Foreground, Is.SameAs(Running));
        Assert.That(badge.FontWeight, Is.EqualTo(FontWeights.SemiBold));
        var word = FindAll<TextBlock>(badge).Single(t => t.Text == "Running");
        Assert.That(word.Foreground, Is.SameAs(Running));
        Assert.That(badge.Focusable, Is.False);
    });

    [Test]
    public void The_outline_follows_a_state_colour_that_changes() => Sta(h =>
    {
        var badge = new MaBadge { Glyph = "\uE768", Content = "Running", Foreground = Running };
        h.Show(badge);
        var border = (Border)badge.Template.FindName("PART_Border", badge);

        badge.Foreground = Brushes.Orange;
        h.Pump();
        Assert.That(border.BorderBrush, Is.SameAs(Brushes.Orange));
    });

    [Test]
    public void Without_a_glyph_the_glyph_and_its_gap_collapse() => Sta(h =>
    {
        var badge = new MaBadge { Content = "Done" };
        h.Show(badge);
        var glyph = (TextBlock)badge.Template.FindName("PART_Glyph", badge);
        Assert.That(glyph.Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(badge.Foreground, Is.EqualTo(h.Window.FindResource("MaText")));
    });

    [Test]
    public void The_glyph_is_hidden_from_screen_readers_which_read_only_the_word() => Sta(h =>
    {
        var badge = new MaBadge { Glyph = "\uE768", Content = "Running", Foreground = Running };
        h.Show(badge);
        var peer = UIElementAutomationPeer.CreatePeerForElement(badge);
        Assert.That(peer.GetName(), Is.EqualTo("Running"));
        Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.Text));
        var texts = Flatten(peer).Where(p => p.GetAutomationControlType() == AutomationControlType.Text)
                                 .Select(p => p.GetName()).ToList();
        Assert.That(texts, Does.Contain("Running"));
        Assert.That(texts, Does.Not.Contain("\uE768"));
    });

    [Test]
    public void A_badge_forced_bigger_than_its_content_centers_it_instead_of_hugging_the_left_edge() => Sta(h =>
    {
        // M.COMP-T170: the Orchestrator forces its 18x18 status badges (Content="zzz", "?", or a bare MaSpinner child)
        // well past their content's natural size, to keep one consistent footprint across tabs regardless of which status
        // is showing. The content must still center in that extra space rather than hug the border's left edge.
        var badge = new MaBadge { Content = "?", Width = 60, Height = 40, Padding = new Thickness(0) };
        h.Show(badge);
        var border = (Border)badge.Template.FindName("PART_Border", badge);
        var content = (FrameworkElement)VisualTreeHelper.GetChild(border, 0);

        Assert.That(content.HorizontalAlignment, Is.EqualTo(HorizontalAlignment.Center));
        Assert.That(content.VerticalAlignment, Is.EqualTo(VerticalAlignment.Center));
        Assert.That(content.ActualWidth < badge.ActualWidth, Is.True, "the content should size to itself, not stretch to fill the badge");
    });

    [Test]
    public void MaTag_is_a_plain_square_neutral_label() => Sta(h =>
    {
        var tag = new MaBadge { Content = "general-purpose", Style = (Style)h.Window.FindResource("MaTag") };
        h.Show(tag);
        var border = (Border)tag.Template.FindName("PART_Border", tag);
        var glyph = (TextBlock)tag.Template.FindName("PART_Glyph", tag);

        Assert.That(border.BorderBrush, Is.EqualTo(h.Window.FindResource("MaControlBorder")));
        Assert.That(border.CornerRadius, Is.EqualTo(new CornerRadius(3)));
        Assert.That(border.Padding, Is.EqualTo(new Thickness(5, 0, 5, 0)));
        Assert.That(tag.FontSize, Is.EqualTo(11d));
        Assert.That(tag.FontWeight, Is.EqualTo(FontWeights.Normal));
        Assert.That(glyph.Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(FindAll<TextBlock>(tag).Count(t => t.Text == "general-purpose"), Is.EqualTo(1));
    });

    // ---- harness ----

    private static IEnumerable<AutomationPeer> Flatten(AutomationPeer peer)
    {
        foreach (var child in peer.GetChildren() ?? [])
        {
            yield return child;
            foreach (var nested in Flatten(child)) yield return nested;
        }
    }

    private static IEnumerable<T> FindAll<T>(DependencyObject root) where T : DependencyObject
    {
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(root); i++)
        {
            var child = VisualTreeHelper.GetChild(root, i);
            if (child is T t) yield return t;
            foreach (var nested in FindAll<T>(child)) yield return nested;
        }
    }

    private sealed class Host
    {
        private readonly StackPanel _root = new();
        public Window Window { get; }

        public Host()
        {
            Window = OffScreenWindow.Show(400, 200, _root);
            Pump();
        }

        public void Show(FrameworkElement element)
        {
            _root.Children.Add(element);
            Pump();
            element.ApplyTemplate();
        }

        public void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.ContextIdle, () => { });
    }

    private static void Sta(Action<Host> test)
    {
        ExceptionDispatchInfo? failure = null;
        var thread = new Thread(() =>
        {
            Host? host = null;
            try
            {
                host = new Host();
                test(host);
            }
            catch (Exception ex)
            {
                failure = ExceptionDispatchInfo.Capture(ex);
            }
            finally
            {
                host?.Window.Close();
                Dispatcher.CurrentDispatcher.InvokeShutdown();
            }
        });
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        thread.Join();
        failure?.Throw();
    }
}
