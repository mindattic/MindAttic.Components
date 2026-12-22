import { app, type BrowserWindow } from "electron";
import { relayedArgv } from "./relayedArgv.js";

/**
 * Takes the single-instance lock. In a second launch it returns false and quits: Electron hands its command line to
 * the first instance, which restores and focuses its window, then calls `onSecondInstance` with that command line in
 * the order it was typed. With `showHidden` false (a tray app) a hidden window stays hidden.
 */
export function acquireSingleInstance(
  getWindow: () => BrowserWindow | undefined,
  onSecondInstance?: (argv: readonly string[], workingDirectory: string) => void,
  showHidden = true,
): boolean {
  if (!app.requestSingleInstanceLock({ argv: process.argv })) {
    app.quit();
    return false;
  }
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
