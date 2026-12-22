using System.Collections;
using System.Collections.Specialized;
using System.Reflection;
using System.Windows;
using System.Windows.Automation;
using System.Windows.Automation.Peers;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Threading;

namespace MindAttic.Components.Wpf.Controls;

/// <summary>The settings of a <c>MaRowList</c> (or any vertical <see cref="ItemsControl"/>) beyond <see cref="MaList"/>'s: rows the
/// user can put in a new order (M.COMP-T200), <see cref="AllowReorderProperty"/>.</summary>
public static class MaRowList
{
    /// <summary>
    /// Lets the user put a vertical list's rows (<c>MaRowList</c>, <c>MaList</c>) in a new order (M.COMP-T200): drag a
    /// row, or press Alt+Up / Alt+Down with the focus in it. False by default.
    /// <code>
    /// &lt;ItemsControl Style="{StaticResource MaRowList}" ItemsSource="{Binding Queue}"
    ///               ctl:MaRowList.AllowReorder="True" ctl:MaRowList.Reordered="OnQueueReordered" /&gt;
    /// </code>
    /// A drag starts anywhere on the row except on a control inside it (a button, text box, slider and so on); a row
    /// that is itself one button both clicks and drags. A row with nothing focusable in it becomes a tab stop, so the
    /// keyboard can reach it. Not for <c>MaTileList</c>, whose tiles also run across.
    /// </summary>
    public static readonly DependencyProperty AllowReorderProperty = DependencyProperty.RegisterAttached(
        "AllowReorder", typeof(bool), typeof(MaRowList), new FrameworkPropertyMetadata(false, OnAllowReorderChanged));

    /// <summary>Raised on the list (bubbling) after a row is moved by the user or <see cref="MoveItem"/>. See
    /// <see cref="RowReorderedEventArgs.IsApplied"/> for a source the list can't reorder itself.</summary>
    public static readonly RoutedEvent ReorderedEvent = EventManager.RegisterRoutedEvent(
        "Reordered", RoutingStrategy.Bubble, typeof(EventHandler<RowReorderedEventArgs>), typeof(MaRowList));

    private static readonly DependencyProperty ReorderProperty = DependencyProperty.RegisterAttached(
        "Reorder", typeof(MaRowReorder), typeof(MaRowList), new FrameworkPropertyMetadata(null));

    public static bool GetAllowReorder(DependencyObject o) => (bool)o.GetValue(AllowReorderProperty);
    public static void SetAllowReorder(DependencyObject o, bool value) => o.SetValue(AllowReorderProperty, value);

    public static void AddReorderedHandler(DependencyObject o, EventHandler<RowReorderedEventArgs> handler) =>
        (o as UIElement)?.AddHandler(ReorderedEvent, handler);

    public static void RemoveReorderedHandler(DependencyObject o, EventHandler<RowReorderedEventArgs> handler) =>
        (o as UIElement)?.RemoveHandler(ReorderedEvent, handler);

    /// <summary>
    /// Moves the row at <paramref name="oldIndex"/> to <paramref name="newIndex"/> (its index after the move) and raises
    /// <see cref="ReorderedEvent"/>: what a drag does, for a host's own "move up" button. Declared items and a writable
    /// <see cref="IList"/> <c>ItemsSource</c> are reordered in place; any other source, or a sorted, filtered or grouped
    /// view, is left for the host to reorder in its handler. Returns false, raising nothing, when an index is out of
    /// range or the two are the same.
    /// </summary>
    public static bool MoveItem(ItemsControl list, int oldIndex, int newIndex)
    {
        var count = list.Items.Count;
        if (oldIndex < 0 || oldIndex >= count || newIndex < 0 || newIndex >= count || oldIndex == newIndex) return false;
        var item = list.Items[oldIndex];
        var applied = Apply(list, oldIndex, newIndex);
        list.RaiseEvent(new RowReorderedEventArgs(list, item, oldIndex, newIndex, applied));
        return true;
    }

