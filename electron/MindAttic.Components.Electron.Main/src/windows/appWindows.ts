import { IpcChannel } from "@mindattic/electron-bridge/main";
import { ipcMain, type BrowserWindow } from "electron";
import { senderWindow } from "./windowControls.js";
import type { WindowStateStore } from "./windowState.js";

/** The main window's key. */
export const MAIN_WINDOW_KEY = "main";

const MAX_ROUTE_LENGTH = 2048;
const MAX_KEY_LENGTH = 128;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 5;
const MIN_SIZE = 200;
const MAX_SIZE = 10000;
// eslint-disable-next-line no-control-regex -- matching control characters is the point.
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

export interface WindowSize {
  readonly width?: number;
  readonly height?: number;
}

export interface OpenAppWindowOptions extends WindowSize {
  /** The hash route to show, e.g. `/terminal`. Default: the renderer's start page. */
  readonly route?: string;
}

export interface AppWindowsOptions {
  /** The renderer's origin: only its main frames may open windows or change zoom. */
  readonly origin: string;
  /** The page every window loads; a route goes in its hash. */
  readonly rendererUrl: string;
  readonly states: WindowStateStore;
  /** Opens one window of the app on `url` under `key`: `createWindow` plus its Bridge relays and shortcuts. */
  readonly create: (key: string, url: string, size: WindowSize) => BrowserWindow;
}

/** `raw` when it is an app route (`/terminal`, `/projects/42?tab=log`), else undefined. */
export function parseRoute(raw: unknown): string | undefined {
  if (typeof raw !== "string" || raw.length > MAX_ROUTE_LENGTH || !raw.startsWith("/")) return undefined;
  return CONTROL_CHARACTERS.test(raw) ? undefined : raw;
}

function isWindowKey(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length > 0 && raw.length <= MAX_KEY_LENGTH && !CONTROL_CHARACTERS.test(raw);
}

function windowSize(request: Record<string, unknown>): WindowSize {
  const dimension = (raw: unknown): number | undefined =>
    typeof raw === "number" && Number.isFinite(raw) ? Math.min(Math.max(Math.round(raw), MIN_SIZE), MAX_SIZE) : undefined;
  const width = dimension(request.width);
  const height = dimension(request.height);
  return { ...(width !== undefined ? { width } : {}), ...(height !== undefined ? { height } : {}) };
}

function routeUrl(rendererUrl: string, route: string): string {
  const url = new URL(rendererUrl);
  url.hash = route;
  return url.toString();
}

/**
 * The app's windows by key: the main window and the secondary windows a renderer opens on a route
 * (`window.mindattic.desktop.openWindow`). Opening a key that is open focuses that window. Serves the window-key and
 * zoom channels; zoom is saved with each window's state. Chromium keeps one zoom per origin, so a change reaches every
 * window of the app, and each is told through `onZoomChanged`.
 */
export class AppWindows {
  readonly #windows = new Map<string, BrowserWindow>();
  readonly #keys = new WeakMap<BrowserWindow, string>();

  constructor(private readonly options: AppWindowsOptions) {
    ipcMain.handle(IpcChannel.windowOpen, (event, raw: unknown) => {
      senderWindow(event, options.origin);
      const request = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      const route = parseRoute(request.route);
      if (route === undefined) throw new Error("openWindow: route must be an app route such as /terminal.");
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- split always returns at least one element.
      const key = request.key === undefined ? route.split("?")[0]! : request.key;
      if (!isWindowKey(key) || key === MAIN_WINDOW_KEY) throw new Error("openWindow: key is not a window key the renderer may use.");
      this.open(key, { route, ...windowSize(request) });
      return key;
    });
    ipcMain.handle(IpcChannel.windowKey, (event) => {
      const key = this.keyOf(senderWindow(event, options.origin));
      if (key === undefined) throw new Error("This window has no key.");
      return key;
    });
    ipcMain.handle(IpcChannel.zoomGet, (event) => senderWindow(event, options.origin).webContents.getZoomFactor());
    ipcMain.handle(IpcChannel.zoomSet, (event, factor: unknown) => {
      const window = senderWindow(event, options.origin);
      if (typeof factor !== "number" || !Number.isFinite(factor)) throw new Error("setZoom: factor must be a number.");
      window.webContents.setZoomFactor(Math.min(Math.max(factor, MIN_ZOOM), MAX_ZOOM));
      this.#zoomChanged();
      return window.webContents.getZoomFactor();
    });
  }

  /** The open window under `key`. */
  get(key: string): BrowserWindow | undefined {
    const window = this.#windows.get(key);
    return window && !window.isDestroyed() ? window : undefined;
  }

  /** The key `window` was opened under. */
  keyOf(window: BrowserWindow): string | undefined {
    return this.#keys.get(window);
  }

  /** Opens the window `key` on `route`, or restores, focuses and moves the one already open there. */
  open(key: string, options: OpenAppWindowOptions = {}): BrowserWindow {
    const url = options.route === undefined ? this.options.rendererUrl : routeUrl(this.options.rendererUrl, options.route);
    const existing = this.get(key);
    if (existing) {
      if (options.route !== undefined && existing.webContents.getURL() !== url) existing.loadURL(url).catch(() => undefined);
      if (existing.isMinimized()) existing.restore();
      existing.show();
      existing.focus();
      return existing;
    }
    const window = this.options.create(key, url, windowSize({ width: options.width, height: options.height }));
    this.#windows.set(key, window);
    this.#keys.set(window, key);
    window.webContents.on("zoom-changed", () => setTimeout(() => {
      this.#zoomChanged();
    }, 0));
    window.on("closed", () => {
      if (this.#windows.get(key) === window) this.#windows.delete(key);
    });
    return window;
  }

  #zoomChanged(): void {
    for (const [key, window] of this.#windows) {
      if (window.isDestroyed()) continue;
      this.options.states.save(key, window);
      window.webContents.send(IpcChannel.zoomChanged, window.webContents.getZoomFactor());
    }
  }
}
