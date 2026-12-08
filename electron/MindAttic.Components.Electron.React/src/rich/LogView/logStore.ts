import { useSyncExternalStore } from "react";
import type { LogRow } from "./filter.js";

export interface LogStoreOptions {
  /** The most rows kept; the oldest drop out past it. Default 10,000. */
  readonly maxRows?: number;
}

export interface LogStore<R extends LogRow = LogRow> {
  /** The rows now, oldest first; a new array after every flush, the same one between flushes. */
  readonly getRows: () => readonly R[];
  /** Queues rows; every row queued in one animation frame lands in one flush. */
  readonly append: (rows: R | readonly R[]) => void;
  /** Replaces every row (e.g. a fresh snapshot from the host), dropping anything queued. */
  readonly replace: (rows: readonly R[]) => void;
  readonly clear: () => void;
  /** Calls `listener` after each flush; returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
  readonly maxRows: number;
}

const nextFrame = (callback: () => void): void => {
  if (typeof requestAnimationFrame === "undefined") setTimeout(callback, 16);
  else requestAnimationFrame(callback);
};

/**
 * An append-only, bounded row buffer for a streaming LogView: appends are batched per animation frame, so a burst
 * of a thousand rows is one re-render, and only the rows in view render after it.
 */
export function createLogStore<R extends LogRow = LogRow>({ maxRows = 10_000 }: LogStoreOptions = {}): LogStore<R> {
  const limit = Math.max(1, Math.floor(maxRows));
  let rows: readonly R[] = [];
  let pending: R[] = [];
  let scheduled = false;
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const listener of listeners) listener();
  };
  const bounded = (all: readonly R[]) => (all.length > limit ? all.slice(all.length - limit) : all);

  const flush = () => {
    scheduled = false;
    if (pending.length === 0) return;
    const queued = pending;
    pending = [];
    rows = queued.length >= limit ? queued.slice(queued.length - limit) : bounded(rows.concat(queued));
    emit();
  };

  return {
    getRows: () => rows,
    append: (added) => {
      if (Array.isArray(added)) {
        if (added.length === 0) return;
        for (const row of added as readonly R[]) pending.push(row);
      } else pending.push(added as R);
      if (scheduled) return;
      scheduled = true;
      nextFrame(flush);
    },
    replace: (all) => {
      pending = [];
      rows = bounded(all);
      emit();
    },
    clear: () => {
      pending = [];
      rows = [];
      emit();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    maxRows: limit,
  };
}

/** The store's rows, re-rendering after each flush. */
export function useLogRows<R extends LogRow>(store: LogStore<R>): readonly R[] {
  return useSyncExternalStore(store.subscribe, store.getRows, store.getRows);
}