    private static bool Apply(ItemsControl list, int oldIndex, int newIndex)
    {
        var view = list.Items;
        if (view.SortDescriptions.Count > 0 || view.Filter is not null || view.GroupDescriptions.Count > 0) return false;
        if (list.ItemsSource is null)
        {
            Move(view, oldIndex, newIndex);
            return true;
        }

        // The view's own order must be the source's, or the indexes would name other rows.
        if (list.ItemsSource is not IList { IsReadOnly: false, IsFixedSize: false } source
            || !source.Cast<object?>().SequenceEqual(view.Cast<object?>())) return false;
        Move(source, oldIndex, newIndex);
        if (source is not INotifyCollectionChanged) view.Refresh();
        return true;
    }

    private static void Move(IList items, int oldIndex, int newIndex)
    {
        // ObservableCollection<T>.Move is one change that keeps the row's container; IList has no such member.
        if (items is INotifyCollectionChanged and not ItemCollection
            && items.GetType().GetMethod("Move", [typeof(int), typeof(int)]) is { } move)
        {
            move.Invoke(items, BindingFlags.DoNotWrapExceptions, null, [oldIndex, newIndex], null);
            return;
        }
        var item = items[oldIndex];
        items.RemoveAt(oldIndex);
        items.Insert(newIndex, item);
    }

    internal static MaRowReorder? GetReorder(ItemsControl list) => (MaRowReorder?)list.GetValue(ReorderProperty);

    private static void OnAllowReorderChanged(DependencyObject d, DependencyPropertyChangedEventArgs e)
    {
        if (d is not ItemsControl list) return;
        GetReorder(list)?.Detach();
        list.SetValue(ReorderProperty, (bool)e.NewValue ? new MaRowReorder(list) : null);
    }
}

/// <summary>A row moved in a list with <see cref="MaRowList.AllowReorderProperty"/>. See <see cref="MaRowList.ReorderedEvent"/>.</summary>
public sealed class RowReorderedEventArgs : RoutedEventArgs
{
    internal RowReorderedEventArgs(ItemsControl list, object? item, int oldIndex, int newIndex, bool isApplied)
        : base(MaRowList.ReorderedEvent, list)
    {
        Item = item;
        OldIndex = oldIndex;
        NewIndex = newIndex;
        IsApplied = isApplied;
    }

    /// <summary>The item moved.</summary>
    public object? Item { get; }

    public int OldIndex { get; }

    /// <summary>The item's index after the move.</summary>
    public int NewIndex { get; }

    /// <summary>Whether the list already moved the item in its <c>Items</c> or <c>ItemsSource</c>. False when it can't
    /// (a read-only or fixed-size source, a sorted, filtered or grouped view): the host applies the move.</summary>
    public bool IsApplied { get; }
}

/// <summary>The gestures behind <see cref="MaRowList.AllowReorderProperty"/> on one list (M.COMP-T200). The drag draws a
/// ghost of the row under the pointer and a 2px <c>MaPanelDropIndicator</c> line at the slot it would take, as
/// <see cref="MaPanel"/>'s does. Esc or a lost mouse capture cancels it.</summary>
internal sealed class MaRowReorder
{
    private const double ScrollEdge = 24;

    private readonly ItemsControl _list;
    private readonly DispatcherTimer _scrollTimer;
    private bool _armed;
    private object? _item;
    private int _index;
    private Point _start;
    private double _grabOffsetY;
    private AdornerLayer? _layer;
    private RowDragAdorner? _adorner;
    private ScrollViewer? _scroller;
    private UIElement? _root;
    private bool _detached;
    private bool _rowFocusQueued;

