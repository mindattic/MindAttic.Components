import { NATIVE_FRAME_SWITCH } from "@mindattic/electron-bridge/main";
import { BrowserWindow } from "electron";
import type { WindowOptions } from "../options.js";
import { secureWebPreferences } from "../security/webPreferences.js";
import { forwardMaximizedChanges } from "./windowControls.js";
import type { WindowStateStore } from "./windowState.js";

export interface CreateWindowOptions extends WindowOptions {
  /** The key its placement is saved under, e.g. `main`. */
  readonly key: string;
  /** The page to load. */
  readonly url: string;
  /** The app's bundled preload. */
  readonly preload: string;
  readonly states: WindowStateStore;
}

/**
 * Opens a secure window at its saved placement and zoom (or centered at the default size), keeps that placement
 * saved, tells its renderer when it is maximized or restored, and shows it once the first paint is ready (unless
 * `show` is false).
 */
export function createWindow(options: CreateWindowOptions): BrowserWindow {
  const placement = options.states.placement(options.key, {
    width: options.width ?? 1280,
    height: options.height ?? 800,
  });
  const window = new BrowserWindow({
    ...placement.bounds,
    title: options.title,
    minWidth: options.minWidth ?? 640,
    minHeight: options.minHeight ?? 400,
    frame: !options.frameless,
    show: false,
    ...(options.backgroundColor ? { backgroundColor: options.backgroundColor } : {}),
    webPreferences: {
      ...secureWebPreferences(options.preload),
      ...(options.frameless ? {} : { additionalArguments: [NATIVE_FRAME_SWITCH] }),
      ...(placement.zoom !== undefined ? { zoomFactor: placement.zoom } : {}),
    },
  });
  options.states.track(options.key, window);
  forwardMaximizedChanges(window);
  if (options.show === false) {
    // maximize() would show a hidden window, so a saved maximized state waits for the first show.
    if (placement.maximized) window.once("show", () => { window.maximize(); });
  } else window.once("ready-to-show", () => {
    if (placement.maximized) window.maximize();
    window.show();
  });
  void window.loadURL(options.url);
  return window;
}
