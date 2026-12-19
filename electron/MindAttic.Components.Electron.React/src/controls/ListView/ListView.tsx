import { useId, useMemo, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { listNavigation, optionId, useTypeahead, type ListOption } from "../../primitives/Listbox.js";
import { useVirtualRows } from "../../primitives/useVirtualRows.js";
import { useSelection, type SelectionMode } from "../../primitives/selection.js";
import { useRowDrag, type ItemsDrop } from "../../primitives/dragDrop.js";

export interface ListRowState {
  readonly selected: boolean;
  readonly active: boolean;
  readonly disabled: boolean;
}

export interface ListViewProps<T> extends Omit<ComponentPropsWithRef<"div">, "children" | "onDrop"> {
  readonly items: readonly T[];
  /** A stable, unique key per item. */
  readonly getKey: (item: T) => string;
  /** The item's text: typeahead matches it and the default row shows it. */
  readonly getLabel: (item: T) => string;
  /** A stable DOM id for the item's row, e.g. a ported WPF AutomationId. Default one derived from the row index. */
  readonly getItemId?: (item: T) => string | undefined;
  /** The row's content. Default the label. */
  readonly renderItem?: (item: T, state: ListRowState) => ReactNode;
  readonly isItemDisabled?: (item: T) => boolean;
  /** Row height in px, or the estimate when `measureRows` is on. Default 28. */
  readonly rowHeight?: number;
  /** Rows of differing height: each is measured after it renders. Default false. */
  readonly measureRows?: boolean;
  /** Default "single". */
  readonly selectionMode?: SelectionMode;
  readonly selectedKeys?: ReadonlySet<string>;
  readonly defaultSelectedKeys?: ReadonlySet<string>;
  readonly onSelectionChange?: (keys: ReadonlySet<string>) => void;
  /** Enter or a double click on a row. */
  readonly onActivate?: (item: T) => void;
  /** Rows can be dragged (the selection when the row is in it); they carry ITEMS_DRAG_TYPE. */
  readonly draggableRows?: boolean;
  /** Px the pointer must move with the button held before a press on a row becomes a drag; less is a click. Default 8. */
  readonly dragThreshold?: number;
  /** Turns the rows into drop targets with a drop indicator. */
  readonly onItemsDrop?: (drop: ItemsDrop<string>) => void;
  /** Shown when there are no items. */
  readonly emptyText?: ReactNode;
  /** The list's accessible name. */
  readonly label?: string;
}

/**
 * A virtualized list (only the rows in view render, so 10,000 items scroll smoothly) with listbox keyboard: arrows,
 * Home/End, PageUp/PageDown and typeahead move the active row; Shift extends a range, Ctrl moves without selecting
 * and Ctrl+Space toggles, Ctrl+A selects all. Clicks select with Ctrl and Shift as in Explorer. Rows can be dragged
 * and dropped with a drop indicator. Give it a height (it scrolls itself).
 */
export function ListView<T>({
  items,
  getKey,
  getLabel,
  getItemId,
  renderItem,
  isItemDisabled,
  rowHeight = 28,
  measureRows = false,
  selectionMode = "single",
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  onActivate,
  draggableRows = false,
  dragThreshold,
  onItemsDrop,
  emptyText = "No items",
  label,
  className,
  ref,
  onKeyDown,
  ...rest
}: ListViewProps<T>) {
  const id = useId();
  const scroller = useRef<HTMLDivElement | null>(null);
  const keys = useMemo(() => items.map(getKey), [items, getKey]);
  const options = useMemo<ListOption[]>(
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- keys is items mapped, so it has an entry for every i.
    () => items.map((item, i) => ({ value: keys[i]!, id: getItemId?.(item), label: getLabel(item), disabled: isItemDisabled?.(item) === true })),
    [items, keys, getItemId, getLabel, isItemDisabled],
  );
  const selection = useSelection({ keys, mode: selectionMode, selectedKeys, defaultSelectedKeys, onSelectionChange });
  const [activeKey, setActiveKey] = useState<string | undefined>(undefined);
  const virtual = useVirtualRows({ count: items.length, scrollRef: scroller, rowHeight, measure: measureRows });
  const typeahead = useTypeahead(options);
  const drag = useRowDrag<string>({
    enabled: draggableRows,
    threshold: dragThreshold,
    keysFor: (key) => (selection.isSelected(key) ? keys.filter((k) => selection.isSelected(k)) : [key]),
    onDrop: onItemsDrop,
    scrollRef: scroller,
  });

  const keyIndex = activeKey === undefined ? -1 : keys.indexOf(activeKey);
  const activeIndex = keyIndex >= 0 ? keyIndex : -1;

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
    onKeyDown?.(event);
    if (event.defaultPrevented || items.length === 0) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const from = activeIndex < 0 ? keys.findIndex((k) => selection.isSelected(k)) : activeIndex;
    const nav = listNavigation(options, from, event.key, virtual.pageSize);
    if (nav !== undefined) {
      event.preventDefault();
      moveTo(nav, event);
      return;
    }
    if (ctrl && event.key.toLowerCase() === "a" && selectionMode === "multiple") {
      event.preventDefault();
      selection.selectAll();
      return;
    }
    const current = keys[from];
    if (event.key === " " && current !== undefined && !options[from]?.disabled) {
      event.preventDefault();
      if (from !== activeIndex) setActiveKey(current);
      selection.select(current, { toggle: ctrl && selectionMode === "multiple", range: event.shiftKey && selectionMode === "multiple" });
      return;
    }
    if (event.key === "Enter" && from >= 0 && !options[from]?.disabled) {
      event.preventDefault();
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- from is a row index at or above 0; T itself may include undefined, so no guard.
      onActivate?.(items[from]!);
      return;
    }
    if (!ctrl && !event.altKey) {
      const match = typeahead(event.key, from);
      if (match !== undefined) {
        event.preventDefault();
        moveTo(match, { shiftKey: false, ctrlKey: false, metaKey: false });
      }
    }
  };

  const onRowClick = (event: MouseEvent<HTMLElement>, index: number) => {
    const key = keys[index];
    if (key === undefined || options[index]?.disabled) return;
    setActiveKey(key);
    const multiple = selectionMode === "multiple";
    selection.select(key, { toggle: multiple && (event.ctrlKey || event.metaKey), range: multiple && event.shiftKey });
  };

  return (
    <div
      {...rest}
      ref={mergeRefs(scroller, ref)}
      role="listbox"
      aria-label={label}
      aria-multiselectable={selectionMode === "multiple" || undefined}
      aria-activedescendant={activeIndex >= 0 ? optionId(id, activeIndex, options[activeIndex]?.id) : undefined}
      tabIndex={0}
      className={cx("ma-listview", className)}
      onKeyDown={handleKeyDown}
      onFocus={() => {
        if (activeKey !== undefined || items.length === 0) return;
        const first = keys.findIndex((k) => selection.isSelected(k));
        setActiveKey(keys[first >= 0 ? first : Math.max(0, listNavigation(options, -1, "Home") ?? 0)]);
      }}
    >
      {items.length === 0 ? (
        <div className="ma-listview__empty">{emptyText}</div>
      ) : (
        <div className="ma-listview__content" style={{ height: virtual.totalHeight }}>
          {virtual.rows.map(({ index, start, size }) => {
            // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- virtual rows are inside items; T itself may include undefined, so no guard.
            const item = items[index]!;
            const key = keys[index];
            const option = options[index];
            if (key === undefined || option === undefined) return null;
            const state: ListRowState = {
              selected: selection.isSelected(key),
              active: index === activeIndex,
              disabled: option.disabled === true,
            };
            const target = drag.dropTarget?.key === key ? drag.dropTarget.position : undefined;
            const rowDrag = drag.getRowProps(key);
            return (
              <div
                key={key}
                {...rowDrag}
                ref={measureRows ? virtual.measureRef(index) : undefined}
                id={optionId(id, index, option.id)}
                role="option"
                aria-selected={selectionMode === "none" ? undefined : state.selected}
                aria-disabled={state.disabled || undefined}
                aria-setsize={items.length}
                aria-posinset={index + 1}
                className={cx(
                  "ma-listview__row",
                  state.selected && "ma-listview__row--selected",
                  state.active && "ma-listview__row--active",
                  state.disabled && "ma-listview__row--disabled",
                  drag.dragging?.includes(key) && "ma-listview__row--dragging",
                  target && `ma-drop-${target}`,
                )}
                style={{ transform: `translateY(${String(start)}px)`, height: measureRows ? undefined : size }}
                onPointerDown={(event) => {
                  if (event.shiftKey) event.preventDefault();
                  rowDrag.onPointerDown(event);
                }}
                onClick={(event) => { onRowClick(event, index); }}
                onDoubleClick={() => !state.disabled && onActivate?.(item)}
              >
                {renderItem ? renderItem(item, state) : <span className="ma-listview__label">{option.label}</span>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
