using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T38: MaMessageBox, the themed stand-in for the system MessageBox. Every box is shown non-modally
/// off-screen through <see cref="OffScreenWindow.ShowMessageBox"/> and its buttons are clicked in code, so no test
/// blocks on ShowDialog or puts a dialog on the user's screen.</summary>
public sealed class MaMessageBoxTests
{
    [TestCase(MessageBoxButton.OK, new[] { MessageBoxResult.OK })]
    [TestCase(MessageBoxButton.OKCancel, new[] { MessageBoxResult.OK, MessageBoxResult.Cancel })]
    [TestCase(MessageBoxButton.YesNo, new[] { MessageBoxResult.Yes, MessageBoxResult.No })]
    [TestCase(MessageBoxButton.YesNoCancel, new[] { MessageBoxResult.Yes, MessageBoxResult.No, MessageBoxResult.Cancel })]
    public void Shows_the_buttons_asked_for_in_order(MessageBoxButton buttons, MessageBoxResult[] expected) => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Install?", "MindAttic Orchestrator", buttons);
        Assert.That(box.Buttons.Select(b => (MessageBoxResult)b.Tag).ToArray(), Is.EqualTo(expected));
        box.Close();
    });

    [TestCase(MessageBoxButton.OK, MessageBoxResult.OK)]
    [TestCase(MessageBoxButton.YesNo, MessageBoxResult.Yes)]
    [TestCase(MessageBoxButton.YesNo, MessageBoxResult.No)]
    [TestCase(MessageBoxButton.YesNoCancel, MessageBoxResult.Yes)]
    [TestCase(MessageBoxButton.YesNoCancel, MessageBoxResult.No)]
    [TestCase(MessageBoxButton.YesNoCancel, MessageBoxResult.Cancel)]
    public void Clicking_a_button_returns_its_result_and_closes_the_box(MessageBoxButton buttons, MessageBoxResult click) => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Build first?", "MindAttic Orchestrator", buttons, MessageBoxImage.Question);
        var closed = false;
        box.Closed += (_, _) => closed = true;
        var button = box.Buttons.Single(b => (MessageBoxResult)b.Tag == click);
        button.RaiseEvent(new RoutedEventArgs(ButtonBase.ClickEvent, button));
        Pump();
        Assert.That(closed, Is.True);
        Assert.That(box.Result, Is.EqualTo(click));
    });

    [TestCase(MessageBoxButton.OK, MessageBoxResult.OK)]
    [TestCase(MessageBoxButton.OKCancel, MessageBoxResult.Cancel)]
    [TestCase(MessageBoxButton.YesNo, MessageBoxResult.No)]
    [TestCase(MessageBoxButton.YesNoCancel, MessageBoxResult.Cancel)]
    public void Escape_and_the_close_button_give_the_safe_answer(MessageBoxButton buttons, MessageBoxResult expected) => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Proceed?", "Test", buttons);
        var source = PresentationSource.FromVisual(box)!;
        box.Buttons[0].RaiseEvent(new KeyEventArgs(Keyboard.PrimaryDevice, source, 0, Key.Escape) { RoutedEvent = Keyboard.PreviewKeyDownEvent });
        Pump();
        Assert.That(box.IsVisible, Is.False);
        Assert.That(box.Result, Is.EqualTo(expected));

        var closedByChrome = OffScreenWindow.ShowMessageBox("Proceed?", "Test", buttons);
        closedByChrome.Close(); // what the title bar's X does
        Assert.That(closedByChrome.Result, Is.EqualTo(expected));
    });

    [Test]
    public void The_first_button_is_the_default_unless_another_is_named() => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Build first?", "Test", MessageBoxButton.YesNoCancel);
        Pump();
        Assert.That(box.DefaultResult, Is.EqualTo(MessageBoxResult.Yes));
        Assert.That(box.Buttons[0].IsDefault, Is.True);
        Assert.That(FocusManager.GetFocusedElement(box), Is.SameAs(box.Buttons[0]));
        Assert.That(box.Buttons[0].Style, Is.EqualTo(box.FindResource("MaPrimaryButton")));
        Assert.That(box.Buttons[1].Style, Is.EqualTo(box.FindResource("MaButton")));
        Assert.That(box.Buttons[2].Style, Is.EqualTo(box.FindResource("MaButton")));
        box.Close();

        var no = OffScreenWindow.ShowMessageBox("Delete?", "Test", MessageBoxButton.YesNo, MessageBoxImage.Warning, MessageBoxResult.No);
        Assert.That(no.Buttons[1].IsDefault, Is.True);
        Assert.That(no.Buttons[0].IsDefault, Is.False);
        Assert.That(no.Buttons[1].Style, Is.EqualTo(no.FindResource("MaPrimaryButton")));
        no.Close();
    });

    [Test]
    public void Is_themed_with_a_dark_title_bar_the_message_and_the_caption() => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Couldn't install.", "MindAttic Orchestrator", MessageBoxButton.OK, MessageBoxImage.Warning);
        Pump();
        Assert.That(MaWindow.GetDarkTitleBar(box), Is.True);
        Assert.That(box.Background, Is.EqualTo(box.FindResource("MaChrome")));
        Assert.That(box.Foreground, Is.EqualTo(box.FindResource("MaText")));
        Assert.That(box.Title, Is.EqualTo("MindAttic Orchestrator"));
        Assert.That(FindAll<TextBlock>(box).Any(t => t.Text == "Couldn't install."), Is.True);
        Assert.That(box.ResizeMode, Is.EqualTo(ResizeMode.NoResize));
        box.Close();
    });

    [TestCase(MessageBoxImage.Information, "Information", "MaFocus")]
    [TestCase(MessageBoxImage.Warning, "Warning", "MaWarn")]
    [TestCase(MessageBoxImage.Error, "Error", "MaBad")]
    [TestCase(MessageBoxImage.Question, "Question", "MaFocus")]
    public void The_icon_shows_and_reads_as_its_severity(MessageBoxImage image, string name, string brush) => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Message", "Test", MessageBoxButton.OK, image);
        Pump();
        var icon = (TextBlock)box.IconElement!;
        Assert.That(icon, Is.TypeOf<TextBlock>());
        Assert.That(AutomationProperties.GetName(icon), Is.EqualTo(name));
        Assert.That(icon.Foreground, Is.EqualTo(box.FindResource(brush)));
        Assert.That(icon.IsVisible, Is.True);
        box.Close();
    });

    [Test]
    public void No_image_means_no_icon() => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Message", "Test");
        Assert.That(box.IconElement, Is.Null);
        box.Close();
    });

    [Test]
    public void Is_named_by_its_caption_with_the_message_as_help_text_and_named_buttons() => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Setup couldn't finish.", "MindAttic Orchestrator", MessageBoxButton.YesNoCancel);
        Pump();
        var peer = UIElementAutomationPeer.CreatePeerForElement(box);
        Assert.That(peer.GetName(), Is.EqualTo("MindAttic Orchestrator"));
        Assert.That(peer.GetHelpText(), Is.EqualTo("Setup couldn't finish."));
        Assert.That(box.Buttons.Select(AutomationProperties.GetName).ToArray(), Is.EqualTo(new[] { "Yes", "No", "Cancel" }));
        box.Close();
    });

    [Test]
    public void Showing_it_never_takes_the_users_keyboard() => Sta(() =>
    {
        var box = OffScreenWindow.ShowMessageBox("Message", "Test", MessageBoxButton.YesNo);
        Pump();
        Assert.That(new System.Windows.Interop.WindowInteropHelper(box).Handle, Is.Not.EqualTo(GetForegroundWindow()));
        Assert.That(box.IsActive, Is.False);
        box.Close();
    });

    [Test]
    public void The_assembly_carries_the_package_version()
    {
        // Was a hard-coded major version that went stale on every release; compare with the csproj instead.
        var dir = new System.IO.DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !System.IO.File.Exists(System.IO.Path.Combine(dir.FullName, "src", "MindAttic.Components.Wpf", "MindAttic.Components.Wpf.csproj")))
        {
            dir = dir.Parent;
        }

        Assert.That(dir, Is.Not.Null);
        var csproj = System.IO.File.ReadAllText(System.IO.Path.Combine(dir!.FullName, "src", "MindAttic.Components.Wpf", "MindAttic.Components.Wpf.csproj"));
        var declared = System.Text.RegularExpressions.Regex.Match(csproj, "<Version>([^<]+)</Version>").Groups[1].Value;
        var built = typeof(MaMessageBox).Assembly.GetName().Version!;
        Assert.That($"{built.Major}.{built.Minor}.{built.Build}", Is.EqualTo(declared));
    }

    // ---- harness ----

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    private static extern nint GetForegroundWindow();

    private static void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.ContextIdle, () => { });

    private static IEnumerable<T> FindAll<T>(DependencyObject root) where T : DependencyObject
    {
        for (var i = 0; i < System.Windows.Media.VisualTreeHelper.GetChildrenCount(root); i++)
        {
            var child = System.Windows.Media.VisualTreeHelper.GetChild(root, i);
            if (child is T t) yield return t;
            foreach (var nested in FindAll<T>(child)) yield return nested;
        }
    }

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
