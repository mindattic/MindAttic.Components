// Command shortcuts in the web view, as CommandsProvider and useShortcut in the Electron kit: each binding's
// accelerator (Electron's grammar, "CmdOrCtrl+1") is read by the Electron Shell's own accelerator.ts, and a matching
// keydown in the binding's scope calls back into .NET with the command's id. The key matching is useShortcut's,
// written again here because that file imports React. Loaded by MaJsModule as "shortcuts"; MaShortcuts binds through it.
import { toShortcut } from "../../../../../electron/MindAttic.Components.Electron.Shell/src/commands/accelerator.js";

/** The DotNetObjectReference Blazor passes for a .NET object. */
export interface DotNetObject {
  invokeMethodAsync(method: string, ...args: unknown[]): Promise<unknown>;
}

/** A command's key, as MaShortcutBinding sends it. */
export interface Binding {
  readonly commandId: string;
  readonly accelerator: string;
  /** "global", "page" or "panel:<id>". */
  readonly scope: string;
  readonly allowInInputs: boolean;
}

/** Stops the listener bindShortcuts started. */
export interface Listener {
  dispose(): void;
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

function parseShortcut(text: string): Combo {
  const parts = text.split("+").map((part) => part.trim().toLowerCase());
  const raw = parts.pop() || "+";
  const has = (name: string): boolean => parts.includes(name);
  const mod = has("mod");
  return {
    key: KEY_ALIASES[raw] ?? raw,
    ctrl: has("ctrl") || has("control") || (mod && !IS_MAC),
    shift: has("shift"),
    alt: has("alt") || has("option"),
    meta: has("meta") || has("cmd") || has("win") || (mod && IS_MAC),
  };
}

function matchesShortcut(event: KeyboardEvent, combo: Combo): boolean {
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

/** The element a scope is bound to: undefined for global, else the page area or the panel's section. */
function scopeSelector(scope: string): string | undefined {
  if (scope === "global") return undefined;
  if (scope === "page") return ".ma-shell__page";
  return `[data-panel="${CSS.escape(scope.slice("panel:".length))}"]`;
}

/**
 * Calls <method>(commandId) on <target> when a binding's key is pressed in its scope, until disposed. While a text field
 * has focus a key fires only if it is a chord with Ctrl, Cmd or Alt (as CommandsProvider passes allowInInputs) or its
 * binding allows it. The first binding that matches takes the key.
 */
export function bindShortcuts(target: DotNetObject, method: string, bindings: readonly Binding[]): Listener {
  const bound = bindings.map((binding) => {
    const combo = parseShortcut(toShortcut(binding.accelerator));
    const inInputs = binding.allowInInputs || combo.ctrl || combo.meta || combo.alt;
    return { ...binding, combo, inInputs, selector: scopeSelector(binding.scope) };
  });
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing) return;
    const typing = isTextInput(event.target);
    const binding = bound.find(
      (candidate) =>
        (candidate.inInputs || !typing) &&
        matchesShortcut(event, candidate.combo) &&
        (!candidate.selector || (event.target instanceof Element && event.target.closest(candidate.selector))),
    );
    if (!binding) return;
    event.preventDefault();
    event.stopPropagation();
    target.invokeMethodAsync(method, binding.commandId).catch((error: unknown) => {
      console.error(`Command "${binding.commandId}" failed.`, error);
    });
  };
  window.addEventListener("keydown", onKeyDown);
  return {
    dispose: () => window.removeEventListener("keydown", onKeyDown),
  };
}
