import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

/** `order` with `key` moved to `toIndex` (clamped); unchanged when the key is unknown. */
export function moveColumn(order: readonly string[], key: string, toIndex: number): string[] {
  const from = order.indexOf(key);
  if (from < 0) return [...order];
  const rest = order.filter((k) => k !== key);
  const to = Math.max(0, Math.min(rest.length, toIndex));
  return [...rest.slice(0, to), key, ...rest.slice(to)];
}

/**
 * The index a dragged column lands at for a pointer at `clientX`: before the first header whose middle is right of
 * the pointer, counted without the dragged column itself.
 */
export function columnDropIndex(clientX: number, headers: readonly DOMRect[], fromIndex: number): number {
  let index = headers.length;
  for (let i = 0; i < headers.length; i++) {
    const rect = headers[i]!;
    if (clientX < rect.left + rect.width / 2) {
      index = i;
      break;
    }
  }
  return index > fromIndex ? index - 1 : index;
}

export interface ColumnReorder {
  /** The key being dragged, while a drag is on. */
  readonly dragging: string | undefined;
  /** Where it would land (an index in the shown order), while a drag is on. */
  readonly dropIndex: number | undefined;
  /** Put on each header's pointerdown (not on its resize grip or filter box). */
  readonly onHeaderPointerDown: (event: ReactPointerEvent<HTMLElement>, key: string, index: number) => void;
  /** True right after a drag ended, so the header's click does not also sort. */
  readonly justDragged: () => boolean;
}

const THRESHOLD = 5;

/**
 * Column reorder by dragging headers with the pointer: past a few px the header follows into a drop index read from
 * the header row's cells, and the drop calls `onMove(key, toIndex)`. Esc cancels.
 */
export function useColumnReorder(headerRow: { readonly current: HTMLElement | null }, onMove: (key: string, toIndex: number) => void): ColumnReorder {
  const [drag, setDrag] = useState<{ key: string; index: number } | undefined>(undefined);
  const [dropIndex, setDropIndex] = useState<number | undefined>(undefined);
  const dragged = useRef(false);

  const onHeaderPointerDown = (event: ReactPointerEvent<HTMLElement>, key: string, index: number) => {
    if (event.button !== 0 || (event.target as HTMLElement).closest("input, .ma-datagrid__resize, .ma-datagrid__filter")) return;
    const startX = event.clientX;
    let started = false;
    let target: number | undefined;
    dragged.current = false;
    const rects = () => Array.from(headerRow.current?.querySelectorAll<HTMLElement>("[role=columnheader]") ?? []).map((h) => h.getBoundingClientRect());
    const move = (e: PointerEvent) => {
      if (!started && Math.abs(e.clientX - startX) < THRESHOLD) return;
      if (!started) {
        started = true;
        setDrag({ key, index });
      }
      target = columnDropIndex(e.clientX, rects(), index);
      setDropIndex(target);
    };
    const end = (commit: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", onKey);
      if (started) {
        dragged.current = true;
        setTimeout(() => (dragged.current = false), 0);
        if (commit && target !== undefined && target !== index) onMove(key, target);
      }
      setDrag(undefined);
      setDropIndex(undefined);
    };
    const up = () => end(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      end(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", onKey);
  };

  return { dragging: drag?.key, dropIndex, onHeaderPointerDown, justDragged: () => dragged.current };
}
