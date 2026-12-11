import { invoke, type InvokeArgs, type InvokeOptions } from "@tauri-apps/api/core";

/** Calls `command` of the Tauri plugin mindattic, which the crate mindattic-tauri-main registers. */
export function invokeKit<T>(command: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
  return invoke<T>(`plugin:mindattic|${command}`, args, options);
}
