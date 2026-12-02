using System.Globalization;
using System.Runtime.ExceptionServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using MindAttic.Components.Wpf.Controls;
using NUnit.Framework;

namespace MindAttic.Components.Wpf.Tests;

/// <summary>M.COMP-T12: MaLineChart, the Orchestrator's utilization chart as a library control.</summary>
public sealed class MaLineChartTests
{
    private static readonly DateTime Start = new(2026, 10, 16, 14, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime End = Start.AddHours(5);
    private static readonly DateTime Now = Start.AddHours(3);

    private static MaLineChartData Running(Brush over, Brush under, Brush lands) => new(Start, End,
        [new(Start, 0), new(Start.AddHours(1), 30, over), new(Start.AddHours(2), 45, under), new(Now, 70, over)],
        EndLabel: "now 70%",
        Projection: new(End, 110, lands, "110% at reset"),
        ReferenceLines:
        [
            MaChartReferenceLine.Level(Start, End, 99, Brushes.SteelBlue, label: "99% target"),
            MaChartReferenceLine.Curve(Start, End, at => 99 * Math.Sqrt((at - Start) / (End - Start))),
        ]);

    [Test]
    public void A_running_span_draws_axes_reference_lines_coloured_segments_and_a_dotted_projection() => Sta(() =>
    {
        var (over, under, lands) = (Brushes.Red, Brushes.Green, Brushes.Orange);
        var (window, chart) = Show(Running(over, under, lands));
        try
        {
            var lines = Geometry(chart);
            var text = Texts(chart);

            // Percent axis: a gridline and label every 25%; time axis labelled at both ends.
            foreach (var p in MaLineChart.PercentTicks) Assert.That(text, Does.Contain($"{p}%"));
            Assert.That(text, Does.Contain(Start.ToLocalTime().ToString("t")));
            Assert.That(text, Does.Contain(End.ToLocalTime().ToString("t")));
            Assert.That(lines.Any(g => g.Pen?.Brush == window.FindResource("MaChartGrid")), Is.True);

            // Reference lines: the solid target with its label, and the dashed pace curve in MaMuted.
            Assert.That(text, Does.Contain("99% target"));
            Assert.That(lines.Any(g => g.Pen?.Brush == Brushes.SteelBlue && g.Pen.DashStyle == DashStyles.Solid), Is.True);
            Assert.That(lines.Any(g => g.Geometry is StreamGeometry && g.Pen?.Brush == window.FindResource("MaMuted") && g.Pen.DashStyle == DashStyles.Dash), Is.True);

            // The line: each segment in its end point's brush.
            Assert.That(lines.Count(g => g.Pen?.Brush == over && g.Pen.Thickness == 2.5), Is.EqualTo(2));
            Assert.That(lines.Count(g => g.Pen?.Brush == under && g.Pen.Thickness == 2.5), Is.EqualTo(1));

            // The projection: dotted, in its own brush, labelled; the last point's dot and label.
            Assert.That(lines.Count(g => g.Pen?.Brush == lands && g.Pen.DashStyle == DashStyles.Dot), Is.EqualTo(1));
            Assert.That(text, Does.Contain("now 70%"));
            Assert.That(text, Does.Contain("110% at reset"));
            Assert.That(lines.Any(g => g.Geometry is EllipseGeometry && g.Brush == window.FindResource("MaText")), Is.True);
        }
        finally { window.Close(); }
    });

    [Test]
    public void An_ended_span_draws_its_line_and_end_label_with_no_projection() => Sta(() =>
    {
        var data = Running(Brushes.Red, Brushes.Green, Brushes.Orange) with { EndLabel = "ended 70%", Projection = null };
        var (window, chart) = Show(data);
        try
        {
            var lines = Geometry(chart);
            var text = Texts(chart);
            Assert.That(text, Does.Contain("ended 70%"));
            Assert.That(text, Does.Not.Contain("110% at reset"));
            Assert.That(lines.Any(g => g.Pen?.DashStyle == DashStyles.Dot && g.Pen.Thickness == 2), Is.False);
            Assert.That(lines.Count(g => g.Pen?.Thickness == 2.5), Is.EqualTo(3));
            Assert.That(lines.Any(g => g.Geometry is EllipseGeometry), Is.True);
        }
        finally { window.Close(); }
    });

    [Test]
    public void With_no_points_it_draws_an_empty_axis() => Sta(() =>
    {
        var (window, chart) = Show(new MaLineChartData(Start, End, []));
        try
        {
            var lines = Geometry(chart);
            var text = Texts(chart);
            foreach (var p in MaLineChart.PercentTicks) Assert.That(text, Does.Contain($"{p}%"));
            Assert.That(text, Does.Contain(Start.ToLocalTime().ToString("t")));
            Assert.That(lines.Any(g => g.Pen?.Thickness == 2.5), Is.False);
            Assert.That(lines.Any(g => g.Geometry is EllipseGeometry), Is.False);
        }
        finally { window.Close(); }
    });

    [Test]
    public void Null_data_or_an_empty_span_draws_nothing() => Sta(() =>
    {
        var (window, chart) = Show(null);
        try
        {
            Assert.That(Geometry(chart), Is.Empty);
            chart.Data = new MaLineChartData(Start, Start, [new(Start, 10)]);
            Pump();
            Assert.That(Geometry(chart), Is.Empty);
        }
        finally { window.Close(); }
    });

    [Test]
    public void A_segment_without_a_brush_is_drawn_in_McAccent() => Sta(() =>
    {
        var (window, chart) = Show(new MaLineChartData(Start, End, [new(Start, 0), new(Now, 40)], "now 40%"));
        try { Assert.That(Geometry(chart).Count(g => g.Pen?.Brush == window.FindResource("MaAccent") && g.Pen.Thickness == 2.5), Is.EqualTo(1)); }
        finally { window.Close(); }
    });

    [TestCase(0, 115)]
    [TestCase(99, 115)]
    [TestCase(110, 125)]
    [TestCase(400, 170)]
    public void The_percent_axis_leaves_headroom_over_the_highest_point(double highest, double top) =>
        Assert.That(MaLineChart.AxisTop(highest), Is.EqualTo(top));

    // ---- hour ticks (M.ORCH-T464): stepped in UTC, so a clock change never stacks or drops a mark ----

    private static readonly TimeZoneInfo Central = TimeZoneInfo.FindSystemTimeZoneById("Central Standard Time");

    private static string[] Marks(DateTime startUtc, DateTime endUtc, TimeZoneInfo zone) =>
        [.. MaLineChart.HourTicks(startUtc, endUtc, zone).Select(t => TimeZoneInfo.ConvertTimeFromUtc(t, zone).ToString("HH:mm", CultureInfo.InvariantCulture) + "@" + t.ToString("HH:mm", CultureInfo.InvariantCulture))];

    [Test]
    public void Hour_marks_fall_on_every_whole_local_hour_between_the_ends()
    {
        Assert.That(Marks(new DateTime(2026, 10, 16, 14, 20, 0, DateTimeKind.Utc), new DateTime(2026, 10, 16, 19, 20, 0, DateTimeKind.Utc), Central), Is.EqualTo(["10:00@15:00", "11:00@16:00", "12:00@17:00", "13:00@18:00", "14:00@19:00"]));
        Assert.That(Marks(new DateTime(2026, 10, 16, 15, 0, 0, DateTimeKind.Utc), new DateTime(2026, 10, 16, 17, 0, 0, DateTimeKind.Utc), Central), Is.EqualTo(["11:00@16:00"]));
        var india = TimeZoneInfo.FindSystemTimeZoneById("India Standard Time");
        Assert.That(Marks(new DateTime(2026, 10, 16, 4, 0, 0, DateTimeKind.Utc), new DateTime(2026, 10, 16, 6, 0, 0, DateTimeKind.Utc), india), Is.EqualTo(["10:00@04:30", "11:00@05:30"]));
    }

    [Test]
    public void Across_the_spring_forward_no_two_hour_marks_share_a_place() =>
        Assert.That(Marks(new DateTime(2027, 3, 14, 5, 30, 0, DateTimeKind.Utc), new DateTime(2027, 3, 14, 10, 30, 0, DateTimeKind.Utc), Central), Is.EqualTo(["00:00@06:00", "01:00@07:00", "03:00@08:00", "04:00@09:00", "05:00@10:00"]));

    [Test]
    public void Across_the_fall_back_both_one_oclocks_are_marked() =>
        Assert.That(Marks(new DateTime(2026, 11, 1, 4, 30, 0, DateTimeKind.Utc), new DateTime(2026, 11, 1, 9, 30, 0, DateTimeKind.Utc), Central), Is.EqualTo(["00:00@05:00", "01:00@06:00", "01:00@07:00", "02:00@08:00", "03:00@09:00"]));

    // ---- labelled ticks (M.COMP-T161): thinned to what fits, so a long span's labels never overlap ----

    private static void AssertSpaced(IReadOnlyList<DateTime> ticks, DateTime startUtc, DateTime endUtc, double width, double labelWidth)
    {
        var pxPerHour = width / (endUtc - startUtc).TotalHours;
        for (var i = 1; i < ticks.Count; i++)
            Assert.That((ticks[i] - ticks[i - 1]).TotalHours * pxPerHour >= labelWidth + MaLineChart.LabelGap, Is.True, $"{ticks[i - 1]:u} and {ticks[i]:u} are closer than a label");
        Assert.That(ticks.Count <= width / (labelWidth + MaLineChart.LabelGap), Is.True);
    }

    [TestCase(24, 1344)]
    [TestCase(24, 600)]
    [TestCase(96, 1344)]
    [TestCase(96, 400)]
    [TestCase(24 * 21, 1344)]
    public void A_long_span_labels_only_as_many_hours_as_fit(int hours, double width)
    {
        var start = new DateTime(2026, 10, 30, 5, 0, 0, DateTimeKind.Utc);
        var end = start.AddHours(hours);
        var ticks = MaLineChart.LabelTicks(start, end, Central, width, 52);
        Assert.That(ticks, Is.Not.Empty);
        Assert.That(ticks.Count < MaLineChart.HourTicks(start, end, Central).Count(), Is.True);
        AssertSpaced(ticks, start, end, width, 52);
    }

    [Test]
    public void A_day_is_labelled_on_whole_clock_steps_and_a_five_hour_span_still_on_every_hour()
    {
        var day = MaLineChart.LabelTicks(new DateTime(2026, 10, 30, 5, 0, 0, DateTimeKind.Utc), new DateTime(2026, 10, 31, 5, 0, 0, DateTimeKind.Utc), Central, 1344, 52);
        var step = (day[1] - day[0]).TotalHours;
        Assert.That(new double[] { 1, 2, 3, 4, 6, 12 }, Does.Contain(step));
        foreach (var t in day) Assert.That(TimeZoneInfo.ConvertTimeFromUtc(t, Central).Hour % (int)step, Is.EqualTo(0));

        var five = MaLineChart.LabelTicks(Start, End, Central, 1344, 52);
        Assert.That(five.Count, Is.EqualTo(4)); // 10, 11, 12 and 13 o'clock; 14:00 is the end itself
    }

    [Test]
    public void Across_the_spring_forward_no_two_labels_crowd_together()
    {
        var start = new DateTime(2027, 3, 13, 12, 0, 0, DateTimeKind.Utc);
        var end = start.AddHours(48);
        AssertSpaced(MaLineChart.LabelTicks(start, end, Central, 700, 52), start, end, 700, 52);
    }

    [Test]
    public void On_a_span_over_a_day_midnight_reads_as_the_day()
    {
        var midnight = new DateTime(2026, 10, 30, 5, 0, 0, DateTimeKind.Utc); // Fri 00:00 Central
        Assert.That(MaLineChart.TickText(midnight, Central, multiDay: true), Is.EqualTo(TimeZoneInfo.ConvertTimeFromUtc(midnight, Central).ToString("ddd")));
        Assert.That(MaLineChart.TickText(midnight, Central, multiDay: false), Is.EqualTo(TimeZoneInfo.ConvertTimeFromUtc(midnight, Central).ToString("t")));
    }

    // ---- end labels (M.ORCH-T194): the last point's label never runs into the projection's ----

    private static readonly Rect Plot = new(44, 10, 1344, 226);
    private static readonly Size NowSize = new(62, 17), EndSize = new(92, 17);

    [Test]
    public void Far_from_the_end_the_last_points_label_sits_above_right_of_the_dot()
    {
        var (now, end) = MaLineChart.PlaceEndLabels(new Point(800, 120), NowSize, new Point(Plot.Right, 60), EndSize, Plot);
        Assert.That(now.Left, Is.EqualTo(806));
        Assert.That(now.Top + now.Height / 2, Is.EqualTo(102));
        Assert.That(end, Is.Not.Null);
    }

    [TestCase(1370, 80, 70)]
    [TestCase(1380, 60, 60)]
    [TestCase(1340, 75, 65)]
    [TestCase(1387, 12, 12)]
    [TestCase(1300, 120, 118)]
    public void Near_the_end_the_two_labels_do_not_overlap(double nowX, double nowY, double endY)
    {
        var (now, end) = MaLineChart.PlaceEndLabels(new Point(nowX, nowY), NowSize, new Point(Plot.Right, endY), EndSize, Plot);
        if (end is { } r) Assert.That(now.IntersectsWith(r), Is.False, $"now {now} overlaps end {r}");
        Assert.That(now.Left >= Plot.Left, Is.True);
        Assert.That(now.Right <= Plot.Right + 12, Is.True);
    }

    // ---- harness ----

    private static (Window, MaLineChart) Show(MaLineChartData? data)
    {
        var chart = new MaLineChart { Data = data, Height = 260 };
        var window = OffScreenWindow.Show(1400, 300, new Grid { Children = { chart } });
        Pump();
        return (window, chart);
    }

    private static List<GeometryDrawing> Geometry(MaLineChart chart) => [.. Drawings(VisualTreeHelper.GetDrawing(chart)).OfType<GeometryDrawing>()];

    private static List<string> Texts(MaLineChart chart) =>
        [.. Drawings(VisualTreeHelper.GetDrawing(chart)).OfType<GlyphRunDrawing>().Select(g => new string([.. g.GlyphRun.Characters]))];

    private static IEnumerable<Drawing> Drawings(Drawing? drawing)
    {
        if (drawing is DrawingGroup group)
        {
            foreach (var child in group.Children)
                foreach (var d in Drawings(child)) yield return d;
        }
        else if (drawing is not null) yield return drawing;
    }

    private static void Pump() => Dispatcher.CurrentDispatcher.Invoke(DispatcherPriority.SystemIdle, () => { });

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
