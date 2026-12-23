import { join } from "node:path";
import { app, type BrowserWindow } from "electron";
import { isProcessAlive } from "./backend/discovery.js";
import { holderIsLeaving, takeLock, writeInstance } from "./instanceFile.js";
import { relayedArgv } from "./relayedArgv.js";

/** Windows can keep a process that quit or was killed for minutes while its disk is busy, and the lock with it. */
const LEAVING_TIMEOUT_MS = 5 * 60_000;

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * Takes the single-instance lock. In a second launch it returns false and quits: Electron hands its command line to
 * the first instance, which restores and focuses its window, then calls `onSecondInstance` with that command line in
 * the order it was typed. With `showHidden` false (a tray app) a hidden window stays hidden.
 *
 * A first instance that has quit or was killed can still hold the lock. The new one then waits for it, and exits with
 * code 1 if it is never released, so whatever started it can try again (M.COMP-T747).
 */
export function acquireSingleInstance(
  getWindow: () => BrowserWindow | undefined,
  onSecondInstance?: (argv: readonly string[], workingDirectory: string) => void,
  showHidden = true,
): boolean {
  const file = join(app.getPath("userData"), "instance.json");
  const lock = takeLock({
    request: () => app.requestSingleInstanceLock({ argv: process.argv }),
    isHolderLeaving: () => holderIsLeaving(file, isProcessAlive),
    sleep: sleepSync,
    now: Date.now,
    timeoutMs: LEAVING_TIMEOUT_MS,
    onWait: () => { console.warn("Waiting for the previous instance's process to end."); },
  });
  if (lock !== "held") {
    if (lock === "stuck") app.exit(1);
    else app.quit();
    return false;
  }
  writeInstance(file, process.pid, false);
  app.on("quit", () => { writeInstance(file, process.pid, true); });
  app.on("second-instance", (_event, argv, workingDirectory, additionalData) => {
    const window = getWindow();
    if (window && !window.isDestroyed() && (showHidden || window.isVisible() || window.isMinimized())) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    }
    onSecondInstance?.(relayedArgv(additionalData, argv), workingDirectory);
  });
  return true;
}
