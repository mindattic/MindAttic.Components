import { invoke } from "@tauri-apps/api/core";

/** Calls `command` of the Tauri plugin mindattic, which the crate mindattic-tauri-main registers. */
export function invokeKit<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  return invoke<T>(`plugin:mindattic|${command}`, args);
}
