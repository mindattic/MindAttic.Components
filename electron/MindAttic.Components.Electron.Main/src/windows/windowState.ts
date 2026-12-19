import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { app, screen, type BrowserWindow, type Rectangle } from "electron";

/**
 * One window's saved state: its normal (unmaximized) bounds, the display it was on, whether it was maximized and its
 * zoom factor.
 */
export interface SavedWindowState {
  readonly bounds: Rectangle;
  readonly displayId: number;
  readonly maximized: boolean;
  readonly zoom?: number;
}

export interface InitialPlacement {
  /** Bounds to open with; x and y are absent when the window should be centered. */
  readonly bounds: { x?: number; y?: number; width: number; height: number };
  readonly maximized: boolean;
  /** The saved zoom factor, when it is not 1. */
  readonly zoom?: number;
}

const MIN_VISIBLE = 64;

function visibleOn(bounds: Rectangle, area: Rectangle): boolean {
  const width = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
  const height = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
  return width >= MIN_VISIBLE && height >= MIN_VISIBLE;
}

function isSavedState(value: unknown): value is SavedWindowState {
  if (!value || typeof value !== "object") return false;
  const { bounds, displayId, maximized, zoom } = value as Partial<SavedWindowState>;
  return (
    (zoom === undefined || (typeof zoom === "number" && zoom > 0 && Number.isFinite(zoom))) &&
    typeof displayId === "number" &&
    typeof maximized === "boolean" &&
    !!bounds &&
    [bounds.x, bounds.y, bounds.width, bounds.height].every((n) => typeof n === "number" && Number.isFinite(n)) &&
    bounds.width > 0 &&
    bounds.height > 0
  );
}

export interface WindowStateStoreOptions {
  /** False: saved placements are neither restored nor written (a tour opens at the default size). Default: true. */
  readonly remember?: boolean;
}

/** Saves and restores window placement per window key in `<userData>/window-state.json`. */
export class WindowStateStore {
  readonly #file: string;
  readonly #remember: boolean;
  #states: Record<string, SavedWindowState> | undefined;

  constructor(file: string = join(app.getPath("userData"), "window-state.json"), options: WindowStateStoreOptions = {}) {
    this.#file = file;
    this.#remember = options.remember ?? true;
  }

  get(key: string): SavedWindowState | undefined {
    if (!this.#remember) return undefined;
    const state = this.#load()[key];
    return isSavedState(state) ? state : undefined;
  }

  /**
   * Where a window opens: its saved bounds when the display it was on still exists (or another display shows enough
   * of it), clamped into that display's work area; otherwise the default size, centered.
   */
  placement(key: string, defaults: { width: number; height: number }): InitialPlacement {
    const saved = this.get(key);
    if (!saved) return { bounds: { ...defaults }, maximized: false };
    const zoom = saved.zoom !== undefined && saved.zoom !== 1 ? { zoom: saved.zoom } : {};
    const displays = screen.getAllDisplays();
    const display =
      displays.find((candidate) => candidate.id === saved.displayId && visibleOn(saved.bounds, candidate.workArea)) ??
      displays.find((candidate) => visibleOn(saved.bounds, candidate.workArea));
    if (!display) {
      return { bounds: { width: saved.bounds.width, height: saved.bounds.height }, maximized: saved.maximized, ...zoom };
    }
    const area = display.workArea;
    const width = Math.min(saved.bounds.width, area.width);
    const height = Math.min(saved.bounds.height, area.height);
    const x = Math.min(Math.max(saved.bounds.x, area.x), area.x + area.width - width);
    const y = Math.min(Math.max(saved.bounds.y, area.y), area.y + area.height - height);
    return { bounds: { x, y, width, height }, maximized: saved.maximized, ...zoom };
  }

  /** Records `window`'s placement and zoom under `key` and writes the file. Minimized or full screen, only the zoom. */
  save(key: string, window: BrowserWindow): void {
    if (!this.#remember || window.isDestroyed()) return;
    const zoom = window.webContents.getZoomFactor();
    let state: SavedWindowState;
    if (window.isMinimized() || window.isFullScreen()) {
      const previous = this.get(key);
      if (!previous) return;
      state = { ...previous, zoom };
    } else {
      const bounds = window.getNormalBounds();
      state = { bounds, displayId: screen.getDisplayMatching(bounds).id, maximized: window.isMaximized(), zoom };
    }
    const states = { ...this.#load(), [key]: state };
    this.#states = states;
    try {
      mkdirSync(dirname(this.#file), { recursive: true });
      const temp = `${this.#file}.tmp`;
      writeFileSync(temp, JSON.stringify(states, null, 2));
      renameSync(temp, this.#file);
    } catch {
      // Placement is a convenience: a read-only profile must not stop the app.
    }
  }

  /** Saves `window` under `key` whenever it moves, resizes, maximizes or closes. */
  track(key: string, window: BrowserWindow): void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = (): void => {
      clearTimeout(timer);
      timer = setTimeout(() => { this.save(key, window); }, 500);
    };
    window.on("resize", later);
    window.on("move", later);
    window.on("maximize", later);
    window.on("unmaximize", later);
    window.on("close", () => {
      clearTimeout(timer);
      this.save(key, window);
    });
  }

  #load(): Record<string, SavedWindowState> {
    if (this.#states) return this.#states;
    try {
      const parsed: unknown = JSON.parse(readFileSync(this.#file, "utf8"));
      this.#states = parsed && typeof parsed === "object" ? (parsed as Record<string, SavedWindowState>) : {};
    } catch {
      this.#states = {};
    }
    return this.#states;
  }
}