    public MaRowReorder(ItemsControl list)
    {
        _list = list;
        _scrollTimer = new DispatcherTimer(DispatcherPriority.Input, list.Dispatcher) { Interval = TimeSpan.FromMilliseconds(40) };
        _scrollTimer.Tick += OnScrollTick;
        list.PreviewMouseLeftButtonDown += OnMouseDown;
        list.PreviewMouseMove += OnMouseMove;
        list.PreviewMouseLeftButtonUp += OnMouseUp;
        list.LostMouseCapture += OnLostMouseCapture;
        list.KeyDown += OnKeyDown;
        list.ItemContainerGenerator.StatusChanged += OnContainersChanged;
        QueueRowFocus();
    }

    /// <summary>True between the pointer passing the drag threshold and the drop or cancel.</summary>
    internal bool IsDragging { get; private set; }

    /// <summary>The index the row would take if dropped now; -1 while no drag is in progress.</summary>
    internal int DropIndex { get; private set; } = -1;

    /// <summary>The text most recently sent to screen readers by a keyboard move.</summary>
    internal string LastAnnouncement { get; private set; } = "";

    internal void Detach()
    {
        _detached = true;
        CancelDrag();
        _list.PreviewMouseLeftButtonDown -= OnMouseDown;
        _list.PreviewMouseMove -= OnMouseMove;
        _list.PreviewMouseLeftButtonUp -= OnMouseUp;
        _list.LostMouseCapture -= OnLostMouseCapture;
        _list.KeyDown -= OnKeyDown;
        _list.ItemContainerGenerator.StatusChanged -= OnContainersChanged;
        for (var i = 0; i < _list.Items.Count; i++)
        {
            if (RowAt(i) is not ContentPresenter row) continue;
            row.ClearValue(UIElement.FocusableProperty);
            row.ClearValue(FrameworkElement.FocusVisualStyleProperty);
        }
    }

    // ---- the gesture, in plain points of the list so a test can drive it ----

    /// <summary>Arms a drag pressed on <paramref name="source"/> at <paramref name="position"/>. False when that is not
    /// on a row, or is on a control inside one.</summary>
    internal bool BeginDrag(DependencyObject? source, Point position)
    {
        CancelDrag();
        if (DraggableRow(source) is not { } row) return false;
        var index = _list.ItemContainerGenerator.IndexFromContainer(row);
        if (index < 0) return false;
        _armed = true;
        _index = index;
        _item = _list.Items[index];
        _start = position;
        _grabOffsetY = position.Y - TopOf(row);
        return true;
    }

    /// <summary>Moves an armed drag: past the system drag threshold it starts the ghost and the insertion line, then
    /// keeps them under the pointer.</summary>
    internal void UpdateDrag(Point position)
    {
        if (!_armed) return;
        if (!FollowItem())
        {
            CancelDrag();
            return;
        }
        if (!IsDragging)
        {
            if (Math.Abs(position.Y - _start.Y) < SystemParameters.MinimumVerticalDragDistance) return;
            StartDragging();
        }
        DropIndex = DropIndexAt(position.Y);
        if (_adorner is null) return;
        _adorner.GhostTop = position.Y - _grabOffsetY;
        _adorner.LineY = InsertionLineY();
        _adorner.InvalidateVisual();
    }

    /// <summary>Drops an armed drag. Returns whether the row moved (<see cref="MaRowList.MoveItem"/>).</summary>
    internal bool EndDrag(Point position)
    {
        if (!_armed) return false;
        var moves = IsDragging && FollowItem();
        var from = _index;
        var to = moves ? DropIndexAt(position.Y) : from;
        CancelDrag();
        return moves && MoveKeepingFocus(from, to);
    }

    /// <summary>Ends a drag with no change.</summary>
    internal void CancelDrag()
    {
        if (!_armed) return;
        _armed = false;
        IsDragging = false;
        DropIndex = -1;
        _item = null;
        _scrollTimer.Stop();
        _scroller = null;
        if (_adorner is not null) _layer?.Remove(_adorner);
        _adorner = null;
        _layer = null;
        if (_root is not null) _root.PreviewKeyDown -= OnRootKeyDown;
        _root = null;
        if (_list.IsMouseCaptured) _list.ReleaseMouseCapture();
    }

