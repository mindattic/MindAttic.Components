import { createNodeHost, type NodeHost } from "@mindattic/electron-bridge/node";
import type { EventOf, ParamsOf, ResultOf, StateOf } from "@mindattic/electron-bridge/contract";
import type contract from "../../contract";

type Contract = typeof contract;
type Counter = StateOf<Contract, "demo.counter">;
type LogEvent = EventOf<Contract, "log">;

export interface DemoBackendOptions {
  /** How often the counter ticks. */
  readonly tickMs: number;
  /** How often a log event is sent. */
  readonly logMs: number;
}

const logSamples: readonly Pick<LogEvent, "level" | "source" | "message">[] = [
  { level: "info", source: "scheduler", message: "Job queue drained" },
  { level: "debug", source: "cache", message: "Cache hit ratio 0.93" },
  { level: "trace", source: "socket", message: "Heartbeat sent" },
  { level: "warn", source: "disk", message: "Free space under 15 percent" },
  { level: "info", source: "sync", message: "Pulled 12 changes" },
  { level: "error", source: "sync", message: "Push rejected: remote is ahead" },
];

/** The Gallery's in-process backend on the Bridge protocol: an echo method, a ticking counter and a log event stream. */
export function startDemoBackend({ tickMs, logMs }: DemoBackendOptions): NodeHost {
  const host = createNodeHost({ name: "Gallery.NodeHost" });
  host.setState("demo.counter", { value: 0, startedAt: new Date().toISOString() } satisfies Counter);
  host.mapMethod<ParamsOf<Contract, "demo.echo">, ResultOf<Contract, "demo.echo">>("demo.echo", ({ text }) => ({
    text,
    receivedAt: new Date().toISOString(),
  }));

  setInterval(() => {
    host.updateState<Counter>("demo.counter", (counter) => ({
      value: (counter?.value ?? 0) + 1,
      startedAt: counter?.startedAt ?? new Date().toISOString(),
    }));
  }, tickMs).unref();

  let next = 0;
  setInterval(() => {
    const sample = logSamples[next++ % logSamples.length];
    if (sample) host.emit("log", { ...sample, time: new Date().toISOString() } satisfies LogEvent);
  }, logMs).unref();

  return host;
}
