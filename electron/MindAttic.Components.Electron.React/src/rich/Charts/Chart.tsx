import { onThemeChange } from "@mindattic/electron-tokens";
import { useId, useLayoutEffect, useRef, useState, type ComponentPropsWithRef } from "react";
import uPlot from "uplot";
import { VisuallyHidden } from "../../a11y/VisuallyHidden.js";
import { cx } from "../../cx.js";
import { readChartTheme, seriesColors, withAlpha, type ChartColor, type ChartTheme } from "./chartTheme.js";
import {
  breachedThreshold,
  countBreaches,
  drawThresholds,
  rangeWithThresholds,
  severityColors,
  type ChartThreshold,
} from "./thresholds.js";

export type ChartType = "line" | "area" | "bar" | "sparkline";

export interface ChartSeries {
  /** Shown in the legend, the tooltip and the summary. */
  readonly label: string;
  /** One value per x; null leaves a gap. */
  readonly data: readonly (number | null | undefined)[];
  /** Default: the next colour in seriesColors. */
  readonly color?: ChartColor;
  /** The line's dash pattern in px, e.g. [2, 3] for dotted. Default: solid. */
  readonly dash?: readonly number[];
  /** The line's opacity, 0 to 1. Default 1. */
  readonly opacity?: number;
  /** The line's width in px. Default: the chart type's. */
  readonly width?: number;
  /** The area under the line: false for none, true for the chart type's, or its opacity, 0 to 1. Default: filled for area and sparkline charts. */
  readonly fill?: boolean | number;
}

export interface ChartProps extends Omit<ComponentPropsWithRef<"figure">, "children"> {
  /** Default "line". A sparkline has no axes, legend or tooltip. */
  readonly type?: ChartType;
  /** The x values, ascending; Unix seconds when `time` is set. */
  readonly x: readonly number[];
  readonly series: readonly ChartSeries[];
  /** The chart's accessible name. */
  readonly label: string;
  /** What a screen reader hears after the name. Default: each series' point count, range and latest value. */
  readonly summary?: string;
  /** The x values are Unix seconds and the axis shows dates and times. Default false. */
  readonly time?: boolean;
  /** The plot's height in px. Default 220, or 32 for a sparkline. */
  readonly height?: number;
  /** Show the legend (each entry shows or hides its series). Default true, false for a sparkline. */
  readonly legend?: boolean;
  /** Formats values on the y axis, in the tooltip and in the summary. */
  readonly formatValue?: (value: number) => string;
  /** Formats x values on the axis and in the tooltip. */
  readonly formatX?: (x: number) => string;
  /** Fixes the bottom of the y axis, e.g. 0 for usage. */
  readonly yMin?: number;
  /** Fixes the top of the y axis, e.g. 100 for a percentage. */
  readonly yMax?: number;
  /** Labelled horizontal markers in their severity colour; points beyond one are highlighted in its colour. */
  readonly thresholds?: readonly ChartThreshold[];
}

const noThresholds: readonly ChartThreshold[] = [];

type Values = readonly (number | null | undefined)[];

const defaultFormat = (value: number) => (Number.isInteger(value) ? String(value) : value.toFixed(Math.abs(value) < 10 ? 2 : 1));

function seriesColor(series: readonly ChartSeries[], index: number): ChartColor {
  return series[index]?.color ?? seriesColors[index % seriesColors.length]!;
}

const typeFill = 0.18;

/** The opacity of the area under series `s` on a chart of `type`, or 0 for none. */
function fillAlpha(s: ChartSeries | undefined, type: ChartType): number {
  const fill = s?.fill ?? (type === "area" || type === "sparkline");
  return fill === true ? typeFill : fill === false ? 0 : fill;
}

function toData(x: readonly number[], series: readonly ChartSeries[]): uPlot.AlignedData {
  return [x as number[], ...series.map((s) => s.data as (number | null)[])];
}

function finite(values: Values): number[] {
  return values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
}

/** The default summary: per series, its point count, its range, its latest value and its points beyond thresholds. */
export function describeChart(
  series: readonly ChartSeries[],
  format: (value: number) => string = defaultFormat,
  thresholds: readonly ChartThreshold[] = noThresholds,
): string {
  const parts = series.map((s) => {
    const values = finite(s.data);
    if (values.length === 0) return `${s.label}: no data.`;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const breaches = thresholds.length > 0 ? `, ${countBreaches(values, thresholds)} beyond a threshold` : "";
    return `${s.label}: ${values.length} points from ${format(min)} to ${format(max)}, latest ${format(values[values.length - 1]!)}${breaches}.`;
  });
  if (thresholds.length > 0)
    parts.push(`Thresholds: ${thresholds.map((t) => `${t.label} at ${format(t.value)} (${t.severity ?? "warn"})`).join(", ")}.`);
  return parts.length > 0 ? parts.join(" ") : "No data.";
}

