#if WINDOWS10_0_19041_0_OR_GREATER
using Microsoft.Win32;
using Windows.UI.Notifications;

namespace MindAttic.Components.WebView2.Host.Notifications;

/// <summary>
/// Windows toasts for notify, as the Tauri kit's notifications.rs shows them: a toast under the app's AppUserModelId,
/// which is named for the current user in HKCU\Software\Classes\AppUserModelId with the app's display name (an app
/// run from its folder has no Start menu entry to name it). <paramref name="closed"/> hears, on a background thread,
/// whether each toast was clicked once it is clicked, dismissed or fails. Only the library's Windows 10 build has it.
/// </summary>
internal sealed class Toasts(string appUserModelId, string displayName, Action<string?, bool> closed)
{
    private const int MaxTitleLength = 256;
    private const int MaxBodyLength = 4096;

    /// <summary>The toasts on screen, held until clicked, dismissed or failed so their handlers stay alive.</summary>
    private readonly List<ToastNotification> _shown = [];

    /// <summary>Whether this Windows shows toasts: the page's notifications flag.</summary>
    public static bool Available => OperatingSystem.IsWindowsVersionAtLeast(10, 0, 17763);

    /// <summary>Shows a toast with <paramref name="title"/> and <paramref name="body"/>; answers whether it was shown.</summary>
    public bool Show(string title, string body, string? id)
    {
        if (!Available) return false;
        Register();
        var xml = ToastNotificationManager.GetTemplateContent(ToastTemplateType.ToastText02);
        var texts = xml.GetElementsByTagName("text");
        texts[0].AppendChild(xml.CreateTextNode(Clip(title, MaxTitleLength)));
        texts[1].AppendChild(xml.CreateTextNode(Clip(body, MaxBodyLength)));
        var toast = new ToastNotification(xml);
        toast.Activated += (sender, _) => Close(sender, id, clicked: true);
        toast.Dismissed += (sender, _) => Close(sender, id, clicked: false);
        toast.Failed += (sender, _) => Close(sender, id, clicked: false);
        lock (_shown) _shown.Add(toast);
        try { ToastNotificationManager.CreateToastNotifier(appUserModelId).Show(toast); }
        catch
        {
            lock (_shown) _shown.Remove(toast);
            throw;
        }
        return true;
    }

    private void Close(ToastNotification toast, string? id, bool clicked)
    {
        lock (_shown)
            if (!_shown.Remove(toast)) return;
        closed(id, clicked);
    }

    /// <summary>Names the AppUserModelId where Windows looks up an unpackaged app's toasts.</summary>
    private void Register()
    {
        using var key = Registry.CurrentUser.CreateSubKey($@"Software\Classes\AppUserModelId\{appUserModelId}");
        key.SetValue("DisplayName", displayName, RegistryValueKind.String);
    }

    private static string Clip(string text, int length) => text.Length <= length ? text : text[..length];
}
#endif
