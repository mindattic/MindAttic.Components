import type { CommandContribution, CommandScope } from "../contributions.js";
import type { Registered, Registry } from "../registry.js";
import { canonicalAccelerator, InvalidAcceleratorError } from "./accelerator.js";

/** A command's accelerator, ready to bind. */
export interface ShortcutBinding {
  readonly command: Registered<CommandContribution>;
  readonly accelerator: string;
  readonly scope: CommandScope;
  /** The chord as canonicalAccelerator spells it on this platform. */
  readonly chord: string;
}

/** Thrown at startup when two commands claim one accelerator in one scope. */
export class DuplicateShortcutError extends Error {
  override readonly name = "DuplicateShortcutError";

  constructor(
    readonly accelerator: string,
    readonly scope: CommandScope,
    readonly first: string,
    readonly second: string,
  ) {
    super(`Duplicate accelerator "${accelerator}" in scope "${scope}": claimed by ${first} and by ${second}.`);
  }
}

function describe(command: Registered<CommandContribution>): string {
  return `command "${command.id}" from ${command.source}`;
}

/**
 * Every command accelerator in registry order. Throws DuplicateShortcutError naming both commands and their sources
 * when two claim one chord in one scope, and an Error naming the command when an accelerator does not parse.
 */
export function shortcutBindings(registry: Registry): ShortcutBinding[] {
  const claimed = new Map<string, Registered<CommandContribution>>();
  const bindings: ShortcutBinding[] = [];
  for (const command of registry.commands) {
    if (!command.accelerator) continue;
    const scope = command.scope ?? "global";
    let chord: string;
    try {
      chord = canonicalAccelerator(command.accelerator);
    } catch (error) {
      if (error instanceof InvalidAcceleratorError) throw new Error(`${describe(command)}: ${error.message}`);
      throw error;
    }
    const earlier = claimed.get(`${scope}\n${chord}`);
    if (earlier) throw new DuplicateShortcutError(command.accelerator, scope, describe(earlier), describe(command));
    claimed.set(`${scope}\n${chord}`, command);
    bindings.push({ command, accelerator: command.accelerator, scope, chord });
  }
  return bindings;
}

/** Whether the command applies now (its when() is absent or true). */
export function commandApplies(command: CommandContribution): boolean {
  return command.when?.() !== false;
}

/** The element a scope is bound to: undefined for global, else the page area or the panel's section. */
export function scopeSelector(scope: CommandScope): string | undefined {
  if (scope === "global") return undefined;
  if (scope === "page") return ".ma-shell__page";
  return `[data-panel="${CSS.escape(scope.slice("panel:".length))}"]`;
}
