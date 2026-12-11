import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

export interface VirtualRowsOptions {
  /** How many rows there are. */
  readonly count: number;
  /** The scrolling element the rows sit in. */
  readonly scrollRef: RefObject<HTMLElement | null>;
  /** Each row's height in px, or its estimate when `measure` is on. Default 28. */
  readonly rowHeight?: number | ((index: number) => number);
  /** Measure rendered rows (give each its `measureRef`) and use the real heights from then on. Default false. */
  readonly measure?: boolean;
  /** Extra rows rendered above and below the visible ones. Default 6. */
  readonly overscan?: number;
}

export interface VirtualRow {
  readonly index: number;
  /** The row's top in px from the top of the content. */
  readonly start: number;
  readonly size: number;
}

export type ScrollAlign = "nearest" | "start" | "center" | "end";

export interface VirtualRows {
  /** The rows to render now: the visible ones plus the overscan. */
  readonly rows: readonly VirtualRow[];
  /** The full content height in px: size an inner element to it and place each row at its `start`. */
  readonly totalHeight: number;
  /** How many fixed-height rows fit in the viewport (the PageUp/PageDown step). */
  readonly pageSize: number;
  /** A ref callback for row `index` when `measure` is on; it reports the row's real height. */
  readonly measureRef: (index: number) => (element: HTMLElement | null) => void;
  /** Scrolls row `index` into view. Default "nearest": only as far as needed. */
  readonly scrollToIndex: (index: number, align?: ScrollAlign) => void;
}

function lowerBound(offsets: Float64Array, value: number): number {
  let lo = 0;
  let hi = offsets.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- mid is inside the array.
    if (offsets[mid]! <= value) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/**
 * Row virtualization for long lists and trees: only the rows in view (plus a few) render, placed absolutely inside
 * an element `totalHeight` tall. Rows are a fixed height, a height per index, or measured after they render.
 */
export function useVirtualRows({ count, scrollRef, rowHeight = 28, measure = false, overscan = 6 }: VirtualRowsOptions): VirtualRows {
  const [viewport, setViewport] = useState({ top: 0, height: 0 });
  const measured = useRef(new Map<number, number>());
  const [version, setVersion] = useState(0);
  const observers = useRef(new Map<number, { element: HTMLElement; observer: ResizeObserver }>());

  const estimate = useCallback((index: number) => (typeof rowHeight === "number" ? rowHeight : rowHeight(index)), [rowHeight]);

  const offsets = useMemo(() => {
    const out = new Float64Array(count + 1);
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- i is inside the count + 1 entries.
    for (let i = 0; i < count; i++) out[i + 1] = out[i]! + (measure ? (measured.current.get(i) ?? estimate(i)) : estimate(i));
    return out;
  }, [count, estimate, measure, version]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => { setViewport((old) => (old.top === element.scrollTop && old.height === element.clientHeight ? old : { top: element.scrollTop, height: element.clientHeight })); };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    observer?.observe(element);
    return () => {
      element.removeEventListener("scroll", update);
      observer?.disconnect();
    };
  }, [scrollRef]);

  useLayoutEffect(
    () => () => {
      for (const { observer } of observers.current.values()) observer.disconnect();
      observers.current.clear();
    },
    [],
  );

  const totalHeight = offsets[count] ?? 0;
  const rows: VirtualRow[] = [];
  if (count > 0) {
    const first = Math.max(0, lowerBound(offsets, viewport.top) - overscan);
    const lastVisible = lowerBound(offsets, viewport.top + Math.max(viewport.height, 1));
    const last = Math.min(count - 1, lastVisible + overscan);
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- first..last + 1 are inside the count + 1 offsets.
    for (let i = first; i <= last; i++) rows.push({ index: i, start: offsets[i]!, size: offsets[i + 1]! - offsets[i]! });
  }

  const measureRef = useCallback(
    (index: number) => (element: HTMLElement | null) => {
      if (!measure) return;
      const current = observers.current.get(index);
      if (current?.element === element) return;
      current?.observer.disconnect();
      observers.current.delete(index);
      if (!element || typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(() => {
        const height = element.offsetHeight;
        if (height > 0 && measured.current.get(index) !== height) {
          measured.current.set(index, height);
          setVersion((v) => v + 1);
        }
      });
      observer.observe(element);
      observers.current.set(index, { element, observer });
    },
    [measure],
  );

  const offsetsRef = useRef(offsets);
  offsetsRef.current = offsets;

  const scrollToIndex = useCallback(
    (index: number, align: ScrollAlign = "nearest") => {
      const element = scrollRef.current;
      const all = offsetsRef.current;
      if (!element || index < 0 || index >= all.length - 1) return;
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- index and index + 1 were bounds-checked above.
      const top = all[index]!;
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- index and index + 1 were bounds-checked above.
      const bottom = all[index + 1]!;
      const view = element.clientHeight;
      let target = element.scrollTop;
      if (align === "start") target = top;
      else if (align === "end") target = bottom - view;
      else if (align === "center") target = top - (view - (bottom - top)) / 2;
      else if (top < element.scrollTop) target = top;
      else if (bottom > element.scrollTop + view) target = bottom - view;
      if (target !== element.scrollTop) element.scrollTop = Math.max(0, target);
    },
    [scrollRef],
  );

  const pageSize = Math.max(1, Math.floor(viewport.height / Math.max(estimate(0), 1)));

  return { rows, totalHeight, pageSize, measureRef, scrollToIndex };
}
