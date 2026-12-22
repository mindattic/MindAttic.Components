using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Automation.Provider;
using System.Windows.Controls;
using System.Windows.Input;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T155: MaSecretBox keeps a secret masked, reveals it only on a click and briefly, keeps it out of the
/// automation tree, and copies it out of clipboard history and clears it after.</summary>
public sealed class MaSecretBoxTests
{
    private const string Canary = "sk-canary-7f3a9d1e";

    private sealed class FakeClipboard : IMaSecretClipboard
    {
        public string? Text;
        public long Stamp { get; private set; } = 1;
        public int Clears;
        public long Put(string secret) { Text = secret; return ++Stamp; }
        public void Clear() { Text = null; Stamp++; Clears++; }
        public void SomethingElseCopied() { Text = "other"; Stamp++; }
    }

    private static (MaSecretBox Box, FakeClipboard Clipboard) Make(StaHost h, string? secret = Canary)
    {
        var clipboard = new FakeClipboard();
        var box = h.Show(new MaSecretBox { Clipboard = clipboard, Width = 300 });
        AutomationProperties.SetName(box, "Claude key");
        box.SetSecret(secret);
        h.Pump();
        return (box, clipboard);
    }

    private static T Part<T>(MaSecretBox box, string name) where T : DependencyObject =>
        (T)LogicalTreeHelper.FindLogicalNode(box, name);

    [Test]
    public void It_is_masked_by_default() => StaHost.Run(h =>
    {
        var (box, _) = Make(h);
        var masked = Part<PasswordBox>(box, MaSecretBox.PartMasked);
        var revealed = Part<TextBox>(box, MaSecretBox.PartRevealed);

        Assert.That(box.IsRevealed, Is.False);
        Assert.That(box.HasValue, Is.True);
        Assert.That(masked.Visibility, Is.EqualTo(Visibility.Visible));
        Assert.That(revealed.Visibility, Is.EqualTo(Visibility.Collapsed));
        Assert.That(revealed.Text, Is.EqualTo(""));
        Assert.That(box.GetSecret(), Is.EqualTo(Canary));
        Assert.That(masked.Style, Is.SameAs(h.Window.FindResource("MaPasswordBox")));
    });

    [Test]
    public void Reveal_takes_a_click_and_a_second_click_masks_it_and_empties_the_plain_buffer() => StaHost.Run(h =>
    {
        var (box, _) = Make(h);
        var reveal = Part<MaButton>(box, MaSecretBox.PartReveal);
        var revealed = Part<TextBox>(box, MaSecretBox.PartRevealed);
        var masked = Part<PasswordBox>(box, MaSecretBox.PartMasked);

        h.Click(reveal);
        Assert.That(box.IsRevealed, Is.True);
        Assert.That(revealed.Text, Is.EqualTo(Canary));
        Assert.That(masked.Password, Is.EqualTo(""));
        Assert.That(AutomationProperties.GetName(reveal), Is.EqualTo("Hide secret"));

        h.Click(reveal);
        Assert.That(box.IsRevealed, Is.False);
        Assert.That(revealed.Text, Is.EqualTo(""));
        Assert.That(box.GetSecret(), Is.EqualTo(Canary));
        Assert.That(AutomationProperties.GetName(reveal), Is.EqualTo("Show secret"));
    });

    [Test]
    public void A_reveal_hides_itself_after_the_timeout() => StaHost.Run(h =>
    {
        var (box, _) = Make(h);
        Assert.That(box.RevealTimeout, Is.EqualTo(TimeSpan.FromSeconds(30)));
        // Long enough that the click's own dispatcher pump can't outlast it on a loaded machine (an 80 ms timeout
        // sometimes hid the reveal before the first assert ran: M.COMP-T180), short enough to keep the test quick.
        box.RevealTimeout = TimeSpan.FromSeconds(1);

        h.Click(Part<MaButton>(box, MaSecretBox.PartReveal));
        Assert.That(box.IsRevealed, Is.True);
        Assert.That(h.PumpUntil(() => !box.IsRevealed, TimeSpan.FromSeconds(10)), Is.True);
        Assert.That(Part<TextBox>(box, MaSecretBox.PartRevealed).Text, Is.EqualTo(""));
        Assert.That(box.GetSecret(), Is.EqualTo(Canary));
    });

    [Test]
    public void A_reveal_hides_when_focus_leaves_the_field() => StaHost.Run(h =>
    {
        var (box, _) = Make(h);
        var other = h.Show(new TextBox());
        var masked = Part<PasswordBox>(box, MaSecretBox.PartMasked);
        Assert.That(masked.Focus(), Is.True);

        box.Reveal();
        h.Pump();
        var revealed = Part<TextBox>(box, MaSecretBox.PartRevealed);
        Assert.That(revealed.IsKeyboardFocused, Is.True);

        Assert.That(other.Focus(), Is.True);
        h.Pump();
        Assert.That(box.IsRevealed, Is.False);
        Assert.That(revealed.Text, Is.EqualTo(""));
    });

