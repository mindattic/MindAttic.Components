import { useMemo } from "react";
import { Chart, type ChartProps, type ChartSeries } from "./Chart.js";
import type { ChartColor } from "./chartTheme.js";

export interface SparklineProps extends Omit<ChartProps, "type" | "x" | "series" | "legend"> {
  /** The values, oldest first; null leaves a gap. */
  readonly values: readonly (number | null)[];
  /** The x of each value. Default its index. */
  readonly x?: readonly number[];
  /** Default "accent". */
  readonly color?: ChartColor;
}

/**
 * A one-series trend line with no axes, legend or tooltip, for a stat tile or a table cell; thresholds still draw,
 * so a sparkline shows a limit and the points over it. Its label names it and the summary describes its range.
 */
export function Sparkline({ values, x, color = "accent", label, ...rest }: SparklineProps) {
  const xs = useMemo(() => x ?? values.map((_, i) => i), [x, values]);
  const series = useMemo<ChartSeries[]>(() => [{ label, data: values, color }], [label, values, color]);
  return <Chart {...rest} type="sparkline" x={xs} series={series} label={label} />;
}