    /// <summary>Alt+Up / Alt+Down in a row: moves it one place, keeps the focus in it and announces its new position.</summary>
    internal bool HandleReorderKey(DependencyObject? source, Key key, ModifierKeys modifiers)
    {
        if (modifiers != ModifierKeys.Alt || key is not (Key.Up or Key.Down) || RowOf(source) is not { } row) return false;
        var from = _list.ItemContainerGenerator.IndexFromContainer(row);
        var to = from + (key == Key.Up ? -1 : 1);
        var name = NameOf(row, _list.Items[from]);
        if (!MoveKeepingFocus(from, to)) return false;
        _list.UpdateLayout();
        (RowAt(to) as FrameworkElement)?.BringIntoView();
        Announce($"{name} moved to position {to + 1} of {_list.Items.Count}");
        return true;
    }

    /// <summary>Where a drag drops: after every other row whose midpoint is above <paramref name="pointerY"/>. A row a
    /// virtualizing panel hasn't built has a NaN midpoint and is passed over.</summary>
    internal static int ComputeDropIndex(IReadOnlyList<double> midpoints, int draggedIndex, double pointerY)
    {
        var next = -1;
        for (var i = 0; i < midpoints.Count; i++)
        {
            if (i == draggedIndex || double.IsNaN(midpoints[i])) continue;
            if (midpoints[i] >= pointerY)
            {
                next = i;
                break;
            }
            next = i + 1;
        }
        // next is the gap's index with the dragged row still in place; taking the row out closes the ones after it up.
        return next < 0 ? draggedIndex : next > draggedIndex ? next - 1 : next;
    }

    // ---- input ----

    private void OnMouseDown(object sender, MouseButtonEventArgs e) =>
        BeginDrag(e.OriginalSource as DependencyObject, e.GetPosition(_list));

    private void OnMouseMove(object sender, MouseEventArgs e)
    {
        if (!_armed) return;
        if (e.LeftButton != MouseButtonState.Pressed)
        {
            CancelDrag();
            return;
        }
        var wasDragging = IsDragging;
        UpdateDrag(e.GetPosition(_list));
        if (!IsDragging) return;
        e.Handled = true;
        // Captured only once it is a drag, so a press that doesn't move still clicks a row that is a button.
        if (wasDragging) return;
        if (_list.CaptureMouse()) _scrollTimer.Start();
        else CancelDrag();
    }

