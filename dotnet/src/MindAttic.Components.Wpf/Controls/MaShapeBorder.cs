using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;

namespace MindAttic.Components.Wpf.Controls;

/// <summary>The outline a <see cref="MaShapeBorder"/> (and so an <see cref="MaButton"/>) draws.</summary>
public enum MaShape
{
    /// <summary>No frame at all: just the content (links, text buttons).</summary>
    None,

    /// <summary>A plain rectangle filling the bounds.</summary>
    Rectangle,

    /// <summary>A rectangle with <see cref="MaShapeBorder.CornerRadius"/> corners.</summary>
    Rounded,

    /// <summary>A rectangle with fully round ends.</summary>
    Pill,

    /// <summary>Cut top-left and bottom-right corners, <see cref="MaShapeBorder.Chamfer"/> deep.</summary>
    Chamfer,

    /// <summary>A tab: the top edge inset by <see cref="MaShapeBorder.Slant"/> on both sides.</summary>
    Trapezoid,

    /// <summary>Slanted sides: the top edge shifted right by <see cref="MaShapeBorder.Slant"/>.</summary>
    Parallelogram,
}

/// <summary>Which corners a <see cref="MaShape.Chamfer"/> cuts.</summary>
[Flags]
public enum MaCorners
{
    /// <summary>No corner cut (a rectangle).</summary>
    None = 0,
    /// <summary>The top-left corner.</summary>
    TopLeft = 1,
    /// <summary>The top-right corner.</summary>
    TopRight = 2,
    /// <summary>The bottom-right corner.</summary>
    BottomRight = 4,
    /// <summary>The bottom-left corner.</summary>
    BottomLeft = 8,
    /// <summary>Top-left and bottom-right: the classic chamfered panel.</summary>
    Diagonal = TopLeft | BottomRight,
    /// <summary>All four corners.</summary>
    All = TopLeft | TopRight | BottomRight | BottomLeft,
}

/// <summary>Where a <see cref="MaShapeBorder"/> draws its accent.</summary>
public enum MaAccentEdge
{
    /// <summary>No accent.</summary>
    None,
    /// <summary>Along the top edge (for slanted shapes, along the slanted top).</summary>
    Top,
    /// <summary>Along the bottom edge.</summary>
    Bottom,
    /// <summary>Along the left edge (a nav-item bar).</summary>
    Left,
    /// <summary>Along the right edge.</summary>
    Right,

    /// <summary>Short diagonal ticks along a chamfer's cut corners.</summary>
    ChamferTicks,
}

/// <summary>
/// A decorator that draws one configurable outline (<see cref="MaShape"/>) with a fill, a stroke and
/// an optional accent, around a padded child. It is the frame of <see cref="MaButton"/> and can frame
/// panels, cards and badges the same way, so a new look is a property value, not a new control.
/// </summary>
public sealed class MaShapeBorder : Decorator
{
    /// <summary>Identifies the <see cref="Shape"/> property.</summary>
    public static readonly DependencyProperty ShapeProperty = Register(nameof(Shape), typeof(MaShape), MaShape.Rectangle, render: true, outline: true);
    /// <summary>Identifies the <see cref="Fill"/> property.</summary>
    public static readonly DependencyProperty FillProperty = Register(nameof(Fill), typeof(Brush), null, render: true);
    /// <summary>Identifies the <see cref="Stroke"/> property.</summary>
    public static readonly DependencyProperty StrokeProperty = Register(nameof(Stroke), typeof(Brush), null, render: true);
    /// <summary>Identifies the <see cref="StrokeThickness"/> property.</summary>
    public static readonly DependencyProperty StrokeThicknessProperty = Register(nameof(StrokeThickness), typeof(double), 1.0, render: true, outline: true, measure: true);
    /// <summary>Identifies the <see cref="CornerRadius"/> property.</summary>
    public static readonly DependencyProperty CornerRadiusProperty = Register(nameof(CornerRadius), typeof(double), 4.0, render: true, outline: true);
    /// <summary>Identifies the <see cref="Chamfer"/> property.</summary>
    public static readonly DependencyProperty ChamferProperty = Register(nameof(Chamfer), typeof(double), 8.0, render: true, outline: true);
    /// <summary>Identifies the <see cref="Slant"/> property.</summary>
    public static readonly DependencyProperty SlantProperty = Register(nameof(Slant), typeof(double), 12.0, render: true, outline: true);
    /// <summary>Identifies the <see cref="AccentBrush"/> property.</summary>
    public static readonly DependencyProperty AccentBrushProperty = Register(nameof(AccentBrush), typeof(Brush), null, render: true);
    /// <summary>Identifies the <see cref="AccentEdge"/> property.</summary>
    public static readonly DependencyProperty AccentEdgeProperty = Register(nameof(AccentEdge), typeof(MaAccentEdge), MaAccentEdge.None, render: true);
    /// <summary>Identifies the <see cref="AccentThickness"/> property.</summary>
    public static readonly DependencyProperty AccentThicknessProperty = Register(nameof(AccentThickness), typeof(double), 2.0, render: true);
    /// <summary>Identifies the <see cref="Padding"/> property.</summary>
    public static readonly DependencyProperty PaddingProperty = Register(nameof(Padding), typeof(Thickness), default(Thickness), render: false);
    /// <summary>Identifies the <see cref="ChamferCorners"/> property.</summary>
    public static readonly DependencyProperty ChamferCornersProperty = Register(nameof(ChamferCorners), typeof(MaCorners), MaCorners.Diagonal, render: true, outline: true);

