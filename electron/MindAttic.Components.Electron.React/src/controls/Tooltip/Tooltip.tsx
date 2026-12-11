import {
  cloneElement,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
} from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { Portal } from "../../Portal.js";

export type TooltipSide = "top" | "bottom" | "left" | "right";

/** The props Tooltip adds to its child, which must pass them to a DOM element. */
export interface TooltipChildProps {
  ref?: Ref<HTMLElement>;
  "aria-describedby"?: string;
  onPointerEnter?: (event: PointerEvent<HTMLElement>) => void;
  onPointerLeave?: (event: PointerEvent<HTMLElement>) => void;
  onFocus?: (event: FocusEvent<HTMLElement>) => void;
  onBlur?: (event: FocusEvent<HTMLElement>) => void;
}

export interface TooltipProps {
  /** The tip; long text wraps at 420 px. */
  readonly content: ReactNode;
  /** One element that takes a ref and the pointer, focus and key handlers. */
  readonly children: ReactElement<TooltipChildProps>;
  /** The preferred side; it flips to the opposite one when that has the room and this does not. Default "top". */
  readonly side?: TooltipSide;
  /** Hover delay in ms before it shows; keyboard focus shows it at once. Default 500. */
  readonly delay?: number;
  /** Gap to the anchor in px. Default 6. */
  readonly offset?: number;
  readonly disabled?: boolean;
  readonly className?: string;
}

const MARGIN = 8;
const OPPOSITE: Record<TooltipSide, TooltipSide> = { top: "bottom", bottom: "top", left: "right", right: "left" };

function place(anchor: DOMRect, tip: HTMLElement, side: TooltipSide, offset: number): { top: number; left: number; side: TooltipSide } {
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  const room: Record<TooltipSide, number> = {
    top: anchor.top - offset - MARGIN,
    bottom: window.innerHeight - anchor.bottom - offset - MARGIN,
    left: anchor.left - offset - MARGIN,
    right: window.innerWidth - anchor.right - offset - MARGIN,
  };
  const need = (s: TooltipSide) => (s === "top" || s === "bottom" ? h : w);
  const chosen = room[side] < need(side) && room[OPPOSITE[side]] > room[side] ? OPPOSITE[side] : side;
  let top: number;
  let left: number;
  if (chosen === "top" || chosen === "bottom") {
    top = chosen === "top" ? anchor.top - offset - h : anchor.bottom + offset;
    left = anchor.left + anchor.width / 2 - w / 2;
  } else {
    left = chosen === "left" ? anchor.left - offset - w : anchor.right + offset;
    top = anchor.top + anchor.height / 2 - h / 2;
  }
  left = Math.max(MARGIN, Math.min(left, window.innerWidth - w - MARGIN));
  top = Math.max(MARGIN, Math.min(top, window.innerHeight - h - MARGIN));
  return { top, left, side: chosen };
}

/**
 * A hint for its child, as WPF's MaToolTips: shows after a hover delay or at once on keyboard focus, hides on leave,
 * blur and Esc, flips to stay on screen, wraps long text at 420 px and describes the child (aria-describedby).
 */
export function Tooltip({ content, children, side = "top", delay = 500, offset = 6, disabled = false, className }: TooltipProps) {
  const anchor = useRef<HTMLElement | null>(null);
  const tip = useRef<HTMLDivElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; side: TooltipSide } | undefined>(undefined);
  const id = useId();
  const shown = open && !disabled && content !== undefined && content !== null && content !== "";

  const clear = () => {
    if (timer.current !== undefined) clearTimeout(timer.current);
    timer.current = undefined;
  };
  const show = (wait: number) => {
    clear();
    if (wait <= 0) setOpen(true);
    else timer.current = setTimeout(() => { setOpen(true); }, wait);
  };
  const hide = () => {
    clear();
    setOpen(false);
  };
  useEffect(() => clear, []);

  useLayoutEffect(() => {
    if (!shown) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- a hidden tip forgets its place so the next showing measures again before it is seen.
      setPosition(undefined);
      return;
    }
    const update = () => {
      if (anchor.current && tip.current) setPosition(place(anchor.current.getBoundingClientRect(), tip.current, side, offset));
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [shown, side, offset, content]);

  useEffect(() => {
    if (!shown) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") hide();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.removeEventListener("keydown", onKeyDown); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hide uses only a ref and a state setter, so any render's copy does the same.
  }, [shown]);

  const child = children.props;
  const describedBy = shown ? cx(child["aria-describedby"], id) : child["aria-describedby"];
  const style: CSSProperties = position ? { top: position.top, left: position.left } : { top: 0, left: 0, visibility: "hidden" };

  return (
    <>
      {/* eslint-disable-next-line react-hooks/refs -- mergeRefs only builds a ref callback; the refs are written when React attaches it, not read here. */}
      {cloneElement(children, {
        // eslint-disable-next-line react-hooks/refs -- mergeRefs only builds a ref callback; the refs are written when React attaches it, not read here.
        ref: mergeRefs(anchor, child.ref),
        // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty string must drop the attribute too.
        "aria-describedby": describedBy || undefined,
        onPointerEnter: (event) => {
          child.onPointerEnter?.(event);
          if (event.pointerType !== "touch") show(delay);
        },
        onPointerLeave: (event) => {
          child.onPointerLeave?.(event);
          hide();
        },
        onFocus: (event) => {
          child.onFocus?.(event);
          if (event.currentTarget.matches(":focus-visible")) show(0);
        },
        onBlur: (event) => {
          child.onBlur?.(event);
          hide();
        },
      })}
      {shown && (
        <Portal>
          <div ref={tip} id={id} role="tooltip" data-side={position?.side ?? side} className={cx("ma-tooltip", className)} style={style}>
            {content}
          </div>
        </Portal>
      )}
    </>
  );
}
