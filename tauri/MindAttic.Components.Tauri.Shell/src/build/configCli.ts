import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { tauriCsp, type TauriCspAdditions, type TauriCspDirective } from "./csp.js";

export interface TauriConfigOptions {
  /** Fail when app.security.csp differs from the kit's policy instead of writing it. */
  check?: boolean;
  /** Sources added to the kit's policy, as tauriCsp takes them. */
  csp?: TauriCspAdditions;
}

/**
 * Writes the kit's CSP into app.security.csp of the tauri.conf.json at `configPath`, or with `check` throws when it
 * differs. Answers what it did, for the bin to print.
 */
export function syncTauriConfig(configPath: string, options: TauriConfigOptions = {}): string {
  const path = resolve(configPath);
  const text = readFileSync(path, "utf8").replace(/^﻿/, "");
  const config = JSON.parse(text) as { app?: { security?: { csp?: unknown } } };
  const policy = tauriCsp(options.csp);
  const current = config.app?.security?.csp;
  if (current === policy) return `${path}: app.security.csp is the kit's policy.`;
  if (options.check) {
    throw new Error(
      `${path}: app.security.csp differs from the kit's policy.\n  has:  ${JSON.stringify(current)}\n  kit:  ${policy}\n` +
        "Run mindattic-tauri-config without --check to write it.",
    );
  }
  // Replace the value in place when it can be found, so the rest of the file keeps its layout.
  const held = typeof current === "string" ? new RegExp(`("csp"\\s*:\\s*)${escapeRegExp(JSON.stringify(current))}`) : null;
  if (held && held.test(text)) {
    writeFileSync(path, text.replace(held, (_, key: string) => key + JSON.stringify(policy)));
  } else {
    config.app = { ...config.app, security: { ...config.app?.security, csp: policy } };
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    writeFileSync(path, JSON.stringify(config, null, 2).replace(/\n/g, newline) + newline);
  }
  return `${path}: app.security.csp written.`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Reads --csp directive=source arguments into additions. */
export function parseCspArguments(values: readonly string[]): TauriCspAdditions {
  const additions: Partial<Record<TauriCspDirective, string[]>> = {};
  for (const value of values) {
    const at = value.indexOf("=");
    if (at <= 0 || at === value.length - 1) throw new Error(`--csp takes directive=source; ${value} is neither.`);
    const name = value.slice(0, at) as TauriCspDirective;
    (additions[name] ??= []).push(value.slice(at + 1));
  }
  return additions;
}
