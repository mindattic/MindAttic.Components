using MindAttic.Components.Tokens;
using NUnit.Framework;

namespace MindAttic.Components.Tokens.Tests;

public class MaColorTests
{
    [TestCase("#FF3B5BDB", 255, 0x3B, 0x5B, 0xDB)]
    [TestCase("#99000000", 0x99, 0, 0, 0)]
    [TestCase("#3b5bdb", 255, 0x3B, 0x5B, 0xDB)]
    [TestCase("3B5BDB", 255, 0x3B, 0x5B, 0xDB)]
    public void Parse_reads_xaml_hex(string hex, int a, int r, int g, int b) =>
        Assert.That(MaColor.Parse(hex), Is.EqualTo(new MaColor((byte)a, (byte)r, (byte)g, (byte)b)));

    [TestCase("")]
    [TestCase("#FFF")]
    [TestCase("#GG3B5BDB")]
    [TestCase("#FF3B5BDB00")]
    public void Parse_refuses_anything_else(string hex) =>
        Assert.That(() => MaColor.Parse(hex), Throws.TypeOf<FormatException>());

    [Test]
    public void Hex_round_trips_and_css_puts_alpha_last()
    {
        Assert.That(MaColor.Parse("#ff3b5bdb").ToHex(), Is.EqualTo("#FF3B5BDB"));
        Assert.That(MaColor.Parse("#FF3B5BDB").ToCssHex(), Is.EqualTo("#3B5BDB"));
        Assert.That(MaColor.Parse("#99000000").ToCssHex(), Is.EqualTo("#00000099"));
    }

    [Test]
    public void Contrast_ratio_matches_wcag()
    {
        var black = MaColor.FromRgb(0, 0, 0);
        var white = MaColor.FromRgb(255, 255, 255);
        Assert.That(MaColor.ContrastRatio(black, white), Is.EqualTo(21.0).Within(0.001));
        Assert.That(MaColor.ContrastRatio(white, black), Is.EqualTo(21.0).Within(0.001));
        Assert.That(MaColor.ContrastRatio(white, white), Is.EqualTo(1.0).Within(0.001));
        // White on the accent blue: 5.7:1, as Themes/Light.xaml notes.
        Assert.That(MaColor.ContrastRatio(white, MaColor.Parse("#FF3B5BDB")), Is.EqualTo(5.7).Within(0.1));
    }
}
