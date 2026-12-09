using System.Text;
using System.Text.RegularExpressions;

namespace MindAttic.Components.WebView2.Host;

/// <summary>
/// A validated <c>&lt;scheme&gt;://</c> link, the Electron kit's DeepLink: <c>myapp://projects/42?tab=log</c> is
/// <c>{ path: "/projects/42", query: { tab: "log" } }</c>.
/// </summary>
/// <param name="Url">The link as received.</param>
/// <param name="Path">The normalised route: leading /, decoded segments, no . or .., no empty or trailing segments.</param>
/// <param name="Query">The query's values, the first of each name.</param>
public sealed record DeepLink(string Url, string Path, IReadOnlyDictionary<string, string> Query);

/// <summary>Reads deep links as the Electron kit's deepLinks.ts does, so a link routes the same in every shell.</summary>
public static partial class DeepLinks
{
    private const int MaxLinkLength = 2048;

    private static readonly HashSet<string> Reserved = new(StringComparer.Ordinal)
    {
        "app", "http", "https", "file", "ftp", "ws", "wss", "data", "blob", "javascript", "about", "devtools", "chrome", "mailto",
    };

    private static readonly UTF8Encoding StrictUtf8 = new(encoderShouldEmitUTF8Identifier: false, throwOnInvalidBytes: true);

    [GeneratedRegex(@"\A[a-z][a-z0-9+.-]*\z", RegexOptions.CultureInvariant)]
    private static partial Regex SchemePattern();

    [GeneratedRegex(@"%(?![0-9A-Fa-f]{2})", RegexOptions.CultureInvariant)]
    private static partial Regex BadEscape();

    /// <summary>Throws unless <paramref name="scheme"/> can be an app's deep-link scheme: lower case, not a web or built-in one.</summary>
    public static void AssertScheme(string scheme)
    {
        if (!SchemePattern().IsMatch(scheme) || Reserved.Contains(scheme))
            throw new ArgumentException($"Deep-link scheme \"{scheme}\" must be a lower-case scheme of the app's own, not a web or built-in one.", nameof(scheme));
    }

    /// <summary>
    /// Parses <paramref name="raw"/> as a <c>&lt;scheme&gt;://</c> link. Any other scheme, an over-long link, or a path with
    /// control characters or bad escapes answers null. <c>x://a/./b/../c//</c> and <c>x:///a/c</c> both route to /a/c.
    /// </summary>
    public static DeepLink? Parse(string scheme, string? raw)
    {
        if (raw is null || raw.Length > MaxLinkLength) return null;
        var prefix = scheme + ":";
        if (!raw.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)) return null;
        var rest = raw[prefix.Length..];
        var hash = rest.IndexOf('#');
        if (hash >= 0) rest = rest[..hash];
        var queryText = "";
        var question = rest.IndexOf('?');
        if (question >= 0)
        {
            queryText = rest[(question + 1)..];
            rest = rest[..question];
        }
        if (rest.StartsWith("//", StringComparison.Ordinal))
        {
            // The authority is the URL's host: drop any user info and port, as URL.host does for the first.
            rest = rest[2..];
            var slash = rest.IndexOf('/');
            var authority = slash >= 0 ? rest[..slash] : rest;
            var at = authority.LastIndexOf('@');
            if (at >= 0) authority = authority[(at + 1)..];
            rest = authority + (slash >= 0 ? rest[slash..] : "");
        }

        var segments = new List<string>();
        foreach (var part in rest.Split('/'))
        {
            var segment = DecodeStrict(part);
            if (segment is null || segment.Any(c => c < 0x20 || c == 0x7f || c == '/' || c == '\\')) return null;
            if (segment is "" or ".") continue;
            if (segment == "..")
            {
                if (segments.Count > 0) segments.RemoveAt(segments.Count - 1);
            }
            else segments.Add(segment);
        }

        var query = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var pair in queryText.Split('&', StringSplitOptions.RemoveEmptyEntries))
        {
            var equals = pair.IndexOf('=');
            var key = DecodeForm(equals >= 0 ? pair[..equals] : pair);
            var value = equals >= 0 ? DecodeForm(pair[(equals + 1)..]) : "";
            query.TryAdd(key, value);
        }
        return new DeepLink(raw, "/" + string.Join('/', segments), query);
    }

    /// <summary>The first <c>&lt;scheme&gt;://</c> link among <paramref name="args"/> (Windows passes the link as an argument).</summary>
    public static DeepLink? Find(string scheme, IEnumerable<string> args)
    {
        foreach (var arg in args)
            if (Parse(scheme, arg) is { } link) return link;
        return null;
    }

    /// <summary>The segment as JavaScript's decodeURIComponent reads it: null for a % without two hex digits or bytes that aren't UTF-8.</summary>
    private static string? DecodeStrict(string segment)
    {
        if (!segment.Contains('%')) return segment;
        if (BadEscape().IsMatch(segment)) return null;
        var bytes = new List<byte>(segment.Length);
        for (var i = 0; i < segment.Length; i++)
        {
            if (segment[i] == '%')
            {
                bytes.Add(Convert.ToByte(segment.Substring(i + 1, 2), 16));
                i += 2;
            }
            else bytes.AddRange(Encoding.UTF8.GetBytes(segment[i].ToString()));
        }
        try { return StrictUtf8.GetString(bytes.ToArray()); }
        catch (ArgumentException) { return null; }
    }

    /// <summary>A query name or value as URLSearchParams reads it: + is a space, escapes decoded leniently.</summary>
    private static string DecodeForm(string text) => Uri.UnescapeDataString(text.Replace('+', ' '));
}