const barGroup = 0.75;

function barStep(u: uPlot): number {
  const xs = u.data[0];
  let min = Infinity;
  for (let i = 1; i < xs.length; i++) min = Math.min(min, xs[i]! - xs[i - 1]!);
  return Number.isFinite(min) && min > 0 ? min : 1;
}

/** How far series `index` of `count` bars sits from its x, in x units, to the middle of its bar. */
function barOffset(u: uPlot, index: number, count: number): number {
  if (count < 2) return 0;
  const width = barStep(u) * barGroup;
  return -width / 2 + ((index + 0.5) * width) / count;
}

/** Bars for series `index` of `count`, side by side within each x step instead of on top of each other. */
function groupedBars(index: number, count: number): uPlot.Series.PathBuilder {
  const bars = uPlot.paths.bars!;
  if (count < 2) return bars({ size: [0.6, 64] });
  const scaleValue = 1 as uPlot.Series.BarsPathBuilderFacetUnit;
  return bars({
    disp: {
      x0: {
        unit: scaleValue,
        values: (u) => {
          const width = barStep(u) * barGroup;
          return Array.from(u.data[0], (x) => x - width / 2 + (index * width) / count);
        },
      },
      size: { unit: scaleValue, values: (u) => [(barStep(u) * barGroup) / count] },
    },
  });
}

/**
 * One chart for line, area, bar and sparkline series (uPlot underneath, kept behind these props). Colours come from
 * the --ma-* tokens and follow theme switches; new data redraws the same chart without re-creating it, so points
 * can stream in. The plot is role img with the label as its name and a summary as its description; the legend is a
 * row of buttons that show and hide series. Width follows the container.
 */
