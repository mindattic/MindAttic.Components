namespace MindAttic.Components.Maui;

/// <summary>Thrown when an accelerator does not parse.</summary>
public sealed class MaInvalidAcceleratorException(string accelerator)
    : ArgumentException($"\"{accelerator}\" is not an accelerator (Electron's grammar, e.g. \"CmdOrCtrl+Shift+P\").");

/// <summary>
/// Electron's accelerator grammar ("CmdOrCtrl+Shift+P"), as accelerator.ts in the Electron Shell: the one string a
/// command's key is written in. The shortcuts module matches keys with that file itself; this reads it for Define's
/// duplicate check and for tooltips.
/// </summary>
public static class MaAccelerator
{
    private static readonly bool IsMac = OperatingSystem.IsMacOS() || OperatingSystem.IsMacCatalyst() || OperatingSystem.IsIOS();

    private static readonly Dictionary<string, string> Modifiers = new(StringComparer.OrdinalIgnoreCase)
    {
        ["cmdorctrl"] = "mod",
        ["commandorcontrol"] = "mod",
        ["ctrl"] = "ctrl",
        ["control"] = "ctrl",
        ["cmd"] = "meta",
        ["command"] = "meta",
        ["super"] = "meta",
        ["meta"] = "meta",
        ["alt"] = "alt",
        ["option"] = "alt",
        ["altgr"] = "alt",
        ["shift"] = "shift",
    };

    /// <summary>One spelling per chord on this platform, so "CmdOrCtrl+Shift+P" and "Shift+Ctrl+p" compare equal on Windows.</summary>
    public static string Canonical(string accelerator)
    {
        var (ctrl, meta, alt, shift, key) = Resolve(accelerator);
        return string.Join('+', new[] { ctrl ? "Ctrl" : null, meta ? "Meta" : null, alt ? "Alt" : null, shift ? "Shift" : null, key.ToLowerInvariant() }.OfType<string>());
    }

    /// <summary>The accelerator as a tooltip shows it: "Ctrl+Shift+P" on Windows, "Cmd+Shift+P" on macOS; unparsed text as it is.</summary>
    public static string Format(string accelerator)
    {
        try
        {
            var (ctrl, meta, alt, shift, key) = Resolve(accelerator);
            var names = new[] { ctrl ? "Ctrl" : null, meta ? (IsMac ? "Cmd" : "Win") : null, alt ? (IsMac ? "Option" : "Alt") : null, shift ? "Shift" : null };
            return string.Join('+', names.OfType<string>().Append(key == "Plus" ? "+" : key));
        }
        catch (MaInvalidAcceleratorException)
        {
            return accelerator;
        }
    }

    private static (bool Ctrl, bool Meta, bool Alt, bool Shift, string Key) Resolve(string accelerator)
    {
        var parts = accelerator.Split('+').Select(part => part.Trim()).ToList();
        var key = parts[^1];
        if (key.Length == 0) throw new MaInvalidAcceleratorException(accelerator);
        var found = new HashSet<string>();
        foreach (var part in parts.Take(parts.Count - 1))
        {
            if (!Modifiers.TryGetValue(part, out var modifier)) throw new MaInvalidAcceleratorException(accelerator);
            found.Add(modifier);
        }
        var mod = found.Contains("mod");
        return (found.Contains("ctrl") || (mod && !IsMac), found.Contains("meta") || (mod && IsMac), found.Contains("alt"), found.Contains("shift"),
            key.Length == 1 ? key.ToUpperInvariant() : key);
    }
}
