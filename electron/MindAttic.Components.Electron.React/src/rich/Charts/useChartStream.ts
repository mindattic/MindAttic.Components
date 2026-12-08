import { useCallback, useEffect, useMemo, useRef, useState } from "react";

export interface ChartStreamOptions {
  /** How many points each series keeps; older ones slide out. */
  readonly window: number;
  /** How many series each pushed point carries. Default 1. */
  readonly series?: number;
}

export interface ChartStream {
  /** The x values in the window, for Chart's `x`. */
  readonly x: readonly number[];
  /** One array per series, aligned with `x`, for each ChartSeries' `data`. */
  readonly data: readonly (readonly (number | null)[])[];
  /** Appends one point (an x and a value per series) and drops the oldest once the window is full. */
  readonly push: (x: number, values: readonly (number | null)[]) => void;
  /** Empties the window. */
  readonly clear: () => void;
}

/**
 * A sliding window of points for a streaming Chart: push as often as data arrives (10 Hz is fine) and the window
 * is handed to React at most once per animation frame. The Chart gets new arrays of the same shape, so it redraws
 * its data and scrolls instead of being re-created.
 */
export function useChartStream({ window: size, series = 1 }: ChartStreamOptions): ChartStream {
  const buffer = useRef<{ x: number[]; data: (number | null)[][] }>({ x: [], data: [] });
  const frame = useRef<number | undefined>(undefined);
  const [snapshot, setSnapshot] = useState<{ x: readonly number[]; data: readonly (readonly (number | null)[])[] }>(() => ({
    x: [],
    data: Array.from({ length: series }, () => []),
  }));

  const flush = useCallback(() => {
    frame.current = undefined;
    const { x, data } = buffer.current;
    setSnapshot({ x: x.slice(), data: data.map((d) => d.slice()) });
  }, []);

  const schedule = useCallback(() => {
    if (frame.current !== undefined) return;
    frame.current = typeof requestAnimationFrame === "undefined" ? (setTimeout(flush, 16) as unknown as number) : requestAnimationFrame(flush);
  }, [flush]);

  useEffect(
    () => () => {
      if (frame.current === undefined) return;
      if (typeof cancelAnimationFrame === "undefined") clearTimeout(frame.current);
      else cancelAnimationFrame(frame.current);
    },
    [],
  );

  useEffect(() => {
    const b = buffer.current;
    while (b.data.length < series) b.data.push(b.x.map(() => null));
    b.data.length = series;
  }, [series]);

  const push = useCallback(
    (x: number, values: readonly (number | null)[]) => {
      const b = buffer.current;
      b.x.push(x);
      for (let i = 0; i < series; i++) (b.data[i] ??= b.x.slice(0, -1).map(() => null)).push(values[i] ?? null);
      const extra = b.x.length - Math.max(1, size);
      if (extra > 0) {
        b.x.splice(0, extra);
        for (const d of b.data) d.splice(0, extra);
      }
      schedule();
    },
    [series, size, schedule],
  );

  const clear = useCallback(() => {
    buffer.current = { x: [], data: Array.from({ length: series }, () => []) };
    schedule();
  }, [series, schedule]);

  return useMemo(() => ({ x: snapshot.x, data: snapshot.data, push, clear }), [snapshot, push, clear]);
}
