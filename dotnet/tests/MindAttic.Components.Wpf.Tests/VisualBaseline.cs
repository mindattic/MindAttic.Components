using System.IO;
using System.Reflection;
using System.Windows;
using System.Windows.Controls.Primitives;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T298: renders a control to a bitmap and compares it against a committed baseline PNG under
/// Baselines/&lt;StyleKey&gt;/&lt;state&gt;-&lt;light|dark&gt;.png, plus the reflection trick that forces a
/// read-only visual-state DependencyProperty (IsMouseOver, IsPressed, IsKeyboardFocused) so an off-screen,
/// never-activated window can still be rasterized in that state.</summary>
internal static class VisualBaseline
{
    private const string RecordEnvVar = "MINDATTIC_RECORD_BASELINES";

    /// <summary>Forces a read-only DependencyProperty (one with no public setter, e.g. UIElement.IsMouseOverProperty)
    /// to <paramref name="value"/> by reflecting for its backing DependencyPropertyKey, since SetValue(DependencyProperty, ...)
    /// throws for those and an off-screen, never-activated window can't drive them with real mouse/keyboard input.</summary>
    public static void Force(DependencyObject element, DependencyProperty property, object value)
    {
        var key = FindPropertyKey(property) ?? throw new InvalidOperationException(
            $"no DependencyPropertyKey found for {property.OwnerType.Name}.{property.Name}; this .NET's WPF may have renamed its backing field.");
        element.SetValue(key, value);
    }

    private static DependencyPropertyKey? FindPropertyKey(DependencyProperty property)
    {
        Type[] owners = [property.OwnerType, typeof(UIElement), typeof(ButtonBase)];
        foreach (var owner in owners.Distinct())
        {
            foreach (var field in owner.GetFields(BindingFlags.NonPublic | BindingFlags.Public | BindingFlags.Static))
            {
                if (!field.Name.EndsWith("PropertyKey") || field.FieldType != typeof(DependencyPropertyKey)) continue;
                if (field.GetValue(null) is DependencyPropertyKey candidate && candidate.DependencyProperty == property)
                    return candidate;
            }
        }

        return null;
    }

    /// <summary>Renders <paramref name="element"/> through a VisualBrush into a bitmap of the given size, the same
    /// technique MaButtonTests uses for its own pixel assertions (so the element's offset inside its parent doesn't
    /// shift the picture).</summary>
    public static Color[] Render(FrameworkElement element, int width, int height)
    {
        var visual = new DrawingVisual();
        using (var dc = visual.RenderOpen())
        {
            dc.DrawRectangle(new VisualBrush(element) { Stretch = Stretch.None, AlignmentX = AlignmentX.Left, AlignmentY = AlignmentY.Top },
                null, new Rect(0, 0, width, height));
        }

        var bitmap = new RenderTargetBitmap(width, height, 96, 96, PixelFormats.Pbgra32);
        bitmap.Render(visual);
        var raw = new byte[width * height * 4];
        bitmap.CopyPixels(raw, width * 4, 0);
        var colors = new Color[width * height];
        for (var i = 0; i < colors.Length; i++)
            colors[i] = Color.FromArgb(raw[i * 4 + 3], raw[i * 4 + 2], raw[i * 4 + 1], raw[i * 4]);
        return colors;
    }

