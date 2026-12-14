using System.Globalization;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace MindAttic.Components.Wpf.Controls;

/// <summary>Which of <see cref="MaSpinner"/>'s two looks it draws (M.COMP-T147).</summary>
public enum MaSpinnerKind
{
    /// <summary>The original dashed ring.</summary>
    Ring,

    /// <summary>A small rotating glyph on its own, with no ring: meant to sit inside a caller-provided colored badge
    /// (e.g. <c>ctl:MaBadge</c>) rather than draw its own background, the way a status badge's own busy mark does.</summary>
    Glyph,

    /// <summary>An infinity sign: a faint track with two bright strokes chasing round it (M.ORCH-T1861, lifted from the
    /// Orchestrator's "working under a /goal" badge, M.ORCH-T1856). Drawn in <see cref="MaSpinner.Stroke"/> at
    /// <see cref="MaSpinner.StrokeThickness"/>; <see cref="MaSpinner.Period"/> is one lap of the chase.</summary>
    Infinity,
}

/// <summary>
/// A busy spinner: a dashed ring, or a small rotating glyph (<see cref="Kind"/>, M.COMP-T147), that keeps turning
/// while the UI thread is blocked (M.COMP-T33, lifted from the Orchestrator's loader spinner, M.ORCH-T200). WPF ticks
/// an animation on the thread that owns it, so a storyboard spinner freezes exactly when it matters: while the
/// window's thread applies a big result or lays out a heavy page behind a loader. This one draws into a
/// <see cref="HostVisual"/> whose content lives on a private dispatcher thread, which the render thread composes
/// however busy the window's thread is. That thread runs only while the spinner is loaded and visible, and shuts down
/// when it's hidden or unloaded.
/// <code>
/// &lt;ctl:MaSpinner Visibility="{Binding IsLoading, Converter={StaticResource BoolToVisibility}}" /&gt;
/// &lt;ctl:MaSpinner Width="24" Height="24" StrokeThickness="3" /&gt;
/// &lt;ctl:MaBadge Background="{DynamicResource MaGood}"&gt;
///     &lt;ctl:MaSpinner Kind="Glyph" Width="12" Height="12" Stroke="{DynamicResource MaOnAccent}" /&gt;
/// &lt;/ctl:MaBadge&gt;
/// </code>
/// <para>
/// The implicit <c>MaSpinner</c> style in Theme.xaml draws the ring in <c>MaAccent</c>; set <see cref="Stroke"/> for
/// another colour (it's the glyph's own colour under <see cref="MaSpinnerKind.Glyph"/>, not a ring colour). It is
/// 44x44 unless <c>Width</c>/<c>Height</c> say otherwise (both kinds fit the smaller side). <see cref="StrokeThickness"/>
/// only affects the ring; a glyph ignores it. The look is fixed when it starts turning; changing <see cref="Kind"/>,
/// <see cref="Stroke"/>, <see cref="StrokeThickness"/>, <see cref="Period"/> or the size while it turns restarts it.
/// It reads to UI Automation as a progress bar named "Loading" (or its <c>AutomationProperties.Name</c>), and is
/// never a tab stop.
/// </para>
/// </summary>
public sealed class MaSpinner : FrameworkElement
{
    /// <summary>The size used when <c>Width</c>/<c>Height</c> aren't set.</summary>
    public const double DefaultSize = 44;

    public static readonly DependencyProperty StrokeProperty = DependencyProperty.Register(
        nameof(Stroke), typeof(Brush), typeof(MaSpinner),
        new FrameworkPropertyMetadata(Brushes.Gray, FrameworkPropertyMetadataOptions.AffectsRender, Restart));

    public static readonly DependencyProperty StrokeThicknessProperty = DependencyProperty.Register(
        nameof(StrokeThickness), typeof(double), typeof(MaSpinner),
        new FrameworkPropertyMetadata(4.0, FrameworkPropertyMetadataOptions.AffectsRender, Restart));

