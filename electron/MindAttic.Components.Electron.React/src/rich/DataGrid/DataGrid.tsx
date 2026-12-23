import { memo, useEffect, useId, useMemo, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Textbox } from "../../controls/Textbox/Textbox.js";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { pastDragThreshold } from "../../primitives/dragDrop.js";
import { useSelection, type SelectionMode } from "../../primitives/selection.js";
import { useVirtualRows } from "../../primitives/useVirtualRows.js";
import { useControllableState } from "../../useControllableState.js";
import { CellEditor } from "./cellEditors.js";
import { useColumnReorder } from "./columnReorder.js";
import { RESIZE_STEP, startColumnResize } from "./columnResize.js";
import { cellValue, columnAlign, columnType, DEFAULT_MIN_COLUMN_WIDTH, formatCell, isEditable, type DataGridColumn } from "./columns.js";
import { cellsInRange, rowsToText, spanToText } from "./copyText.js";
import { nextSort, sortFilterRows, type DataGridFilters, type DataGridSort } from "./sortFilter.js";
import { useGridLayout } from "./useGridLayout.js";

/** One committed inline edit. */
export interface DataGridCommit<R> {
  readonly row: R;
  readonly rowKey: string;
  readonly column: string;
  readonly value: unknown;
  readonly previous: unknown;
}

export interface DataGridProps<R> extends Omit<ComponentPropsWithRef<"div">, "children" | "onSelect"> {
  /** Every row; the grid shows the ones that pass the filters, in the sort order, without changing this array. */
  readonly rows: readonly R[];
  readonly columns: readonly DataGridColumn<R>[];
  /** Each row's stable key (selection follows it through sorting). */
  readonly rowKey: (row: R, index: number) => string;
  /** Each row's height in px. Default 28. */
  readonly rowHeight?: number;
  readonly sort?: DataGridSort | null;
  readonly defaultSort?: DataGridSort | null;
  readonly onSortChange?: (sort: DataGridSort | null) => void;
  readonly filters?: DataGridFilters;
  readonly defaultFilters?: DataGridFilters;
  readonly onFiltersChange?: (filters: DataGridFilters) => void;
  /** Show a filter box under each filterable column's header. Default true. */
  readonly showFilters?: boolean;
  /** Default "multiple". */
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: ReadonlySet<string>;
  readonly defaultSelectedKeys?: ReadonlySet<string>;
  readonly onSelectionChange?: (keys: ReadonlySet<string>) => void;
  /** Enter on a cell that does not edit, or a double click on a row. */
  readonly onActivate?: (row: R) => void;
  /** An edited cell's new value (only when it changed). The grid does not change `rows`: the app applies it. */
  readonly onCommit?: (change: DataGridCommit<R>) => void;
  /** Saves the column order and widths under this key (usePersistedState); without it they last the session. */
  readonly persistKey?: string;
  /** Shown when no row passes the filters. */
  readonly emptyText?: ReactNode;
  /** The grid's accessible name. Default "Data". */
  readonly label?: string;
}

/** Segoe Fluent Icons ChevronUpSmall and ChevronDownSmall. */
const SORT_ICONS = { asc: "", desc: "" } as const;

/** A press on a cell that moves this far in px is a drag over its text, not a click on its row. */
const TEXT_DRAG_THRESHOLD = 4;

interface RowViewProps<R> {
  readonly row: R;
  readonly index: number;
  readonly start: number;
  readonly height: number;
  readonly columns: readonly DataGridColumn<R>[];
  readonly template: string;
  readonly width: number;
  readonly selected: boolean | undefined;
  readonly activeColumn: number;
  readonly cellId: (row: number, column: number) => string;
  /** The open editor and its column, on the row being edited. */
  readonly editor?: { readonly column: number; readonly node: ReactNode };
}

function CellContent<R>({ column, row }: { column: DataGridColumn<R>; row: R }) {
  const value = cellValue(column, row);
  if (column.render) return <>{column.render(row, value)}</>;
  if (columnType(column) === "boolean" && !column.format) {
    return (
      <span className="ma-datagrid__check ma-icon" role="img" aria-label={value ? "Yes" : "No"}>
        {value ? "" : ""}
      </span>
    );
  }
  return <>{formatCell(column, value)}</>;
}

