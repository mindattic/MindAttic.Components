#!/usr/bin/env node
import { parseArgs } from "node:util";

const usage = "usage: mindattic-webview2-csp [dist/renderer/index.html] [--check] [--csp <directive>=<source> ...]";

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
    const { syncWebView2Csp, parseCspArguments } = await import("../dist/build/cspCli.js");
    const path = positionals[0] ?? "dist/renderer/index.html";
    console.log(syncWebView2Csp(path, { check: values.check === true, csp: parseCspArguments(values.csp ?? []) }));
  }
} catch (error) {
  console.error(`[mindattic-webview2-csp] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
