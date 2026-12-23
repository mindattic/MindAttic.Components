import { memo, useId, useMemo, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { useSelection, type SelectionMode } from "../../primitives/selection.js";
import { useVirtualRows } from "../../primitives/useVirtualRows.js";
import { copyText } from "../../services/copyText.js";
import { filterLogRows, formatLogRow, formatLogTime, type LogFilter, type LogRow } from "./filter.js";
import { FollowTail, useFollowTail } from "./FollowTail.js";

export interface LogViewProps<R extends LogRow = LogRow> extends Omit<ComponentPropsWithRef<"div">, "children" | "onSelect"> {
  /** Every row, oldest first; LogView shows the ones that pass `filter`. */
  readonly rows: readonly R[];
  /** Which rows show (levels, text, sources). Controlled: the app owns it and passes it back on change. */
  readonly filter?: LogFilter;
  /** Each row's height in px; rows are one line. Default 22. */
  readonly rowHeight?: number;
  /** Default "multiple". */
  readonly selectionMode?: SelectionMode;
  /** Selected row ids, as strings. */
  readonly selectedKeys?: ReadonlySet<string>;
  readonly defaultSelectedKeys?: ReadonlySet<string>;
  readonly onSelectionChange?: (keys: ReadonlySet<string>) => void;
  /** Enter or a double click on a row, e.g. to show its data. */
  readonly onActivate?: (row: R) => void;
  /** Formats the time column. Default local hh:mm:ss.mmm. */
  readonly formatTime?: (time: LogRow["time"]) => string;
  /** The message cell's content. Default the message text. */
  readonly renderMessage?: (row: R) => ReactNode;
  /** Show the source column. Default true. */
  readonly showSource?: boolean;
  /** Shown when no row passes the filter. */
  readonly emptyText?: ReactNode;
  /** The grid's accessible name. Default "Log". */
  readonly label?: string;
  /** Keep the newest row in view as rows arrive, until the user scrolls up. Default true. */
  readonly followTail?: boolean;
  /** Called when following starts or stops (the user scrolled up, jumped back or reached the bottom). */
  readonly onFollowChange?: (following: boolean) => void;
}

interface RowViewProps {
  readonly row: LogRow;
  readonly index: number;
  readonly start: number;
  readonly height: number;
  readonly id: string;
  readonly selected: boolean | undefined;
  readonly active: boolean;
  readonly showSource: boolean;
  readonly time: string;
  readonly message: ReactNode;
}

const RowView = memo(function RowView({ row, index, start, height, id, selected, active, showSource, time, message }: RowViewProps) {
  return (
    <div
      id={id}
      role="row"
      aria-rowindex={index + 1}
      aria-selected={selected}
      data-index={index}
      className={cx("ma-logview__row", `ma-logview__row--${row.level}`, selected && "ma-logview__row--selected", active && "ma-logview__row--active")}
      style={{ transform: `translateY(${start}px)`, height }}
    >
      <span role="gridcell" className="ma-logview__time">
        {time}
      </span>
      <span role="gridcell" className="ma-logview__level">
        {row.level}
      </span>
      {showSource && (
        <span role="gridcell" className="ma-logview__source" title={row.source}>
          {row.source}
        </span>
      )}
      <span role="gridcell" className="ma-logview__message" title={typeof message === "string" ? message : undefined}>
        {message}
      </span>
    </div>
  );
});

/**
 * A virtualized log list (only the rows in view render, so 100k rows scroll smoothly) in a grid of time, level,
 * source and message, each level coloured from the --ma-* status tokens. The filter is a controlled prop. Keyboard
 * as in a list: arrows, PageUp/PageDown and Home/End move the active row and select it (Shift extends, Ctrl moves
 * without selecting, Ctrl+A selects all), Enter activates and Ctrl+C copies the selected rows as text. New rows
 * keep the newest in view until the user scrolls up; a "jump to latest" button brings it back. Feed it from
 * useLogStream or a createLogStore. Give it a height (it scrolls itself).
 */
export function LogView<R extends LogRow = LogRow>({
  rows,
  filter,
  rowHeight = 22,
  selectionMode = "multiple",
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  onActivate,
  formatTime = formatLogTime,
  renderMessage,
  showSource = true,
  emptyText = "No log rows",
  label = "Log",
  followTail = true,
  onFollowChange,
  className,
  ...rest
}: LogViewProps<R>) {
  const id = useId();
  const scroller = useRef<HTMLDivElement | null>(null);
  const visible = useMemo(() => filterLogRows(rows, filter), [rows, filter]);
  const keys = useMemo(() => visible.map((row) => String(row.id)), [visible]);
  const selection = useSelection({ keys, mode: selectionMode, selectedKeys, defaultSelectedKeys, onSelectionChange });
  const [activeKey, setActiveKey] = useState<string | undefined>(undefined);
  const virtual = useVirtualRows({ count: visible.length, scrollRef: scroller, rowHeight });
  const tail = useFollowTail(scroller, visible.length, followTail, onFollowChange);
  const keyIndex = useMemo(() => new Map(keys.map((key, i) => [key, i])), [keys]);
  const activeIndex = activeKey === undefined ? -1 : (keyIndex.get(activeKey) ?? -1);
  const rowId = (index: number) => `${id}-row-${index}`;

  const moveTo = (index: number, event: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    const key = keys[index];
    if (key === undefined) return;
    setActiveKey(key);
    virtual.scrollToIndex(index);
    const toggle = event.ctrlKey || event.metaKey;
    if (event.shiftKey && selectionMode === "multiple") selection.select(key, { range: true, toggle });
    else if (!toggle) selection.select(key);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (visible.length === 0) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const last = visible.length - 1;
    const from = activeIndex >= 0 ? activeIndex : Math.max(0, keys.findIndex((k) => selection.isSelected(k)));
    let to: number | undefined;
    if (event.key === "ArrowDown") to = activeIndex < 0 ? from : Math.min(last, from + 1);
    else if (event.key === "ArrowUp") to = activeIndex < 0 ? from : Math.max(0, from - 1);
    else if (event.key === "PageDown") to = Math.min(last, from + virtual.pageSize);
    else if (event.key === "PageUp") to = Math.max(0, from - virtual.pageSize);
    else if (event.key === "Home") to = 0;
    else if (event.key === "End") to = last;
    if (to !== undefined) {
      event.preventDefault();
      moveTo(to, event);
      return;
    }
    if (ctrl && event.key.toLowerCase() === "a" && selectionMode === "multiple") {
      event.preventDefault();
      selection.selectAll();
      return;
    }
    if (ctrl && event.key.toLowerCase() === "c" && selection.selectedKeys.size > 0) {
      event.preventDefault();
      const text = visible
        .filter((_, i) => selection.isSelected(keys[i]!))
        .map((row) => formatLogRow(row, formatTime))
        .join("\n");
      void copyText(text);
      return;
    }
    if (event.key === " " && activeIndex >= 0) {
      event.preventDefault();
      selection.select(keys[activeIndex]!, { toggle: ctrl && selectionMode === "multiple", range: event.shiftKey && selectionMode === "multiple" });
      return;
    }
    if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      onActivate?.(visible[activeIndex]!);
    }
  };

  const rowIndexAt = (event: MouseEvent<HTMLElement>) => {
    const row = (event.target as HTMLElement).closest<HTMLElement>("[data-index]");
    return row ? Number(row.dataset["index"]) : -1;
  };

  const onRowClick = (event: MouseEvent<HTMLElement>) => {
    const index = rowIndexAt(event);
    const key = keys[index];
    if (key === undefined) return;
    setActiveKey(key);
    const multiple = selectionMode === "multiple";
    selection.select(key, { toggle: multiple && (event.ctrlKey || event.metaKey), range: multiple && event.shiftKey });
  };

  const onRowDoubleClick = (event: MouseEvent<HTMLElement>) => {
    const row = visible[rowIndexAt(event)];
    if (row) onActivate?.(row);
  };

  return (
    <div {...rest} className={cx("ma-logview", className)}>
      <div
        ref={scroller}
        role="grid"
        aria-label={label}
        aria-rowcount={visible.length}
        aria-colcount={showSource ? 4 : 3}
        aria-multiselectable={selectionMode === "multiple" || undefined}
        aria-activedescendant={activeIndex >= 0 ? rowId(activeIndex) : undefined}
        tabIndex={0}
        className="ma-logview__viewport"
        onKeyDown={handleKeyDown}
        onFocus={() => {
          if (activeKey !== undefined || keys.length === 0) return;
          const first = keys.findIndex((k) => selection.isSelected(k));
          setActiveKey(keys[first >= 0 ? first : 0]);
        }}
      >
        {visible.length === 0 ? (
          <div className="ma-logview__empty">{emptyText}</div>
        ) : (
          <div
            role="rowgroup"
            className="ma-logview__content"
            style={{ height: virtual.totalHeight }}
            onPointerDown={(event) => event.shiftKey && event.preventDefault()}
            onClick={onRowClick}
            onDoubleClick={onRowDoubleClick}
          >
            {virtual.rows.map(({ index, start, size }) => {
              const row = visible[index]!;
              const key = keys[index]!;
              return (
                <RowView
                  key={key}
                  row={row}
                  index={index}
                  start={start}
                  height={size}
                  id={rowId(index)}
                  selected={selectionMode === "none" ? undefined : selection.isSelected(key)}
                  active={index === activeIndex}
                  showSource={showSource}
                  time={formatTime(row.time)}
                  message={renderMessage ? renderMessage(row) : row.message}
                />
              );
            })}
          </div>
        )}
      </div>
      {followTail && !tail.following && <FollowTail newRows={tail.newRows} onJump={tail.jump} />}
    </div>
  );
}
