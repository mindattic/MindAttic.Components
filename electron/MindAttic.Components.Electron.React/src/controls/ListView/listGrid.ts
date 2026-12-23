import { useLayoutEffect, useState, type RefObject } from "react";
import { listNavigation, type ListOption } from "../../primitives/Listbox.js";

/** How many `itemWidth` px cells fit side by side in `width` px: at least one. */
export function gridColumns(width: number, itemWidth: number): number {
  return Math.max(1, Math.floor(width / Math.max(itemWidth, 1)));
}

/** The column count that fits `scrollRef`'s width, kept up as it resizes. 1 while `itemWidth` is undefined (a plain list). */
export function useGridColumns(scrollRef: RefObject<HTMLElement | null>, itemWidth: number | undefined): number {
  const [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || itemWidth === undefined) return;
    const update = () => { setColumns(gridColumns(element.clientWidth, itemWidth)); };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => { observer.disconnect(); };
  }, [scrollRef, itemWidth]);
  return itemWidth === undefined ? 1 : columns;
}

/**
 * The enabled cell one row below (`step` 1) or above (-1) in the same column, passing over disabled ones; `from` when
 * there is none. Down into a last row too short to reach the column lands on its last cell.
 */
function verticalStep<V>(options: readonly ListOption<V>[], from: number, step: 1 | -1, columns: number): number {
  const enabled = (i: number) => options[i]?.disabled !== true;
  for (let i = from + step * columns; i >= 0 && i < options.length; i += step * columns) if (enabled(i)) return i;
  const last = options.length - 1;
  const lastRow = Math.floor(last / columns);
  if (step === 1 && lastRow > Math.floor(from / columns) && last % columns < from % columns && enabled(last)) return last;
  return from;
}

/**
 * listNavigation for a grid `columns` wide: Left and Right move by cell in reading order, running on from one row to
 * the next, Up and Down by row, PageUp and PageDown by `pageRows` rows, Home and End to the first and last cell.
 */
export function gridNavigation<V>(options: readonly ListOption<V>[], active: number, key: string, columns: number, pageRows: number): number | undefined {
  if (key === "ArrowRight") return listNavigation(options, active, "ArrowDown");
  if (key === "ArrowLeft") return listNavigation(options, active, "ArrowUp");
  const step = key === "ArrowDown" || key === "PageDown" ? 1 : key === "ArrowUp" || key === "PageUp" ? -1 : undefined;
  if (step === undefined || active < 0) return listNavigation(options, active, key);
  let index = active;
  for (let i = key.startsWith("Page") ? pageRows : 1; i > 0; i--) index = verticalStep(options, index, step, columns);
  return index;
}