    public static readonly DependencyProperty PeriodProperty = DependencyProperty.Register(
        nameof(Period), typeof(Duration), typeof(MaSpinner),
        new FrameworkPropertyMetadata(new Duration(TimeSpan.FromSeconds(1.2)), Restart));

    public static readonly DependencyProperty KindProperty = DependencyProperty.Register(
        nameof(Kind), typeof(MaSpinnerKind), typeof(MaSpinner),
        new FrameworkPropertyMetadata(MaSpinnerKind.Ring, Restart));

    static MaSpinner()
    {
        WidthProperty.OverrideMetadata(typeof(MaSpinner), new FrameworkPropertyMetadata(double.NaN, Restart));
        HeightProperty.OverrideMetadata(typeof(MaSpinner), new FrameworkPropertyMetadata(double.NaN, Restart));
    }

    /// <summary>The ring's colour; <c>MaAccent</c> under the theme.</summary>
    public Brush Stroke { get => (Brush)GetValue(StrokeProperty); set => SetValue(StrokeProperty, value); }

    /// <summary>The ring's line width; 4 by default.</summary>
    public double StrokeThickness { get => (double)GetValue(StrokeThicknessProperty); set => SetValue(StrokeThicknessProperty, value); }

    /// <summary>One full turn; 1.2 seconds by default.</summary>
    public Duration Period { get => (Duration)GetValue(PeriodProperty); set => SetValue(PeriodProperty, value); }

    /// <summary>The ring (default) or a small rotating glyph with no ring (M.COMP-T147).</summary>
    public MaSpinnerKind Kind { get => (MaSpinnerKind)GetValue(KindProperty); set => SetValue(KindProperty, value); }

    private HostVisual? host;
    private Dispatcher? worker;
    private RotateTransform? turn; // created on, and only touched from, the worker thread

    public MaSpinner()
    {
        IsVisibleChanged += (_, _) => { if (IsVisible) Start(); else Stop(); };
        Unloaded += (_, _) => Stop();
        Loaded += (_, _) => { if (IsVisible) Start(); };
    }

    /// <summary>Whether the ring's own thread is up (the spinner is loaded and visible); for tests and diagnostics.</summary>
    public bool IsSpinning => worker is not null;

    /// <summary>The thread the ring turns on, null while it isn't spinning; for tests and diagnostics.</summary>
    public Thread? SpinnerThread => worker?.Thread;

    /// <summary>The ring's current angle in degrees, read on its own thread; null while it isn't spinning. For tests
    /// and diagnostics.</summary>
    public double? Angle => worker?.Invoke(() => turn?.Angle);

    protected override int VisualChildrenCount => host is null ? 0 : 1;

    protected override Visual GetVisualChild(int index) =>
        index == 0 && host is not null ? host : throw new ArgumentOutOfRangeException(nameof(index));

    protected override Size MeasureOverride(Size availableSize) =>
        new(double.IsNaN(Width) ? DefaultSize : Width, double.IsNaN(Height) ? DefaultSize : Height);

    protected override AutomationPeer OnCreateAutomationPeer() => new MaSpinnerAutomationPeer(this);

    private static void Restart(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        var spinner = (MaSpinner)d;
        if (!spinner.IsSpinning) return;
        spinner.Stop();
        spinner.Start();
    }

