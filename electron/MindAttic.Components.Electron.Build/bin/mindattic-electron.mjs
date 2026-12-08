#!/usr/bin/env node
import { resolve } from "node:path";

const usage = "usage: mindattic-electron <build|dev> [app folder]";
const [command, folder] = process.argv.slice(2);
const root = resolve(folder ?? process.cwd());

try {
  if (command === "build") {
    const { runBuild } = await import("../dist/cli/build.js");
    await runBuild(root);
  } else if (command === "dev") {
    const { runDev } = await import("../dist/cli/dev.js");
    await runDev(root);
  } else {
    console.error(usage);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`[mindattic-electron] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
