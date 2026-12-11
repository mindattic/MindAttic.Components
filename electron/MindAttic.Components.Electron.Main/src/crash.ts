import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { app, crashReporter } from "electron";
import type { MindAtticLogger } from "./log/logger.js";
import { logFolder } from "./log/logger.js";

/** Where crash dumps go: `dumps` in the app's MindAttic.Log folder. */
export function crashDumpFolder(appId: string): string {
  return join(logFolder(appId), "dumps");
}

/**
 * Writes minidumps of main, renderer and helper process crashes to the local dumps folder. Nothing is ever uploaded.
 * Call before the app is ready.
 */
export function enableCrashDumps(appId: string): string {
  const folder = crashDumpFolder(appId);
  mkdirSync(folder, { recursive: true });
  app.setPath("crashDumps", folder);
  crashReporter.start({ uploadToServer: false, productName: appId, compress: true });
  return folder;
}

/** Logs every child process (GPU, utility, renderer) that dies abnormally, with where its dump is. */
export function logChildProcessCrashes(logger: MindAtticLogger): void {
  app.on("child-process-gone", (_event, details) => {
    if (details.reason === "clean-exit") return;
    logger.error(
      "main",
      `The ${details.type} process${details.name ? ` ${details.name}` : ""} is gone: ${details.reason} (exit code ${String(details.exitCode)}). Dumps: ${app.getPath("crashDumps")}`,
    );
  });
}