    [Test]
    public void A_reveal_hides_when_the_window_deactivates() => StaHost.Run(h =>
    {
        var (box, _) = Make(h);
        box.Reveal();
        Assert.That(box.IsRevealed, Is.True);

        typeof(Window).GetMethod("OnDeactivated", BindingFlags.Instance | BindingFlags.NonPublic)!.Invoke(h.Window, [EventArgs.Empty]);
        h.Pump();
        Assert.That(box.IsRevealed, Is.False);
    });

    [Test]
    public void Nothing_in_the_automation_tree_holds_the_value_masked_or_revealed() => StaHost.Run(h =>
    {
        var (box, _) = Make(h);
        var peer = UIElementAutomationPeer.CreatePeerForElement(box);
        Assert.That(peer.GetName(), Is.EqualTo("Claude key"));
        Assert.That(peer.GetItemStatus(), Is.EqualTo("Set"));
        Assert.That(peer.IsPassword(), Is.True);
        Assert.That(peer.GetAutomationControlType(), Is.EqualTo(AutomationControlType.Edit));

        AssertNoCanary(peer);
        box.Reveal();
        h.Pump();
        peer.ResetChildrenCache();
        AssertNoCanary(peer);
        var revealedPeer = UIElementAutomationPeer.CreatePeerForElement(Part<TextBox>(box, MaSecretBox.PartRevealed));
        Assert.That(revealedPeer.IsPassword(), Is.True);
        Assert.That(revealedPeer.GetPattern(PatternInterface.Value), Is.Null);
        Assert.That(revealedPeer.GetPattern(PatternInterface.Text), Is.Null);

        box.Clear();
        Assert.That(peer.GetItemStatus(), Is.EqualTo("Not set"));
    });

    private static void AssertNoCanary(AutomationPeer peer)
    {
        Assert.That(peer.GetName() ?? "", Does.Not.Contain(Canary));
        Assert.That(peer.GetItemStatus() ?? "", Does.Not.Contain(Canary));
        Assert.That(peer.GetHelpText() ?? "", Does.Not.Contain(Canary));
        Assert.That(peer.GetAcceleratorKey() ?? "", Does.Not.Contain(Canary));
        if (peer.GetPattern(PatternInterface.Value) is IValueProvider value)
        {
            string? text = null;
            try { text = value.Value; } catch (InvalidOperationException) { }
            Assert.That(text ?? "", Does.Not.Contain(Canary));
        }
        if (peer.GetPattern(PatternInterface.Text) is ITextProvider textProvider)
        {
            string? text = null;
            try { text = textProvider.DocumentRange.GetText(-1); } catch (InvalidOperationException) { }
            Assert.That(text ?? "", Does.Not.Contain(Canary));
        }
        foreach (var child in peer.GetChildren() ?? []) AssertNoCanary(child);
    }

    [Test]
    public void No_property_of_the_control_exposes_the_value() => StaHost.Run(h =>
    {
        var (box, _) = Make(h);
        foreach (var revealed in new[] { false, true })
        {
            if (revealed) box.Reveal();
            foreach (var prop in typeof(MaSecretBox).GetProperties(BindingFlags.Instance | BindingFlags.Public).Where(p => p.GetIndexParameters().Length == 0))
                Assert.That(prop.GetValue(box) as string, Is.Not.EqualTo(Canary));
            var locals = box.GetLocalValueEnumerator();
            while (locals.MoveNext()) Assert.That(locals.Current.Value as string, Is.Not.EqualTo(Canary));
        }
        Assert.That(typeof(MaSecretBox).GetFields(BindingFlags.Static | BindingFlags.Public).Any(f => f.GetValue(null) is DependencyProperty dp && dp.PropertyType == typeof(string) && dp.Name is not nameof(MaSecretBox.Placeholder)), Is.False);
    });

    [Test]
    public void SecretChanged_fires_for_user_edits_only_and_carries_no_value() => StaHost.Run(h =>
    {
        var (box, _) = Make(h, null);
        var args = new List<EventArgs>();
        box.SecretChanged += (_, e) => args.Add(e);

        box.SetSecret("loaded");
        Assert.That(args, Is.Empty);

        Part<PasswordBox>(box, MaSecretBox.PartMasked).Password = "typed";
        Assert.That(args, Has.Exactly(1).Items);
        Assert.That(args[0], Is.SameAs(EventArgs.Empty));
        Assert.That(box.GetSecret(), Is.EqualTo("typed"));

        box.Reveal();
        Assert.That(args, Has.Exactly(1).Items);
        Part<TextBox>(box, MaSecretBox.PartRevealed).Text = "typed2";
        Assert.That(args.Count, Is.EqualTo(2));
        box.Hide();
        Assert.That(args.Count, Is.EqualTo(2));
        Assert.That(box.GetSecret(), Is.EqualTo("typed2"));
    });