    private void Start()
    {
        if (worker is not null || !IsLoaded || !IsVisible) return;
        double size = Math.Min(double.IsNaN(Width) ? DefaultSize : Width, double.IsNaN(Height) ? DefaultSize : Height);
        if (double.IsNaN(size) || size <= 0) size = DefaultSize;
        var thickness = Math.Max(0, StrokeThickness);
        var stroke = (Stroke ?? Brushes.Gray).CloneCurrentValue();
        stroke.Freeze(); // crosses to the worker thread
        var period = Period.HasTimeSpan && Period.TimeSpan > TimeSpan.Zero ? Period : new Duration(TimeSpan.FromSeconds(1.2));
        var kind = Kind;
        var pixelsPerDip = VisualTreeHelper.GetDpi(this).PixelsPerDip; // read here: DependencyObjects are thread-affine

        host = new HostVisual();
        AddVisualChild(host);
        var target = host;
        using var ready = new ManualResetEventSlim();
        Dispatcher? started = null;
        // Everything on the worker is guarded (M.COMP-T305): when composition fails (out of commit charge,
        // UCEERR_RENDERTHREADFAILURE) the VisualTarget, the visuals or a dispatcher operation throw on this thread, and an
        // exception unhandled on any thread ends the process. The spinner stops turning instead, and says so once. ready is
        // set in finally, or a throw before it would leave the window's thread waiting forever.
        var thread = new Thread(() =>
        {
            VisualTarget? source = null;
            try
            {
                var dispatcher = Dispatcher.CurrentDispatcher;
                dispatcher.UnhandledException += (_, e) =>
                {
                    e.Handled = true;
                    Failed(e.Exception);
                    dispatcher.BeginInvokeShutdown(DispatcherPriority.Send);
                };
                source = new VisualTarget(target);
                source.RootVisual = kind switch
                {
                    MaSpinnerKind.Glyph => Glyph(size, stroke, period, pixelsPerDip, out turn),
                    MaSpinnerKind.Infinity => Infinity(size, thickness, stroke, period, out turn),
                    _ => Ring(size, thickness, stroke, period, out turn),
                };
                started = dispatcher;
                ready.Set();
                Dispatcher.Run();
            }
            catch (Exception ex)
            {
                Failed(ex);
            }
            finally
            {
                ready.Set();
                try { source?.Dispose(); }
                catch (Exception ex) { Failed(ex); }
            }
        }) { IsBackground = true, Name = "MaSpinner" };
        thread.SetApartmentState(ApartmentState.STA);
        thread.Start();
        ready.Wait();
        worker = started;
        if (worker is null) // the worker failed before it could turn: show nothing rather than a dead child
        {
            RemoveVisualChild(host);
            host = null;
        }
    }

    private static int failureLogged;

    /// <summary>Notes a failure on a spinner's own thread, once a process (M.COMP-T305): every spinner hits the same
    /// composition failure at once, and one line says it.</summary>
    private static void Failed(Exception ex)
    {
        if (Interlocked.Exchange(ref failureLogged, 1) == 0)
            System.Diagnostics.Trace.TraceWarning($"MaSpinner stopped turning: its render thread failed ({ex.GetType().Name}: {ex.Message}). M.COMP-T305");
    }

    private void Stop()
    {
        worker?.BeginInvokeShutdown(DispatcherPriority.Send);
        worker = null;
        turn = null;
        if (host is not null) RemoveVisualChild(host);
        host = null;
    }

    /// <summary>The ring itself, built and animated on the worker thread: a dashed circle turned about its centre.</summary>
    private static DrawingVisual Ring(double size, double thickness, Brush stroke, Duration period, out RotateTransform turn)
    {
        var pen = new Pen(stroke, thickness) { DashStyle = new DashStyle([6, 4], 0), DashCap = PenLineCap.Round };
        pen.Freeze();
        var visual = new DrawingVisual();
        using (var dc = visual.RenderOpen())
        {
            var r = Math.Max(0, (size - thickness) / 2);
            dc.DrawEllipse(null, pen, new Point(size / 2, size / 2), r, r);
        }
        turn = new RotateTransform(0, size / 2, size / 2);
        visual.Transform = turn;
        turn.BeginAnimation(RotateTransform.AngleProperty, new DoubleAnimation(0, 360, period) { RepeatBehavior = RepeatBehavior.Forever });
        return visual;
    }

