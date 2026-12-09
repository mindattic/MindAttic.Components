using System.Runtime.InteropServices;

namespace MindAttic.Components.WebView2.Host;

/// <summary>The clipboard's Unicode text through Win32, so the host needs no UI framework for it.</summary>
internal static class Clipboard
{
    private const uint UnicodeText = 13;
    private const uint Moveable = 0x0002;

    public static string? ReadText()
    {
        Open();
        try
        {
            var handle = GetClipboardData(UnicodeText);
            if (handle == IntPtr.Zero) return null;
            var pointer = GlobalLock(handle);
            if (pointer == IntPtr.Zero) return null;
            try { return Marshal.PtrToStringUni(pointer); }
            finally { GlobalUnlock(handle); }
        }
        finally { CloseClipboard(); }
    }

    public static void WriteText(string text)
    {
        Open();
        try
        {
            if (!EmptyClipboard()) throw new WebShellRefusal("The clipboard could not be cleared.");
            var bytes = (text.Length + 1) * 2;
            var memory = GlobalAlloc(Moveable, (UIntPtr)bytes);
            if (memory == IntPtr.Zero) throw new WebShellRefusal("No memory for the clipboard's text.");
            var pointer = GlobalLock(memory);
            if (pointer == IntPtr.Zero)
            {
                GlobalFree(memory);
                throw new WebShellRefusal("No memory for the clipboard's text.");
            }
            try
            {
                Marshal.Copy(text.ToCharArray(), 0, pointer, text.Length);
                Marshal.WriteInt16(pointer, text.Length * 2, 0);
            }
            finally { GlobalUnlock(memory); }
            if (SetClipboardData(UnicodeText, memory) == IntPtr.Zero)
            {
                GlobalFree(memory);
                throw new WebShellRefusal("The clipboard did not take the text.");
            }
        }
        finally { CloseClipboard(); }
    }

    /// <summary>Opens the clipboard, retrying briefly while another process holds it.</summary>
    private static void Open()
    {
        for (var attempt = 0; attempt < 10; attempt++)
        {
            if (OpenClipboard(IntPtr.Zero)) return;
            Thread.Sleep(10);
        }
        throw new WebShellRefusal("The clipboard is held by another program.");
    }

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool OpenClipboard(IntPtr owner);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseClipboard();

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EmptyClipboard();

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr GetClipboardData(uint format);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern IntPtr SetClipboardData(uint format, IntPtr memory);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GlobalAlloc(uint flags, UIntPtr bytes);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GlobalFree(IntPtr memory);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr GlobalLock(IntPtr memory);

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalUnlock(IntPtr memory);
}