    /// <summary>Which corners a <see cref="MaShape.Chamfer"/> cuts (and gets <see cref="MaAccentEdge.ChamferTicks"/> on); top-left and bottom-right by default.</summary>
    public MaCorners ChamferCorners { get => (MaCorners)GetValue(ChamferCornersProperty); set => SetValue(ChamferCornersProperty, value); }

    /// <summary>Identifies the <see cref="ClipToShape"/> property.</summary>
    public static readonly DependencyProperty ClipToShapeProperty = Register(nameof(ClipToShape), typeof(bool), false, render: false);

    /// <summary>
    /// Clips the child to the frame's outline (a chamfer's cut corners, rounded corners, slanted sides), so a child
    /// with its own background, such as a header band, can't paint square corners over the shape. Off by default.
    /// While on, the frame owns the child's <c>Clip</c> (a clip the child sets itself is replaced); it follows changes
    /// to the shape, chamfer, radius, slant and stroke, and is removed when turned off or the child is swapped.
    /// </summary>
    public bool ClipToShape { get => (bool)GetValue(ClipToShapeProperty); set => SetValue(ClipToShapeProperty, value); }

    /// <summary>Identifies the <see cref="BorderLayout"/> property.</summary>
    public static readonly DependencyProperty BorderLayoutProperty = Register(nameof(BorderLayout), typeof(bool), false, render: true, measure: true);

    /// <summary>
    /// Lays out and paints the stroke as a WPF <c>Border</c> does: the stroke takes space around the padding (so a thicker
    /// one grows the frame), and a Rectangle, Rounded or Pill fill stays inside it instead of running under it. Off by
    /// default: the stroke is drawn over the padding's edge and takes no space.
    /// </summary>
    public bool BorderLayout { get => (bool)GetValue(BorderLayoutProperty); set => SetValue(BorderLayoutProperty, value); }

    /// <summary>The frame's outline.</summary>
    public MaShape Shape { get => (MaShape)GetValue(ShapeProperty); set => SetValue(ShapeProperty, value); }

    /// <summary>The shape's fill.</summary>
    public Brush? Fill { get => (Brush?)GetValue(FillProperty); set => SetValue(FillProperty, value); }

    /// <summary>The shape's outline brush.</summary>
    public Brush? Stroke { get => (Brush?)GetValue(StrokeProperty); set => SetValue(StrokeProperty, value); }

    /// <summary>The border's thickness; 0 draws no border.</summary>
    public double StrokeThickness { get => (double)GetValue(StrokeThicknessProperty); set => SetValue(StrokeThicknessProperty, value); }

    /// <summary>Corner radius for <see cref="MaShape.Rounded"/>.</summary>
    public double CornerRadius { get => (double)GetValue(CornerRadiusProperty); set => SetValue(CornerRadiusProperty, value); }

    /// <summary>How deep the <see cref="MaShape.Chamfer"/> corners are cut (capped at a third of the smaller side).</summary>
    public double Chamfer { get => (double)GetValue(ChamferProperty); set => SetValue(ChamferProperty, value); }

