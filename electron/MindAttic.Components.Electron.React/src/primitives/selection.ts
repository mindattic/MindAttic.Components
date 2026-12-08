import { useCallback, useRef } from "react";
import { useControllableState } from "../useControllableState.js";

/** none: nothing selects; single: one item; multiple: Ctrl toggles, Shift selects a range from the anchor. */
export type SelectionMode = "none" | "single" | "multiple";

/** How a pointer or key press selects: replace the selection, toggle one key, or extend a range from the anchor. */
export interface SelectModifiers {
  /** Ctrl (or Cmd): toggle the key, keeping the rest. */
  readonly toggle?: boolean;
  /** Shift: select from the anchor to the key. */
  readonly range?: boolean;
}

export interface SelectionOptions<K> {
  /** Every selectable key in display order, which a range runs along. */
  readonly keys: readonly K[];
  readonly mode?: SelectionMode;
  readonly selectedKeys?: ReadonlySet<K>;
  readonly defaultSelectedKeys?: ReadonlySet<K>;
  readonly onSelectionChange?: (keys: ReadonlySet<K>) => void;
}

export interface Selection<K> {
  readonly selectedKeys: ReadonlySet<K>;
  readonly isSelected: (key: K) => boolean;
  /** Selects `key` as a click with those modifiers would. */
  readonly select: (key: K, modifiers?: SelectModifiers) => void;
  readonly selectAll: () => void;
  readonly clear: () => void;
  /** Replaces the selection; the anchor moves to the last key given. */
  readonly setSelectedKeys: (keys: ReadonlySet<K>) => void;
}

const EMPTY: ReadonlySet<never> = new Set();

/** The keys from `from` to `to` inclusive, in `keys` order; just `to` when `from` is not among them. */
export function rangeKeys<K>(keys: readonly K[], from: K | undefined, to: K): K[] {
  const a = from === undefined ? -1 : keys.indexOf(from);
  const b = keys.indexOf(to);
  if (a < 0 || b < 0) return [to];
  return keys.slice(Math.min(a, b), Math.max(a, b) + 1);
}

/**
 * The next selection after selecting `key` with `modifiers` in `mode`, given the current one and the anchor (the
 * last key selected without Shift). Ctrl+Shift adds the range to the selection; Shift alone replaces it.
 */
export function nextSelection<K>(
  mode: SelectionMode,
  current: ReadonlySet<K>,
  keys: readonly K[],
  anchor: K | undefined,
  key: K,
  modifiers: SelectModifiers = {},
): ReadonlySet<K> {
  if (mode === "none") return current;
  if (mode === "single") return new Set([key]);
  if (modifiers.range) {
    const range = rangeKeys(keys, anchor, key);
    return modifiers.toggle ? new Set([...current, ...range]) : new Set(range);
  }
  if (modifiers.toggle) {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  }
  return new Set([key]);
}

/** Single, multi and range selection over ordered keys, controlled or owned, with a Shift anchor. */
export function useSelection<K>({ keys, mode = "single", selectedKeys, defaultSelectedKeys, onSelectionChange }: SelectionOptions<K>): Selection<K> {
  const [selected, setSelected] = useControllableState<ReadonlySet<K>>(selectedKeys, defaultSelectedKeys ?? (EMPTY as ReadonlySet<K>), onSelectionChange);
  const anchor = useRef<K | undefined>(undefined);
  const latest = useRef({ selected, keys, mode });
  latest.current = { selected, keys, mode };

  const select = useCallback(
    (key: K, modifiers: SelectModifiers = {}) => {
      const { selected: current, keys: all, mode: m } = latest.current;
      if (m === "none") return;
      const next = nextSelection(m, current, all, anchor.current, key, modifiers);
      if (!modifiers.range || anchor.current === undefined) anchor.current = key;
      setSelected(next);
    },
    [setSelected],
  );

  const setSelectedKeys = useCallback(
    (next: ReadonlySet<K>) => {
      anchor.current = [...next].at(-1);
      setSelected(next);
    },
    [setSelected],
  );

  return {
    selectedKeys: selected,
    isSelected: (key) => selected.has(key),
    select,
    selectAll: () => mode === "multiple" && setSelected(new Set(keys)),
    clear: () => setSelected(EMPTY as ReadonlySet<K>),
    setSelectedKeys,
  };
}
