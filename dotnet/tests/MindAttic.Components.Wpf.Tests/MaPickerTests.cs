using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using MindAttic.Components.Wpf.Mvvm;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T52: MaPicker / MaPickerItem, the drop-down the Orchestrator's per-user Tickets view assigns a ticket
/// to a person or login with: a name, an optional status light and a muted trailing text per option and in the closed
/// box. No test opens the drop-down: its popup is its own top-level window, which would land on the user's screen.</summary>
public sealed class MaPickerTests
{
    public sealed class Person(string name, MaStatus? health, string left) : ObservableObject
    {
        private string _left = left;
        private MaStatus? _health = health;
        public string Name { get; } = name;
        public MaStatus? Health { get => _health; set => Set(ref _health, value); }
        public string Left { get => _left; set => Set(ref _left, value); }
        public string Words => Health == MaStatus.Bad ? "Signed out" : "Signed in";
        public override string ToString() => Name;
    }

    private static Person[] People() => [new("Ryan", MaStatus.Good, "23% left"), new("Ada", MaStatus.Bad, "week 97%"), new("Lin", null, "")];

    private static MaPicker Picker(Host h, Person[] people)
    {
        var picker = new MaPicker
        {
            ItemsSource = people, DisplayMemberPath = nameof(Person.Name), StatusMemberPath = nameof(Person.Health),
            TrailingMemberPath = nameof(Person.Left), Placeholder = "Unassigned", Width = 260,
        };
        AutomationProperties.SetName(picker, "Assigned to");
        h.Show(picker);
        return picker;
    }

