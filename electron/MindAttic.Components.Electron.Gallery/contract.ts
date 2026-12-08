import { defineContract, t } from "@mindattic/electron-bridge/contract";

const logLevel = t.enum(["trace", "debug", "info", "warn", "error", "fatal"]);
const notificationLevel = t.enum(["info", "success", "warning", "error"]);

/** The Gallery's demo contract: what its in-process Node host serves so host-bound controls show live data. */
export default defineContract({
  name: "Gallery",
  namespace: "MindAttic.Components.Electron.Gallery.Contract",
  methods: {
    "demo.echo": {
      params: t.object({ text: t.string() }),
      result: t.object({ text: t.string(), receivedAt: t.string().describe("ISO 8601 UTC time.") }),
      description: "Returns the text with the time the host received it.",
    },
    "demo.answer": {
      params: t.object({ question: t.string() }),
      result: t.object({ answerId: t.string() }),
      description: "Starts streaming a sample markdown answer as answer.chunk events.",
    },
    "demo.notify": {
      params: t.object({ level: notificationLevel }),
      result: t.object({}),
      description: "Sends a toast event at the level, with a Retry action on errors.",
    },
    "terminal.input": {
      params: t.object({ sessionId: t.optional(t.string()), data: t.string() }),
      result: t.object({}),
      description: "Keystrokes and paste for the echo shell; its output comes back as terminal.output events.",
    },
    "terminal.resize": {
      params: t.object({ sessionId: t.optional(t.string()), cols: t.integer(), rows: t.integer() }),
      result: t.object({}),
    },
  },
  state: {
    "demo.counter": t.object({
      value: t.integer().describe("Ticks since the host started, one a second."),
      startedAt: t.string().describe("ISO 8601 UTC time."),
    }),
  },
  events: {
    log: t.object({
      level: logLevel,
      source: t.string(),
      message: t.string(),
      time: t.string().describe("ISO 8601 UTC time."),
    }),
    toast: t.object({
      title: t.optional(t.string()),
      message: t.string(),
      level: t.optional(notificationLevel),
      source: t.optional(t.string()),
      actions: t.optional(t.array(t.object({ label: t.string(), command: t.optional(t.string()) }))),
    }),
    "answer.chunk": t.object({ answerId: t.string(), text: t.string(), done: t.boolean() }),
    "terminal.output": t.object({ sessionId: t.string(), data: t.string() }),
    metrics: t.object({
      time: t.number().describe("Unix time in seconds."),
      cpu: t.number().describe("Percent."),
      memory: t.number().describe("Percent."),
      requests: t.integer().describe("Requests in the last tick."),
    }),
  },
});
