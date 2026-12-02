using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T35: MaHyperlink, the themed link style for a Hyperlink inside text.</summary>
public sealed class MaHyperlinkTests
{
    [Test]
    public void At_rest_a_link_is_McLink_SemiBold_and_not_underlined() => Sta(h =>
    {
        var link = h.AddLink("M.ORCH-T499");

        Assert.That(link.Foreground, Is.SameAs(h.Window.FindResource("MaLink")));
        Assert.That(link.FontWeight, Is.EqualTo(FontWeights.SemiBold));
        Assert.That(IsUnderlined(link.TextDecorations), Is.False);
    });

    [Test]
    public void Keyboard_focus_underlines_the_link_and_losing_it_removes_the_underline() => Sta(h =>
    {
        // WPF's IsKeyboardFocused needs Win32 focus, which a never-activated off-screen window (M.COMP-T28/T39) can't
        // reliably get (M.COMP-T126), so check the style's own trigger: underline exactly while focused, and
        // none at rest, which is what removes it again when focus leaves.
        var style = (Style)h.Window.FindResource("MaHyperlink");
        var focus = style.Triggers.OfType<Trigger>().Single(t => t.Property == UIElement.IsKeyboardFocusedProperty);
        Assert.That(focus.Value, Is.EqualTo(true));
        var setter = (Setter)focus.Setters.Single();
        Assert.That(setter, Is.TypeOf<Setter>());
        Assert.That(setter.Property, Is.EqualTo(Inline.TextDecorationsProperty));
        Assert.That(IsUnderlined(setter.Value as TextDecorationCollection), Is.True);

        var link = h.AddLink("M.ORCH-T499");
        Assert.That(IsUnderlined(link.TextDecorations), Is.False);
    });

    [Test]
    public void Mouse_hover_underlines_the_link() => Sta(h =>
    {
        // IsMouseOver is read-only, so check the style's own trigger.
        var style = (Style)h.Window.FindResource("MaHyperlink");
        var hover = style.Triggers.OfType<Trigger>().Single(t => t.Property == ContentElement.IsMouseOverProperty);
        Assert.That(hover.Value, Is.EqualTo(true));
        var setter = (Setter)hover.Setters.Single();
        Assert.That(setter, Is.TypeOf<Setter>());
        Assert.That(setter.Property, Is.EqualTo(Inline.TextDecorationsProperty));
        Assert.That(IsUnderlined(setter.Value as TextDecorationCollection), Is.True);
    });

    [Test]
    public void A_disabled_link_is_muted() => Sta(h =>
    {
        var link = h.AddLink("M.ORCH-T499");
        link.IsEnabled = false;
        h.Pump();
        Assert.That(link.Foreground, Is.SameAs(h.Window.FindResource("MaMuted")));
    });

    /// <summary>M.COMP-T16 still holds with the style: a styled link inside an open MaModal
    /// takes focus (and its underline) without throwing, and focus stays trapped.</summary>
    [Test]
    public void A_styled_link_inside_an_McModal_takes_focus() => Sta(h =>
    {
        var outside = h.AddLink("Help");
        var inside = new Hyperlink(new Run("Docs")) { Focusable = true, Style = (Style)h.Window.FindResource("MaHyperlink") };
        var modal = new MaModal { Title = "Settings", Content = new TextBlock(inside) };
        h.Grid.Children.Add(modal);
        h.Pump();

        Assert.That(outside.Focus(), Is.True);
        modal.IsOpen = true;
        h.Pump();
        Assert.That(inside.Focus(), Is.True);
        h.Pump();
        Assert.That(Keyboard.FocusedElement, Is.SameAs(inside));
        Assert.That(IsUnderlined(inside.TextDecorations), Is.True);

        modal.IsOpen = false;
        h.Pump();
        Assert.That(Keyboard.FocusedElement, Is.SameAs(outside));
    });

    // ---- harness ----

    private static bool IsUnderlined(TextDecorationCollection? decorations) =>
        decorations is not null && decorations.Any(d => d.Location == TextDecorationLocation.Underline);

    private sealed class Host
    {
        public Grid Grid { get; } = new();
        public StackPanel Root { get; } = new();
        public Window Window { get; }

        public Host()
        {
            Grid.Children.Add(Root);
            // M.COMP-T28/T39: off-screen, never activated.
            Window = OffScreenWindow.Show(400, 300, Grid);
            Pump();
        }

        public Hyperlink AddLink(string text)
        {
            var link = new Hyperlink(new Run(text)) { Focusable = true, Style = (Style)Window.FindResource("MaHyperlink") };
            Root.Children.Add(new TextBlock(link));
            Pump();
            return link;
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
