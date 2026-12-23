import { useCallback, useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";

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

/** Where a pointer at `clientX` over a grid cell with box `rect` drops: before it on its left half, after it on its right. */
export function cellDropPositionAt(clientX: number, rect: DOMRect): DropPosition {
  return clientX < rect.left + rect.width / 2 ? "before" : "after";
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

/** How far, in px, the pointer must move with the button held before a press on a row becomes a drag. */
export const DEFAULT_DRAG_THRESHOLD = 8;

/** Whether the pointer at (`x`, `y`) is at least `threshold` px from where it went down at (`startX`, `startY`). */
export function pastDragThreshold(startX: number, startY: number, x: number, y: number, threshold: number): boolean {
  return Math.hypot(x - startX, y - startY) >= threshold;
}

export interface RowDragOptions<K> {
  /** Turns dragging rows on. */
  readonly enabled: boolean;
  /**
   * Px the pointer must move with the button held before a press on a row becomes a drag; anything shorter stays a
   * click. Default DEFAULT_DRAG_THRESHOLD.
   */
  readonly threshold?: number;
  /** The keys a drag starting on `key` carries: the selection when the row is selected, else the row alone. */
  readonly keysFor: (key: K) => readonly K[];
  /** Whether a row accepts drops into it (a tree group); its quarters still drop before and after. */
  readonly canDropInside?: (key: K) => boolean;
  /** Whether `keys` may drop at `target`; default anything but onto a dragged row itself. */
  readonly canDrop?: (drop: ItemsDrop<K>) => boolean;
  readonly onDrop?: (drop: ItemsDrop<K>) => void;
  /** Rows sit side by side (a grid's cells), so the pointer's x decides before or after, never inside. Default false. */
  readonly horizontal?: boolean;
  /** The scrolling element, scrolled while a drag nears its edges. */
  readonly scrollRef?: { readonly current: HTMLElement | null };
}

export interface RowDragProps {
  readonly onPointerDown: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerMove: (event: PointerEvent<HTMLElement>) => void;
  readonly onPointerLeave: () => void;
  readonly onDragOver: (event: DragEvent<HTMLElement>) => void;
  readonly onDragLeave: (event: DragEvent<HTMLElement>) => void;
  readonly onDrop: (event: DragEvent<HTMLElement>) => void;
}

export interface RowDrag<K> {
  /** The row and position a drop would land at now, for the drop indicator. */
  readonly dropTarget: DropTarget<K> | undefined;
  /** The keys being dragged from this control, if any. */
  readonly dragging: readonly K[] | undefined;
  /** Spread on the row for `key`; a row with its own onPointerDown calls this one's too. */
  readonly getRowProps: (key: K) => RowDragProps;
}

/** A press on a row: where it went down, and once past the threshold, the drag it became. */
interface Gesture {
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly row: HTMLElement;
  readonly rowLeft: number;
  readonly rowTop: number;
  readonly key: unknown;
  started: boolean;
  ghost?: HTMLElement;
  lastX: number;
  lastY: number;
  scroll?: ReturnType<typeof setInterval>;
  teardown: () => void;
}

/** A translucent copy of `row` that follows the pointer, as the native drag image did. */
function makeGhost(row: HTMLElement): HTMLElement {
  const rect = row.getBoundingClientRect();
  const ghost = row.cloneNode(true) as HTMLElement;
  ghost.removeAttribute("id");
  ghost.setAttribute("aria-hidden", "true");
  for (const name of [...ghost.classList]) if (name.startsWith("ma-drop-")) ghost.classList.remove(name);
  ghost.classList.add("ma-drag-ghost");
  Object.assign(ghost.style, {
    position: "fixed",
    left: `${String(rect.left)}px`,
    top: `${String(rect.top)}px`,
    right: "auto",
    width: `${String(rect.width)}px`,
    height: `${String(rect.height)}px`,
    transform: "none",
  });
  (row.parentElement ?? document.body).appendChild(ghost);
  return ghost;
}

/**
 * Drag and drop between rows of a ListView or TreeView, with the drop indicator state. A press on a row becomes a drag
 * only once the pointer has moved `threshold` px with the button held (Chromium's native drag starts after a few px and
 * a page cannot raise that), so a press that moves less stays a click; the drag then follows the pointer itself. Drags
 * from another control are accepted when they carry ITEMS_DRAG_TYPE.
 */
export function useRowDrag<K>(options: RowDragOptions<K>): RowDrag<K> {
  const { enabled, canDropInside, canDrop, onDrop, horizontal = false } = options;
  const [dropTarget, setDropTarget] = useState<DropTarget<K> | undefined>(undefined);
  const [dragging, setDragging] = useState<readonly K[] | undefined>(undefined);
  const draggingRef = useRef<readonly K[] | undefined>(undefined);
  const targetRef = useRef<DropTarget<K> | undefined>(undefined);
  const gestureRef = useRef<Gesture | undefined>(undefined);
  const latest = useRef(options);

  useEffect(() => {
    latest.current = options;
  });

  const aim = useCallback((target: DropTarget<K> | undefined) => {
    const now = targetRef.current;
    if (now?.key === target?.key && now?.position === target?.position) return;
    targetRef.current = target;
    setDropTarget(target);
  }, []);

  const stopDragging = useCallback(() => {
    const gesture = gestureRef.current;
    if (gesture) {
      gesture.ghost?.remove();
      gesture.ghost = undefined;
      clearInterval(gesture.scroll);
    }
    document.documentElement.classList.remove("ma-row-dragging");
    draggingRef.current = undefined;
    setDragging(undefined);
    aim(undefined);
  }, [aim]);

  useEffect(
    () => () => {
      gestureRef.current?.teardown();
    },
    [],
  );

  // An outside drag (ITEMS_DRAG_TYPE) that is dropped elsewhere or cancelled leaves no row to clear its indicator.
  const outsideHover = dropTarget !== undefined && dragging === undefined;
  useEffect(() => {
    if (!outsideHover) return;
    const clear = () => {
      aim(undefined);
    };
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, [outsideHover, aim]);

  const allowed = (keys: readonly K[] | undefined, target: K, position: DropPosition) => {
    if (keys === undefined) return true;
    const drop = { keys, target, position };
    return canDrop ? canDrop(drop) : !keys.includes(target);
  };

  const begin = (event: PointerEvent<HTMLElement>, key: K) => {
    const row = event.currentTarget;
    // A touch press captures the pointer to its row; release it so the rows under a drag still see the pointer move.
    if (row.hasPointerCapture(event.pointerId)) row.releasePointerCapture(event.pointerId);

    const onMove = (move: globalThis.PointerEvent) => {
      const gesture = gestureRef.current;
      if (move.pointerId !== gesture?.pointerId) return;
      gesture.lastX = move.clientX;
      gesture.lastY = move.clientY;
      if (!gesture.started) {
        const threshold = latest.current.threshold ?? DEFAULT_DRAG_THRESHOLD;
        if (!pastDragThreshold(gesture.startX, gesture.startY, move.clientX, move.clientY, threshold)) return;
        gesture.started = true;
        const keys = latest.current.keysFor(gesture.key as K);
        draggingRef.current = keys;
        setDragging(keys);
        gesture.ghost = makeGhost(gesture.row);
        document.documentElement.classList.add("ma-row-dragging");
        getSelection()?.removeAllRanges();
        gesture.scroll = setInterval(() => {
          const scroller = latest.current.scrollRef?.current;
          if (!scroller) return;
          const box = scroller.getBoundingClientRect();
          const inside = gesture.lastX >= box.left && gesture.lastX <= box.right && gesture.lastY >= box.top && gesture.lastY <= box.bottom;
          if (inside) autoScrollOnDrag(scroller, gesture.lastY);
        }, 50);
      }
      if (gesture.ghost) {
        gesture.ghost.style.left = `${String(gesture.rowLeft + move.clientX - gesture.startX)}px`;
        gesture.ghost.style.top = `${String(gesture.rowTop + move.clientY - gesture.startY)}px`;
      }
    };
    const onUp = (up: globalThis.PointerEvent) => {
      const gesture = gestureRef.current;
      if (up.pointerId !== gesture?.pointerId) return;
      const keys = draggingRef.current;
      const target = targetRef.current;
      const drop = latest.current.onDrop;
      if (gesture.started) {
        // The click that follows the release would select the row under it; a drag is not a click.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation();
          click.preventDefault();
        };
        window.addEventListener("click", swallow, true);
        setTimeout(() => {
          window.removeEventListener("click", swallow, true);
        }, 0);
      }
      gesture.teardown();
      if (keys && target && drop) drop({ keys, target: target.key, position: target.position });
    };
    const onCancel = (cancel: globalThis.PointerEvent) => {
      if (cancel.pointerId === gestureRef.current?.pointerId) gestureRef.current.teardown();
    };
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== "Escape" || draggingRef.current === undefined) return;
      key.preventDefault();
      stopDragging();
    };
    const teardown = () => {
      stopDragging();
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey, true);
      gestureRef.current = undefined;
    };

    const rect = row.getBoundingClientRect();
    gestureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      row,
      rowLeft: rect.left,
      rowTop: rect.top,
      key,
      started: false,
      lastX: event.clientX,
      lastY: event.clientY,
      teardown,
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey, true);
  };

  const positionAt = (event: { clientX: number; clientY: number; currentTarget: HTMLElement }, key: K) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return horizontal ? cellDropPositionAt(event.clientX, rect) : dropPositionAt(event.clientY, rect, canDropInside?.(key) ?? false);
  };

  const getRowProps = (key: K): RowDragProps => ({
    onPointerDown: (event) => {
      if (!enabled || event.button !== 0 || gestureRef.current) return;
      begin(event, key);
    },
    onPointerMove: (event) => {
      const keys = draggingRef.current;
      if (keys === undefined || !onDrop) return;
      const position = positionAt(event, key);
      aim(allowed(keys, key, position) ? { key, position } : undefined);
    },
    onPointerLeave: () => {
      if (draggingRef.current !== undefined && targetRef.current?.key === key) aim(undefined);
    },
    onDragOver: (event) => {
      if (!onDrop || draggingRef.current !== undefined || !event.dataTransfer.types.includes(ITEMS_DRAG_TYPE)) return;
      if (latest.current.scrollRef?.current) autoScrollOnDrag(latest.current.scrollRef.current, event.clientY);
      const position = positionAt(event, key);
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      aim({ key, position });
    },
    onDragLeave: (event) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      if (targetRef.current?.key === key) aim(undefined);
    },
    onDrop: (event) => {
      const target = targetRef.current;
      if (!onDrop || target?.key !== key) return;
      const keys = getDragKeys<K>(event.dataTransfer);
      event.preventDefault();
      if (keys && allowed(keys, key, target.position)) onDrop({ keys, target: key, position: target.position });
      aim(undefined);
    },
  });

  return { dropTarget, dragging, getRowProps };
}
