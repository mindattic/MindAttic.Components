import type { WindowOptions } from "../options.js";

/** How createApp treats the main window: shown or hidden at start, hidden or closed by close, and quitting. */
export interface MainWindowMode {
  /** Whether the main window is shown once its first paint is ready. */
  readonly show: boolean;
  /** Whether closing the main window hides it instead, until the app quits. */
  readonly hideOnClose: boolean;
  /** Whether the app quits (outside macOS) when its last window closes. */
  readonly quitOnAllClosed: boolean;
  /** Whether a second launch restores and focuses a hidden main window. */
  readonly showOnSecondInstance: boolean;
}

/**
 * The main window's mode from `window`. A normal app shows its window, closes it and quits with its last window. A
 * tray app (`show: false` or `hideOnClose: true`) starts hidden or hides on close, never quits because its windows
 * closed (only through app quit: the preload's `app.quit()` or a `quit` menu role), and a second launch leaves a
 * hidden window hidden.
 */
export function resolveMainWindowMode(window: WindowOptions | undefined): MainWindowMode {
  const show = window?.show ?? true;
  const hideOnClose = window?.hideOnClose ?? false;
  const trayApp = !show || hideOnClose;
  return { show, hideOnClose, quitOnAllClosed: !trayApp, showOnSecondInstance: !trayApp };
}
