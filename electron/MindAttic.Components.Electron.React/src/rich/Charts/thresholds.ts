import uPlot from "uplot";
import type { ChartColor, ChartTheme } from "./chartTheme.js";

export type ThresholdSeverity = "info" | "good" | "warn" | "bad";

export interface ChartThreshold {
  /** Where the marker sits on the y axis. */
  readonly value: number;
  /** Drawn at the marker's right end and read in the summary, e.g. "Weekly limit". */
  readonly label: string;
  /** The marker's colour and how much a point beyond it matters. Default "warn". */
  readonly severity?: ThresholdSeverity;
  /** Which side counts as beyond. Default "above". */
  readonly direction?: "above" | "below";
}

/** The token each severity draws in. */
export const severityColors: Readonly<Record<ThresholdSeverity, ChartColor>> = { info: "accent", good: "good", warn: "warn", bad: "bad" };

const rank: Readonly<Record<ThresholdSeverity, number>> = { info: 0, good: 1, warn: 2, bad: 3 };

/** The most severe threshold `value` is beyond, or undefined when it is beyond none. */
export function breachedThreshold(value: number, thresholds: readonly ChartThreshold[]): ChartThreshold | undefined {
  let worst: ChartThreshold | undefined;
  for (const t of thresholds) {
    const beyond = t.direction === "below" ? value < t.value : value > t.value;
    if (beyond && (!worst || rank[t.severity ?? "warn"] > rank[worst.severity ?? "warn"])) worst = t;
  }
  return worst;
}

/** Widens [min, max] to take in every threshold, so each marker is on screen. */
export function rangeWithThresholds(min: number, max: number, thresholds: readonly ChartThreshold[]): [number, number] {
  let lo = min;
  let hi = max;
  for (const t of thresholds) {
    if (!Number.isFinite(t.value)) continue;
    lo = Number.isFinite(lo) ? Math.min(lo, t.value) : t.value;
    hi = Number.isFinite(hi) ? Math.max(hi, t.value) : t.value;
  }
  return [lo, hi];
}

/** How many of the series' points are beyond at least one threshold. */
export function countBreaches(values: readonly (number | null | undefined)[], thresholds: readonly ChartThreshold[]): number {
  let count = 0;
  for (const v of values) if (typeof v === "number" && breachedThreshold(v, thresholds)) count++;
  return count;
}

function scaledFont(font: string, ratio: number): string {
  return font.replace(/^([\d.]+)px/, (_, size: string) => `${Number(size) * ratio}px`);
}

/**
 * Draws each threshold as a dashed horizontal line in its severity colour with its label at the right end, then
 * rings every shown point beyond a threshold in the colour of the most severe one it crosses. Runs in uPlot's draw
 * hook, on the canvas, in canvas pixels.
 */
export function drawThresholds(u: uPlot, thresholds: readonly ChartThreshold[], theme: ChartTheme, xOffset?: (seriesIndex: number) => number): void {
  if (thresholds.length === 0) return;
  const ctx = u.ctx;
  const ratio = uPlot.pxRatio;
  const { left, top, width, height } = u.bbox;
  ctx.save();
  ctx.font = scaledFont(theme.font, ratio);
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  for (const t of thresholds) {
    const y = Math.round(u.valToPos(t.value, "y", true));
    if (!Number.isFinite(y) || y < top - 1 || y > top + height + 1) continue;
    const color = theme.colors[severityColors[t.severity ?? "warn"]];
    ctx.strokeStyle = color;
    ctx.lineWidth = ratio;
    ctx.setLineDash([6 * ratio, 4 * ratio]);
    ctx.beginPath();
    ctx.moveTo(left, y + 0.5);
    ctx.lineTo(left + width, y + 0.5);
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(t.label, left + width - 4 * ratio, y - 2 * ratio);
  }
  ctx.setLineDash([]);
  const xs = u.data[0];
  const xMin = u.scales["x"]?.min ?? -Infinity;
  const xMax = u.scales["x"]?.max ?? Infinity;
  for (let s = 1; s < u.series.length; s++) {
    if (!u.series[s]?.show) continue;
    const ys = u.data[s];
    if (!ys) continue;
    for (let i = 0; i < xs.length; i++) {
      const value = ys[i];
      const x = xs[i]!;
      if (typeof value !== "number" || x < xMin || x > xMax) continue;
      const breached = breachedThreshold(value, thresholds);
      if (!breached) continue;
      const cx = u.valToPos(x + (xOffset?.(s - 1) ?? 0), "x", true);
      const cy = u.valToPos(value, "y", true);
      ctx.beginPath();
      ctx.arc(cx, cy, 3.5 * ratio, 0, Math.PI * 2);
      ctx.fillStyle = theme.colors[severityColors[breached.severity ?? "warn"]];
      ctx.fill();
      ctx.lineWidth = ratio;
      ctx.strokeStyle = theme.surface;
      ctx.stroke();
    }
  }
  ctx.restore();
}
