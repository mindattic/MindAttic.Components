using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T34: MaTextBox's placeholder and the multi-line MaTextArea with scroll bars.</summary>
public sealed class MaTextBoxTests
{
    [Test]
    public void Placeholder_shows_muted_only_while_the_box_is_empty() => Sta(window =>
    {
        var box = Add(window, "MaTextBox", b => MaTextBox.SetPlaceholder(b, "Search repos and tickets"));
        var placeholder = (TextBlock)box.Template.FindName("Placeholder", box);

        Assert.That(placeholder.Text, Is.EqualTo("Search repos and tickets"));
        Assert.That(placeholder.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(placeholder.Foreground, Is.EqualTo(window.FindResource("MaMuted")));
        Assert.That(placeholder.IsHitTestVisible, Is.False);

        box.Text = "orch";
        Pump();
        Assert.That(placeholder.Visibility, Is.EqualTo(Visibility.Collapsed));

        box.Text = "";
        Pump();
        Assert.That(placeholder.Visibility, Is.EqualTo(Visibility.Visible));
    });

    [Test]
    public void A_click_on_the_placeholder_reaches_the_box() => Sta(window =>
    {
        var box = Add(window, "MaTextBox", b => MaTextBox.SetPlaceholder(b, "Reply to this tab"));
        var placeholder = (TextBlock)box.Template.FindName("Placeholder", box);
        var centre = placeholder.TranslatePoint(new Point(placeholder.ActualWidth / 2, placeholder.ActualHeight / 2), box);

        var hit = box.InputHitTest(centre) as DependencyObject;
        Assert.That(hit, Is.Not.Null);
        Assert.That(hit, Is.Not.SameAs(placeholder));
        Assert.That(Ancestor<TextBox>(hit!), Is.SameAs(box));
    });

    [Test]
    public void Placeholder_is_kept_out_of_the_accessible_name() => Sta(window =>
    {
        var named = Add(window, "MaTextBox", b =>
        {
            MaTextBox.SetPlaceholder(b, "Search repos and tickets   Ctrl+F");
            AutomationProperties.SetName(b, "Search repos and tickets");
        });
        var unnamed = Add(window, "MaTextArea", b => MaTextBox.SetPlaceholder(b, "Opening prompt (optional)"));

        var peer = UIElementAutomationPeer.CreatePeerForElement(named);
        Assert.That(peer.GetName(), Is.EqualTo("Search repos and tickets"));
        Assert.That(UIElementAutomationPeer.CreatePeerForElement(unnamed).GetName(), Does.Not.Contain("Opening prompt"));
        foreach (var box in new[] { named, unnamed })
        {
            var children = UIElementAutomationPeer.CreatePeerForElement(box).GetChildren() ?? [];
            Assert.That(children.Any(c => c.IsControlElement() && c.GetName().Contains(MaTextBox.GetPlaceholder(box))), Is.False);
        }
    });

    [Test]
    public void MaTextBox_keeps_its_scroll_bars_hidden_unless_the_host_asks() => Sta(window =>
    {
        var box = Add(window, "MaTextBox", b => { b.Height = 60; b.AcceptsReturn = true; b.Text = Lines(40); });
        Assert.That(Host(box).ComputedVerticalScrollBarVisibility, Is.EqualTo(Visibility.Collapsed));

        box.VerticalScrollBarVisibility = ScrollBarVisibility.Auto; // the Orchestrator's build log asks
        Pump();
        Assert.That(Host(box).ComputedVerticalScrollBarVisibility, Is.EqualTo(Visibility.Visible));
    });

    [Test]
    public void MaTextArea_is_multi_line_and_shows_themed_scroll_bars_when_the_text_overflows() => Sta(window =>
    {
        var area = Add(window, "MaTextArea", b => b.Height = 80);
        Assert.That(area.AcceptsReturn, Is.True);
        Assert.That(area.TextWrapping, Is.EqualTo(TextWrapping.Wrap));
        Assert.That(Host(area).ComputedVerticalScrollBarVisibility, Is.EqualTo(Visibility.Collapsed));

        area.Text = Lines(40);
        Pump();
        var host = Host(area);
        Assert.That(host.ComputedVerticalScrollBarVisibility, Is.EqualTo(Visibility.Visible));
        Assert.That(host.ComputedHorizontalScrollBarVisibility, Is.EqualTo(Visibility.Collapsed)); // wrapped text never needs one

        var bar = (ScrollBar)host.Template.FindName("PART_VerticalScrollBar", host);
        var thumb = Descendant<Thumb>(bar)!;
        Assert.That(((Border)VisualTreeHelper.GetChild(thumb, 0)).Background, Is.EqualTo(window.FindResource("MaControlBorder")));
        Assert.That(bar.ActualWidth <= 12, Is.True);

        area.TextWrapping = TextWrapping.NoWrap; // a log
        area.Text = new string('x', 400) + "\n" + Lines(40);
        Pump();
        Assert.That(Host(area).ComputedHorizontalScrollBarVisibility, Is.EqualTo(Visibility.Visible));
    });

    [Test]
    public void MaTextBox_leaves_room_below_descenders_instead_of_clipping_them() => Sta(window =>
    {
        // M.COMP-T241: MaTextBox's vertical padding was too tight (6,4) and the ScrollViewer clipped the tails
        // of g, j, p, q and y flush against the bottom border. M.COMP-T242 catches a regression by rasterizing
        // the box and checking that the lowest ink pixel sits clear of the control's bottom edge.
        var box = Add(window, "MaTextBox", b =>
        {
            b.FontSize = 20;
            b.Text = "gjpqy";
            b.Foreground = Brushes.White;
            b.Background = Brushes.Black;
            b.BorderBrush = Brushes.Black;
        });

        var width = (int)Math.Ceiling(box.ActualWidth);
        var height = (int)Math.Ceiling(box.ActualHeight);
        var pixels = Render(box, width, height);

        var lowestInk = -1;
        for (var y = height - 1; y >= 0 && lowestInk < 0; y--)
        {
            for (var x = 0; x < width; x++)
            {
                if (pixels[y * width + x].R > 128) { lowestInk = y; break; }
            }
        }

        Assert.That(lowestInk >= 0, Is.True, "No rendered text found; the box drew nothing.");
        Assert.That(lowestInk <= height - 3, Is.True, $"The lowest descender ink sits at row {lowestInk} of {height}: too close to (or clipped by) the bottom border.");
    });

    // ---- harness ----

    private static string Lines(int count) => string.Join("\n", Enumerable.Range(1, count).Select(i => $"line {i}"));

    private static ScrollViewer Host(TextBox box) => (ScrollViewer)box.Template.FindName("PART_ContentHost", box);

    // Through a VisualBrush, so the element's offset inside its parent doesn't shift the picture.
    private static Color[] Render(FrameworkElement element, int width, int height)
    {
        var visual = new DrawingVisual();
        using (var dc = visual.RenderOpen())
        {
            dc.DrawRectangle(new VisualBrush(element) { Stretch = Stretch.None, AlignmentX = AlignmentX.Left, AlignmentY = AlignmentY.Top },
                null, new Rect(0, 0, width, height));
        }

        var bitmap = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        bitmap.Render(visual);
        var raw = new byte[width * height * 4];
        bitmap.CopyPixels(raw, width * 4, 0);
        var colors = new Color[width * height];
        for (var i = 0; i < colors.Length; i++)
        {
            colors[i] = Color.FromArgb(raw[i * 4 + 3], raw[i * 4 + 2], raw[i * 4 + 1], raw[i * 4]);
        }

        return colors;
    }

    private static T? Ancestor<T>(DependencyObject node) where T : DependencyObject
    {
        for (var n = node; n is not null; n = VisualTreeHelper.GetParent(n))
            if (n is T t) return t;
        return null;
    }

    private static T? Descendant<T>(DependencyObject node) where T : DependencyObject
    {
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(node); i++)
        {
            var child = VisualTreeHelper.GetChild(node, i);
            if (child is T t) return t;
            if (Descendant<T>(child) is { } found) return found;
        }
        return null;
    }

    private static TextBox Add(Window window, string style, Action<TextBox> setup)
    {
        var box = new TextBox { Width = 300, Style = (Style)window.FindResource(style) };
        setup(box);
        ((StackPanel)window.Content).Children.Add(box);
        Pump();
        return box;
    }

    private static void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.ContextIdle, () => { });

    private static void Sta(Action<Window> test)
    {
        ExceptionDispatchInfo? failure = null;
        var thread = new Thread(() =>
        {
            Window? window = null;
            try
            {
                window = OffScreenWindow.Show(400, 400, new StackPanel());
                Pump();
                test(window);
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