    /// <summary>The infinity kind (M.ORCH-T1861): a figure eight (14 x 7 units, scaled to fit <paramref name="size"/>) drawn
    /// as a faint track plus a dashed stroke whose dash offset runs round it, so two bright strokes chase along the
    /// curve. The eight crosses itself at the centre with a smooth tangent, so the strokes run on without a jump. There
    /// is nothing to rotate, so <paramref name="turn"/> is an unused identity transform (<see cref="Angle"/> stays 0).</summary>
    private static DrawingVisual Infinity(double size, double thickness, Brush stroke, Duration period, out RotateTransform turn)
    {
        var geometry = Geometry.Parse("M 7,3.5 C 9,1 13,0.5 13,3.5 C 13,6.5 9,6 7,3.5 C 5,1 1,0.5 1,3.5 C 1,6.5 5,6 7,3.5 Z");
        geometry.Freeze();
        var track = stroke.CloneCurrentValue();
        track.Opacity *= 0.4;
        track.Freeze();
        var trackPen = new Pen(track, thickness);
        trackPen.Freeze();
        var dashes = new DashStyle([5, 5], 10);
        var tracePen = new Pen(stroke, thickness) { DashStyle = dashes, DashCap = PenLineCap.Round, LineJoin = PenLineJoin.Round };
        dashes.BeginAnimation(DashStyle.OffsetProperty, new DoubleAnimation(10, 0, period) { RepeatBehavior = RepeatBehavior.Forever });
        var visual = new DrawingVisual();
        using (var dc = visual.RenderOpen())
        {
            var scale = size / 14;
            dc.PushTransform(new TranslateTransform(0, (size - 7 * scale) / 2));
            dc.PushTransform(new ScaleTransform(scale, scale));
            dc.DrawGeometry(null, trackPen, geometry);
            dc.DrawGeometry(null, tracePen, geometry);
            dc.Pop();
            dc.Pop();
        }
        turn = new RotateTransform(0, size / 2, size / 2);
        return visual;
    }

    /// <summary>The glyph kind (M.COMP-T147): a rotating clockwise-arrow mark, no ring, meant to sit inside a
    /// caller-provided colored badge. <see cref="FormattedText"/>/<see cref="DrawingContext.DrawText"/> are plain
    /// retained-mode drawing, not dispatcher-bound, so this draws on the worker thread exactly as <see cref="Ring"/>
    /// does.</summary>
    private static DrawingVisual Glyph(double size, Brush stroke, Duration period, double pixelsPerDip, out RotateTransform turn)
    {
        var typeface = new Typeface(new FontFamily("Segoe UI Symbol"), FontStyles.Normal, FontWeights.Bold, FontStretches.Normal);
        var text = new FormattedText("↻", CultureInfo.InvariantCulture, FlowDirection.LeftToRight, typeface, size * 0.8, stroke, pixelsPerDip);
        var visual = new DrawingVisual();
        using (var dc = visual.RenderOpen())
            dc.DrawText(text, new Point((size - text.Width) / 2, (size - text.Height) / 2));
        turn = new RotateTransform(0, size / 2, size / 2);
        visual.Transform = turn;
        turn.BeginAnimation(RotateTransform.AngleProperty, new DoubleAnimation(0, 360, period) { RepeatBehavior = RepeatBehavior.Forever });
        return visual;
    }

    /// <summary>Reads as an indeterminate progress bar named "Loading" unless <c>AutomationProperties.Name</c> says
    /// otherwise.</summary>
    private sealed class MaSpinnerAutomationPeer(MaSpinner owner) : FrameworkElementAutomationPeer(owner)
    {
        protected override string GetClassNameCore() => nameof(MaSpinner);

        protected override AutomationControlType GetAutomationControlTypeCore() => AutomationControlType.ProgressBar;

        protected override string GetNameCore()
        {
            var name = base.GetNameCore();
            return string.IsNullOrEmpty(name) ? "Loading" : name;
        }

        protected override bool IsKeyboardFocusableCore() => false;
    }
}