    /// <summary>The horizontal inset of a <see cref="MaShape.Trapezoid"/> or <see cref="MaShape.Parallelogram"/> top edge.</summary>
    public double Slant { get => (double)GetValue(SlantProperty); set => SetValue(SlantProperty, value); }

    /// <summary>The accent's brush (a strip, bar or chamfer ticks, per <see cref="AccentEdge"/>).</summary>
    public Brush? AccentBrush { get => (Brush?)GetValue(AccentBrushProperty); set => SetValue(AccentBrushProperty, value); }

    /// <summary>Where the accent is drawn.</summary>
    public MaAccentEdge AccentEdge { get => (MaAccentEdge)GetValue(AccentEdgeProperty); set => SetValue(AccentEdgeProperty, value); }

    /// <summary>The accent's thickness in pixels.</summary>
    public double AccentThickness { get => (double)GetValue(AccentThicknessProperty); set => SetValue(AccentThicknessProperty, value); }

    /// <summary>Space between the frame and the child.</summary>
    public Thickness Padding { get => (Thickness)GetValue(PaddingProperty); set => SetValue(PaddingProperty, value); }

    /// <summary>The space around the child: the padding, plus the stroke with <see cref="BorderLayout"/>.</summary>
    private Thickness Inset()
    {
        var pad = Padding;
        if (!BorderLayout)
        {
            return pad;
        }

        var t = BorderStroke();
        return new Thickness(pad.Left + t, pad.Top + t, pad.Right + t, pad.Bottom + t);
    }

    /// <summary>The stroke's thickness, on whole device pixels under layout rounding (as a <c>Border</c> rounds its own).</summary>
    private double BorderStroke()
    {
        var t = Math.Max(0, StrokeThickness);
        if (!UseLayoutRounding)
        {
            return t;
        }

        var scale = VisualTreeHelper.GetDpi(this).DpiScaleX;
        return Math.Round(t * scale) / scale;
    }

    /// <inheritdoc/>
    protected override Size MeasureOverride(Size constraint)
    {
        var pad = Inset();
        Child?.Measure(new Size(
            Math.Max(0, constraint.Width - pad.Left - pad.Right),
            Math.Max(0, constraint.Height - pad.Top - pad.Bottom)));
        var desired = Child?.DesiredSize ?? default;
        return new Size(desired.Width + pad.Left + pad.Right, desired.Height + pad.Top + pad.Bottom);
    }

    /// <inheritdoc/>
    protected override Size ArrangeOverride(Size arrangeSize)
    {
        var pad = Inset();
        Child?.Arrange(new Rect(
            pad.Left,
            pad.Top,
            Math.Max(0, arrangeSize.Width - pad.Left - pad.Right),
            Math.Max(0, arrangeSize.Height - pad.Top - pad.Bottom)));
        ClipChild(arrangeSize, pad);
        return arrangeSize;
    }

    private Geometry? _childClip;

    /// <summary>A child that's swapped out takes no clip of ours with it.</summary>
    protected override void OnVisualChildrenChanged(DependencyObject visualAdded, DependencyObject visualRemoved)
    {
        if (visualRemoved is UIElement old && _childClip is not null && ReferenceEquals(old.Clip, _childClip))
        {
            old.Clip = null;
            _childClip = null;
        }

        base.OnVisualChildrenChanged(visualAdded, visualRemoved);
    }

    /// <summary>Sets (or clears) the child's clip to the outline, sized to the child's own box inside the padding and border, so it's already in the child's coordinates; leaves a clip it didn't set alone.</summary>
    private void ClipChild(Size size, Thickness pad)
    {
        if (Child is not { } child)
        {
            return;
        }

        var w = Math.Max(0, size.Width - pad.Left - pad.Right);
        var h = Math.Max(0, size.Height - pad.Top - pad.Bottom);
        if (!ClipToShape || Shape == MaShape.None || w <= 0 || h <= 0)
        {
            if (_childClip is not null && ReferenceEquals(child.Clip, _childClip))
            {
                child.Clip = null;
            }

            _childClip = null;
            return;
        }

        Geometry outline = Shape switch
        {
            MaShape.Rectangle => new RectangleGeometry(new Rect(0, 0, w, h)),
            MaShape.Rounded => new RectangleGeometry(new Rect(0, 0, w, h), CornerRadius, CornerRadius),
            MaShape.Pill => new RectangleGeometry(new Rect(0, 0, w, h), h / 2, h / 2),
            _ => Outline(w, h, StrokeThickness),
        };
        var clip = outline.CloneCurrentValue();
        clip.Freeze();
        child.Clip = _childClip = clip;
    }

