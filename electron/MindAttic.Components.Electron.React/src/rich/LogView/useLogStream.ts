import { useEffect, useRef, useState } from "react";
import { useBridge } from "../../hooks/BridgeProvider.js";
import type { LogRow } from "./filter.js";
import { createLogStore, useLogRows, type LogStore } from "./logStore.js";

export interface LogStreamOptions<R extends LogRow, P> {
  /** A host event (without the `event.` prefix) whose every payload brings one or more rows. */
  readonly event?: string;
  /** A host state path holding the row list; each snapshot or patch replaces the rows. */
  readonly statePath?: string;
  /** Turns a payload (or the state value) into rows. Default: the payload is a row or an array of rows. */
  readonly map?: (payload: P) => R | readonly R[] | undefined;
  /** The most rows kept. Default 10,000. */
  readonly maxRows?: number;
}

export interface LogStream<R extends LogRow> {
  /** For LogView's `rows`. */
  readonly rows: readonly R[];
  /** Adds rows from elsewhere (batched per frame like the host's). */
  readonly append: (rows: R | readonly R[]) => void;
  readonly clear: () => void;
  readonly store: LogStore<R>;
}

/**
 * Log rows streamed from the host over the Bridge: from an event (each payload appended) or a state path (each
 * snapshot replacing the rows), or both. Appends are batched per animation frame and bounded to `maxRows`; must be
 * called under a BridgeProvider.
 */
export function useLogStream<R extends LogRow = LogRow, P = unknown>({ event, statePath, map, maxRows }: LogStreamOptions<R, P>): LogStream<R> {
  const { bridge, api } = useBridge();
  const [store] = useState(() => createLogStore<R>({ maxRows }));
  const mapRef = useRef(map);
  mapRef.current = map;
  const toRows = (payload: unknown): readonly R[] => {
    const mapped = mapRef.current ? mapRef.current(payload as P) : (payload as R | readonly R[] | undefined);
    if (mapped == null) return [];
    return Array.isArray(mapped) ? (mapped as readonly R[]) : [mapped as R];
  };
  const toRowsRef = useRef(toRows);
  toRowsRef.current = toRows;

  useEffect(() => {
    if (!event) return;
    return api.on(event as never, (payload) => store.append(toRowsRef.current(payload)));
  }, [api, event, store]);

  useEffect(() => {
    if (!statePath) return;
    const read = () => store.replace(toRowsRef.current(bridge.mirror.get(statePath)));
    read();
    return api.state(statePath as never, read);
  }, [api, bridge, statePath, store]);

  const rows = useLogRows(store);
  return { rows, append: store.append, clear: store.clear, store };
}
