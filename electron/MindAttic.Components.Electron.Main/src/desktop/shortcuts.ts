import { IpcChannel } from "@mindattic/electron-bridge/main";
import type {
  ShortcutEvent,
  ShortcutFailure,
  ShortcutModel,
  ShortcutStatus,
} from "@mindattic/electron-bridge/preload";
import { app, globalShortcut, ipcMain, type BrowserWindow, type Input } from "electron";
import type { LogLevel } from "../log/logger.js";
import { senderWindow } from "../windows/windowControls.js";

export type {
  ShortcutEvent,
  ShortcutFailure,
  ShortcutModel,
  ShortcutScope,
  ShortcutStatus,
} from "@mindattic/electron-bridge/preload";

interface Chord {
  readonly control: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly key: string;
}

const KEY_ALIASES: Readonly<Record<string, string>> = {
  ESC: "ESCAPE",
  ENTER: "RETURN",
  "+": "PLUS",
  " ": "SPACE",
  ARROWUP: "UP",
  ARROWDOWN: "DOWN",
  ARROWLEFT: "LEFT",
  ARROWRIGHT: "RIGHT",
};

function canonicalKey(key: string): string {
  const upper = key.toUpperCase();
  return KEY_ALIASES[upper] ?? upper;
}

/** Parses an Electron accelerator (`CmdOrCtrl+Shift+K`), or answers undefined when it has no single key. */
export function parseAccelerator(accelerator: string, platform: NodeJS.Platform = process.platform): Chord | undefined {
  const parts = accelerator.endsWith("++") ? [...accelerator.slice(0, -2).split("+"), "Plus"] : accelerator.split("+");
  const chord = { control: false, meta: false, alt: false, shift: false, key: "" };
  for (const raw of parts) {
    const part = raw.trim().toLowerCase();
    if (part === "commandorcontrol" || part === "cmdorctrl") {
      if (platform === "darwin") chord.meta = true;
      else chord.control = true;
    } else if (part === "command" || part === "cmd" || part === "super" || part === "meta") chord.meta = true;
    else if (part === "control" || part === "ctrl") chord.control = true;
    else if (part === "alt" || part === "option" || part === "altgr") chord.alt = true;
    else if (part === "shift") chord.shift = true;
    else if (!part || chord.key) return undefined;
    else chord.key = canonicalKey(raw.trim());
  }
  return chord.key ? chord : undefined;
}

function chordText(chord: Chord): string {
  const mods = [chord.control && "Control", chord.meta && "Meta", chord.alt && "Alt", chord.shift && "Shift"];
  return [...mods.filter(Boolean), chord.key].join("+");
}

/** The key an input event names, in accelerator form: letters and digits by position, the rest by value. */
function inputKey(input: Input): string {
  const letter = /^Key([A-Z])$/.exec(input.code);
  if (letter?.[1] !== undefined) return letter[1];
  const digit = /^Digit(\d)$/.exec(input.code);
  if (digit?.[1] !== undefined) return digit[1];
  const numpad = /^Numpad(\d)$/.exec(input.code);
  if (numpad?.[1] !== undefined) return `NUM${numpad[1]}`;
  return canonicalKey(input.key);
}

/** True when a keyDown input is exactly the chord: the same key and the same modifiers, no more. */
export function matchesChord(chord: Chord, input: Input): boolean {
  return (
    input.type === "keyDown" &&
    input.control === chord.control &&
    input.meta === chord.meta &&
    input.alt === chord.alt &&
    input.shift === chord.shift &&
    inputKey(input) === chord.key
  );
}

export interface ShortcutHostOptions {
  /** The renderer's origin: only its main frames may read the shortcut status. */
  readonly origin: string;
  /** Where global shortcuts are sent. */
  readonly getWindow: () => BrowserWindow | undefined;
  /** Failed registrations are written here (the app's `logger.forCategory("shortcuts")`). */
  readonly log?: (level: LogLevel, message: string) => void;
  /** Called for every shortcut that fires, before it reaches the renderer. */
  readonly onShortcut?: (event: ShortcutEvent) => void;
}

