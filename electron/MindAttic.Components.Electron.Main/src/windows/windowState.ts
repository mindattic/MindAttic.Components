import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { app, screen, type BrowserWindow, type Rectangle } from "electron";

/** One window's saved placement: its normal (unmaximized) bounds, the display it was on and whether it was maximized. */
export interface SavedWindowState {
  readonly bounds: Rectangle;
  readonly displayId: number;
  readonly maximized: boolean;
}

export interface InitialPlacement {
  /** Bounds to open with; x and y are absent when the window should be centered. */
  readonly bounds: { x?: number; y?: number; width: number; height: number };
  readonly maximized: boolean;
}

const MIN_VISIBLE = 64;

function visibleOn(bounds: Rectangle, area: Rectangle): boolean {
  const width = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x);
  const height = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y);
  return width >= MIN_VISIBLE && height >= MIN_VISIBLE;
}

function isSavedState(value: unknown): value is SavedWindowState {
  if (!value || typeof value !== "object") return false;
  const { bounds, displayId, maximized } = value as Partial<SavedWindowState>;
  return (
    typeof displayId === "number" &&
    typeof maximized === "boolean" &&
    !!bounds &&
    [bounds.x, bounds.y, bounds.width, bounds.height].every((n) => typeof n === "number" && Number.isFinite(n)) &&
    bounds.width > 0 &&
    bounds.height > 0
  );
}

/** Saves and restores window placement per window key in `<userData>/window-state.json`. */
export class WindowStateStore {
  readonly #file: string;
  #states: Record<string, SavedWindowState> | undefined;

  constructor(file: string = join(app.getPath("userData"), "window-state.json")) {
    this.#file = file;
  }

  get(key: string): SavedWindowState | undefined {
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
    const displays = screen.getAllDisplays();
    const display =
      displays.find((candidate) => candidate.id === saved.displayId && visibleOn(saved.bounds, candidate.workArea)) ??
      displays.find((candidate) => visibleOn(saved.bounds, candidate.workArea));
    if (!display) {
      return { bounds: { width: saved.bounds.width, height: saved.bounds.height }, maximized: saved.maximized };
    }
    const area = display.workArea;
    const width = Math.min(saved.bounds.width, area.width);
    const height = Math.min(saved.bounds.height, area.height);
    const x = Math.min(Math.max(saved.bounds.x, area.x), area.x + area.width - width);
    const y = Math.min(Math.max(saved.bounds.y, area.y), area.y + area.height - height);
    return { bounds: { x, y, width, height }, maximized: saved.maximized };
  }

  /** Records `window`'s placement under `key` and writes the file. */
  save(key: string, window: BrowserWindow): void {
    if (window.isDestroyed() || window.isMinimized() || window.isFullScreen()) return;
    const bounds = window.getNormalBounds();
    const state: SavedWindowState = {
      bounds,
      displayId: screen.getDisplayMatching(bounds).id,
      maximized: window.isMaximized(),
    };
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
      timer = setTimeout(() => this.save(key, window), 500);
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
