import { BridgeContext } from "@mindattic/electron-react";
import { useCallback, useContext, useSyncExternalStore } from "react";
import { useShell } from "../ShellContext.js";
import { settingsStore } from "./settingsStore.js";

/**
 * A setting's value (its default until one is saved) and a setter that validates and saves it, locally or through
 * the section's host method; the setter resolves the error message, or undefined once saved. Every reader of the key
 * re-renders when it changes.
 */
export function useSetting<T = unknown>(key: string): [T, (value: T) => Promise<string | undefined>] {
  const { registry } = useShell();
  const bridge = useContext(BridgeContext);
  const store = settingsStore(registry);
  const subscribe = useCallback((listener: () => void) => store.subscribe(key, listener, bridge), [store, key, bridge]);
  const getSnapshot = useCallback(() => store.get(key, bridge) as T, [store, key, bridge]);
  const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const setValue = useCallback((next: T) => store.set(key, next, bridge), [store, key, bridge]);
  return [value, setValue];
}