/**
 * Registers the app's shortcuts. Global ones go to the OS through `globalShortcut` and are sent to the main window;
 * local ones are matched on each attached window's keyboard input, so they fire only while that window is focused.
 * Duplicates, invalid accelerators and globals another application holds are logged and sent to the renderer.
 * Everything registered is unregistered on quit. Create it once the app is ready.
 */
export class ShortcutHost {
  #shortcuts: readonly ShortcutModel[] = [];
  #failures: readonly ShortcutFailure[] = [];
  #local: { readonly shortcut: ShortcutModel; readonly chord: Chord }[] = [];
  #global: string[] = [];
  readonly #windows = new Set<BrowserWindow>();

  constructor(
    private readonly options: ShortcutHostOptions,
    shortcuts: readonly ShortcutModel[] = [],
  ) {
    ipcMain.handle(IpcChannel.shortcutStatus, (event): ShortcutStatus => {
      senderWindow(event, options.origin);
      return this.status;
    });
    app.on("will-quit", () => { this.#unregister(); });
    this.set(shortcuts);
  }

  get status(): ShortcutStatus {
    return { shortcuts: this.#shortcuts, failures: this.#failures };
  }

  /** Replaces every shortcut: unregisters the previous ones, registers these and reports the failures. */
  set(shortcuts: readonly ShortcutModel[]): readonly ShortcutFailure[] {
    this.#unregister();
    this.#shortcuts = shortcuts.map((s) => ({ ...s }));
    const failures: ShortcutFailure[] = [];
    const taken = new Map<string, string>();
    for (const shortcut of this.#shortcuts) {
      const { id, accelerator, scope } = shortcut;
      const fail = (reason: ShortcutFailure["reason"], conflictsWith?: string): void => {
        failures.push({ id, accelerator, scope, reason, ...(conflictsWith ? { conflictsWith } : {}) });
      };
      const chord = parseAccelerator(accelerator);
      if (!chord) {
        fail("invalid");
        continue;
      }
      const text = chordText(chord);
      const owner = taken.get(text);
      if (owner !== undefined) {
        fail("duplicate", owner);
        continue;
      }
      if (scope === "local") {
        taken.set(text, id);
        this.#local.push({ shortcut, chord });
        continue;
      }
      let registered = false;
      try {
        registered = globalShortcut.register(accelerator, () => { this.#fire(shortcut, this.options.getWindow()); });
      } catch {
        fail("invalid");
        continue;
      }
      if (!registered) {
        fail("conflict");
        continue;
      }
      taken.set(text, id);
      this.#global.push(accelerator);
    }
    this.#failures = failures;
    for (const failure of failures) {
      this.options.log?.(
        "warn",
        `Shortcut "${failure.id}" (${failure.scope} ${failure.accelerator}) did not register: ${failure.reason}` +
          (failure.conflictsWith ? ` with "${failure.conflictsWith}".` : "."),
      );
    }
    for (const window of this.#windows) this.#sendFailures(window);
    return failures;
  }

  /** Fires local shortcuts on this window's keyboard input while it is focused, and tells it about failures. */
  attach(window: BrowserWindow): void {
    this.#windows.add(window);
    window.on("closed", () => this.#windows.delete(window));
    window.webContents.on("before-input-event", (event, input) => {
      if (input.isAutoRepeat) return;
      const match = this.#local.find((entry) => matchesChord(entry.chord, input));
      if (!match) return;
      event.preventDefault();
      this.#fire(match.shortcut, window);
    });
    window.webContents.on("did-finish-load", () => { this.#sendFailures(window); });
  }

  #fire(shortcut: ShortcutModel, window: BrowserWindow | undefined): void {
    const event: ShortcutEvent = { id: shortcut.id, accelerator: shortcut.accelerator, scope: shortcut.scope };
    this.options.onShortcut?.(event);
    if (window && !window.isDestroyed()) window.webContents.send(IpcChannel.shortcutFired, event);
  }

  #sendFailures(window: BrowserWindow): void {
    if (this.#failures.length && !window.isDestroyed()) {
      window.webContents.send(IpcChannel.shortcutFailed, this.#failures);
    }
  }

  #unregister(): void {
    for (const accelerator of this.#global) globalShortcut.unregister(accelerator);
    this.#global = [];
    this.#local = [];
  }
}
