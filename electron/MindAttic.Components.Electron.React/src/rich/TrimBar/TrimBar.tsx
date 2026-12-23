import { useRef, type ComponentPropsWithRef, type KeyboardEvent, type PointerEvent } from "react";
import { cx } from "../../cx.js";
import { useControllableState } from "../../useControllableState.js";
import {
  NO_TRIM,
  describeTrim,
  formatTrimTime,
  keptRange,
  markTrim,
  moveTrimHandle,
  type TrimHandle,
  type TrimRange,
} from "./trimRange.js";

export interface TrimBarProps extends Omit<ComponentPropsWithRef<"div">, "children" | "onChange" | "defaultValue"> {
  /** The file's length in seconds. The bar is disabled until it is known (0 or NaN, as a media element reports it). */
  readonly duration: number;
  /** The marks, in seconds. */
  readonly value?: TrimRange;
  readonly defaultValue?: TrimRange;
  /** Called for every step of a drag, for every key that moves a mark, and when I, O or Delete sets or clears one. */
  readonly onChange?: (value: TrimRange) => void;
  /** The playback position in seconds: draws the playhead, and I and O mark there. */
  readonly position?: number;
  /** Makes the timeline a seek bar: clicking or dragging it, or arrow keys on the playhead, ask for this position. */
  readonly onSeek?: (seconds: number) => void;
  /** The shortest range a drag or a key can leave, in seconds. Default 0. */
  readonly minLength?: number;
  /** One arrow key press, in seconds. Default 0.1. */
  readonly step?: number;
  /** One Shift+arrow, PageUp or PageDown press, in seconds. Default 1. */
  readonly largeStep?: number;
  /** Shows the kept range and the playback position under the timeline. Default true. */
  readonly showTimes?: boolean;
  /** Default mm:ss.fff, with hours from an hour up. */
  readonly formatTime?: (seconds: number) => string;
  /** Marks can't be moved, e.g. while a cut runs or without ffmpeg. Seeking stays on. */
  readonly disabled?: boolean;
}

/**
 * In and out marks over a media timeline (WPF Media.Viewer's TrimBar and TrimMarks), for video and songs. Drag a
 * handle, or focus it and use the arrows, PageUp and PageDown, Home and End; Delete clears its mark. With focus in the
 * bar, I and O mark the start and end at the playhead. Marks are whole milliseconds and never cross. It only reports
 * the marks and seeks: the app owns the player, so any player that has a position and a duration works.
 */
