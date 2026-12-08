import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { cx } from "../../cx.js";

export interface FollowTailState {
  /** The newest row is being kept in view. */
  readonly following: boolean;
  /** Rows added since following stopped. */
  readonly newRows: number;
  /** Scrolls to the newest row and follows again. */
  readonly jump: () => void;
}

const atBottom = (element: HTMLElement) => element.scrollHeight - element.scrollTop - element.clientHeight <= 4;

/**
 * Keeps a scrolling list pinned to its newest row as `count` grows, until the user scrolls away from the bottom;
 * scrolling back to the bottom (or jump) follows again.
 */
export function useFollowTail(
  scrollRef: RefObject<HTMLElement | null>,
  count: number,
  enabled = true,
  onFollowChange?: (following: boolean) => void,
): FollowTailState {
  const [following, setFollowing] = useState(enabled);
  const [seen, setSeen] = useState(count);
  const latest = useRef({ count, following, onFollowChange });
  latest.current = { count, following, onFollowChange };

  const change = useCallback((next: boolean) => {
    if (latest.current.following === next) return;
    latest.current.following = next;
    if (!next) setSeen(latest.current.count);
    setFollowing(next);
    latest.current.onFollowChange?.(next);
  }, []);

  useEffect(() => {
    change(enabled);
  }, [enabled, change]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !enabled) return;
    const onScroll = () => change(atBottom(element));
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, [scrollRef, enabled, change]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (element && following) element.scrollTop = element.scrollHeight;
  }, [scrollRef, count, following]);

  const jump = useCallback(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
    change(true);
  }, [scrollRef, change]);

  return { following, newRows: following ? 0 : Math.max(0, count - seen), jump };
}

export interface FollowTailProps {
  /** Rows added since following stopped; shown on the button when above 0. */
  readonly newRows: number;
  readonly onJump: () => void;
  /** Default "Jump to latest". */
  readonly label?: string;
  readonly className?: string;
}

/** The "jump to latest" button a LogView shows while the user has scrolled up from the newest row. */
export function FollowTail({ newRows, onJump, label = "Jump to latest", className }: FollowTailProps) {
  return (
    <button type="button" className={cx("ma-logview__jump", className)} onClick={onJump}>
      <span aria-hidden="true" className="ma-logview__jump-arrow">
        {"↓"}
      </span>
      {label}
      {newRows > 0 && <span className="ma-logview__jump-count">{newRows > 999 ? "999+" : newRows} new</span>}
    </button>
  );
}
