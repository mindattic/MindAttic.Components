using System.ComponentModel;
using System.Runtime.CompilerServices;
using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Data;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T15: MaModal, the in-window modal dialog.</summary>
public sealed class MaModalTests
{
    [Test]
    public void Starts_closed_and_IsOpen_shows_and_hides_it() => Sta(h =>
    {
        Assert.That(h.Modal.Visibility, Is.EqualTo(Visibility.Collapsed));
        h.Modal.IsOpen = true;
        h.Pump();
        Assert.That(h.Modal.Visibility, Is.EqualTo(Visibility.Visible));
        h.Modal.IsOpen = false;
        h.Pump();
        Assert.That(h.Modal.Visibility, Is.EqualTo(Visibility.Collapsed));
    });

    [Test]
    public void Renders_a_themed_card_with_backdrop_shadow_heading_close_button_and_footer() => Sta(h =>
    {
        h.Modal.IsOpen = true;
        h.Pump();
        var backdrop = (Border)h.Modal.Template.FindName(MaModal.PartBackdrop, h.Modal);
        var card = (Border)h.Modal.Template.FindName(MaModal.PartCard, h.Modal);
        var close = (MaButton)h.Modal.Template.FindName(MaModal.PartCloseButton, h.Modal);
        var title = (TextBlock)h.Modal.Template.FindName("TitleText", h.Modal);
        var footer = (Border)h.Modal.Template.FindName("FooterArea", h.Modal);

        Assert.That(backdrop.Background, Is.Not.Null);
        Assert.That(card.Background, Is.EqualTo(h.Window.FindResource("MaChrome")));
        Assert.That(card.BorderBrush, Is.EqualTo(h.Window.FindResource("MaChromeBorder")));
        Assert.That(FindAll<Border>(h.Modal).Any(b => b.Effect is System.Windows.Media.Effects.DropShadowEffect), Is.True);
        Assert.That(title.Text, Is.EqualTo("Settings"));
        Assert.That(AutomationProperties.GetHeadingLevel(title), Is.EqualTo(AutomationHeadingLevel.Level2));
        Assert.That(AutomationProperties.GetName(close), Is.EqualTo("Close"));
        Assert.That(footer.Visibility, Is.EqualTo(Visibility.Visible));

        h.Modal.Footer = null;
        h.Pump();
        Assert.That(footer.Visibility, Is.EqualTo(Visibility.Collapsed));
    });

    [Test]
    public void Opening_focuses_inside_and_closing_returns_focus_to_where_it_was() => Sta(h =>
    {
        Assert.That(h.Outside.Focus(), Is.True);
        h.Modal.IsOpen = true;
        h.Pump();
        Assert.That(h.Modal.IsKeyboardFocusWithin, Is.True);
        Assert.That(Keyboard.FocusedElement, Is.SameAs(h.Inside));

        h.Modal.IsOpen = false;
        h.Pump();
        Assert.That(Keyboard.FocusedElement, Is.SameAs(h.Outside));
        Assert.That(h.IsForeground, Is.False); // M.COMP-T28: focus moved without stealing the user's keyboard
    });

    [Test]
    public void Focus_is_trapped_inside_while_open() => Sta(h =>
    {
        h.Outside.Focus();
        h.Modal.IsOpen = true;
        h.Pump();

        // Focus can't be moved to an element behind the dialog...
        h.Outside.Focus();
        Assert.That(h.Modal.IsKeyboardFocusWithin, Is.True);

        // ...and Tab cycles: past the last stop (the close button) it wraps to the first.
        var close = (MaButton)h.Modal.Template.FindName(MaModal.PartCloseButton, h.Modal);
        close.Focus();
        close.MoveFocus(new TraversalRequest(FocusNavigationDirection.Next));
        Assert.That(Keyboard.FocusedElement, Is.SameAs(h.Inside));
    });

    [Test]
    public void Escape_closes_it() => Sta(h =>
    {
        h.Modal.IsOpen = true;
        h.Pump();
        h.PressKey(Key.Escape);
        h.Pump();
        Assert.That(h.Modal.IsOpen, Is.False);
        Assert.That(h.Modal.Visibility, Is.EqualTo(Visibility.Collapsed));
    });

    [Test]
    public void A_backdrop_click_closes_it_but_a_click_on_the_card_does_not() => Sta(h =>
    {
        h.Modal.IsOpen = true;
        h.Pump();
        var card = (Border)h.Modal.Template.FindName(MaModal.PartCard, h.Modal);
        Click(card);
        Assert.That(h.Modal.IsOpen, Is.True);

        Click((UIElement)h.Modal.Template.FindName(MaModal.PartBackdrop, h.Modal));
        Assert.That(h.Modal.IsOpen, Is.False);
    });