export function TrimBar({
  duration,
  value,
  defaultValue = NO_TRIM,
  onChange,
  position,
  onSeek,
  minLength = 0,
  step = 0.1,
  largeStep = 1,
  showTimes = true,
  formatTime = formatTrimTime,
  disabled = false,
  className,
  onKeyDown,
  ...rest
}: TrimBarProps) {
  const [range, setRange] = useControllableState(value, defaultValue, onChange);
  const rail = useRef<HTMLDivElement | null>(null);
  const playhead = useRef<HTMLDivElement | null>(null);
  /** The handle being dragged, and how far from its centre it was grabbed, in pixels. */
  const drag = useRef<{ readonly handle: TrimHandle; readonly offset: number } | undefined>(undefined);
  const seeking = useRef(false);

  const known = Number.isFinite(duration) && duration > 0;
  const editable = known && !disabled;
  const seekable = known && onSeek !== undefined;
  const { from, to } = keptRange(range, duration);
  const now = position === undefined || !known ? undefined : Math.min(duration, Math.max(0, position));
  const percent = (seconds: number) => (known ? `${String(Math.min(1, Math.max(0, seconds / duration)) * 100)}%` : "0%");

  const change = (next: TrimRange) => {
    if (next.in !== range.in || next.out !== range.out) setRange(next);
  };
  const move = (handle: TrimHandle, at: number) => {
    change(moveTrimHandle(range, handle, at, duration, minLength));
  };
  const seek = (at: number) => onSeek?.(Math.min(duration, Math.max(0, at)));

  /** The time under a pointer, or undefined before the timeline has a width. */
  const timeAt = (clientX: number) => {
    const box = rail.current?.getBoundingClientRect();
    return box && box.width > 0 ? Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * duration : undefined;
  };

  /** Where an arrow, PageUp, PageDown, Home or End takes a time, or undefined for another key. */
  const keyTarget = (event: KeyboardEvent, at: number) => {
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        return at - (event.shiftKey ? largeStep : step);
      case "ArrowRight":
      case "ArrowUp":
        return at + (event.shiftKey ? largeStep : step);
      case "PageDown":
        return at - largeStep;
      case "PageUp":
        return at + largeStep;
      case "Home":
        return 0;
      case "End":
        return duration;
      default:
        return undefined;
    }
  };

  const take = (event: KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const onBarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
    const key = event.key.toLowerCase();
    if ((key !== "i" && key !== "o") || !editable || now === undefined) return;
    take(event);
    change(markTrim(range, key === "i" ? "in" : "out", now, duration, minLength));
  };

  const release = (event: PointerEvent<HTMLDivElement>) => {
    drag.current = undefined;
    seeking.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const renderHandle = (handle: TrimHandle) => {
    const at = handle === "in" ? from : to;
    const set = range[handle] !== null;
    const gap = Math.max(0, minLength);
    return (
      <div
        role="slider"
        tabIndex={editable ? 0 : -1}
        aria-label={handle === "in" ? "Start of the kept range" : "End of the kept range"}
        aria-valuemin={handle === "in" ? 0 : Math.min(to, from + gap)}
        aria-valuemax={handle === "in" ? Math.max(from, to - gap) : duration}
        aria-valuenow={at}
        aria-valuetext={set ? formatTime(at) : `${formatTime(at)}, not set`}
        aria-disabled={!editable || undefined}
        title={
          handle === "in"
            ? "Start of the kept range: drag to move it (I sets it at the playhead)"
            : "End of the kept range: drag to move it (O sets it at the playhead)"
        }
        className={cx(
          "ma-trimbar__handle",
          `ma-trimbar__handle--${handle}`,
          !set && "ma-trimbar__handle--unset",
          // Where the two meet, the one with room to move away is on top.
          handle === "in" && from > duration / 2 && "ma-trimbar__handle--raised",
        )}
        style={{ left: percent(at) }}
        onPointerDown={(event) => {
          if (event.button !== 0 || !editable) return;
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.setPointerCapture(event.pointerId);
          event.currentTarget.focus();
          const box = event.currentTarget.getBoundingClientRect();
          drag.current = { handle, offset: event.clientX - (box.left + box.width / 2) };
        }}
        onPointerMove={(event) => {
          if (drag.current?.handle !== handle || !editable) return;
          const time = timeAt(event.clientX - drag.current.offset);
          if (time !== undefined) move(handle, time);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onKeyDown={(event) => {
          if (!editable || event.ctrlKey || event.altKey || event.metaKey) return;
          if (event.key === "Delete" || event.key === "Backspace") {
            take(event);
            change({ ...range, [handle]: null });
            return;
          }
          const next = keyTarget(event, at);
          if (next === undefined) return;
          take(event);
          move(handle, next);
        }}
      />
    );
  };

  return (
    <div
      role="group"
      aria-label="Trim"
      {...rest}
      className={cx("ma-trimbar", !editable && "ma-trimbar--disabled", seekable && "ma-trimbar--seekable", className)}
      onKeyDown={onBarKeyDown}
    >
      <div
        className="ma-trimbar__track"
        onPointerDown={(event) => {
          if (event.button !== 0 || !seekable) return;
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          playhead.current?.focus();
          seeking.current = true;
          const time = timeAt(event.clientX);
          if (time !== undefined) seek(time);
        }}
        onPointerMove={(event) => {
          if (!seeking.current || !seekable) return;
          const time = timeAt(event.clientX);
          if (time !== undefined) seek(time);
        }}
        onPointerUp={release}
        onPointerCancel={release}
      >
        <div ref={rail} className="ma-trimbar__rail">
          {known && (
            <>
              <div className="ma-trimbar__kept" style={{ left: percent(from), width: percent(Math.max(0, to - from)) }} />
              {now !== undefined && (
                <div
                  ref={playhead}
                  className="ma-trimbar__playhead"
                  style={{ left: percent(now) }}
                  {...(seekable
                    ? {
                        role: "slider",
                        tabIndex: 0,
                        "aria-label": "Playback position",
                        "aria-valuemin": 0,
                        "aria-valuemax": duration,
                        "aria-valuenow": now,
                        "aria-valuetext": formatTime(now),
                      }
                    : { "aria-hidden": true })}
                  onKeyDown={(event) => {
                    if (!seekable || event.ctrlKey || event.altKey || event.metaKey) return;
                    const next = keyTarget(event, now);
                    if (next === undefined) return;
                    take(event);
                    seek(next);
                  }}
                />
              )}
              {renderHandle("in")}
              {renderHandle("out")}
            </>
          )}
        </div>
      </div>
      {showTimes && (
        <div className="ma-trimbar__times">
          <span>{describeTrim(range, duration, formatTime)}</span>
          {now !== undefined && (
            <span>
              {formatTime(now)} / {formatTime(duration)}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
