import { MEDIA_ORIGIN_SWITCH, NATIVE_FRAME_SWITCH } from "@mindattic/electron-bridge/main";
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
  /** The origin the page's `mediaUrl` uses, when the app serves approved media. */
  readonly mediaOrigin?: string;
}

/**
 * Opens a secure window at its saved placement and zoom (or centered at the default size), keeps that placement
 * saved, tells its renderer when it is maximized or restored, and shows it once the first paint is ready (unless
 * `show` is false).
 */
export function createWindow(options: CreateWindowOptions): BrowserWindow {
  const size = { width: options.width ?? 1280, height: options.height ?? 800 };
  const placement = options.states.placement(options.key, size);
  const fixed = options.resizable === false;
  const window = new BrowserWindow({
    ...placement.bounds,
    ...(fixed ? { ...size, resizable: false, maximizable: false } : {}),
    ...(options.center ? { x: undefined, y: undefined, center: true } : {}),
    alwaysOnTop: options.alwaysOnTop ?? false,
    skipTaskbar: options.skipTaskbar ?? false,
    title: options.title,
    minWidth: options.minWidth ?? 640,
    minHeight: options.minHeight ?? 400,
    frame: !options.frameless,
    show: false,
    ...(options.backgroundColor ? { backgroundColor: options.backgroundColor } : {}),
    webPreferences: {
      ...secureWebPreferences(options.preload),
      additionalArguments: [
        ...(options.frameless ? [] : [NATIVE_FRAME_SWITCH]),
        ...(options.mediaOrigin === undefined ? [] : [MEDIA_ORIGIN_SWITCH + options.mediaOrigin]),
      ],
      ...(placement.zoom !== undefined ? { zoomFactor: placement.zoom } : {}),
    },
  });
  options.states.track(options.key, window);
  forwardMaximizedChanges(window);
  if (options.show === false) {
    // maximize() would show a hidden window, so a saved maximized state waits for the first show.
    if (placement.maximized && !fixed) window.once("show", () => { window.maximize(); });
  } else window.once("ready-to-show", () => {
    if (placement.maximized && !fixed) window.maximize();
    window.show();
  });
  void window.loadURL(options.url);
  return window;
}
