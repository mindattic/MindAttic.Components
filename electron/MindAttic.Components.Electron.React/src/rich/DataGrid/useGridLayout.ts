import { useCallback, useMemo } from "react";
import { usePersistedState } from "../../hooks/usePersistedState.js";
import { DEFAULT_COLUMN_WIDTH, DEFAULT_MIN_COLUMN_WIDTH, type DataGridColumn } from "./columns.js";
import { moveColumn } from "./columnReorder.js";

/** The saved part of a grid's columns: their order by key and the widths the user set. */
export interface GridLayout {
  readonly order: readonly string[];
  readonly widths: Readonly<Record<string, number>>;
}

export interface GridLayoutState<R> {
  /** The columns in the user's order (new columns after the saved ones). */
  readonly columns: readonly DataGridColumn<R>[];
  /** Each shown column's width in px, in `columns` order. */
  readonly widths: readonly number[];
  readonly setWidth: (key: string, width: number) => void;
  /** Moves a column to `toIndex` in the shown order. */
  readonly move: (key: string, toIndex: number) => void;
  /** Back to the columns' own order and widths. */
  readonly reset: () => void;
}

const EMPTY: GridLayout = { order: [], widths: {} };

/** Storage that keeps nothing, for grids with no persist key. */
const NO_STORAGE: Storage = {
  length: 0,
  clear: () => undefined,
  getItem: () => null,
  key: () => null,
  removeItem: () => undefined,
  setItem: () => undefined,
};

export function columnWidth<R>(column: DataGridColumn<R>, saved?: number): number {
  return Math.max(column.minWidth ?? DEFAULT_MIN_COLUMN_WIDTH, saved ?? column.width ?? DEFAULT_COLUMN_WIDTH);
}

/** Applies a saved layout to the current columns: saved keys first in their order, then any new columns. */
export function applyGridLayout<R>(columns: readonly DataGridColumn<R>[], layout: GridLayout): DataGridColumn<R>[] {
  const byKey = new Map(columns.map((c) => [c.key, c]));
  const saved = layout.order.filter((key) => byKey.has(key));
  const known = new Set(saved);
  return [...saved.map((key) => byKey.get(key)!), ...columns.filter((c) => !known.has(c.key))];
}

/**
 * A DataGrid's column order and widths, saved under `persistKey` through usePersistedState (kept for the session
 * only without one), and matched to the current columns on every render so added or removed columns just work.
 */
export function useGridLayout<R>(columns: readonly DataGridColumn<R>[], persistKey?: string): GridLayoutState<R> {
  const [layout, setLayout] = usePersistedState<GridLayout>(persistKey ?? "ma.datagrid", EMPTY, persistKey ? {} : { storage: NO_STORAGE });
  const safe = layout && Array.isArray(layout.order) && layout.widths ? layout : EMPTY;
  const shown = useMemo(() => applyGridLayout(columns, safe), [columns, safe]);
  const widths = useMemo(() => shown.map((c) => columnWidth(c, safe.widths[c.key])), [shown, safe]);

  const setWidth = useCallback(
    (key: string, width: number) => {
      const column = columns.find((c) => c.key === key);
      if (!column) return;
      setLayout((old) => ({ ...old, widths: { ...old.widths, [key]: Math.round(columnWidth(column, width)) } }));
    },
    [columns, setLayout],
  );

  const move = useCallback(
    (key: string, toIndex: number) => {
      setLayout((old) => ({ ...old, order: moveColumn(applyGridLayout(columns, old).map((c) => c.key), key, toIndex) }));
    },
    [columns, setLayout],
  );

  const reset = useCallback(() => setLayout(EMPTY), [setLayout]);

  return { columns: shown, widths, setWidth, move, reset };
}
