import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { cx } from "../../cx.js";

export interface ResizeHandleProps {
  /** The direction of the handle's line: "vertical" sits between side-by-side panes. */
  readonly orientation: "vertical" | "horizontal";
  /** The size it controls, in the owner's unit (px or %). */
  readonly value: number;
  readonly min: number;
  readonly max: number;
  /** One arrow key press, in the owner's unit. */
  readonly step: number;
  /** Pixels per unit of `value`, read when a drag starts. */
  readonly scale: () => number;
  /** The size grows as the pointer moves left or up (a pane on the end side). */
  readonly invert?: boolean;
  readonly onResize: (value: number) => void;
  /** Enter: collapse or restore the pane. */
  readonly onToggle?: () => void;
  readonly label: string;
  /** The id of the pane it sizes. */
  readonly controls?: string;
  readonly className?: string;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * The window-splitter separator Splitter and Sidebar share: drag to resize, arrows move it by `step`, Home and End
 * jump to the limits, Enter collapses or restores (the WAI-ARIA window splitter pattern).
 */
export function ResizeHandle({ orientation, value, min, max, step, scale, invert = false, onResize, onToggle, label, controls, className }: ResizeHandleProps) {
  const drag = useRef<{ start: number; value: number; scale: number } | undefined>(undefined);
  const sign = invert ? -1 : 1;
  const coordinate = (event: PointerEvent) => (orientation === "vertical" ? event.clientX : event.clientY);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.focus();
    drag.current = { start: coordinate(event), value, scale: scale() || 1 };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    onResize(clamp(d.value + (sign * (coordinate(event) - d.start)) / d.scale, min, max));
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = undefined;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const [less, more] = orientation === "vertical" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    let next: number | undefined;
    if (event.key === less) next = value - sign * step;
    else if (event.key === more) next = value + sign * step;
    else if (event.key === "Home") next = min;
    else if (event.key === "End") next = max;
    else if (event.key === "Enter" && onToggle) {
      event.preventDefault();
      onToggle();
      return;
    }
    if (next === undefined) return;
    event.preventDefault();
    onResize(clamp(next, min, max));
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation={orientation}
      aria-label={label}
      aria-controls={controls}
      aria-valuenow={Math.round(value)}
      aria-valuemin={Math.round(min)}
      aria-valuemax={Math.round(max)}
      className={cx("ma-resize-handle", `ma-resize-handle--${orientation}`, className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
    />
  );
}
