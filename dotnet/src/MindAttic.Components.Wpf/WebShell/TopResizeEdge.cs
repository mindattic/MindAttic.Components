using System.Runtime.InteropServices;
using System.Windows.Interop;

namespace MindAttic.Components.Wpf.WebShell;

/// <summary>
/// A nearly transparent strip owned by a <see cref="WebShellWindow"/> and laid over the top pixels of its page, which gives
/// the window's top edge its resize back: the WebView2's HWND takes every hit test over the page, so the window cannot
/// answer HTTOP there itself. A press on the strip hands the window's frame the press, as StartDrag hands the caption
/// one, and the native sizing loop runs. As in Electron's frameless window, the top 5 pixels resize and the 16 at each
/// end resize the corner; the strip is hidden while the window is maximized.
/// </summary>
internal sealed class TopResizeEdge : IDisposable
{
    private const int Thickness = 5;
    private const int Corner = 16;

    private readonly nint _owner;
    private readonly HwndSource _strip;

    public TopResizeEdge(nint owner)
    {
        _owner = owner;
        _strip = new HwndSource(new HwndSourceParameters("WebShellTopResizeEdge")
        {
            WindowStyle = WsPopup,
            ExtendedWindowStyle = WsExLayered | WsExToolWindow | WsExNoActivate,
            ParentWindow = owner,
        });
        SetLayeredWindowAttributes(_strip.Handle, 0, 1, LwaAlpha);
        _strip.AddHook(StripProc);
    }

    /// <summary>Lays the strip along the owner's top edge in device pixels for its monitor's DPI, or hides it while maximized or hidden.</summary>
    public void Follow()
    {
        if (!IsWindowVisible(_owner) || IsIconic(_owner) || IsZoomed(_owner) || !GetClientRect(_owner, out var client))
        {
            ShowWindow(_strip.Handle, SwHide);
            return;
        }
        var origin = default(Point);
        ClientToScreen(_owner, ref origin);
        var height = (int)Math.Ceiling(Thickness * GetDpiForWindow(_owner) / 96.0);
        SetWindowPos(_strip.Handle, 0, origin.X, origin.Y, client.Right, height, SwpNoZOrder | SwpNoActivate | SwpShowWindow);
    }

    public void Dispose() => _strip.Dispose();

    private nint StripProc(nint hwnd, int message, nint wParam, nint lParam, ref bool handled)
    {
        switch (message)
        {
            case WmMouseActivate:
                handled = true;
                return MaNoActivate;
            case WmSetCursor:
                handled = true;
                SetCursor(LoadCursor(0, HitUnderCursor() switch
                {
                    HtTopLeft => IdcSizeNwse,
                    HtTopRight => IdcSizeNesw,
                    _ => IdcSizeNs,
                }));
                return 1;
            case WmLButtonDown:
                handled = true;
                if (!GetCursorPos(out var cursor)) return 0;
                ReleaseCapture();
                PostMessage(_owner, WmNcLButtonDown, HitUnderCursor(), (nint)(((cursor.Y & 0xFFFF) << 16) | (cursor.X & 0xFFFF)));
                return 0;
            default:
                return 0;
        }
    }

    private int HitUnderCursor()
    {
        if (!GetCursorPos(out var cursor) || !GetWindowRect(_strip.Handle, out var strip)) return HtTop;
        var corner = (int)Math.Ceiling(Corner * GetDpiForWindow(_owner) / 96.0);
        if (cursor.X < strip.Left + corner) return HtTopLeft;
        if (cursor.X >= strip.Right - corner) return HtTopRight;
        return HtTop;
    }

    private const int WsPopup = unchecked((int)0x80000000);
    private const int WsExLayered = 0x00080000;
    private const int WsExToolWindow = 0x00000080;
    private const int WsExNoActivate = 0x08000000;
    private const uint LwaAlpha = 0x00000002;
    private const int WmSetCursor = 0x0020;
    private const int WmMouseActivate = 0x0021;
    private const int WmLButtonDown = 0x0201;
    private const int WmNcLButtonDown = 0x00A1;
    private const int MaNoActivate = 3;
    private const int HtTop = 12;
    private const int HtTopLeft = 13;
    private const int HtTopRight = 14;
    private const int IdcSizeNwse = 32642;
    private const int IdcSizeNesw = 32643;
    private const int IdcSizeNs = 32645;
    private const int SwHide = 0;
    private const uint SwpNoZOrder = 0x0004;
    private const uint SwpNoActivate = 0x0010;
    private const uint SwpShowWindow = 0x0040;

    [StructLayout(LayoutKind.Sequential)]
    private struct Point
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Rect
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;
    }

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetLayeredWindowAttributes(nint window, uint key, byte alpha, uint flags);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsWindowVisible(nint window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsIconic(nint window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsZoomed(nint window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetClientRect(nint window, out Rect rect);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowRect(nint window, out Rect rect);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ClientToScreen(nint window, ref Point point);

    [DllImport("user32.dll")]
    private static extern uint GetDpiForWindow(nint window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ShowWindow(nint window, int command);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(nint window, nint insertAfter, int x, int y, int width, int height, uint flags);

    [DllImport("user32.dll")]
    private static extern nint SetCursor(nint cursor);

    [DllImport("user32.dll")]
    private static extern nint LoadCursor(nint instance, nint name);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetCursorPos(out Point point);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool PostMessage(nint window, int message, nint wParam, nint lParam);
}
