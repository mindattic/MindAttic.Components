import { defineContract, t } from "@mindattic/electron-bridge/contract";

const logLevel = t.enum(["trace", "debug", "info", "warn", "error", "fatal"]);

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
  },
});