const RowView = memo(function RowView<R>({ row, index, start, height, columns, template, width, selected, activeColumn, cellId, editor }: RowViewProps<R>) {
  return (
    <div
      role="row"
      aria-rowindex={index + 2}
      aria-selected={selected}
      data-index={index}
      className={cx("ma-datagrid__row", selected && "ma-datagrid__row--selected")}
      style={{ transform: `translateY(${start}px)`, height, lineHeight: `${height - 1}px`, width, gridTemplateColumns: template }}
    >
      {columns.map((column, c) => (
        <div
          key={column.key}
          id={cellId(index, c)}
          role="gridcell"
          aria-colindex={c + 1}
          data-column={c}
          aria-readonly={column.editable === undefined ? undefined : !isEditable(column, row)}
          className={cx(
            "ma-datagrid__cell",
            `ma-datagrid__cell--${columnAlign(column)}`,
            c === activeColumn && "ma-datagrid__cell--active",
            editor?.column === c && "ma-datagrid__cell--editing",
          )}
        >
          {editor?.column === c ? editor.node : <CellContent column={column} row={row} />}
        </div>
      ))}
    </div>
  );
}) as <R>(props: RowViewProps<R>) => ReactNode;

/**
 * A table over many rows (only those in view render, so 100k rows scroll smoothly) with typed columns: a header click
 * sorts (ascending, descending, off), a box under each header filters (substring, or "<", ">=" and the like on
 * numbers and dates). It is an ARIA grid with one active cell: arrows move it, Home/End go to the row's first or
 * last cell (Ctrl for the first or last row), PageUp/PageDown move a page; moving selects the row (Shift extends,
 * Ctrl moves without selecting), Space toggles it, Ctrl+A selects all and Enter activates. Dragging over
 * cells selects their text without changing the selected rows; Ctrl+C copies that text, or with none the selected rows
 * as tab-separated lines (as each column's `format` shows them, not its `render`). Give it a height.
 */
