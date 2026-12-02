using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Input;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T221: MaPanel, the titled container -- a Title header that collapses when null, a light-gray rule
/// under it that ShowDivider hides, and one content inset that a nested panel doesn't double.</summary>
public sealed class MaPanelTests
{
    private static T Part<T>(Control owner, string name) where T : class => (T)owner.Template.FindName(name, owner);

    private static double LeftIn(Window window, UIElement element) => element.TranslatePoint(new Point(0, 0), window).X;

    [Test]
    public void A_title_shows_the_header_and_no_title_collapses_it() => StaHost.Run(h =>
    {
        var titled = h.Show(new MaPanel { Title = "Sessions", Content = new TextBlock { Text = "a" } });
        var untitled = h.Show(new MaPanel { Content = new TextBlock { Text = "b" } });

        Assert.That(Part<FrameworkElement>(titled, MaPanel.PartHeader).Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(Part<ContentPresenter>(titled, MaPanel.PartTitle).Content, Is.EqualTo("Sessions"));
        Assert.That(Part<FrameworkElement>(untitled, MaPanel.PartHeader).Visibility, Is.EqualTo(Visibility.Collapsed));

        untitled.Title = "Later";
        h.Pump();
        Assert.That(Part<FrameworkElement>(untitled, MaPanel.PartHeader).Visibility, Is.EqualTo(Visibility.Visible));
    });

    [Test]
    public void The_divider_is_a_light_gray_rule_that_ShowDivider_hides() => StaHost.Run(h =>
    {
        var panel = h.Show(new MaPanel { Title = "Sessions" });
        var divider = Part<Border>(panel, MaPanel.PartDivider);

        Assert.That(panel.ShowDivider, Is.True);
        Assert.That(divider.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(divider.ActualHeight, Is.EqualTo(1));
        Assert.That(divider.Background, Is.SameAs(h.Window.FindResource("MaMuted")));

        panel.ShowDivider = false;
        h.Pump();
        Assert.That(divider.Visibility, Is.EqualTo(Visibility.Collapsed));
    });

    [Test]
    public void Content_is_set_in_by_the_shared_MaPanelInset() => StaHost.Run(h =>
    {
        var content = new Border { Height = 10 };
        var panel = h.Show(new MaPanel { Title = "Sessions", Content = content });

        Assert.That(panel.IsNested, Is.False);
        Assert.That(panel.ContentInset, Is.EqualTo((Thickness)h.Window.FindResource("MaPanelInset")));
        Assert.That(LeftIn(h.Window, content), Is.EqualTo(LeftIn(h.Window, panel) + panel.ContentInset.Left).Within(1e-3));
    });

    [Test]
    public void A_nested_panels_header_and_content_keep_the_parents_content_left_edge() => StaHost.Run(h =>
    {
        var other = new TextBlock { Text = "other" };
        var innerContent = new Border { Height = 10 };
        var inner = new MaPanel { Title = "Idle", Content = innerContent };
        var outer = h.Show(new MaPanel { Title = "Sessions", Content = new StackPanel { Children = { other, inner } } });
        h.Pump();

        Assert.That(outer.IsNested, Is.False);
        Assert.That(inner.IsNested, Is.True);
        Assert.That(LeftIn(h.Window, innerContent), Is.EqualTo(LeftIn(h.Window, other)).Within(1e-3));
        Assert.That(LeftIn(h.Window, Part<ContentPresenter>(inner, MaPanel.PartTitle)), Is.EqualTo(LeftIn(h.Window, other)).Within(1e-3));
        Assert.That(Part<ContentPresenter>(inner, MaPanel.PartTitle).ActualHeight
                    < Part<ContentPresenter>(outer, MaPanel.PartTitle).ActualHeight, Is.True);
    });

    [Test]
    public void A_host_set_inset_on_a_nested_panel_wins() => StaHost.Run(h =>
    {
        var inner = new MaPanel { Title = "Idle", ContentInset = new Thickness(12, 0, 0, 0) };
        h.Show(new MaPanel { Title = "Sessions", Content = inner });
        h.Pump();

        Assert.That(inner.IsNested, Is.True);
        Assert.That(inner.ContentInset, Is.EqualTo(new Thickness(12, 0, 0, 0)));
    });

    [Test]
    public void The_panel_is_an_automation_group_named_by_its_title() => StaHost.Run(h =>
    {
        var panel = h.Show(new MaPanel { Title = "Sessions" });
        var peer = UIElementAutomationPeer.CreatePeerForElement(panel);

        Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.Group));
        Assert.That(peer.GetName(), Is.EqualTo("Sessions"));
        Assert.That(panel.Focusable, Is.False);
    });

    private static void ClickToggle(MaPanel panel)
    {
        Part<UIElement>(panel, MaPanel.PartToggle).RaiseEvent(new MouseButtonEventArgs(Mouse.PrimaryDevice, 0, MouseButton.Left)
        {
            RoutedEvent = UIElement.MouseLeftButtonDownEvent,
        });
    }