    [Test]
    public void The_close_button_closes_it() => Sta(h =>
    {
        h.Modal.IsOpen = true;
        h.Pump();
        var close = (MaButton)h.Modal.Template.FindName(MaModal.PartCloseButton, h.Modal);
        close.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent, close));
        Assert.That(h.Modal.IsOpen, Is.False);
    });

    [Test]
    public void IsOpen_binds_two_way_to_a_view_model() => Sta(h =>
    {
        var vm = new ViewModel();
        h.Modal.DataContext = vm;
        h.Modal.SetBinding(MaModal.IsOpenProperty, new Binding(nameof(ViewModel.IsSettingsOpen)));
        vm.IsSettingsOpen = true;
        h.Pump();
        Assert.That(h.Modal.Visibility, Is.EqualTo(Visibility.Visible));

        h.PressKey(Key.Escape);
        h.Pump();
        Assert.That(vm.IsSettingsOpen, Is.False);
    });

    [Test]
    public void A_CloseCommand_runs_instead_of_clearing_IsOpen() => Sta(h =>
    {
        var vm = new ViewModel();
        h.Modal.DataContext = vm;
        h.Modal.SetBinding(MaModal.IsOpenProperty, new Binding(nameof(ViewModel.IsSettingsOpen)) { Mode = BindingMode.OneWay });
        var ran = 0;
        h.Modal.CloseCommand = new Command(() => { ran++; vm.IsSettingsOpen = false; });
        vm.IsSettingsOpen = true;
        h.Pump();

        h.PressKey(Key.Escape);
        h.Pump();
        Assert.That(ran, Is.EqualTo(1));
        Assert.That(h.Modal.IsOpen, Is.False);
        Assert.That(BindingOperations.GetBindingExpression(h.Modal, MaModal.IsOpenProperty), Is.Not.Null); // binding kept
    });

    [Test]
    public void Has_an_accessible_name_and_is_a_dialog() => Sta(h =>
    {
        h.Modal.IsOpen = true;
        h.Pump();
        var peer = UIElementAutomationPeer.CreatePeerForElement(h.Modal);
        Assert.That(peer.GetName(), Is.EqualTo("Settings"));
        Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.Window));
        Assert.That(peer.IsDialog(), Is.True);

        AutomationProperties.SetName(h.Modal, "Dashboard settings");
        Assert.That(peer.GetName(), Is.EqualTo("Dashboard settings"));
    });

    /// <summary>M.COMP-T16: a Hyperlink is a focusable ContentElement, not a Visual; focus on one
    /// (behind the dialog when it opens, or inside it while open) must not throw.</summary>
    [Test]
    public void Focus_on_a_ContentElement_such_as_a_Hyperlink_works_inside_and_outside() => Sta(h =>
    {
        var outsideLink = new System.Windows.Documents.Hyperlink(new System.Windows.Documents.Run("Help")) { Focusable = true };
        ((Grid)h.Window.Content).Children.Insert(0, new TextBlock(outsideLink));
        var insideLink = new System.Windows.Documents.Hyperlink(new System.Windows.Documents.Run("Docs")) { Focusable = true };
        ((StackPanel)h.Modal.Content).Children.Add(new TextBlock(insideLink));
        h.Pump();

        Assert.That(outsideLink.Focus(), Is.True);
        h.Modal.IsOpen = true;
        h.Pump();
        Assert.That(h.Modal.IsKeyboardFocusWithin, Is.True);

        Assert.That(insideLink.Focus(), Is.True);
        Assert.That(Keyboard.FocusedElement, Is.SameAs(insideLink));
        outsideLink.Focus();
        Assert.That(Keyboard.FocusedElement, Is.SameAs(insideLink)); // still trapped

        h.Modal.IsOpen = false;
        h.Pump();
        Assert.That(Keyboard.FocusedElement, Is.SameAs(outsideLink));
    });

    // ---- harness ----

    private static void Click(UIElement element) =>
        element.RaiseEvent(new MouseButtonEventArgs(Mouse.PrimaryDevice, 0, MouseButton.Left)
        {
            RoutedEvent = UIElement.MouseLeftButtonDownEvent,
            Source = element,
        });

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
        public Window Window { get; }
        public MaModal Modal { get; }
        public Button Outside { get; } = new() { Content = "Open settings" };
        public TextBox Inside { get; } = new();

        public Host()
        {
            Modal = new MaModal
            {
                Title = "Settings",
                Content = new StackPanel { Children = { Inside } },
                Footer = new Button { Content = "Done" },
            };
            var root = new Grid();
            root.Children.Add(Outside);
            root.Children.Add(Modal);
            // M.COMP-T28/T39: the window is real (focus, layout and input need an HwndSource) but it
            // never appears or activates, so dotnet test never steals the user's keyboard.
            Window = OffScreenWindow.Show(800, 600, root);
            Pump();
        }

        /// <summary>Whether this test window took the system foreground (the user's keyboard).
        /// WPF keyboard focus needs Win32 focus, which activates the window within the test
        /// thread's own input queue (Window.IsActive), but that must never reach the foreground.</summary>
        public bool IsForeground =>
            GetForegroundWindow() == new System.Windows.Interop.WindowInteropHelper(Window).Handle;

        [System.Runtime.InteropServices.DllImport("user32.dll")]
        private static extern nint GetForegroundWindow();

        public void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.ContextIdle, () => { });

        public void PressKey(Key key)
        {
            var target = Keyboard.FocusedElement as UIElement ?? Modal;
            var source = PresentationSource.FromVisual(Window)!;
            target.RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice, source, 0, key) { RoutedEvent = Keyboard.PreviewKeyDownEvent });
        }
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

    private sealed class ViewModel : INotifyPropertyChanged
    {
        private bool _isSettingsOpen;

        public bool IsSettingsOpen
        {
            get => _isSettingsOpen;
            set { _isSettingsOpen = value; OnPropertyChanged(); }
        }

        public event PropertyChangedEventHandler? PropertyChanged;

        private void OnPropertyChanged([CallerMemberName] string? name = null) =>
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
    }

    private sealed class Command(Action execute) : ICommand
    {
        public event EventHandler? CanExecuteChanged { add { } remove { } }
        public bool CanExecute(object? parameter) => true;
        public void Execute(object? parameter) => execute();
    }
}