export function DataGrid<R>({
  rows,
  columns: givenColumns,
  rowKey,
  rowHeight = 28,
  sort: sortProp,
  defaultSort = null,
  onSortChange,
  filters: filtersProp,
  defaultFilters = {},
  onFiltersChange,
  showFilters = true,
  selectionMode = "multiple",
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  onActivate,
  onCommit,
  persistKey,
  emptyText = "No rows",
  label = "Data",
  className,
  ref,
  ...rest
}: DataGridProps<R>) {
  const id = useId();
  const grid = useRef<HTMLDivElement | null>(null);
  const scroller = useRef<HTMLDivElement | null>(null);
  const header = useRef<HTMLDivElement | null>(null);
  const headerRow = useRef<HTMLDivElement | null>(null);
  const [sort, setSort] = useControllableState<DataGridSort | null>(sortProp, defaultSort, onSortChange);
  const [filters, setFilters] = useControllableState<DataGridFilters>(filtersProp, defaultFilters, onFiltersChange);
  const layout = useGridLayout(givenColumns, persistKey);
  const { columns, widths } = layout;
  const reorder = useColumnReorder(headerRow, layout.move);
  const [editing, setEditing] = useState<{ key: string; column: string } | undefined>(undefined);

  const template = widths.map((w) => `${w}px`).join(" ");
  const totalWidth = widths.reduce((a, b) => a + b, 0);

  const order = useMemo(() => sortFilterRows(rows, columns, sort ?? undefined, filters), [rows, columns, sort, filters]);
  const keys = useMemo(() => order.map((i) => rowKey(rows[i]!, i)), [order, rows, rowKey]);
  const keyIndex = useMemo(() => new Map(keys.map((key, i) => [key, i])), [keys]);
  const selection = useSelection({ keys, mode: selectionMode, selectedKeys, defaultSelectedKeys, onSelectionChange });
  const [active, setActive] = useState<{ key: string; column: number } | undefined>(undefined);
  const virtual = useVirtualRows({ count: order.length, scrollRef: scroller, rowHeight });
  const activeRow = active === undefined ? -1 : (keyIndex.get(active.key) ?? -1);
  const activeColumn = active === undefined ? -1 : Math.min(active.column, columns.length - 1);
  const cellId = useMemo(() => (row: number, column: number) => `${id}-r${row}-c${column}`, [id]);

  const press = useRef({ x: 0, y: 0 });

  const clearTextSelection = () => {
    const text = grid.current?.ownerDocument.getSelection();
    if (text && !text.isCollapsed && grid.current?.contains(text.anchorNode)) text.removeAllRanges();
  };

  const onCopy = (event: ClipboardEvent) => {
    const root = grid.current;
    // A filter box, an editor or a control inside a cell copies its own text.
    if (!root || event.defaultPrevented || !event.clipboardData || root.ownerDocument.activeElement !== root) return;
    const shown = order.map((i) => rows[i]!);
    const text = root.ownerDocument.getSelection();
    const cells = text && !text.isCollapsed && text.rangeCount > 0 ? cellsInRange(root, text.getRangeAt(0)) : [];
    if (cells.length === 1) return;
    let copied: string;
    if (cells.length > 1) copied = spanToText(shown, columns, cells[0]!, cells[cells.length - 1]!);
    else {
      let picked = shown.filter((_, i) => selection.isSelected(keys[i]!));
      if (picked.length === 0 && activeRow >= 0) picked = [shown[activeRow]!];
      if (picked.length === 0) return;
      copied = rowsToText(picked, columns);
    }
    event.preventDefault();
    event.clipboardData.setData("text/plain", copied);
  };
  const latestCopy = useRef(onCopy);
  latestCopy.current = onCopy;
  // On the document: with no text selected Chromium sends "copy" to the body, not to the focused grid. The event also
  // needs no clipboard permission, which the kit's apps deny by default.
  useEffect(() => {
    const doc = grid.current?.ownerDocument;
    const listener = (event: ClipboardEvent) => latestCopy.current(event);
    doc?.addEventListener("copy", listener);
    return () => doc?.removeEventListener("copy", listener);
  }, []);

  const moveTo = (row: number, column: number, event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    const key = keys[row];
    if (key === undefined) return;
    const rowChanged = key !== active?.key;
    clearTextSelection();
    setActive({ key, column });
    virtual.scrollToIndex(row);
    const cell = scroller.current?.querySelector<HTMLElement>(`[data-index="${row}"] [data-column="${column}"]`);
    cell?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (!rowChanged) return;
    const toggle = event.ctrlKey || event.metaKey;
    if (event.shiftKey && selectionMode === "multiple") selection.select(key, { range: true, toggle });
    else if (!toggle) selection.select(key);
  };

  const startEdit = (row: number, column: number): boolean => {
    const col = columns[column];
    const key = keys[row];
    if (!col || key === undefined || !isEditable(col, rows[order[row]!]!)) return false;
    setEditing({ key, column: col.key });
    return true;
  };

  const endEdit = (value?: { value: unknown }) => {
    const edit = editing;
    setEditing(undefined);
    grid.current?.focus();
    if (!edit || !value) return;
    const row = keyIndex.get(edit.key);
    const column = columns.find((c) => c.key === edit.column);
    if (row === undefined || !column) return;
    const data = rows[order[row]!]!;
    const previous = cellValue(column, data);
    if (!Object.is(previous, value.value)) onCommit?.({ row: data, rowKey: edit.key, column: column.key, value: value.value, previous });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || order.length === 0 || columns.length === 0) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const activeKey = columns[activeColumn]?.key;
    if (activeKey !== undefined && event.altKey && !ctrl && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      if (columns[activeColumn]!.resizable !== false) layout.setWidth(activeKey, widths[activeColumn]! + (event.key === "ArrowRight" ? RESIZE_STEP : -RESIZE_STEP));
      return;
    }
    if (activeKey !== undefined && ctrl && event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      event.preventDefault();
      const to = Math.max(0, Math.min(columns.length - 1, activeColumn + (event.key === "ArrowRight" ? 1 : -1)));
      layout.move(activeKey, to);
      if (active) setActive({ key: active.key, column: to });
      return;
    }
    if ((event.key === "F2" || event.key === "Enter") && activeRow >= 0 && startEdit(activeRow, activeColumn)) {
      event.preventDefault();
      return;
    }
    const lastRow = order.length - 1;
    const lastColumn = columns.length - 1;
    const row = activeRow >= 0 ? activeRow : Math.max(0, keys.findIndex((k) => selection.isSelected(k)));
    const column = Math.max(0, activeColumn);
    const started = activeRow >= 0;
    let to: [number, number] | undefined;
    if (event.key === "ArrowDown") to = [started ? Math.min(lastRow, row + 1) : row, column];
    else if (event.key === "ArrowUp") to = [started ? Math.max(0, row - 1) : row, column];
    else if (event.key === "ArrowRight") to = [row, Math.min(lastColumn, column + 1)];
    else if (event.key === "ArrowLeft") to = [row, Math.max(0, column - 1)];
    else if (event.key === "PageDown") to = [Math.min(lastRow, row + virtual.pageSize), column];
    else if (event.key === "PageUp") to = [Math.max(0, row - virtual.pageSize), column];
    else if (event.key === "Home") to = ctrl ? [0, column] : [row, 0];
    else if (event.key === "End") to = ctrl ? [lastRow, column] : [row, lastColumn];
    if (to) {
      event.preventDefault();
      moveTo(to[0], to[1], event);
      return;
    }
    if (ctrl && event.key.toLowerCase() === "a" && selectionMode === "multiple") {
      event.preventDefault();
      clearTextSelection();
      selection.selectAll();
      return;
    }
    if (event.key === " " && activeRow >= 0) {
      event.preventDefault();
      clearTextSelection();
      selection.select(keys[activeRow]!, { toggle: ctrl && selectionMode === "multiple", range: event.shiftKey && selectionMode === "multiple" });
      return;
    }
    if (event.key === "Enter" && activeRow >= 0) {
      event.preventDefault();
      onActivate?.(rows[order[activeRow]!]!);
    }
  };

  const cellAt = (event: MouseEvent<HTMLElement>): [number, number] => {
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>("[data-index]");
    const cell = target.closest<HTMLElement>("[data-column]");
    return [row ? Number(row.dataset["index"]) : -1, cell ? Number(cell.dataset["column"]) : 0];
  };

  const onBodyMouseDown = (event: MouseEvent<HTMLElement>) => {
    press.current = { x: event.clientX, y: event.clientY };
    if (!event.shiftKey || (event.target as HTMLElement).closest(".ma-datagrid__editor")) return;
    // Shift+click selects a range of rows, so keep the browser from extending a text selection to it.
    event.preventDefault();
    clearTextSelection();
    grid.current?.focus({ preventScroll: true });
  };

  const onBodyClick = (event: MouseEvent<HTMLElement>) => {
    const text = event.currentTarget.ownerDocument.getSelection();
    if (text && !text.isCollapsed && pastDragThreshold(press.current.x, press.current.y, event.clientX, event.clientY, TEXT_DRAG_THRESHOLD)) return;
    const [row, column] = cellAt(event);
    const key = keys[row];
    if (key === undefined) return;
    if (editing) setEditing(undefined);
    setActive({ key, column });
    const multiple = selectionMode === "multiple";
    selection.select(key, { toggle: multiple && (event.ctrlKey || event.metaKey), range: multiple && event.shiftKey });
  };

  const onBodyDoubleClick = (event: MouseEvent<HTMLElement>) => {
    const [row, column] = cellAt(event);
    if (startEdit(row, column)) return;
    const index = order[row];
    if (index !== undefined) onActivate?.(rows[index]!);
  };

  const editorFor = (row: number): { column: number; node: ReactNode } | undefined => {
    const column = columns.findIndex((c) => c.key === editing?.column);
    const col = columns[column];
    if (!col) return undefined;
    const data = rows[order[row]!]!;
    return {
      column,
      node: <CellEditor column={col} row={data} value={cellValue(col, data)} onCommit={(value) => endEdit({ value })} onCancel={() => endEdit()} />,
    };
  };

  let dropMark: { key: string; side: "before" | "after" } | undefined;
  if (reorder.dragging !== undefined && reorder.dropIndex !== undefined) {
    const rest = columns.filter((c) => c.key !== reorder.dragging);
    const at = rest[reorder.dropIndex];
    const last = rest[rest.length - 1];
    dropMark = at ? { key: at.key, side: "before" } : last ? { key: last.key, side: "after" } : undefined;
  }

  const sortBy = (column: DataGridColumn<R>) => {
    if (column.sortable === false || reorder.justDragged()) return;
    setSort(nextSort(sort ?? undefined, column.key) ?? null);
  };

  return (
    <div
      {...rest}
      role="grid"
      aria-label={label}
      aria-rowcount={order.length + 1}
      aria-colcount={columns.length}
      aria-multiselectable={selectionMode === "multiple" || undefined}
      aria-activedescendant={activeRow >= 0 && activeColumn >= 0 ? cellId(activeRow, activeColumn) : undefined}
      ref={mergeRefs(grid, ref)}
      tabIndex={0}
      className={cx("ma-datagrid", className)}
      onKeyDown={handleKeyDown}
      onFocus={(event) => {
        if (event.target !== event.currentTarget || active !== undefined || keys.length === 0) return;
        const first = keys.findIndex((k) => selection.isSelected(k));
        setActive({ key: keys[first >= 0 ? first : 0]!, column: 0 });
      }}
    >
      <div ref={header} role="rowgroup" className="ma-datagrid__head">
        <div ref={headerRow} role="row" aria-rowindex={1} className="ma-datagrid__header-row" style={{ width: totalWidth, gridTemplateColumns: template }}>
          {columns.map((column, c) => {
            const sorted = sort?.key === column.key ? sort.direction : undefined;
            const sortable = column.sortable !== false;
            const name = typeof column.header === "string" ? column.header : column.key;
            return (
              <div
                key={column.key}
                role="columnheader"
                aria-colindex={c + 1}
                aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : sortable ? "none" : undefined}
                className={cx(
                  "ma-datagrid__header",
                  `ma-datagrid__cell--${columnAlign(column)}`,
                  reorder.dragging === column.key && "ma-datagrid__header--dragging",
                  dropMark?.key === column.key && `ma-datagrid__header--drop-${dropMark.side}`,
                )}
                onPointerDown={(event) => reorder.onHeaderPointerDown(event, column.key, c)}
              >
                {column.resizable !== false && (
                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Resize ${name}`}
                    aria-valuenow={widths[c]}
                    aria-valuemin={column.minWidth ?? DEFAULT_MIN_COLUMN_WIDTH}
                    className="ma-datagrid__resize"
                    onPointerDown={(event) => startColumnResize(event, widths[c]!, column.minWidth ?? DEFAULT_MIN_COLUMN_WIDTH, (w) => layout.setWidth(column.key, w))}
                    onDoubleClick={() => layout.setWidth(column.key, column.width ?? widths[c]!)}
                  />
                )}
                {sortable ? (
                  <button type="button" tabIndex={-1} className="ma-datagrid__sort" onClick={() => sortBy(column)}>
                    <span className="ma-datagrid__header-text">{column.header}</span>
                    {sorted && (
                      <span className="ma-datagrid__sort-icon ma-icon" aria-hidden="true">
                        {SORT_ICONS[sorted]}
                      </span>
                    )}
                  </button>
                ) : (
                  <span className="ma-datagrid__header-text">{column.header}</span>
                )}
                {showFilters && (
                  <div className="ma-datagrid__filter">
                    {column.filterable !== false && (
                      <Textbox
                        type="search"
                        clearable
                        placeholder="Filter"
                        aria-label={`Filter ${name}`}
                        value={filters[column.key] ?? ""}
                        onValueChange={(text) => setFilters({ ...filters, [column.key]: text })}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div
        ref={scroller}
        className="ma-datagrid__viewport"
        onScroll={(event) => {
          if (header.current) header.current.scrollLeft = event.currentTarget.scrollLeft;
        }}
      >
        {order.length === 0 ? (
          <div className="ma-datagrid__empty">{emptyText}</div>
        ) : (
          <div
            role="rowgroup"
            className="ma-datagrid__body"
            style={{ height: virtual.totalHeight, width: totalWidth }}
            onMouseDown={onBodyMouseDown}
            onClick={onBodyClick}
            onDoubleClick={onBodyDoubleClick}
          >
            {virtual.rows.map(({ index, start, size }) => {
              const key = keys[index]!;
              return (
                <RowView
                  key={key}
                  row={rows[order[index]!]!}
                  index={index}
                  start={start}
                  height={size}
                  columns={columns}
                  template={template}
                  width={totalWidth}
                  selected={selectionMode === "none" ? undefined : selection.isSelected(key)}
                  activeColumn={index === activeRow ? activeColumn : -1}
                  cellId={cellId}
                  editor={editing?.key === key ? editorFor(index) : undefined}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