    /// <summary>Renders <paramref name="element"/> at its own current layout size and asserts it matches the
    /// committed baseline for &lt;styleKey&gt;/&lt;state&gt;-&lt;light-or-dark&gt;.png, within <paramref name="channelTolerance"/>
    /// per colour channel (0..1) and an overall <paramref name="mismatchTolerance"/> fraction of differing pixels.
    /// With no baseline on disk this fails with instructions rather than silently recording one; set
    /// MINDATTIC_RECORD_BASELINES=1 to (re)record the baseline instead of comparing. A render that doesn't match is
    /// saved under the test project's TestResults/Baselines/, which CI uploads, so it can be looked at.</summary>
    public static void AssertMatchesBaseline(FrameworkElement element, string styleKey, string state, bool light,
        double channelTolerance = 2.0 / 255, double mismatchTolerance = 0.001)
    {
        var width = (int)Math.Ceiling(element.ActualWidth);
        var height = (int)Math.Ceiling(element.ActualHeight);
        Assert.That(width, Is.GreaterThan(0), "element has no layout size yet; Pump() first");
        Assert.That(height, Is.GreaterThan(0), "element has no layout size yet; Pump() first");

        var actual = Render(element, width, height);
        var path = BaselinePath(styleKey, state, light);

        if (Environment.GetEnvironmentVariable(RecordEnvVar) == "1")
        {
            Save(actual, width, height, path);
            return;
        }

        if (!File.Exists(path))
            Assert.Fail($"No baseline at {path}. Run once with {RecordEnvVar}=1 (filtered to this test) to record it.");

        var (expected, expectedWidth, expectedHeight) = Load(path);
        var actualPath = Path.Combine(TestProject(), "TestResults", Path.GetRelativePath(TestProject(), path));
        if (width != expectedWidth || height != expectedHeight) Save(actual, width, height, actualPath);
        Assert.That(width, Is.EqualTo(expectedWidth), $"{path}: rendered width changed");
        Assert.That(height, Is.EqualTo(expectedHeight), $"{path}: rendered height changed");

        var channel = (byte)Math.Round(channelTolerance * 255);
        var mismatched = 0;
        for (var i = 0; i < actual.Length; i++)
        {
            var a = actual[i];
            var e = expected[i];
            if (Math.Abs(a.A - e.A) > channel || Math.Abs(a.R - e.R) > channel ||
                Math.Abs(a.G - e.G) > channel || Math.Abs(a.B - e.B) > channel)
                mismatched++;
        }

        var ratio = (double)mismatched / actual.Length;
        if (ratio > mismatchTolerance) Save(actual, width, height, actualPath);
        Assert.That(ratio, Is.LessThanOrEqualTo(mismatchTolerance),
            $"{path}: {mismatched} of {actual.Length} pixels ({ratio:P2}) differ from the baseline by more than {channel}/255 per channel; this render is {actualPath}");
    }

    private static string BaselinePath(string styleKey, string state, bool light) =>
        Path.Combine(TestProject(), "Baselines", styleKey, $"{state}-{(light ? "light" : "dark")}.png");

    private static string TestProject() => Path.Combine(RepoRoot(), "dotnet", "tests", "MindAttic.Components.Wpf.Tests");

    private static string RepoRoot()
    {
        var root = AppContext.BaseDirectory;
        while (!Path.Exists(Path.Combine(root, ".git")))
            root = Path.GetDirectoryName(root) ?? throw new InvalidOperationException("no repo root above the tests");
        return root;
    }

    private static void Save(Color[] colors, int width, int height, string path)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path)!);
        var raw = new byte[width * height * 4];
        for (var i = 0; i < colors.Length; i++)
        {
            raw[i * 4] = colors[i].B;
            raw[i * 4 + 1] = colors[i].G;
            raw[i * 4 + 2] = colors[i].R;
            raw[i * 4 + 3] = colors[i].A;
        }

        var bitmap = BitmapSource.Create(width, height, 96, 96, PixelFormats.Pbgra32, null, raw, width * 4);
        var encoder = new PngBitmapEncoder();
        encoder.Frames.Add(BitmapFrame.Create(bitmap));
        using var stream = File.Create(path);
        encoder.Save(stream);
    }

    private static (Color[] Colors, int Width, int Height) Load(string path)
    {
        var decoder = new PngBitmapDecoder(new Uri(path), BitmapCreateOptions.None, BitmapCacheOption.OnLoad);
        var frame = decoder.Frames[0];
        BitmapSource converted = frame.Format == PixelFormats.Pbgra32 ? frame : new FormatConvertedBitmap(frame, PixelFormats.Pbgra32, null, 0);
        var width = converted.PixelWidth;
        var height = converted.PixelHeight;
        var raw = new byte[width * height * 4];
        converted.CopyPixels(raw, width * 4, 0);
        var colors = new Color[width * height];
        for (var i = 0; i < colors.Length; i++)
            colors[i] = Color.FromArgb(raw[i * 4 + 3], raw[i * 4 + 2], raw[i * 4 + 1], raw[i * 4]);
        return (colors, width, height);
    }
}