    [Test]
    public void Copy_puts_it_on_the_clipboard_and_clears_it_after_the_timeout() => StaHost.Run(h =>
    {
        var (box, clipboard) = Make(h);
        Assert.That(box.ClipboardTimeout, Is.EqualTo(TimeSpan.FromSeconds(30)));
        box.ClipboardTimeout = TimeSpan.FromMilliseconds(80);

        h.Click(Part<MaButton>(box, MaSecretBox.PartCopy));
        Assert.That(clipboard.Text, Is.EqualTo(Canary));
        Assert.That(h.PumpUntil(() => clipboard.Text is null), Is.True);
        Assert.That(clipboard.Clears, Is.EqualTo(1));
    });

    [Test]
    public void Copy_is_not_cleared_when_something_else_was_copied_since() => StaHost.Run(h =>
    {
        var (box, clipboard) = Make(h);
        box.ClipboardTimeout = TimeSpan.FromMilliseconds(50);
        Assert.That(box.CopyToClipboard(), Is.True);
        clipboard.SomethingElseCopied();

        h.PumpUntil(() => false, TimeSpan.FromMilliseconds(250));
        Assert.That(clipboard.Text, Is.EqualTo("other"));
        Assert.That(clipboard.Clears, Is.EqualTo(0));
    });

    [Test]
    public void Copy_is_disabled_with_no_value() => StaHost.Run(h =>
    {
        var (box, clipboard) = Make(h, null);
        Assert.That(box.HasValue, Is.False);
        Assert.That(Part<MaButton>(box, MaSecretBox.PartCopy).IsEnabled, Is.False);
        Assert.That(box.CopyToClipboard(), Is.False);
        Assert.That(clipboard.Text, Is.Null);
        Assert.That(Part<TextBlock>(box, MaSecretBox.PartPlaceholder).Visibility, Is.EqualTo(Visibility.Visible));
    });

    [Test]
    public void Ctrl_C_in_the_revealed_text_goes_through_the_safe_copy_and_cut_is_blocked() => StaHost.Run(h =>
    {
        var (box, clipboard) = Make(h);
        box.Reveal();
        var revealed = Part<TextBox>(box, MaSecretBox.PartRevealed);
        revealed.SelectAll();

        ApplicationCommands.Copy.Execute(null, revealed);
        Assert.That(clipboard.Text, Is.EqualTo(Canary));
        Assert.That(ApplicationCommands.Cut.CanExecute(null, revealed), Is.False);
        Assert.That(revealed.IsUndoEnabled, Is.False);
    });

    [Test]
    public void A_copy_carries_the_formats_that_keep_it_out_of_clipboard_history_and_cloud_sync() => StaHost.Run(_ =>
    {
        var data = MaSecretClipboard.CreateDataObject(Canary);
        Assert.That(data.GetData(DataFormats.UnicodeText), Is.EqualTo(Canary));
        Assert.That(data.GetDataPresent(MaSecretClipboard.ExcludeFromMonitorProcessingFormat), Is.True);
        foreach (var format in new[] { MaSecretClipboard.CanIncludeInClipboardHistoryFormat, MaSecretClipboard.CanUploadToCloudClipboardFormat })
        {
            var stream = (MemoryStream)data.GetData(format)!;
            Assert.That(stream, Is.TypeOf<MemoryStream>());
            Assert.That(stream.ToArray(), Is.EqualTo(new byte[] { 0, 0, 0, 0 }));
        }
        Assert.That(MaSecretClipboard.ExcludeFromMonitorProcessingFormat, Is.EqualTo("ExcludeClipboardContentFromMonitorProcessing"));
        Assert.That(MaSecretClipboard.CanIncludeInClipboardHistoryFormat, Is.EqualTo("CanIncludeInClipboardHistory"));
        Assert.That(MaSecretClipboard.CanUploadToCloudClipboardFormat, Is.EqualTo("CanUploadToCloudClipboard"));
    });

    [Test]
    public void Unloading_masks_it() => StaHost.Run(h =>
    {
        var (box, _) = Make(h);
        box.Reveal();
        ((Panel)box.Parent).Children.Remove(box);
        h.Pump();
        Assert.That(box.IsRevealed, Is.False);
    });
}
