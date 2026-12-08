import { memo, useId, useMemo, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Textbox } from "../../controls/Textbox/Textbox.js";
import { cx } from "../../cx.js";
import { useSelection, type SelectionMode } from "../../primitives/selection.js";
import { useVirtualRows } from "../../primitives/useVirtualRows.js";
import { useControllableState } from "../../useControllableState.js";
import { cellValue, columnAlign, columnType, DEFAULT_COLUMN_WIDTH, formatCell, type DataGridColumn } from "./columns.js";
import { nextSort, sortFilterRows, type DataGridFilters, type DataGridSort } from "./sortFilter.js";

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
  /** Shown when no row passes the filters. */
  readonly emptyText?: ReactNode;
  /** The grid's accessible name. Default "Data". */
  readonly label?: string;
}

/** Segoe Fluent Icons ChevronUpSmall and ChevronDownSmall. */
const SORT_ICONS = { asc: "", desc: "" } as const;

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

const RowView = memo(function RowView<R>({ row, index, start, height, columns, template, width, selected, activeColumn, cellId }: RowViewProps<R>) {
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
          className={cx("ma-datagrid__cell", `ma-datagrid__cell--${columnAlign(column)}`, c === activeColumn && "ma-datagrid__cell--active")}
        >
          <CellContent column={column} row={row} />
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
 * Ctrl moves without selecting), Space toggles it, Ctrl+A selects all and Enter activates. Give it a height.
 */
export function DataGrid<R>({
  rows,
  columns,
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
  emptyText = "No rows",
  label = "Data",
  className,
  ...rest
}: DataGridProps<R>) {
  const id = useId();
  const scroller = useRef<HTMLDivElement | null>(null);
  const header = useRef<HTMLDivElement | null>(null);
  const [sort, setSort] = useControllableState<DataGridSort | null>(sortProp, defaultSort, onSortChange);
  const [filters, setFilters] = useControllableState<DataGridFilters>(filtersProp, defaultFilters, onFiltersChange);

  const widths = columns.map((c) => c.width ?? DEFAULT_COLUMN_WIDTH);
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

  const moveTo = (row: number, column: number, event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    const key = keys[row];
    if (key === undefined) return;
    const rowChanged = key !== active?.key;
    setActive({ key, column });
    virtual.scrollToIndex(row);
    const cell = scroller.current?.querySelector<HTMLElement>(`[data-index="${row}"] [data-column="${column}"]`);
    cell?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    if (!rowChanged) return;
    const toggle = event.ctrlKey || event.metaKey;
    if (event.shiftKey && selectionMode === "multiple") selection.select(key, { range: true, toggle });
    else if (!toggle) selection.select(key);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || order.length === 0 || columns.length === 0) return;
    const ctrl = event.ctrlKey || event.metaKey;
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
      selection.selectAll();
      return;
    }
    if (event.key === " " && activeRow >= 0) {
      event.preventDefault();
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

  const onBodyClick = (event: MouseEvent<HTMLElement>) => {
    const [row, column] = cellAt(event);
    const key = keys[row];
    if (key === undefined) return;
    setActive({ key, column });
    const multiple = selectionMode === "multiple";
    selection.select(key, { toggle: multiple && (event.ctrlKey || event.metaKey), range: multiple && event.shiftKey });
  };

  const onBodyDoubleClick = (event: MouseEvent<HTMLElement>) => {
    const index = order[cellAt(event)[0]];
    if (index !== undefined) onActivate?.(rows[index]!);
  };

  const sortBy = (column: DataGridColumn<R>) => {
    if (column.sortable === false) return;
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
        <div role="row" aria-rowindex={1} className="ma-datagrid__header-row" style={{ width: totalWidth, gridTemplateColumns: template }}>
          {columns.map((column, c) => {
            const sorted = sort?.key === column.key ? sort.direction : undefined;
            const sortable = column.sortable !== false;
            return (
              <div
                key={column.key}
                role="columnheader"
                aria-colindex={c + 1}
                aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : sortable ? "none" : undefined}
                className={cx("ma-datagrid__header", `ma-datagrid__cell--${columnAlign(column)}`)}
              >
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
                        aria-label={`Filter ${typeof column.header === "string" ? column.header : column.key}`}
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
            onPointerDown={(event) => event.shiftKey && event.preventDefault()}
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
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
