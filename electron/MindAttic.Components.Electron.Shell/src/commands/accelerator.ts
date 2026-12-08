/**
 * Electron's accelerator grammar ("CmdOrCtrl+Shift+P"), so one string drives the native menus, the TitleBar menu,
 * the palette and the in-window keys.
 */
export interface Accelerator {
  /** Ctrl on Windows and Linux, Cmd on macOS. */
  readonly mod: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  /** The key as Electron names it, e.g. "P", "F2", "Up", "Plus". */
  readonly key: string;
}

/** Thrown when an accelerator does not parse. */
export class InvalidAcceleratorError extends Error {
  override readonly name = "InvalidAcceleratorError";

  constructor(readonly accelerator: string) {
    super(`"${accelerator}" is not an accelerator (Electron's grammar, e.g. "CmdOrCtrl+Shift+P").`);
  }
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const MODIFIERS: Record<string, keyof Omit<Accelerator, "key">> = {
  cmdorctrl: "mod",
  commandorcontrol: "mod",
  ctrl: "ctrl",
  control: "ctrl",
  cmd: "meta",
  command: "meta",
  super: "meta",
  meta: "meta",
  alt: "alt",
  option: "alt",
  altgr: "alt",
  shift: "shift",
};

/** Electron key names that differ from what useShortcut matches against KeyboardEvent.key. */
const SHORTCUT_KEYS: Record<string, string> = {
  plus: "plus",
  space: "space",
  return: "enter",
  esc: "escape",
  up: "up",
  down: "down",
  left: "left",
  right: "right",
};

/** Parses "CmdOrCtrl+Shift+P"; throws InvalidAcceleratorError for an empty key or an unknown modifier. */
export function parseAccelerator(accelerator: string): Accelerator {
  const parts = accelerator.split("+").map((part) => part.trim());
  const key = parts.pop();
  if (!key) throw new InvalidAcceleratorError(accelerator);
  const parsed = { mod: false, ctrl: false, meta: false, alt: false, shift: false };
  for (const part of parts) {
    const modifier = MODIFIERS[part.toLowerCase()];
    if (!modifier) throw new InvalidAcceleratorError(accelerator);
    parsed[modifier] = true;
  }
  return { ...parsed, key: key.length === 1 ? key.toUpperCase() : key };
}

function resolved(accelerator: Accelerator): Accelerator {
  if (!accelerator.mod) return accelerator;
  return { ...accelerator, mod: false, ctrl: accelerator.ctrl || !IS_MAC, meta: accelerator.meta || IS_MAC };
}

/** One spelling per chord on this platform, so "CmdOrCtrl+Shift+P" and "Shift+Ctrl+p" compare equal on Windows. */
export function canonicalAccelerator(accelerator: string): string {
  const { ctrl, meta, alt, shift, key } = resolved(parseAccelerator(accelerator));
  return [ctrl && "Ctrl", meta && "Meta", alt && "Alt", shift && "Shift", key.toLowerCase()].filter(Boolean).join("+");
}

/** The accelerator as menus and the palette show it: "Ctrl+Shift+P" on Windows and Linux, "Cmd+Shift+P" on macOS. */
export function formatAccelerator(accelerator: string): string {
  try {
    const { ctrl, meta, alt, shift, key } = resolved(parseAccelerator(accelerator));
    const names = [ctrl && "Ctrl", meta && (IS_MAC ? "Cmd" : "Win"), alt && (IS_MAC ? "Option" : "Alt"), shift && "Shift"];
    return [...names.filter(Boolean), key === "Plus" ? "+" : key].join("+");
  } catch {
    return accelerator;
  }
}

/** The accelerator in useShortcut's grammar ("Mod+Shift+P"). */
export function toShortcut(accelerator: string): string {
  const { mod, ctrl, meta, alt, shift, key } = parseAccelerator(accelerator);
  const name = SHORTCUT_KEYS[key.toLowerCase()] ?? key.toLowerCase();
  return [mod && "Mod", ctrl && "Ctrl", meta && "Meta", alt && "Alt", shift && "Shift", name].filter(Boolean).join("+");
}
