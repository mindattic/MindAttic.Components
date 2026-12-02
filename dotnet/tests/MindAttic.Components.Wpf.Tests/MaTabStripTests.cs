using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T50: MaStatusLight and the MaTabControl / MaTabItem tab strip the Orchestrator's per-person
/// dashboard builds its person tabs, Dashboard/Terminals sub-tabs and terminal pane tabs from.</summary>
public sealed class MaTabStripTests
{
    // ---- status light ----

    [TestCase(MaStatus.Good, "MaGood", "Good")]
    [TestCase(MaStatus.Warning, "MaWarn", "Warning")]
    [TestCase(MaStatus.Bad, "MaBad", "Bad")]
    [TestCase(MaStatus.Other, "MaOther", "Other")]
    public void A_status_light_fills_with_its_theme_token_and_is_named_by_its_status(MaStatus status, string key, string word) => Sta(h =>
    {
        var light = new MaStatusLight { Status = status };
        h.Show(light);
        var dot = (Ellipse)light.Template.FindName("PART_Dot", light);

        Assert.That(MaStatusLight.BrushKey(status), Is.EqualTo(key));
        Assert.That(dot.Fill, Is.SameAs(h.Window.FindResource(key)));
        Assert.That(light.ActualWidth, Is.EqualTo(8d));
        Assert.That(light.ActualHeight, Is.EqualTo(8d));
        Assert.That(light.Focusable, Is.False);
        Assert.That(light.ToolTip, Is.EqualTo(word));

        var peer = UIElementAutomationPeer.CreatePeerForElement(light);
        Assert.That(peer.GetName(), Is.EqualTo(word));
        Assert.That(peer.GetItemStatus(), Is.EqualTo(word));
        Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.Image));
    });

    [Test]
    public void A_label_names_the_light_and_a_status_change_recolours_it_live() => Sta(h =>
    {
        var light = new MaStatusLight { Status = MaStatus.Good, Label = "Running" };
        h.Show(light);
        var dot = (Ellipse)light.Template.FindName("PART_Dot", light);
        var peer = UIElementAutomationPeer.CreatePeerForElement(light);
        Assert.That(peer.GetName(), Is.EqualTo("Running"));
        Assert.That(peer.GetItemStatus(), Is.EqualTo("Good"));

        light.Status = MaStatus.Bad;
        light.Label = null;
        h.Pump();
        Assert.That(dot.Fill, Is.SameAs(h.Window.FindResource("MaBad")));
        Assert.That(peer.GetName(), Is.EqualTo("Bad"));

        AutomationProperties.SetName(light, "Ryan: stopped");
        Assert.That(peer.GetName(), Is.EqualTo("Ryan: stopped"));
    });

    [Test]
    public void A_re_keyed_status_brush_restyles_the_light_live() => Sta(h =>
    {
        var light = new MaStatusLight { Status = MaStatus.Other };
        h.Show(light);
        var dot = (Ellipse)light.Template.FindName("PART_Dot", light);
        h.Window.Resources["MaOther"] = Brushes.Magenta;
        h.Pump();
        Assert.That(dot.Fill, Is.SameAs(Brushes.Magenta));
    });

    // ---- tab strip ----

    [Test]
    public void The_selected_tab_is_lifted_and_underlined_in_its_own_accent() => Sta(h =>
    {
        var (tabs, a, b) = TwoTabs(h);
        b.Accent = Brushes.Orange;
        h.Pump();

        var aLine = Part<Border>(a, MaTabItem.PartUnderline);
        var bLine = Part<Border>(b, MaTabItem.PartUnderline);
        Assert.That(a.IsSelected, Is.True);
        Assert.That(aLine.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(aLine.Background, Is.SameAs(h.Window.FindResource("MaAccent")));
        Assert.That(a.Foreground, Is.SameAs(h.Window.FindResource("MaText")));
        Assert.That(Part<Border>(a, "Bd").Background, Is.SameAs(h.Window.FindResource("MaSurface")));
        Assert.That(bLine.Visibility, Is.EqualTo(Visibility.Hidden));
        Assert.That(b.Foreground, Is.SameAs(h.Window.FindResource("MaMuted")));

        tabs.SelectedIndex = 1;
        h.Pump();
        Assert.That(aLine.Visibility, Is.EqualTo(Visibility.Hidden));
        Assert.That(bLine.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(bLine.Background, Is.SameAs(Brushes.Orange));
    });

    [Test]
    public void Trailing_text_and_status_light_show_only_when_set_and_join_the_item_status() => Sta(h =>
    {
        var (tabs, a, b) = TwoTabs(h);
        a.Status = MaStatus.Good;
        a.Trailing = "23% left";
        h.Pump();

        Assert.That(Part<MaStatusLight>(a, MaTabItem.PartStatusLight).Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(Part<MaStatusLight>(a, MaTabItem.PartStatusLight).Status, Is.EqualTo(MaStatus.Good));
        var trailing = Part<TextBlock>(a, MaTabItem.PartTrailing);
        Assert.That(trailing.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(trailing.Text, Is.EqualTo("23% left"));
        Assert.That(trailing.Foreground, Is.SameAs(h.Window.FindResource("MaMuted")));
        Assert.That(Part<MaStatusLight>(b, MaTabItem.PartStatusLight).Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(Part<TextBlock>(b, MaTabItem.PartTrailing).Visibility, Is.EqualTo(Visibility.Collapsed));

        var items = UIElementAutomationPeer.CreatePeerForElement(tabs).GetChildren()!;
        var aPeer = items.Single(p => p.GetName() == "Ryan");
        Assert.That(aPeer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.TabItem));
        Assert.That(aPeer.GetItemStatus(), Is.EqualTo("Good, 23% left"));

        a.StatusLabel = "Running";
        a.Status = MaStatus.Bad;
        Assert.That(a.GetValue(AutomationProperties.ItemStatusProperty), Is.EqualTo("Running, 23% left"));
        a.Status = null;
        a.Trailing = null;
        Assert.That(a.ReadLocalValue(AutomationProperties.ItemStatusProperty), Is.EqualTo(DependencyProperty.UnsetValue));

        AutomationProperties.SetItemStatus(b, "host's own");
        b.Trailing = "5% left";
        Assert.That(AutomationProperties.GetItemStatus(b), Is.EqualTo("host's own"));
    });

    [Test]
    public void TrailingContent_draws_arbitrary_content_in_its_own_template_and_collapses_when_null() => Sta(h =>
    {
        var (tabs, a, b) = TwoTabs(h);
        a.TrailingContentTemplate = new DataTemplate(typeof(string)) { VisualTree = new FrameworkElementFactory(typeof(TextBlock)) };
        a.TrailingContentTemplate.VisualTree!.SetBinding(TextBlock.TextProperty, new System.Windows.Data.Binding());
        a.TrailingContent = "15% / 29%";
        h.Pump();

        var content = Part<ContentPresenter>(a, MaTabItem.PartTrailingContent);
        Assert.That(content.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(content.Content, Is.EqualTo("15% / 29%"));
        Assert.That(Part<ContentPresenter>(b, MaTabItem.PartTrailingContent).Visibility, Is.EqualTo(Visibility.Collapsed));

        a.TrailingContent = null;
        h.Pump();
        Assert.That(content.Visibility, Is.EqualTo(Visibility.Collapsed));
    });

    [Test]
    public void Bound_items_get_MaTabItem_containers_styled_through_a_based_on_container_style() => Sta(h =>
    {
        var style = new Style(typeof(MaTabItem), (Style)h.Window.FindResource(typeof(MaTabItem)));
        style.Setters.Add(new Setter(MaTabItem.TrailingProperty, new System.Windows.Data.Binding("Left")));
        var tabs = new MaTabControl
        {
            ItemsSource = new[] { new Person("Ryan", "23% left"), new Person("Ada", "80% left") },
            DisplayMemberPath = nameof(Person.Name),
            ItemContainerStyle = style,
            ShowContent = false,
        };
        h.Show(tabs);

        var first = (MaTabItem)tabs.ItemContainerGenerator.ContainerFromIndex(0);
        Assert.That(first, Is.TypeOf<MaTabItem>());
        first.ApplyTemplate();
        Assert.That(Part<TextBlock>(first, MaTabItem.PartTrailing).Text, Is.EqualTo("23% left"));
        Assert.That(first.Template.FindName(MaTabItem.PartUnderline, first), Is.Not.Null);
        var content = (FrameworkElement)tabs.Template.FindName("ContentArea", tabs);
        Assert.That(content.Visibility, Is.EqualTo(Visibility.Collapsed));
    });

    [Test]
    public void Home_and_End_move_the_selection_and_focus_like_any_TabControl() => Sta(h =>
    {
        var (tabs, a, b) = TwoTabs(h);
        Assert.That(a.Focus(), Is.True);
        Assert.That(a.IsKeyboardFocused, Is.True);
        Assert.That(KeyboardNavigation.GetTabNavigation((DependencyObject)tabs.Template.FindName(MaTabControl.PartHeaderPanel, tabs)), Is.EqualTo(KeyboardNavigationMode.Once));

        Press(h, tabs, Key.End);
        Assert.That(b.IsSelected, Is.True);
        Assert.That(b.IsKeyboardFocused, Is.True);
        Press(h, tabs, Key.Home);
        Assert.That(a.IsSelected, Is.True);

        var peer = (ISelectionItemProvider)UIElementAutomationPeer.CreatePeerForElement(tabs).GetChildren()!
            .Single(p => p.GetName() == "Ada").GetPattern(PatternInterface.SelectionItem);
        peer.Select();
        Assert.That(b.IsSelected, Is.True);
    });

    [Test]
    public void Left_placement_stacks_the_tabs_in_a_column_with_the_rule_on_its_right() => Sta(h =>
    {
        var (tabs, a, b) = TwoTabs(h);
        tabs.TabStripPlacement = Dock.Left;
        h.Pump();

        var header = (Border)tabs.Template.FindName("HeaderArea", tabs);
        var content = (FrameworkElement)tabs.Template.FindName("ContentArea", tabs);
        Assert.That(header.BorderThickness, Is.EqualTo(new Thickness(0, 0, 1, 0)));
        Assert.That(Grid.GetColumn(header), Is.EqualTo(0));
        Assert.That(Grid.GetColumn(content), Is.EqualTo(1));
        Assert.That(Grid.GetRow(content), Is.EqualTo(0));
        Assert.That(b.TranslatePoint(new Point(), a).Y >= a.ActualHeight, Is.True, "the second tab sits below the first");
        Assert.That(a.Margin, Is.EqualTo(new Thickness(0, 0, 0, 2)));

        var bar = Part<Border>(a, MaTabItem.PartUnderline);
        Assert.That(bar.Width, Is.EqualTo(3d));
        Assert.That(bar.HorizontalAlignment, Is.EqualTo(HorizontalAlignment.Left));
        Assert.That(bar.ActualHeight > bar.ActualWidth, Is.True, "a leading-edge bar, not an underline");

        Assert.That(DockPanel.GetDock(Part<TextBlock>(a, MaTabItem.PartTrailing)), Is.EqualTo(Dock.Right));
        Assert.That(DockPanel.GetDock(Part<ContentPresenter>(a, MaTabItem.PartTrailingContent)), Is.EqualTo(Dock.Right));

        tabs.ShowContent = false;
        h.Pump();
        Assert.That(header.BorderThickness, Is.EqualTo(new Thickness(0)));

        Assert.That(a.Focus(), Is.True);
        Assert.That(a.MoveFocus(new TraversalRequest(FocusNavigationDirection.Down)), Is.True);
        h.Pump();
        Assert.That(b.IsSelected, Is.True);
    });

    [Test]
    public void MaOther_is_a_theme_brush_high_contrast_swaps() =>
        Assert.That(MaHighContrast.Foregrounds, Does.Contain("MaOther"));

    // ---- drag-to-reorder (M.COMP-T168) ----

    [Test]
    public void AllowReorder_and_IsLocked_default_to_false() => Sta(_ =>
    {
        var tabs = new MaTabControl();
        var item = new MaTabItem();
        Assert.That(tabs.AllowReorder, Is.False);
        Assert.That(item.IsLocked, Is.False);
    });

    // These drive MaTabItem's internal HandleMouseDown/Move/Up directly with plain Points rather than
    // raising synthetic mouse events: WPF's MouseEventArgs.GetPosition reads real OS cursor state, which a
    // unit test can't drive, so the gesture's state machine takes explicit positions instead (see the XML
    // doc on HandleMouseDown) and that's exactly the seam these tests exercise.

    [Test]
    public void A_drag_with_AllowReorder_off_raises_nothing() => Sta(h =>
    {
        var (tabs, a, _) = TwoTabs(h);
        TabReorderEventArgs? raised = null;
        tabs.Reordered += (_, e) => raised = e;

        a.HandleMouseDown(tabs, new Point(10, 0), new Point(0, 0));
        a.HandleMouseMove(tabs, new Point(200, 0), new Point(190, 0));
        a.HandleMouseUp(tabs, new Point(200, 0));

        Assert.That(raised, Is.Null);
    });

    [Test]
    public void A_locked_tab_never_starts_a_drag_even_with_AllowReorder_on() => Sta(h =>
    {
        var (tabs, a, _) = TwoTabs(h);
        tabs.AllowReorder = true;
        a.IsLocked = true;
        TabReorderEventArgs? raised = null;
        tabs.Reordered += (_, e) => raised = e;

        a.HandleMouseDown(tabs, new Point(10, 0), new Point(0, 0));
        a.HandleMouseMove(tabs, new Point(200, 0), new Point(190, 0));
        a.HandleMouseUp(tabs, new Point(200, 0));

        Assert.That(raised, Is.Null);
    });

    [Test]
    public void Dragging_past_the_drop_distance_threshold_reorders_and_raises_once() => Sta(h =>
    {
        var (tabs, a, b) = TwoTabs(h);
        tabs.AllowReorder = true;
        var raised = new List<TabReorderEventArgs>();
        tabs.Reordered += (_, e) => raised.Add(e);
        var past = b.ActualWidth + a.ActualWidth / 2 + 5;

        a.HandleMouseDown(tabs, new Point(10, 0), new Point(0, 0));
        a.HandleMouseMove(tabs, new Point(past, 0), new Point(past - 10, 0));
        a.HandleMouseUp(tabs, new Point(past, 0));

        var e = raised.Single();
        Assert.That(e.MovedItem, Is.SameAs(a));
        Assert.That(e.NewIndex, Is.EqualTo(1));
    });

    [Test]
    public void A_drag_that_ends_back_where_it_started_raises_nothing() => Sta(h =>
    {
        var (tabs, a, _) = TwoTabs(h);
        tabs.AllowReorder = true;
        TabReorderEventArgs? raised = null;
        tabs.Reordered += (_, e) => raised = e;

        // Past the threshold, but not far enough to cross the next tab's midpoint, and back to the start.
        a.HandleMouseDown(tabs, new Point(10, 0), new Point(0, 0));
        a.HandleMouseMove(tabs, new Point(30, 0), new Point(20, 0));
        a.HandleMouseUp(tabs, new Point(10, 0));

        Assert.That(raised, Is.Null);
    });

    [Test]
    public void A_mid_drag_capture_loss_cancels_without_raising_Reordered() => Sta(h =>
    {
        var (tabs, a, b) = TwoTabs(h);
        tabs.AllowReorder = true;
        TabReorderEventArgs? raised = null;
        tabs.Reordered += (_, e) => raised = e;
        var past = b.ActualWidth + a.ActualWidth / 2 + 5;

        a.HandleMouseDown(tabs, new Point(10, 0), new Point(0, 0));
        a.HandleMouseMove(tabs, new Point(past, 0), new Point(past - 10, 0));
        a.RaiseEvent(new MouseEventArgs(Mouse.PrimaryDevice, 0) { RoutedEvent = UIElement.LostMouseCaptureEvent });

        Assert.That(raised, Is.Null);
    });

    [Test]
    public void Escape_mid_drag_cancels_without_raising_Reordered() => Sta(h =>
    {
        // Unlike position, a KeyEventArgs' Key is part of the constructed args, not live device state, so
        // this one gesture step IS reliably simulated with a real RaiseEvent (see the comment above).
        var (tabs, a, b) = TwoTabs(h);
        tabs.AllowReorder = true;
        TabReorderEventArgs? raised = null;
        tabs.Reordered += (_, e) => raised = e;
        var past = b.ActualWidth + a.ActualWidth / 2 + 5;
        var source = PresentationSource.FromVisual(h.Window)!;

        a.HandleMouseDown(tabs, new Point(10, 0), new Point(0, 0));
        a.HandleMouseMove(tabs, new Point(past, 0), new Point(past - 10, 0));
        a.RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice, source, 0, Key.Escape) { RoutedEvent = Keyboard.PreviewKeyDownEvent });
        a.HandleMouseUp(tabs, new Point(past, 0));

        Assert.That(raised, Is.Null);
    });

    // 4 unlocked items (midpoints 50, 150, 250, 350): a pointer past item i's midpoint (and before item
    // i+1's) drops just after i. Comparisons are strict ("<"), so the probe points sit just past each
    // midpoint rather than exactly on it — landing exactly on a boundary is an unexercised tie, not a case
    // these values are meant to pin down.
    [TestCase(new[] { false, false, false, false }, 0, 25.0, 0)] // barely past start: stays put
    [TestCase(new[] { false, false, false, false }, 0, 151.0, 1)]
    [TestCase(new[] { false, false, false, false }, 0, 251.0, 2)]
    [TestCase(new[] { false, false, false, false }, 3, 10.0, 0)] // dragging the last item to the front
    // one locked item fixed at index 0: index 0 is never reachable as a drop target.
    [TestCase(new[] { true, false, false }, 1, 5.0, 1)]
    [TestCase(new[] { true, false, false }, 2, 5.0, 1)]
    public void ComputeDropIndex_matches_ObservableCollection_Move_semantics(bool[] locked, int draggedIndex, double pointer, int expected)
    {
        // Midpoints of same-width-100 tabs laid out left to right: 50, 150, 250, ...
        var midpoints = Enumerable.Range(0, locked.Length).Select(i => 50.0 + i * 100).ToList();

        Assert.That(MaTabItem.ComputeDropIndex(midpoints, locked, draggedIndex, pointer), Is.EqualTo(expected));
    }

    // ---- harness ----

    public sealed record Person(string Name, string Left);

    private static (MaTabControl Tabs, MaTabItem A, MaTabItem B) TwoTabs(Host h)
    {
        var a = new MaTabItem { Header = "Ryan", Content = new TextBlock { Text = "Ryan's dashboard" } };
        var b = new MaTabItem { Header = "Ada", Content = new TextBlock { Text = "Ada's dashboard" } };
        var tabs = new MaTabControl { Items = { a, b } };
        h.Show(tabs);
        a.ApplyTemplate();
        b.ApplyTemplate();
        h.Pump();
        return (tabs, a, b);
    }

    private static T Part<T>(Control owner, string name) where T : class => (T)owner.Template.FindName(name, owner);

    private static void Press(Host h, UIElement target, Key key)
    {
        var source = PresentationSource.FromVisual(h.Window)!;
        var focused = Keyboard.FocusedElement as UIElement ?? target;
        focused.RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice, source, 0, key) { RoutedEvent = Keyboard.KeyDownEvent });
        h.Pump();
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
