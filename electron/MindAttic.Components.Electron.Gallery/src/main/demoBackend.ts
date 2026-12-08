import { createNodeHost, type NodeHost } from "@mindattic/electron-bridge/node";
import type { EventOf, ParamsOf, ResultOf, StateOf } from "@mindattic/electron-bridge/contract";
import type contract from "../../contract";

type Contract = typeof contract;
type Counter = StateOf<Contract, "demo.counter">;
type LogEvent = EventOf<Contract, "log">;
type Metrics = EventOf<Contract, "metrics">;
type Empty = Record<string, never>;

export interface DemoBackendOptions {
  /** How often the counter ticks. */
  readonly tickMs: number;
  /** How often a log event is sent. */
  readonly logMs: number;
  /** How often a metrics sample is sent. */
  readonly metricsMs: number;
  /** The gap between chunks of a streamed answer. */
  readonly chunkMs: number;
}

const logSamples: readonly Pick<LogEvent, "level" | "source" | "message">[] = [
  { level: "info", source: "scheduler", message: "Job queue drained" },
  { level: "debug", source: "cache", message: "Cache hit ratio 0.93" },
  { level: "trace", source: "socket", message: "Heartbeat sent" },
  { level: "warn", source: "disk", message: "Free space under 15 percent" },
  { level: "info", source: "sync", message: "Pulled 12 changes" },
  { level: "error", source: "sync", message: "Push rejected: remote is ahead" },
];

const sampleAnswer = `## Streaming a reply

MarkdownView appends each chunk and re-renders only the **last block**, so a long answer stays smooth.

- Lists, *emphasis* and \`inline code\`
- Links such as [MindAttic](https://mindattic.com) open outside the app
- Tables and fenced code with a Copy button

| Control | Streams |
| --- | --- |
| MarkdownView | text |
| Terminal | bytes |
| Chart | points |

\`\`\`ts
const answer = useHostCall("demo.answer");
useHostEvent("answer.chunk", ({ text }) => view.current?.append(text));
\`\`\`

> Raw HTML such as <b>this</b> shows as text; nothing in the markdown runs.
`;

/** Splits text into chunks of a few words, as a model streams tokens. */
function chunks(text: string): string[] {
  return text.match(/\S+\s*|\s+/g) ?? [];
}

const shellPrompt = "\x1b[36mgallery\x1b[0m$ ";

/** A line-editing echo shell on terminal.input and terminal.output: help, echo, time, counter, colors, clear. */
function echoShell(host: NodeHost) {
  let line = "";
  let started = false;
  const out = (sessionId: string | undefined, data: string) => {
    host.emit("terminal.output", { sessionId: sessionId ?? "demo", data });
  };
  const run = (command: string): string => {
    const [name = "", ...args] = command.trim().split(/\s+/);
    switch (name) {
      case "":
        return "";
      case "help":
        return "Commands: help, echo <text>, time, counter, colors, clear\r\n";
      case "echo":
        return `${args.join(" ")}\r\n`;
      case "time":
        return `${new Date().toISOString()}\r\n`;
      case "counter":
        return `demo.counter is ${String(host.getState<Counter>("demo.counter")?.value ?? 0)}\r\n`;
      case "colors":
        return `${[31, 32, 33, 34, 35, 36].map((code) => `\x1b[${String(code)}m██`).join("")}\x1b[0m\r\n`;
      case "clear":
        return "\x1b[2J\x1b[H";
      default:
        return `\x1b[31m${name}: command not found\x1b[0m (try help)\r\n`;
    }
  };

  host.mapMethod<ParamsOf<Contract, "terminal.resize">, Empty>("terminal.resize", ({ sessionId }) => {
    if (!started) {
      started = true;
      out(sessionId, `MindAttic Gallery echo shell. Type help.\r\n${shellPrompt}`);
    }
    return {};
  });
  host.mapMethod<ParamsOf<Contract, "terminal.input">, Empty>("terminal.input", ({ sessionId, data }) => {
    if (data.startsWith("\x1b")) return {};
    let echo = "";
    for (const char of data) {
      if (char === "\r") {
        echo += `\r\n${run(line)}${shellPrompt}`;
        line = "";
      } else if (char === "\x7f") {
        if (line) echo += "\b \b";
        line = line.slice(0, -1);
      } else if (char === "\x03") {
        echo += `^C\r\n${shellPrompt}`;
        line = "";
      } else if (char >= " ") {
        line += char;
        echo += char;
      }
    }
    if (echo) out(sessionId, echo);
    return {};
  });
}

/**
 * The Gallery's in-process backend on the Bridge protocol: an echo method, a ticking counter, a log event stream, a
 * streamed markdown answer, an echo shell for the Terminal and a metrics stream for the Charts.
 */
export function startDemoBackend({ tickMs, logMs, metricsMs, chunkMs }: DemoBackendOptions): NodeHost {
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

  let answers = 0;
  host.mapMethod<ParamsOf<Contract, "demo.answer">, ResultOf<Contract, "demo.answer">>("demo.answer", () => {
    const answerId = `answer-${String(++answers)}`;
    const parts = chunks(sampleAnswer);
    let index = 0;
    const timer = setInterval(() => {
      const text = parts[index++] ?? "";
      const done = index >= parts.length;
      host.emit("answer.chunk", { answerId, text, done });
      if (done) clearInterval(timer);
    }, chunkMs);
    return { answerId };
  });

  echoShell(host);

  let notices = 0;
  host.mapMethod<ParamsOf<Contract, "demo.notify">, Empty>("demo.notify", ({ level }) => {
    host.emit("toast", {
      title: `Backend ${level}`,
      message: `Notice ${String(++notices)} from the demo backend.`,
      level,
      source: "Gallery.NodeHost",
      actions: level === "error" ? [{ label: "Retry", command: "demo.retry" }] : undefined,
    } satisfies EventOf<Contract, "toast">);
    return {};
  });

  let step = 0;
  setInterval(() => {
    step++;
    host.emit("metrics", {
      time: Date.now() / 1000,
      cpu: Math.max(0, Math.min(100, 58 + 30 * Math.sin(step / 8) + (Math.random() - 0.5) * 8)),
      memory: 42 + 10 * Math.sin(step / 23),
      requests: Math.round(120 + 60 * Math.sin(step / 5) + Math.random() * 30),
    } satisfies Metrics);
  }, metricsMs).unref();

  return host;
}