    private static void PressOnHeader(StaHost h, MaPanel panel, Key key)
    {
        var header = Part<UIElement>(panel, MaPanel.PartHeader);
        header.RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice, PresentationSource.FromVisual(h.Window)!, 0, key)
        {
            RoutedEvent = Keyboard.KeyDownEvent,
        });
        h.Pump();
    }

    [Test]
    public void Toggling_a_collapsible_panel_hides_its_content_and_rule_but_keeps_the_header() => StaHost.Run(h =>
    {
        var panel = h.Show(new MaPanel { Title = "Sessions", IsCollapsible = true, Content = new TextBlock { Text = "a" } });
        var toggle = Part<FrameworkElement>(panel, MaPanel.PartToggle);

        Assert.That(panel.IsExpanded, Is.True);
        Assert.That(toggle.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(Part<UIElement>(panel, MaPanel.PartHeader).Focusable, Is.True);

        ClickToggle(panel);
        h.Pump();
        Assert.That(panel.IsExpanded, Is.False);
        Assert.That(Part<FrameworkElement>(panel, MaPanel.PartContent).Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(Part<FrameworkElement>(panel, MaPanel.PartDivider).Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(Part<FrameworkElement>(panel, MaPanel.PartHeader).Visibility, Is.EqualTo(Visibility.Visible));

        PressOnHeader(h, panel, Key.Enter);
        Assert.That(panel.IsExpanded, Is.True);
        Assert.That(Part<FrameworkElement>(panel, MaPanel.PartContent).Visibility, Is.EqualTo(Visibility.Visible));

        PressOnHeader(h, panel, Key.Space);
        Assert.That(panel.IsExpanded, Is.False);
    });

    [Test]
    public void A_panel_that_is_not_collapsible_ignores_the_chevron_and_keys() => StaHost.Run(h =>
    {
        var panel = h.Show(new MaPanel { Title = "Sessions", Content = new TextBlock { Text = "a" } });

        Assert.That(Part<FrameworkElement>(panel, MaPanel.PartToggle).Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(Part<UIElement>(panel, MaPanel.PartHeader).Focusable, Is.False);

        ClickToggle(panel);
        PressOnHeader(h, panel, Key.Enter);
        PressOnHeader(h, panel, Key.Space);
        Assert.That(panel.IsExpanded, Is.True);
    });

    [Test]
    public void Expanded_and_Collapsed_fire_once_per_toggle() => StaHost.Run(h =>
    {
        var panel = h.Show(new MaPanel { Title = "Sessions", IsCollapsible = true });
        int expanded = 0, collapsed = 0;
        panel.Expanded += (_, _) => expanded++;
        panel.Collapsed += (_, _) => collapsed++;

        ClickToggle(panel);
        Assert.That((expanded, collapsed), Is.EqualTo((0, 1)));
        ClickToggle(panel);
        Assert.That((expanded, collapsed), Is.EqualTo((1, 1)));
    });

    [Test]
    public void A_nested_panels_toggle_does_not_raise_its_parents_events() => StaHost.Run(h =>
    {
        var inner = new MaPanel { Title = "Idle", IsCollapsible = true };
        var outer = h.Show(new MaPanel { Title = "Sessions", IsCollapsible = true, Content = inner });
        h.Pump();
        var outerEvents = 0;
        outer.Expanded += (_, _) => outerEvents++;
        outer.Collapsed += (_, _) => outerEvents++;

        ClickToggle(inner);
        PressOnHeader(h, inner, Key.Enter);
        PressOnHeader(h, inner, Key.Space);

        Assert.That(inner.IsExpanded, Is.False);
        Assert.That(outer.IsExpanded, Is.True);
        Assert.That(outerEvents, Is.EqualTo(0));
    });

    [Test]
    public void Only_a_collapsible_panel_offers_the_ExpandCollapse_pattern() => StaHost.Run(h =>
    {
        var plain = h.Show(new MaPanel { Title = "Plain" });
        var collapsible = h.Show(new MaPanel { Title = "Sessions", IsCollapsible = true });

        Assert.That(UIElementAutomationPeer.CreatePeerForElement(plain).GetPattern(PatternInterface.ExpandCollapse), Is.Null);

        var provider = (IExpandCollapseProvider)UIElementAutomationPeer.CreatePeerForElement(collapsible)
            .GetPattern(PatternInterface.ExpandCollapse);
        Assert.That(provider.ExpandCollapseState, Is.EqualTo(ExpandCollapseState.Expanded));
        provider.Collapse();
        Assert.That(collapsible.IsExpanded, Is.False);
        Assert.That(provider.ExpandCollapseState, Is.EqualTo(ExpandCollapseState.Collapsed));
        provider.Expand();
        Assert.That(collapsible.IsExpanded, Is.True);
    });
}
