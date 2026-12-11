import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";

/** The drag data type a ListView or TreeView drag carries; its value is the dragged keys as a JSON array. */
export const ITEMS_DRAG_TYPE = "application/x-mindattic-items";

/** Where a drop lands relative to the row under the pointer: above it, below it, or into it (a tree group). */
export type DropPosition = "before" | "after" | "inside";

export interface DropTarget<K> {
  readonly key: K;
  readonly position: DropPosition;
}

/** A drop onto a list or tree: the dragged keys, the row they landed on and where. */
export interface ItemsDrop<K> {
  readonly keys: readonly K[];
  readonly target: K;
  readonly position: DropPosition;
}

/**
 * Where a pointer at `clientY` over a row with box `rect` drops: the top or bottom half, or with `inside` allowed,
 * the top and bottom quarter and "inside" between.
 */
export function dropPositionAt(clientY: number, rect: DOMRect, inside = false): DropPosition {
  const y = (clientY - rect.top) / Math.max(rect.height, 1);
  if (!inside) return y < 0.5 ? "before" : "after";
  return y < 0.25 ? "before" : y > 0.75 ? "after" : "inside";
}

/** Puts `keys` on a drag as ITEMS_DRAG_TYPE (and as plain text, one per line). */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public generic: callers name the key type.
export function setDragKeys<K>(dataTransfer: DataTransfer, keys: readonly K[]): void {
  dataTransfer.effectAllowed = "copyMove";
  dataTransfer.setData(ITEMS_DRAG_TYPE, JSON.stringify(keys));
  dataTransfer.setData("text/plain", keys.map(String).join("\n"));
}

/** The keys a drop carries as ITEMS_DRAG_TYPE, or undefined when it carries none (only readable on drop). */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public generic: callers name the key type.
export function getDragKeys<K>(dataTransfer: DataTransfer): K[] | undefined {
  const raw = dataTransfer.getData(ITEMS_DRAG_TYPE);
  if (!raw) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as K[]) : undefined;
  } catch {
    return undefined;
  }
}

/** Scrolls `container` while a drag hovers within `edge` px of its top or bottom. */
export function autoScrollOnDrag(container: HTMLElement, clientY: number, edge = 32, step = 12): void {
  const rect = container.getBoundingClientRect();
  if (clientY < rect.top + edge) container.scrollTop -= step;
  else if (clientY > rect.bottom - edge) container.scrollTop += step;
}

export interface RowDragOptions<K> {
  /** Turns dragging rows on. */
  readonly enabled: boolean;
  /** The keys a drag starting on `key` carries: the selection when the row is selected, else the row alone. */
  readonly keysFor: (key: K) => readonly K[];
  /** Whether a row accepts drops into it (a tree group); its quarters still drop before and after. */
  readonly canDropInside?: (key: K) => boolean;
  /** Whether `keys` may drop at `target`; default anything but onto a dragged row itself. */
  readonly canDrop?: (drop: ItemsDrop<K>) => boolean;
  readonly onDrop?: (drop: ItemsDrop<K>) => void;
  /** The scrolling element, scrolled while a drag nears its edges. */
  readonly scrollRef?: { readonly current: HTMLElement | null };
}

export interface RowDragProps {
  readonly draggable: boolean;
  readonly onDragStart: (event: DragEvent<HTMLElement>) => void;
  readonly onDragOver: (event: DragEvent<HTMLElement>) => void;
  readonly onDragLeave: (event: DragEvent<HTMLElement>) => void;
  readonly onDrop: (event: DragEvent<HTMLElement>) => void;
  readonly onDragEnd: () => void;
}

export interface RowDrag<K> {
  /** The row and position a drop would land at now, for the drop indicator. */
  readonly dropTarget: DropTarget<K> | undefined;
  /** The keys being dragged from this control, if any. */
  readonly dragging: readonly K[] | undefined;
  /** Spread on the row for `key`. */
  readonly getRowProps: (key: K) => RowDragProps;
}

/**
 * Drag and drop between rows of a ListView or TreeView, with the drop indicator state. Drags from this control
 * carry their keys; drags from another control are accepted when they carry ITEMS_DRAG_TYPE.
 */
export function useRowDrag<K>({ enabled, keysFor, canDropInside, canDrop, onDrop, scrollRef }: RowDragOptions<K>): RowDrag<K> {
  const [dropTarget, setDropTarget] = useState<DropTarget<K> | undefined>(undefined);
  const [dragging, setDragging] = useState<readonly K[] | undefined>(undefined);
  const draggingRef = useRef<readonly K[] | undefined>(undefined);

  const end = useCallback(() => {
    draggingRef.current = undefined;
    setDragging(undefined);
    setDropTarget(undefined);
  }, []);

  // A virtualized source row can scroll out and unmount mid-drag, so the drag also ends on the window's events.
  useEffect(() => {
    if (dragging === undefined) return;
    window.addEventListener("dragend", end);
    window.addEventListener("drop", end);
    return () => {
      window.removeEventListener("dragend", end);
      window.removeEventListener("drop", end);
    };
  }, [dragging, end]);

  const allowed = (keys: readonly K[] | undefined, target: K, position: DropPosition) => {
    if (keys === undefined) return true;
    const drop = { keys, target, position };
    return canDrop ? canDrop(drop) : !keys.includes(target);
  };

  const getRowProps = (key: K): RowDragProps => ({
    draggable: enabled,
    onDragStart: (event) => {
      if (!enabled) return;
      const keys = keysFor(key);
      setDragKeys(event.dataTransfer, keys);
      draggingRef.current = keys;
      setDragging(keys);
    },
    onDragOver: (event) => {
      if (!onDrop) return;
      if (draggingRef.current === undefined && !event.dataTransfer.types.includes(ITEMS_DRAG_TYPE)) return;
      if (scrollRef?.current) autoScrollOnDrag(scrollRef.current, event.clientY);
      const position = dropPositionAt(event.clientY, event.currentTarget.getBoundingClientRect(), canDropInside?.(key) ?? false);
      if (!allowed(draggingRef.current, key, position)) {
        if (dropTarget !== undefined) setDropTarget(undefined);
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = draggingRef.current ? "move" : "copy";
      if (dropTarget?.key !== key || dropTarget.position !== position) setDropTarget({ key, position });
    },
    onDragLeave: (event) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      if (dropTarget?.key === key) setDropTarget(undefined);
    },
    onDrop: (event) => {
      if (!onDrop || dropTarget?.key !== key) return;
      const keys = draggingRef.current ?? getDragKeys<K>(event.dataTransfer);
      event.preventDefault();
      if (keys && allowed(keys, key, dropTarget.position)) onDrop({ keys, target: key, position: dropTarget.position });
      end();
    },
    onDragEnd: end,
  });

  return { dropTarget, dragging, getRowProps };
}
