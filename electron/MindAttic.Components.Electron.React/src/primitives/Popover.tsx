import { useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type RefObject } from "react";
import { cx } from "../cx.js";
import { mergeRefs } from "../mergeRefs.js";
import { Portal } from "../Portal.js";

export type PopoverSide = "bottom" | "top";
export type PopoverAlign = "start" | "end";

export interface PopoverProps extends ComponentPropsWithRef<"div"> {
  /** The element the popover hangs from. */
  readonly anchor: RefObject<HTMLElement | null>;
  readonly open: boolean;
  /** Called on Escape and on a pointer press outside both the popover and its anchor. */
  readonly onClose?: () => void;
  /** The preferred side; it flips to the other one when that has more room. Default "bottom". */
  readonly side?: PopoverSide;
  /** Default "start" (left edges lined up). */
  readonly align?: PopoverAlign;
  /** Gap to the anchor in px. Default 4. */
  readonly offset?: number;
  /** At least as wide as the anchor. Default true. */
  readonly matchWidth?: boolean;
}

interface Placement {
  readonly top: number;
  readonly left: number;
  readonly minWidth: number | undefined;
  readonly maxHeight: number;
  readonly side: PopoverSide;
}

const MARGIN = 8;

function place(anchor: HTMLElement, popover: HTMLElement, side: PopoverSide, align: PopoverAlign, offset: number, matchWidth: boolean): Placement {
  const a = anchor.getBoundingClientRect();
  const height = popover.scrollHeight;
  const width = Math.max(popover.offsetWidth, matchWidth ? a.width : 0);
  const below = window.innerHeight - a.bottom - offset - MARGIN;
  const above = a.top - offset - MARGIN;
  const preferred = side === "bottom" ? below : above;
  const other = side === "bottom" ? above : below;
  const flipped = height > preferred && other > preferred ? (side === "bottom" ? "top" : "bottom") : side;
  const room = flipped === "bottom" ? below : above;
  const shown = Math.min(height, room);
  const top = flipped === "bottom" ? a.bottom + offset : a.top - offset - shown;
  let left = align === "start" ? a.left : a.right - width;
  left = Math.max(MARGIN, Math.min(left, window.innerWidth - width - MARGIN));
  return { top, left, minWidth: matchWidth ? a.width : undefined, maxHeight: Math.max(room, 0), side: flipped };
}

/**
 * A floating panel in a portal, positioned against an anchor with fixed coordinates: it flips above the anchor
 * when there is more room there, stays inside the window, follows scroll and resize, and closes on Escape or an
 * outside press. Select, Combo and menus build on it.
 */
export function Popover({
  anchor,
  open,
  onClose,
  side = "bottom",
  align = "start",
  offset = 4,
  matchWidth = true,
  className,
  style,
  ref,
  children,
  ...rest
}: PopoverProps) {
  const own = useRef<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<Placement | undefined>(undefined);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useLayoutEffect(() => {
    if (!open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a closed popover drops its measured placement so the next open measures afresh.
      setPlacement(undefined);
      return;
    }
    const update = () => {
      if (anchor.current && own.current) setPlacement(place(anchor.current, own.current, side, align, offset, matchWidth));
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(update);
    if (own.current) observer?.observe(own.current);
    if (anchor.current) observer?.observe(anchor.current);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
      observer?.disconnect();
    };
  }, [open, anchor, side, align, offset, matchWidth]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (own.current?.contains(target) || anchor.current?.contains(target)) return;
      onCloseRef.current?.();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      onCloseRef.current?.();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, anchor]);

  if (!open) return null;

  const position: CSSProperties = placement
    ? { top: placement.top, left: placement.left, minWidth: placement.minWidth, maxHeight: placement.maxHeight }
    : { top: 0, left: 0, visibility: "hidden" };

  return (
    <Portal>
      <div
        {...rest}
        ref={mergeRefs(own, ref)}
        data-side={placement?.side ?? side}
        className={cx("ma-popover", className)}
        style={{ ...style, ...position }}
      >
        {children}
      </div>
    </Portal>
  );
}
