import type { PointerEvent as ReactPointerEvent } from "react";

/** The px one Alt+Left/Right step resizes the active column by. */
export const RESIZE_STEP = 16;

/**
 * Starts a column resize from a pointer press on its grip: the width follows the pointer (never under `minWidth`)
 * through `onWidth` until release; Esc puts the starting width back.
 */
export function startColumnResize(event: ReactPointerEvent<HTMLElement>, startWidth: number, minWidth: number, onWidth: (width: number) => void): void {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const startX = event.clientX;
  const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
  const move = (e: PointerEvent) => onWidth(Math.max(minWidth, startWidth + (rtl ? startX - e.clientX : e.clientX - startX)));
  const end = () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("keydown", cancel);
    document.body.classList.remove("ma-datagrid-resizing");
  };
  const cancel = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    onWidth(startWidth);
    end();
  };
  document.body.classList.add("ma-datagrid-resizing");
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("keydown", cancel);
}
