import { app, type BrowserWindow } from "electron";

/**
 * Takes the single-instance lock. In a second launch it returns false and quits: Electron hands its command line to
 * the first instance, which restores and focuses its window, then calls `onSecondInstance`. With `showHidden` false
 * (a tray app) a hidden window stays hidden.
 */
export function acquireSingleInstance(
  getWindow: () => BrowserWindow | undefined,
  onSecondInstance?: (argv: readonly string[], workingDirectory: string) => void,
  showHidden = true,
): boolean {
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return false;
  }
  app.on("second-instance", (_event, argv, workingDirectory) => {
    const window = getWindow();
    if (window && !window.isDestroyed() && (showHidden || window.isVisible() || window.isMinimized())) {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    }
    onSecondInstance?.(argv, workingDirectory);
  });
  return true;
}
