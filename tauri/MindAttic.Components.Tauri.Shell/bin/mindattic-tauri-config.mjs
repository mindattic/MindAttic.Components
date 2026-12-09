#!/usr/bin/env node
import { parseArgs } from "node:util";

const usage = "usage: mindattic-tauri-config [tauri.conf.json] [--check] [--csp <directive>=<source> ...]";

try {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      check: { type: "boolean" },
      csp: { type: "string", multiple: true },
      help: { type: "boolean" },
    },
  });
  if (values.help || positionals.length > 1) {
    console.error(usage);
    process.exitCode = values.help ? 0 : 1;
  } else {
    const { syncTauriConfig, parseCspArguments } = await import("../dist/build/configCli.js");
    const path = positionals[0] ?? "src-tauri/tauri.conf.json";
    console.log(syncTauriConfig(path, { check: values.check === true, csp: parseCspArguments(values.csp ?? []) }));
  }
} catch (error) {
  console.error(`[mindattic-tauri-config] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
