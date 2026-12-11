using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace MindAttic.Components.WebShell;

/// <summary>
/// A WebShellWindow comes back where it was, as Electron Main's windows\windowState.ts and the Tauri kit's window_state.rs
/// do: its normal (unmaximized) bounds and whether it was maximized are saved per window key and monitor layout in
/// <c>&lt;app local data&gt;\window-state.json</c> when it closes, with its zoom factor when the page set one, and put back
/// before it is shown; bounds that no screen shows enough of are refused (the window keeps the saved size, no larger than
/// the primary screen's work area, centred), and bounds larger than or partly off the screen they are on are pulled into
/// its work area. Bounds are the window rectangle in physical pixels, so a window on a monitor of another scale comes back
/// the same size on it. Compiled into the WPF and MAUI kits, which only feed it their window's handle.
/// </summary>
internal sealed class WebShellWindowState
{
    private const string FileName = "window-state.json";

    /// <summary>How much of a saved window a screen must show, across and down, for it to be put back there.</summary>
    private const int MinVisible = 64;

    private static readonly object Gate = new();
    private static readonly JsonSerializerOptions Json = new()
    {
        WriteIndented = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull,
    };

    private readonly string _file;
    private readonly string _key;
    private readonly Saved? _saved;
    private Bounds? _normal;

    /// <summary>The state of the window <paramref name="windowKey"/> names, kept in <paramref name="folder"/>.</summary>
    public WebShellWindowState(string folder, string windowKey)
    {
        _file = Path.Combine(folder, FileName);
        _key = $"{windowKey}@{Layout()}";
        _saved = Read().GetValueOrDefault(_key);
    }

    /// <summary>Whether this window has saved bounds for the current monitor layout, so it is not to be centred.</summary>
    public bool HasSaved => _saved is not null;

    /// <summary>Whether the window was maximized when it closed, or since, as <see cref="Update"/> last saw it.</summary>
    public bool Maximized { get; private set; }

    /// <summary>The zoom factor the window was closed at, when the page had set one.</summary>
    public double? Zoom => _saved?.Zoom is { } zoom && double.IsFinite(zoom) && zoom > 0 ? zoom : null;

    /// <summary>Moves and sizes the not-yet-shown window <paramref name="hwnd"/> to its saved bounds; the kit maximizes it after when <see cref="Maximized"/>.</summary>
    public void Restore(nint hwnd)
    {
        if (_saved is not { } saved || hwnd == 0) return;
        Bounds bounds;
        if (WorkAreas().Where(area => VisibleOn(saved.Bounds, area)).Select(area => (Rect?)area).FirstOrDefault() is { } on)
            bounds = Clamp(saved.Bounds, on);
        else
        {
            var primary = WorkArea(MonitorFromPoint(default, MonitorDefaultToPrimary)) ?? new Rect(0, 0, saved.Bounds.Width, saved.Bounds.Height);
            var width = Math.Min(saved.Bounds.Width, primary.Width);
            var height = Math.Min(saved.Bounds.Height, primary.Height);
            bounds = new Bounds(primary.Left + (primary.Width - width) / 2, primary.Top + (primary.Height - height) / 2, width, height);
        }
        // A move onto a monitor of another scale can resize the window to that scale; the second call sets the bounds there.
        for (var i = 0; i < 2; i++)
            SetWindowPos(hwnd, 0, bounds.X, bounds.Y, bounds.Width, bounds.Height, SwpNoZOrder | SwpNoActivate);
        _normal = bounds;
        Maximized = saved.Maximized;
    }

    /// <summary>Notes the window's normal bounds and whether it is maximized; the kit calls it as the window moves, sizes and changes state.</summary>
    public void Update(nint hwnd)
    {
        if (hwnd == 0 || IsIconic(hwnd)) return;
        Maximized = IsZoomed(hwnd);
        if (!Maximized && GetWindowRect(hwnd, out var rect) && rect.Width > 0 && rect.Height > 0)
            _normal = new Bounds(rect.Left, rect.Top, rect.Width, rect.Height);
    }

