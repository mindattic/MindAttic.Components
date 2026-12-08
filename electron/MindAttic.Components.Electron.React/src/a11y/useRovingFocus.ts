import { useCallback, useRef, useState, type KeyboardEvent } from "react";

export type RovingOrientation = "horizontal" | "vertical" | "both";

/**
 * The next enabled index from `from` moving by `step` (+1 or -1), wrapping when `loop`; `from` itself when nothing
 * else is enabled. Pass -1 with step +1 (or `count` with step -1) to find the first (or last) enabled index.
 */
export function nextEnabledIndex(
  from: number,
  step: 1 | -1,
  count: number,
  loop: boolean,
  isDisabled: (index: number) => boolean = () => false,
): number {
  let index = from;
  for (let tries = 0; tries < count; tries++) {
    index += step;
    if (index < 0 || index >= count) {
      if (!loop) return from;
      index = (index + count) % count;
    }
    if (!isDisabled(index)) return index;
  }
  return from;
}

export interface RovingFocusOptions {
  /** How many items the group has. */
  readonly count: number;
  /** Which arrows move: left/right, up/down, or both. Default "horizontal". */
  readonly orientation?: RovingOrientation;
  /** Wrap from the last item to the first and back. Default true. */
  readonly loop?: boolean;
  /** Controlled active index; leave it out to let the hook own it. */
  readonly activeIndex?: number;
  readonly defaultActiveIndex?: number;
  readonly onActiveIndexChange?: (index: number) => void;
  /** Disabled items are skipped by arrows, Home and End. */
  readonly isDisabled?: (index: number) => boolean;
}

export interface RovingItemProps {
  readonly ref: (element: HTMLElement | null) => void;
  readonly tabIndex: 0 | -1;
  readonly onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  readonly onFocus: () => void;
}

export interface RovingFocus {
  readonly activeIndex: number;
  /** Makes `index` the tab stop and focuses it. */
  readonly focusItem: (index: number) => void;
  /** Spread on item `index`: one tab stop for the group, arrows, Home and End move between items. */
  readonly getItemProps: (index: number) => RovingItemProps;
}

const KEYS: Record<RovingOrientation, { readonly prev: readonly string[]; readonly next: readonly string[] }> = {
  horizontal: { prev: ["ArrowLeft"], next: ["ArrowRight"] },
  vertical: { prev: ["ArrowUp"], next: ["ArrowDown"] },
  both: { prev: ["ArrowLeft", "ArrowUp"], next: ["ArrowRight", "ArrowDown"] },
};

/**
 * Roving tabindex (WAI-ARIA APG): the group is one tab stop, and arrow keys, Home and End move focus between its
 * items. Toolbars, radio groups, tab lists and menus use it.
 */
export function useRovingFocus({
  count,
  orientation = "horizontal",
  loop = true,
  activeIndex: controlled,
  defaultActiveIndex = 0,
  onActiveIndexChange,
  isDisabled,
}: RovingFocusOptions): RovingFocus {
  const [own, setOwn] = useState(defaultActiveIndex);
  const items = useRef<(HTMLElement | null)[]>([]);
  const raw = controlled ?? own;
  const activeIndex = count === 0 ? -1 : isDisabled?.(raw) || raw >= count ? nextEnabledIndex(-1, 1, count, false, isDisabled) : raw;

  const focusItem = useCallback(
    (index: number) => {
      if (index < 0 || index >= count) return;
      if (controlled === undefined) setOwn(index);
      onActiveIndexChange?.(index);
      items.current[index]?.focus();
    },
    [count, controlled, onActiveIndexChange],
  );

  const getItemProps = (index: number): RovingItemProps => ({
    ref: (element) => {
      items.current[index] = element;
    },
    tabIndex: index === activeIndex ? 0 : -1,
    onFocus: () => {
      if (index === activeIndex) return;
      if (controlled === undefined) setOwn(index);
      onActiveIndexChange?.(index);
    },
    onKeyDown: (event) => {
      const keys = KEYS[orientation];
      let target: number | undefined;
      if (keys.next.includes(event.key)) target = nextEnabledIndex(index, 1, count, loop, isDisabled);
      else if (keys.prev.includes(event.key)) target = nextEnabledIndex(index, -1, count, loop, isDisabled);
      else if (event.key === "Home") target = nextEnabledIndex(-1, 1, count, false, isDisabled);
      else if (event.key === "End") target = nextEnabledIndex(count, -1, count, false, isDisabled);
      if (target === undefined) return;
      event.preventDefault();
      focusItem(target);
    },
  });

  return { activeIndex, focusItem, getItemProps };
}
