#!/usr/bin/env node
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const usage =
  "usage: mindattic-electron build [app folder]\n" +
  "       mindattic-electron dev [app folder] [--] [the app's own arguments]\n" +
  "       mindattic-electron build [app folder] --web\n" +
  "       mindattic-electron release [app folder] [--ui-host <folder>] [--beside <folder>] [--out <folder>]";

/** Everything after `dev` belongs to the app, so it never meets the option parser below. */
async function dev(args) {
  const { parseDevArgs } = await import("../dist/cli/devArgs.js");
  const { runDev } = await import("../dist/cli/dev.js");
  const { folder, appArgs } = parseDevArgs(args);
  await runDev(resolve(folder ?? process.cwd()), appArgs);
}

async function run() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      "ui-host": { type: "string" },
      beside: { type: "string" },
      out: { type: "string" },
      web: { type: "boolean" },
    },
  });
  const [command, folder] = positionals;
  const root = resolve(folder ?? process.cwd());
  if (command === "build" && values.web) {
    const { runWebBuild } = await import("../dist/cli/build.js");
    await runWebBuild(root);
  } else if (command === "build") {
    const { runBuild } = await import("../dist/cli/build.js");
    await runBuild(root);
  } else if (command === "release") {
    const { runRelease } = await import("../dist/cli/release.js");
    const absolute = (path) => (path === undefined ? undefined : resolve(path));
    const overrides = { uiHost: absolute(values["ui-host"]), beside: absolute(values.beside), outDir: absolute(values.out) };
    await runRelease(root, Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== undefined)));
  } else {
    console.error(usage);
    process.exitCode = 1;
  }
}

try {
  if (process.argv[2] === "dev") {
    await dev(process.argv.slice(3));
  } else {
    await run();
  }
} catch (error) {
  console.error(`[mindattic-electron] ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