    /// <summary>Writes the window's state with <paramref name="zoom"/>; placement is a convenience, so a write that fails is let go.</summary>
    public void Save(double zoom)
    {
        if (_normal is not { } normal) return;
        lock (Gate)
        {
            var states = Read();
            states[_key] = new Saved(normal, Maximized, zoom == 1 || !double.IsFinite(zoom) ? null : zoom);
            var temp = _file + ".tmp";
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
                File.WriteAllText(temp, JsonSerializer.Serialize(states, Json));
                File.Move(temp, _file, overwrite: true);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
            }
        }
    }

    private Dictionary<string, Saved> Read()
    {
        var states = new Dictionary<string, Saved>(StringComparer.Ordinal);
        lock (Gate)
        {
            try
            {
                if (!File.Exists(_file)) return states;
                var raw = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(File.ReadAllText(_file), Json);
                if (raw is null) return states;
                foreach (var (key, value) in raw)
                {
                    try
                    {
                        if (value.Deserialize<Saved>(Json) is { Bounds: { Width: > 0, Height: > 0 } } state) states[key] = state;
                    }
                    catch (JsonException)
                    {
                    }
                }
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
            {
            }
        }
        return states;
    }

    private static bool VisibleOn(Bounds bounds, Rect area)
    {
        var across = (long)Math.Min(bounds.X + bounds.Width, area.Right) - Math.Max(bounds.X, area.Left);
        var down = (long)Math.Min(bounds.Y + bounds.Height, area.Bottom) - Math.Max(bounds.Y, area.Top);
        return across >= MinVisible && down >= MinVisible;
    }

    /// <summary><paramref name="bounds"/> made to fit <paramref name="area"/>: no larger, and moved inside it.</summary>
    private static Bounds Clamp(Bounds bounds, Rect area)
    {
        var width = Math.Min(bounds.Width, area.Width);
        var height = Math.Min(bounds.Height, area.Height);
        var x = Math.Min(Math.Max(bounds.X, area.Left), area.Left + area.Width - width);
        var y = Math.Min(Math.Max(bounds.Y, area.Top), area.Top + area.Height - height);
        return new Bounds(x, y, width, height);
    }

    private static List<nint> Monitors()
    {
        var monitors = new List<nint>();
        EnumDisplayMonitors(0, 0, (monitor, _, _, _) =>
        {
            monitors.Add(monitor);
            return true;
        }, 0);
        return monitors;
    }

    private static IEnumerable<Rect> WorkAreas() => Monitors().Select(WorkArea).OfType<Rect>();

    private static Rect? WorkArea(nint monitor) => Info(monitor)?.Work;

    private static MonitorInfo? Info(nint monitor)
    {
        var info = new MonitorInfo { Size = Marshal.SizeOf<MonitorInfo>() };
        return monitor != 0 && GetMonitorInfo(monitor, ref info) ? info : null;
    }

    /// <summary>The monitors' places and sizes, sorted, so a state saved on one arrangement of screens is not used on another.</summary>
    private static string Layout() => string.Join(';', Monitors()
        .Select(Info).OfType<MonitorInfo>()
        .Select(info => $"{info.Monitor.Left},{info.Monitor.Top},{info.Monitor.Width}x{info.Monitor.Height}")
        .Order(StringComparer.Ordinal));

    private sealed record Bounds(int X, int Y, int Width, int Height);

    private sealed record Saved(Bounds Bounds, bool Maximized, double? Zoom);

    private const int MonitorDefaultToPrimary = 1;
    private const uint SwpNoZOrder = 0x0004;
    private const uint SwpNoActivate = 0x0010;

    [StructLayout(LayoutKind.Sequential)]
    private readonly record struct Rect(int Left, int Top, int Right, int Bottom)
    {
        public int Width => Right - Left;
        public int Height => Bottom - Top;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MonitorInfo
    {
        public int Size;
        public Rect Monitor;
        public Rect Work;
        public uint Flags;
    }

    private delegate bool MonitorEnumProc(nint monitor, nint dc, nint rect, nint data);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool EnumDisplayMonitors(nint dc, nint clip, MonitorEnumProc callback, nint data);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetMonitorInfo(nint monitor, ref MonitorInfo info);

    [DllImport("user32.dll")]
    private static extern nint MonitorFromPoint(long point, int flags);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetWindowRect(nint window, out Rect rect);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsIconic(nint window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool IsZoomed(nint window);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(nint window, nint insertAfter, int x, int y, int width, int height, uint flags);
}