    /// <inheritdoc/>
    protected override void OnRender(DrawingContext drawingContext)
    {
        ArgumentNullException.ThrowIfNull(drawingContext);
        var w = ActualWidth;
        var h = ActualHeight;
        if (w <= 0 || h <= 0)
        {
            return;
        }

        // The whole frame is clickable, even where it's transparent (a fill-less tab, nav item or chrome button, and a
        // shapeless link, which would otherwise only take clicks on the strokes of its letters).
        drawingContext.DrawRectangle(Brushes.Transparent, null, new Rect(0, 0, w, h));
        if (Shape == MaShape.None)
        {
            return;
        }

        var t = StrokeThickness;
        var pen = Stroke is null || t <= 0 ? null : new Pen(Stroke, t);
        switch (Shape)
        {
            case MaShape.Rectangle or MaShape.Rounded or MaShape.Pill when BorderLayout:
                DrawAsBorder(drawingContext, w, h);
                break;
            case MaShape.Rectangle when pen is null:
                drawingContext.DrawRectangle(Fill, null, new Rect(0, 0, w, h));
                break;
            case MaShape.Rectangle:
                drawingContext.DrawRectangle(Fill, pen, new Rect(t / 2, t / 2, Math.Max(0, w - t), Math.Max(0, h - t)));
                break;
            case MaShape.Rounded:
            case MaShape.Pill:
                var r = Shape == MaShape.Pill ? h / 2 : CornerRadius;
                var inset = pen is null ? 0 : t / 2;
                drawingContext.DrawRoundedRectangle(Fill, pen, new Rect(inset, inset, Math.Max(0, w - 2 * inset), Math.Max(0, h - 2 * inset)), r, r);
                break;
            default:
                drawingContext.DrawGeometry(Fill, pen, Outline(w, h, t));
                break;
        }

        DrawAccent(drawingContext, w, h);
    }

    /// <summary>Paints exactly what a <c>Border</c> with a uniform thickness and radius does: the stroke, then the fill inside it.</summary>
    private void DrawAsBorder(DrawingContext dc, double w, double h)
    {
        var t = BorderStroke();
        var r = Shape switch
        {
            MaShape.Rounded => CornerRadius,
            MaShape.Pill => h / 2,
            _ => 0,
        };
        if (Stroke is not null && t > 0)
        {
            dc.DrawRoundedRectangle(null, new Pen(Stroke, t), new Rect(t / 2, t / 2, Math.Max(0, w - t), Math.Max(0, h - t)), r, r);
        }

        if (Fill is not null && w > 2 * t && h > 2 * t)
        {
            var inner = Math.Max(0, r - t / 2);
            dc.DrawRoundedRectangle(Fill, null, new Rect(t, t, w - 2 * t, h - 2 * t), inner, inner);
        }
    }

    /// <summary>
    /// The polygon shapes. Chamfer insets its vertices by half the stroke (as a framed panel does); the
    /// slanted shapes are scaled into the bounds less the stroke, exactly as a <c>Path</c> with
    /// <c>Stretch="Fill"</c> lays out the same figure.
    /// </summary>
    private StreamGeometry Outline(double w, double h, double t)
    {
        var geometry = new StreamGeometry();
        using (var g = geometry.Open())
        {
            if (Shape == MaShape.Chamfer)
            {
                var c = Math.Min(Chamfer, Math.Min(w, h) / 3);
                var half = t / 2;
                var corners = ChamferCorners;
                double Cut(MaCorners corner) => corners.HasFlag(corner) ? c : 0;
                var (tl, tr, br, bl) = (Cut(MaCorners.TopLeft), Cut(MaCorners.TopRight), Cut(MaCorners.BottomRight), Cut(MaCorners.BottomLeft));
                Point[] figure =
                [
                    new(tl + half, half), new(w - tr - half, half),
                    new(w - half, tr + half), new(w - half, h - br - half),
                    new(w - br - half, h - half), new(bl + half, h - half),
                    new(half, h - bl - half), new(half, tl + half),
                ];
                g.BeginFigure(figure[0], isFilled: true, isClosed: true);
                for (var i = 1; i < figure.Length; i++)
                {
                    // An uncut corner repeats its point: a zero-length segment, drawn the same as a square corner.
                    g.LineTo(figure[i], isStroked: true, isSmoothJoin: false);
                }
            }
            else
            {
                var s = Math.Min(Slant, w / 2);
                Point[] figure = Shape == MaShape.Trapezoid
                    ? [new(s, 0), new(w - s, 0), new(w, h), new(0, h)]
                    : [new(s, 0), new(w, 0), new(w - s, h), new(0, h)];
                var pad = Stroke is null ? 0 : t;
                var sx = (w - pad) / w;
                var sy = (h - pad) / h;
                Point Fit(Point p) => new(pad / 2 + p.X * sx, pad / 2 + p.Y * sy);
                g.BeginFigure(Fit(figure[0]), isFilled: true, isClosed: true);
                for (var i = 1; i < figure.Length; i++)
                {
                    g.LineTo(Fit(figure[i]), isStroked: true, isSmoothJoin: false);
                }
            }
        }

        geometry.Freeze();
        return geometry;
    }