    [Test]
    public void The_closed_box_shows_the_chosen_persons_name_status_light_and_trailing_text() => Sta(h =>
    {
        var people = People();
        var picker = Picker(h, people);
        var light = Part<MaStatusLight>(picker, MaPicker.PartSelectedStatusLight);
        var trailing = Part<TextBlock>(picker, MaPicker.PartSelectedTrailing);
        var placeholder = Part<TextBlock>(picker, MaPicker.PartPlaceholder);

        Assert.That(placeholder.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(placeholder.Text, Is.EqualTo("Unassigned"));
        Assert.That(placeholder.Foreground, Is.SameAs(h.Window.FindResource("MaMuted")));
        Assert.That(light.Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(trailing.Visibility, Is.EqualTo(Visibility.Collapsed));

        picker.SelectedItem = people[0];
        h.Pump();
        Assert.That(placeholder.Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(picker.SelectedStatus, Is.EqualTo(MaStatus.Good));
        Assert.That(light.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(light.Status, Is.EqualTo(MaStatus.Good));
        Assert.That(trailing.Text, Is.EqualTo("23% left"));
        Assert.That(trailing.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(trailing.Foreground, Is.SameAs(h.Window.FindResource("MaMuted")));
        Assert.That(Texts(picker), Does.Contain("Ryan"));

        picker.SelectedItem = people[2]; // no status, no trailing
        h.Pump();
        Assert.That(picker.SelectedStatus, Is.Null);
        Assert.That(light.Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(trailing.Visibility, Is.EqualTo(Visibility.Collapsed));
    });

    [Test]
    public void The_chosen_persons_changes_show_live_and_join_the_pickers_item_status() => Sta(h =>
    {
        var people = People();
        var picker = Picker(h, people);
        picker.StatusLabelMemberPath = nameof(Person.Words);
        picker.SelectedItem = people[0];
        h.Pump();

        var peer = UIElementAutomationPeer.CreatePeerForElement(picker);
        Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.ComboBox));
        Assert.That(peer.GetName(), Is.EqualTo("Assigned to"));
        Assert.That(peer.GetPattern(PatternInterface.ExpandCollapse), Is.Not.Null);
        Assert.That(peer.GetPattern(PatternInterface.Selection), Is.Not.Null);
        Assert.That(peer.GetItemStatus(), Is.EqualTo("Signed in, 23% left"));

        people[0].Left = "4% left";
        h.Pump();
        Assert.That(picker.SelectedTrailing, Is.EqualTo("4% left"));
        Assert.That(Part<TextBlock>(picker, MaPicker.PartSelectedTrailing).Text, Is.EqualTo("4% left"));

        picker.SelectedItem = null;
        h.Pump();
        Assert.That(picker.ReadLocalValue(AutomationProperties.ItemStatusProperty), Is.EqualTo(DependencyProperty.UnsetValue));

        AutomationProperties.SetItemStatus(picker, "host's own");
        picker.SelectedItem = people[1];
        Assert.That(AutomationProperties.GetItemStatus(picker), Is.EqualTo("host's own"));
    });

    [Test]
    public void Up_Down_Home_and_End_change_the_choice_while_it_stays_closed() => Sta(h =>
    {
        var people = People();
        var picker = Picker(h, people);
        picker.SelectedIndex = 0;
        // No keyboard-focus assertions: they need Win32 focus a never-activated off-screen window can't reliably get
        // (M.COMP-T126); Press raises the key on the picker itself when nothing has keyboard focus.
        h.Pump();
        Assert.That(picker.IsTabStop, Is.True);
        var focusRing = picker.Template.Triggers.OfType<Trigger>().Single(t => t.Property == UIElement.IsKeyboardFocusWithinProperty);
        Assert.That(focusRing.Value, Is.EqualTo(true));
        Assert.That(focusRing.Setters.OfType<Setter>().Any(x =>
            x.TargetName == "Toggle" && x.Property == Control.BorderThicknessProperty && Equals(x.Value, new Thickness(2))), Is.True);

        Press(h, picker, Key.Down);
        Assert.That(picker.SelectedItem, Is.SameAs(people[1]));
        Assert.That(picker.SelectedStatus, Is.EqualTo(MaStatus.Bad));
        Press(h, picker, Key.End);
        Assert.That(picker.SelectedItem, Is.SameAs(people[2]));
        Press(h, picker, Key.Home);
        Assert.That(picker.SelectedItem, Is.SameAs(people[0]));
        Press(h, picker, Key.Up);
        Assert.That(picker.SelectedItem, Is.SameAs(people[0]));
        Assert.That(picker.IsDropDownOpen, Is.False);
    });

    [Test]
    public void A_data_options_container_takes_its_status_trailing_and_name_from_the_member_paths() => Sta(h =>
    {
        var people = People();
        var picker = new TestPicker
        {
            ItemsSource = people, DisplayMemberPath = nameof(Person.Name), StatusMemberPath = nameof(Person.Health),
            TrailingMemberPath = nameof(Person.Left),
        };
        h.Show(picker);
        var item = (MaPickerItem)picker.Container();
        Assert.That(item, Is.TypeOf<MaPickerItem>());
        item.DataContext = people[1];
        picker.Prepare(item, people[1]);
        h.Show(item);

        Assert.That(item.Status, Is.EqualTo(MaStatus.Bad));
        Assert.That(item.Trailing, Is.EqualTo("week 97%"));
        Assert.That(AutomationProperties.GetName(item), Is.EqualTo("Ada"));
        Assert.That(AutomationProperties.GetItemStatus(item), Is.EqualTo("Bad, week 97%"));
        Assert.That(Part<MaStatusLight>(item, MaPickerItem.PartStatusLight).Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(Part<MaStatusLight>(item, MaPickerItem.PartStatusLight).Foreground, Is.SameAs(h.Window.FindResource("MaBad")));
        Assert.That(Part<TextBlock>(item, MaPickerItem.PartTrailing).Text, Is.EqualTo("week 97%"));

        people[1].Health = MaStatus.Good;
        Assert.That(item.Status, Is.EqualTo(MaStatus.Good));
        Assert.That(picker.IsOwnContainer(people[0]), Is.False);
        Assert.That(picker.IsOwnContainer(new MaPickerItem()), Is.True);
    });

    [Test]
    public void An_option_marks_highlight_focus_and_choice_without_colour_alone() => Sta(h =>
    {
        var item = new MaPickerItem { Content = "Ryan" };
        h.Show(item);
        var bar = Part<Border>(item, MaPickerItem.PartSelectedBar);
        Assert.That(item.Foreground, Is.SameAs(h.Window.FindResource("MaText")));
        Assert.That(bar.Visibility, Is.EqualTo(Visibility.Hidden));
        Assert.That(Part<MaStatusLight>(item, MaPickerItem.PartStatusLight).Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(Part<TextBlock>(item, MaPickerItem.PartTrailing).Visibility, Is.EqualTo(Visibility.Collapsed));

        item.IsSelected = true;
        h.Pump();
        Assert.That(bar.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(bar.Background, Is.SameAs(h.Window.FindResource("MaAccent")));
        Assert.That(item.FontWeight, Is.EqualTo(FontWeights.SemiBold));

        Assert.That(item.Focus(), Is.True);
        h.Pump();
        Assert.That(Part<Border>(item, "Bd").BorderBrush, Is.SameAs(h.Window.FindResource("MaFocus")));
    });

    [Test]
    public void Direct_MaPickerItems_carry_their_own_status_and_trailing_into_the_closed_box() => Sta(h =>
    {
        var ryan = new MaPickerItem { Content = "Ryan", Status = MaStatus.Warning, StatusLabel = "Low", Trailing = "8% left" };
        var picker = new MaPicker { Items = { ryan, new MaPickerItem { Content = "Ada" } } };
        h.Show(picker);
        picker.SelectedIndex = 0;
        h.Pump();

        Assert.That(picker.SelectedStatus, Is.EqualTo(MaStatus.Warning));
        Assert.That(picker.SelectedStatusLabel, Is.EqualTo("Low"));
        Assert.That(picker.SelectedTrailing, Is.EqualTo("8% left"));
        Assert.That(Part<MaStatusLight>(picker, MaPicker.PartSelectedStatusLight).Description, Is.EqualTo("Low"));
        Assert.That(Texts(picker), Does.Contain("Ryan"));

        ryan.Trailing = "2% left";
        Assert.That(picker.SelectedTrailing, Is.EqualTo("2% left"));
        picker.SelectedIndex = 1;
        h.Pump();
        Assert.That(picker.SelectedStatus, Is.Null);
        Assert.That(picker.SelectedTrailing, Is.Null);
    });

    [Test]
    public void A_status_word_from_a_view_model_counts_as_a_status()
    {
        Assert.That(MaPicker.ToStatus("warning"), Is.EqualTo(MaStatus.Warning));
        Assert.That(MaPicker.ToStatus(MaStatus.Other), Is.EqualTo(MaStatus.Other));
        Assert.That(MaPicker.ToStatus("sideways"), Is.Null);
        Assert.That(MaPicker.ToStatus(null), Is.Null);
    }

    [Test]
    public void The_picker_is_themed_and_follows_high_contrast_live() => Sta(h =>
    {
        var picker = Picker(h, People());
        var toggle = Part<Control>(picker, "Toggle");
        Assert.That(toggle.Background, Is.SameAs(h.Window.FindResource("MaSurface")));
        Assert.That(toggle.BorderBrush, Is.SameAs(h.Window.FindResource("MaFieldBorder")));
        Assert.That(picker.Foreground, Is.SameAs(h.Window.FindResource("MaText")));
        Assert.That(picker.ActualHeight >= 32, Is.True);

        MaHighContrast.Apply(h.Window.Resources, on: true);
        h.Pump();
        Assert.That(((SolidColorBrush)toggle.Background).Color, Is.EqualTo(SystemColors.WindowBrush.Color));
        Assert.That(((SolidColorBrush)picker.Foreground).Color, Is.EqualTo(SystemColors.WindowTextBrush.Color));
        MaHighContrast.Apply(h.Window.Resources, on: false);
    });

    // ---- harness ----

    private sealed class TestPicker : MaPicker
    {
        public DependencyObject Container() => GetContainerForItemOverride();
        public void Prepare(DependencyObject container, object item) => PrepareContainerForItemOverride(container, item);
        public bool IsOwnContainer(object item) => IsItemItsOwnContainerOverride(item);
    }

    private static T Part<T>(Control owner, string name) where T : class => (T)owner.Template.FindName(name, owner);

    private static List<string> Texts(DependencyObject root)
    {
        var texts = new List<string>();
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(root); i++)
        {
            var child = VisualTreeHelper.GetChild(root, i);
            if (child is TextBlock { Text: { Length: > 0 } text }) texts.Add(text);
            texts.AddRange(Texts(child));
        }
        return texts;
    }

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
            Window = OffScreenWindow.Show(500, 300, _root);
            Pump();
        }

        public void Show(FrameworkElement element)
        {
            _root.Children.Add(element);
            Pump();
            element.ApplyTemplate();
            Pump();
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
