import { useEffect, useRef, type RefObject } from "react";

export interface ShortcutOptions {
  /** Fire only while focus is inside this element; leave it out for a window-wide shortcut. */
  readonly scope?: RefObject<HTMLElement | null>;
  /** Default true. */
  readonly enabled?: boolean;
  /** Also fire while typing in a text field, textarea, select or contenteditable. Default false. */
  readonly allowInInputs?: boolean;
  /** Default true: the key stops there (no browser default, no outer shortcut). */
  readonly preventDefault?: boolean;
}

interface Combo {
  readonly key: string;
  readonly ctrl: boolean;
  readonly shift: boolean;
  readonly alt: boolean;
  readonly meta: boolean;
}

const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

const KEY_ALIASES: Record<string, string> = {
  esc: "escape",
  del: "delete",
  space: " ",
  plus: "+",
  up: "arrowup",
  down: "arrowdown",
  left: "arrowleft",
  right: "arrowright",
};

/** Parses "Ctrl+Shift+K", "Mod+S" (Ctrl, or Cmd on macOS), "Alt+F4", "Escape" or "F2". */
export function parseShortcut(text: string): Combo {
  const parts = text.split("+").map((part) => part.trim().toLowerCase());
  // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty last part ("Ctrl++") is the plus key too.
  const raw = parts.pop() || "+";
  const has = (name: string) => parts.includes(name);
  const mod = has("mod");
  return {
    key: KEY_ALIASES[raw] ?? raw,
    ctrl: has("ctrl") || has("control") || (mod && !IS_MAC),
    shift: has("shift"),
    alt: has("alt") || has("option"),
    meta: has("meta") || has("cmd") || has("win") || (mod && IS_MAC),
  };
}

/** Whether `event` is the shortcut `combo`; modifiers must match exactly. */
export function matchesShortcut(event: KeyboardEvent, combo: Combo): boolean {
  return (
    event.key.toLowerCase() === combo.key &&
    event.ctrlKey === combo.ctrl &&
    event.shiftKey === combo.shift &&
    event.altKey === combo.alt &&
    event.metaKey === combo.meta
  );
}

function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (!(target instanceof HTMLInputElement)) return false;
  return !["button", "checkbox", "radio", "range", "reset", "submit", "color", "file", "image"].includes(target.type);
}

/**
 * Runs `handler` when one of `shortcuts` is pressed: window-wide, or only while focus is inside `scope`. Shortcuts
 * do not fire while typing in a field unless `allowInInputs` is set.
 */
export function useShortcut(
  shortcuts: string | readonly string[],
  handler: (event: KeyboardEvent) => void,
  { scope, enabled = true, allowInInputs = false, preventDefault = true }: ShortcutOptions = {},
): void {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });

  const list = typeof shortcuts === "string" ? shortcuts : shortcuts.join("\n");

  useEffect(() => {
    if (!enabled) return;
    const target: HTMLElement | Window | null = scope ? scope.current : window;
    if (!target) return;
    const combos = list.split("\n").map(parseShortcut);
    const onKeyDown = (event: Event) => {
      const key = event as KeyboardEvent;
      if (key.defaultPrevented || key.isComposing) return;
      if (!allowInInputs && isTextInput(key.target)) return;
      if (!combos.some((combo) => matchesShortcut(key, combo))) return;
      if (preventDefault) {
        key.preventDefault();
        key.stopPropagation();
      }
      handlerRef.current(key);
    };
    target.addEventListener("keydown", onKeyDown);
    return () => { target.removeEventListener("keydown", onKeyDown); };
  }, [list, scope, enabled, allowInInputs, preventDefault]);
}