    private void DrawAccent(DrawingContext dc, double w, double h)
    {
        if (AccentBrush is null || AccentEdge == MaAccentEdge.None)
        {
            return;
        }

        var a = AccentThickness;
        switch (AccentEdge)
        {
            case MaAccentEdge.ChamferTicks:
                var c = Math.Min(Chamfer, Math.Min(w, h) / 3);
                if (c > 0)
                {
                    var tick = new Pen(AccentBrush, a) { StartLineCap = PenLineCap.Flat, EndLineCap = PenLineCap.Flat };
                    var cut = ChamferCorners;
                    if (cut.HasFlag(MaCorners.TopLeft))
                    {
                        dc.DrawLine(tick, new Point(1, c + 1), new Point(c + 1, 1));
                    }

                    if (cut.HasFlag(MaCorners.TopRight))
                    {
                        dc.DrawLine(tick, new Point(w - c - 1, 1), new Point(w - 1, c + 1));
                    }

                    if (cut.HasFlag(MaCorners.BottomRight))
                    {
                        dc.DrawLine(tick, new Point(w - c - 1, h - 1), new Point(w - 1, h - c - 1));
                    }

                    if (cut.HasFlag(MaCorners.BottomLeft))
                    {
                        dc.DrawLine(tick, new Point(1, h - c - 1), new Point(c + 1, h - 1));
                    }
                }

                break;
            case MaAccentEdge.Top when Shape is MaShape.Trapezoid or MaShape.Parallelogram:
                // Along the slanted shape's top edge, centred on it like a stroked line at y = 0.
                var s = Math.Min(Slant, w / 2);
                var end = Shape == MaShape.Trapezoid ? w - s : w;
                dc.DrawLine(new Pen(AccentBrush, a), new Point(s, 0), new Point(end, 0));
                break;
            case MaAccentEdge.Top:
                dc.DrawRectangle(AccentBrush, null, new Rect(0, 0, w, Math.Min(a, h)));
                break;
            case MaAccentEdge.Bottom:
                dc.DrawRectangle(AccentBrush, null, new Rect(0, Math.Max(0, h - a), w, Math.Min(a, h)));
                break;
            case MaAccentEdge.Left:
                dc.DrawRectangle(AccentBrush, null, new Rect(0, 0, Math.Min(a, w), h));
                break;
            case MaAccentEdge.Right:
                dc.DrawRectangle(AccentBrush, null, new Rect(Math.Max(0, w - a), 0, Math.Min(a, w), h));
                break;
        }
    }

    /// <summary><paramref name="outline"/>: the property changes the outline, so a ClipToShape clip is rebuilt (re-arranged) too; <paramref name="measure"/>: it can also change the frame's size.</summary>
    private static DependencyProperty Register(string name, Type type, object? fallback, bool render, bool outline = false, bool measure = false) =>
        DependencyProperty.Register(name, type, typeof(MaShapeBorder), new FrameworkPropertyMetadata(
            fallback,
            (render ? FrameworkPropertyMetadataOptions.AffectsRender : FrameworkPropertyMetadataOptions.AffectsMeasure)
            | (measure ? FrameworkPropertyMetadataOptions.AffectsMeasure : FrameworkPropertyMetadataOptions.None)
            | (outline ? FrameworkPropertyMetadataOptions.AffectsArrange : FrameworkPropertyMetadataOptions.None)));
}