    private void OnMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (!_armed) return;
        e.Handled = IsDragging;
        EndDrag(e.GetPosition(_list));
    }

    private void OnLostMouseCapture(object sender, MouseEventArgs e)
    {
        // Bubbles from a row's own button too, when the drag takes the capture from it.
        if (e.OriginalSource == _list && !_list.IsMouseCaptured) CancelDrag();
    }

    private void OnRootKeyDown(object sender, KeyEventArgs e)
    {
        if (!IsDragging || e.Key != Key.Escape) return;
        CancelDrag();
        e.Handled = true;
    }

    private void OnKeyDown(object sender, KeyEventArgs e)
    {
        if (e.Handled || IsDragging) return;
        var key = e.Key == Key.System ? e.SystemKey : e.Key;
        if (HandleReorderKey(e.OriginalSource as DependencyObject, key, Keyboard.Modifiers)) e.Handled = true;
    }

    private void OnScrollTick(object? sender, EventArgs e)
    {
        if (!IsDragging || _scroller is null) return;
        var y = Mouse.GetPosition(_scroller).Y;
        if (y < ScrollEdge && _scroller.VerticalOffset > 0) _scroller.LineUp();
        else if (y > _scroller.ActualHeight - ScrollEdge && _scroller.VerticalOffset < _scroller.ScrollableHeight) _scroller.LineDown();
        else return;
        _scroller.UpdateLayout();
        UpdateDrag(Mouse.GetPosition(_list));
    }

    // ---- moving ----

    private void StartDragging()
    {
        IsDragging = true;
        // Esc goes to whatever has the focus, which need not be in the list.
        _root = PresentationSource.FromVisual(_list)?.RootVisual as UIElement;
        if (_root is not null) _root.PreviewKeyDown += OnRootKeyDown;
        if (RowAt(_index) is not { } row) return;
        for (DependencyObject? node = row; node is not null && _scroller is null; node = ParentOf(node))
            if (node is ScrollViewer { ScrollableHeight: > 0 } scroller) _scroller = scroller;
        _layer = AdornerLayer.GetAdornerLayer(_list);
        if (_layer is null) return;
        _adorner = new RowDragAdorner(_list, row);
        _layer.Add(_adorner);
    }

    /// <summary>Keeps <see cref="_index"/> on the pressed item when the list changes under the drag; false once it is gone.</summary>
    private bool FollowItem()
    {
        if (_index < _list.Items.Count && Equals(_list.Items[_index], _item)) return true;
        _index = _list.Items.IndexOf(_item);
        return _index >= 0;
    }

    private bool MoveKeepingFocus(int from, int to)
    {
        // Moving a row takes it out of the tree for a moment, which drops the focus inside it.
        var focused = Keyboard.FocusedElement;
        var hadFocus = focused is DependencyObject d && RowOf(d) is { } row && _list.ItemContainerGenerator.IndexFromContainer(row) == from;
        var item = from >= 0 && from < _list.Items.Count ? _list.Items[from] : null;
        if (!MaRowList.MoveItem(_list, from, to)) return false;
        if (!hadFocus) return true;
        _list.UpdateLayout();
        if (to >= _list.Items.Count || !Equals(_list.Items[to], item) || RowAt(to) is not FrameworkElement moved) return true;
        if (focused is DependencyObject f && RowOf(f) == moved) focused!.Focus();
        else if (moved.Focusable) moved.Focus();
        else moved.MoveFocus(new TraversalRequest(FocusNavigationDirection.First));
        return true;
    }

    private void Announce(string text)
    {
        LastAnnouncement = text;
        (UIElementAutomationPeer.FromElement(_list) ?? UIElementAutomationPeer.CreatePeerForElement(_list))
            ?.RaiseNotificationEvent(AutomationNotificationKind.ActionCompleted,
                AutomationNotificationProcessing.MostRecent, text, "MaRowList.Reorder");
    }

    private static string NameOf(UIElement row, object? item)
    {
        if (AutomationProperties.GetName(row) is { Length: > 0 } own) return own;
        if (ContentRoot(row) is { } root && AutomationProperties.GetName(root) is { Length: > 0 } inner) return inner;
        return item is string { Length: > 0 } text ? text : "Row";
    }

    // ---- rows ----

    private void OnContainersChanged(object? sender, EventArgs e)
    {
        if (_list.ItemContainerGenerator.Status == GeneratorStatus.ContainersGenerated) QueueRowFocus();
    }

    private void QueueRowFocus()
    {
        if (_rowFocusQueued) return;
        _rowFocusQueued = true;
        _list.Dispatcher.BeginInvoke(DispatcherPriority.Loaded, MakeRowsReachable);
    }

    /// <summary>Makes a row with nothing focusable in it a tab stop, once its template is there to look at.</summary>
    private void MakeRowsReachable()
    {
        _rowFocusQueued = false;
        if (_detached) return;
        for (var i = 0; i < _list.Items.Count; i++)
        {
            if (RowAt(i) is not ContentPresenter row || row.Focusable || HasFocusable(row)) continue;
            row.Focusable = true;
            row.SetResourceReference(FrameworkElement.FocusVisualStyleProperty, "MaFocusRing");
        }
    }

    private static bool HasFocusable(DependencyObject node)
    {
        for (var i = 0; i < VisualTreeHelper.GetChildrenCount(node); i++)
        {
            var child = VisualTreeHelper.GetChild(node, i);
            if (child is UIElement { Focusable: true } || HasFocusable(child)) return true;
        }
        return false;
    }

    private UIElement? RowAt(int index) =>
        index < 0 || index >= _list.Items.Count ? null : _list.ItemContainerGenerator.ContainerFromIndex(index) as UIElement;

    private double TopOf(UIElement row) => row.TranslatePoint(default, _list).Y;

    /// <summary>This list's row that <paramref name="source"/> is in; null outside one or inside a nested reorderable list.</summary>
    private UIElement? RowOf(DependencyObject? source)
    {
        for (var node = source; node is not null && node != _list; node = ParentOf(node))
        {
            if (node is ItemsControl nested && MaRowList.GetAllowReorder(nested)) return null;
            if (node is UIElement row && _list.ItemContainerGenerator.IndexFromContainer(row) >= 0) return row;
        }
        return null;
    }

    /// <summary>The row a press on <paramref name="source"/> drags: none when a control inside the row takes the press.</summary>
    private UIElement? DraggableRow(DependencyObject? source)
    {
        if (RowOf(source) is not { } row) return null;
        var root = ContentRoot(row);
        for (var node = source; node is not null && node != row; node = ParentOf(node))
        {
            if (node is TextBoxBase or PasswordBox or RangeBase or Thumb or Selector or Hyperlink) return null;
            if (node is ButtonBase && node != root) return null;
        }
        return row is TextBoxBase or PasswordBox or RangeBase or Selector ? null : row;
    }

    private static DependencyObject? ContentRoot(UIElement row) =>
        VisualTreeHelper.GetChildrenCount(row) > 0 ? VisualTreeHelper.GetChild(row, 0) : null;

    private static DependencyObject? ParentOf(DependencyObject node) =>
        (node is Visual or System.Windows.Media.Media3D.Visual3D ? VisualTreeHelper.GetParent(node) : null)
        ?? LogicalTreeHelper.GetParent(node);

    private int DropIndexAt(double pointerY)
    {
        var midpoints = new double[_list.Items.Count];
        for (var i = 0; i < midpoints.Length; i++)
            midpoints[i] = RowAt(i) is { IsVisible: true } row ? TopOf(row) + row.RenderSize.Height / 2 : double.NaN;
        return ComputeDropIndex(midpoints, _index, pointerY);
    }

    /// <summary>The insertion line's y: in the gap above the row whose slot it takes when moving up, below it when
    /// moving down; NaN (no line) over its own slot.</summary>
    private double InsertionLineY()
    {
        if (DropIndex == _index || RowAt(DropIndex) is not { } target) return double.NaN;
        var halfGap = MaList.GetSpacing(_list) / 2;
        var top = TopOf(target);
        var y = DropIndex < _index ? top - halfGap : top + target.RenderSize.Height + halfGap;
        return Math.Clamp(y, 1, Math.Max(1, _list.RenderSize.Height - 1)); // on the list, where a scroll area can't clip it
    }

    private sealed class RowDragAdorner : Adorner
    {
        private readonly VisualBrush _ghost;
        private readonly Rect _row;
        private readonly Brush _lineBrush;

        public RowDragAdorner(ItemsControl list, UIElement row) : base(list)
        {
            _ghost = new VisualBrush(row) { Opacity = 0.7 };
            _row = new Rect(row.TranslatePoint(default, list), row.RenderSize);
            _lineBrush = list.TryFindResource("MaPanelDropIndicator") as Brush ?? Brushes.CornflowerBlue;
            IsHitTestVisible = false;
        }

        public double GhostTop { get; set; }

        public double LineY { get; set; } = double.NaN;

        protected override void OnRender(DrawingContext drawingContext)
        {
            drawingContext.DrawRectangle(_ghost, null, new Rect(_row.X, GhostTop, _row.Width, _row.Height));
            if (!double.IsNaN(LineY))
                drawingContext.DrawRectangle(_lineBrush, null, new Rect(0, LineY - 1, AdornedElement.RenderSize.Width, 2));
        }
    }
}