export function Chart({
  type = "line",
  x,
  series,
  label,
  summary,
  time = false,
  height,
  legend,
  formatValue = defaultFormat,
  formatX,
  yMin,
  yMax,
  thresholds = noThresholds,
  className,
  ...rest
}: ChartProps) {
  const sparkline = type === "sparkline";
  const lineStyles = series.map((s) => [s.dash?.join(",") ?? "", s.width ?? "", fillAlpha(s, type) > 0].join("/")).join(";");
  const plotHeight = height ?? (sparkline ? 32 : 220);
  const showLegend = legend ?? !sparkline;
  const summaryId = useId();
  const host = useRef<HTMLDivElement | null>(null);
  const chart = useRef<uPlot | null>(null);
  const theme = useRef<ChartTheme | null>(null);
  const [hidden, setHidden] = useState<ReadonlySet<number>>(() => new Set());
  const latest = useRef({ x, series, formatValue, formatX, yMin, yMax, hidden, thresholds });
  latest.current = { x, series, formatValue, formatX, yMin, yMax, hidden, thresholds };

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    theme.current = readChartTheme(element);
    const t = () => theme.current!;
    const color = (index: number) => t().colors[seriesColor(latest.current.series, index)];
    const count = latest.current.series.length;
    const tooltip = document.createElement("div");
    tooltip.className = "ma-chart__tooltip";
    tooltip.hidden = true;

    const axis: uPlot.Axis = {
      stroke: () => t().muted,
      font: t().font,
      grid: { stroke: () => t().grid, width: 1 },
      ticks: { stroke: () => t().grid, width: 1, size: 4 },
    };
    const xValues = (_u: uPlot, splits: number[]) => splits.map((v) => (latest.current.formatX ?? defaultFormat)(v));

    const options: uPlot.Options = {
      width: Math.max(element.clientWidth, 1),
      height: plotHeight,
      padding: sparkline ? [3, 2, 3, 2] : [8, 12, 0, 0],
      legend: { show: false },
      cursor: sparkline ? { show: false } : { drag: { x: false, y: false, setScale: false }, points: { size: 7 } },
      scales: {
        x: { time },
        y: {
          range: (_u, dataMin, dataMax) => {
            let [lo, hi] = rangeWithThresholds(dataMin ?? NaN, dataMax ?? NaN, latest.current.thresholds);
            if (type === "bar") {
              lo = Math.min(lo, 0);
              hi = Math.max(hi, 0);
            }
            if (!Number.isFinite(lo) || !Number.isFinite(hi)) [lo, hi] = [0, 1];
            const [min, max] = uPlot.rangeNum(lo, hi, 0.1, true);
            return [latest.current.yMin ?? min!, latest.current.yMax ?? max!];
          },
        },
      },
      axes: sparkline
        ? [{ show: false }, { show: false }]
        : [
            { ...axis, ...(!time || latest.current.formatX ? { values: xValues } : {}) },
            { ...axis, size: 52, values: (_u, splits) => splits.map((v) => latest.current.formatValue(v)) },
          ],
      series: [
        {},
        ...latest.current.series.map((s, i): uPlot.Series => ({
          label: s.label,
          show: !latest.current.hidden.has(i),
          stroke: () => {
            const opacity = latest.current.series[i]?.opacity;
            return opacity === undefined ? color(i) : withAlpha(color(i), opacity);
          },
          width: type === "bar" ? 0 : (s.width ?? (sparkline ? 1.25 : 1.75)),
          ...(s.dash ? { dash: [...s.dash] } : {}),
          ...(type !== "bar" && fillAlpha(s, type) > 0 ? { fill: () => withAlpha(color(i), fillAlpha(latest.current.series[i], type)) } : {}),
          ...(type === "bar" ? { fill: () => withAlpha(color(i), 0.85), paths: groupedBars(i, count), points: { show: false } } : {}),
          ...(sparkline ? { points: { show: false } } : {}),
        })),
      ],
      hooks: {
        draw: [(u) => drawThresholds(u, latest.current.thresholds, t(), type === "bar" ? (i) => barOffset(u, i, count) : undefined)],
        setCursor: [
          (u) => {
            const index = u.cursor.idx;
            const left = u.cursor.left ?? -1;
            if (sparkline || index == null || left < 0) {
              tooltip.hidden = true;
              return;
            }
            const { x: xs, series: all, formatValue: fv, formatX: fx, hidden: off } = latest.current;
            const head = document.createElement("div");
            head.className = "ma-chart__tooltip-head";
            const xv = xs[index];
            head.textContent = xv == null ? "" : fx ? fx(xv) : time ? new Date(xv * 1000).toLocaleString() : defaultFormat(xv);
            const rows = all.flatMap((s, i) => {
              const value = s.data[index];
              if (off.has(i) || typeof value !== "number") return [];
              const row = document.createElement("div");
              row.className = "ma-chart__tooltip-row";
              const swatch = document.createElement("span");
              swatch.className = "ma-chart__swatch";
              swatch.style.background = `var(--ma-${seriesColor(all, i)})`;
              const name = document.createElement("span");
              name.textContent = s.label;
              const text = document.createElement("span");
              text.className = "ma-chart__tooltip-value";
              text.textContent = fv(value);
              const breached = breachedThreshold(value, latest.current.thresholds);
              if (breached) text.style.color = `var(--ma-${severityColors[breached.severity ?? "warn"]})`;
              row.append(swatch, name, text);
              return [row];
            });
            tooltip.replaceChildren(head, ...rows);
            tooltip.hidden = false;
            const width = u.over.clientWidth;
            const flip = left > width / 2;
            tooltip.style.left = flip ? "" : `${left + 12}px`;
            tooltip.style.right = flip ? `${width - left + 12}px` : "";
            tooltip.style.top = `${Math.max(0, (u.cursor.top ?? 0) - 12)}px`;
          },
        ],
      },
    };

    const u = new uPlot(options, toData(latest.current.x, latest.current.series), element);
    u.over.append(tooltip);
    chart.current = u;
    const resize =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(() => {
            const width = Math.max(element.clientWidth, 1);
            if (width !== u.width) u.setSize({ width, height: plotHeight });
          });
    resize?.observe(element);
    const stopTheme = onThemeChange(() => {
      theme.current = readChartTheme(element);
      u.redraw(true, true);
    });
    return () => {
      stopTheme();
      resize?.disconnect();
      u.destroy();
      chart.current = null;
    };
  }, [type, series.length, lineStyles, time, plotHeight, sparkline]);

  useLayoutEffect(() => {
    chart.current?.setData(toData(x, series));
  }, [x, series, thresholds]);

  useLayoutEffect(() => {
    const u = chart.current;
    if (!u) return;
    for (let i = 0; i < series.length; i++) if (u.series[i + 1]?.show === hidden.has(i)) u.setSeries(i + 1, { show: !hidden.has(i) });
  }, [hidden, series.length]);

  useLayoutEffect(() => {
    chart.current?.redraw(false, true);
  }, [formatValue, formatX, yMin, yMax]);

  const toggle = (index: number) =>
    setHidden((old) => {
      const next = new Set(old);
      if (!next.delete(index)) next.add(index);
      return next;
    });

  return (
    <figure {...rest} className={cx("ma-chart", `ma-chart--${type}`, className)}>
      <div ref={host} className="ma-chart__plot" role="img" aria-label={label} aria-describedby={summaryId} style={{ height: plotHeight }} />
      {showLegend && series.length > 0 && (
        <ul className="ma-chart__legend" aria-label={`${label} series`}>
          {series.map((s, i) => (
            <li key={i}>
              <button type="button" className="ma-chart__legend-item" aria-pressed={!hidden.has(i)} onClick={() => toggle(i)}>
                <span className="ma-chart__swatch" style={{ background: `var(--ma-${seriesColor(series, i)})` }} />
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      <VisuallyHidden id={summaryId}>{summary ?? describeChart(series, formatValue, thresholds)}</VisuallyHidden>
    </figure>
  );
}
