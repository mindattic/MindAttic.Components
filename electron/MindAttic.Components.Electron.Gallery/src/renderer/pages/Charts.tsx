import { Chart, Sparkline, useChartStream, type ChartThreshold, type ChartType } from "@mindattic/electron-react/rich";
import { ControlPage, StateMatrix, type ControlPageProps, type ControlState } from "../gallery";
import { useHostEvent } from "../host";

const types: readonly Exclude<ChartType, "sparkline">[] = ["line", "area", "bar"];

const days = Array.from({ length: 12 }, (_, i) => i + 1);
const builds = days.map((day) => 20 + Math.round(10 * Math.sin(day / 2)) + day);
const failures = days.map((day) => Math.max(0, Math.round(6 - 4 * Math.cos(day / 3))));

const cpuThresholds: readonly ChartThreshold[] = [
  { value: 70, label: "CPU busy", severity: "warn" },
  { value: 80, label: "CPU high", severity: "bad" },
];

function LiveMetrics() {
  const stream = useChartStream({ window: 120, series: 2 });
  useHostEvent("metrics", ({ time, cpu, memory }) => {
    stream.push(time, [cpu, memory]);
  });
  return (
    <Chart
      type="line"
      time
      label="CPU and memory, live"
      x={stream.x}
      series={[
        { label: "CPU", data: stream.data[0] ?? [], color: "accent" },
        { label: "Memory", data: stream.data[1] ?? [], color: "other" },
      ]}
      yMin={0}
      yMax={100}
      thresholds={cpuThresholds}
      formatValue={(value) => `${value.toFixed(0)}%`}
      height={220}
    />
  );
}

function LiveSparkline() {
  const stream = useChartStream({ window: 60 });
  useHostEvent("metrics", ({ time, requests }) => {
    stream.push(time, [requests]);
  });
  return <Sparkline label="Requests per tick" x={stream.x} values={stream.data[0] ?? []} color="good" />;
}

const typeStates: readonly ControlState[] = types.map((type) => ({
  name: type,
  render: () => (
    <Chart
      type={type}
      label={`Builds and failures, ${type}`}
      x={days}
      series={[
        { label: "Builds", data: builds },
        { label: "Failures", data: failures, color: "bad" },
      ]}
      formatX={(day) => `Day ${String(day)}`}
      height={180}
    />
  ),
  snippet: `<Chart type="${type}" label="Builds" x={days} series={[{ label: "Builds", data: builds }]} />`,
}));

const liveStates: readonly ControlState[] = [
  {
    name: "streaming, thresholds",
    note: "Two points a second from the demo backend; CPU crosses 70 and 80",
    render: () => <LiveMetrics />,
    snippet: `const stream = useChartStream({ window: 120, series: 2 });
useHostEvent("metrics", ({ time, cpu, memory }) => stream.push(time, [cpu, memory]));
<Chart time label="CPU" x={stream.x} series={[{ label: "CPU", data: stream.data[0] }]}
  thresholds={[{ value: 80, label: "CPU high", severity: "bad" }]} />`,
  },
  {
    name: "sparkline",
    render: () => <LiveSparkline />,
    snippet: `<Sparkline label="Requests" x={stream.x} values={stream.data[0]} color="good" />`,
  },
  {
    name: "empty",
    render: () => <Chart label="No data yet" x={[]} series={[{ label: "Builds", data: [] }]} height={120} />,
    snippet: `<Chart label="No data yet" x={[]} series={[{ label: "Builds", data: [] }]} />`,
  },
];

const page: ControlPageProps = {
  title: "Charts",
  description:
    "One Chart wrapper for line, area, bar and sparkline series, coloured from the theme's tokens, with threshold markers and a sliding-window stream. Each chart has a text summary for screen readers.",
  sections: [
    { id: "chart-types", title: "Chart types", content: <StateMatrix states={typeStates} minCellWidth="22rem" /> },
    { id: "chart-live", title: "Live data", content: <StateMatrix states={liveStates} minCellWidth="26rem" /> },
  ],
};

export default function ChartsPage() {
  return <ControlPage {...page} />;
}
