import { useCallback, useSyncExternalStore } from "react";
import { useBridge } from "./BridgeProvider.js";

/**
 * The host's value at a state path, re-rendering on every snapshot and patch (useSyncExternalStore over the
 * StateMirror). Undefined until the first snapshot arrives, or `fallback` when one is given.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public generic: callers name the state's type.
export function useHostState<T = unknown>(path: string): T | undefined;
export function useHostState<T = unknown>(path: string, fallback: T): T;
export function useHostState<T = unknown>(path: string, fallback?: T): T | undefined {
  return useBackendState(undefined, path, fallback);
}

/** useHostState on the BridgeProvider named `backend` (the nearest when undefined). */
export function useBackendState<T = unknown>(backend: string | undefined, path: string, fallback?: T): T | undefined {
  const { bridge, api } = useBridge(backend);
  const subscribe = useCallback((onChange: () => void) => api.state(path as never, onChange), [api, path]);
  const getSnapshot = useCallback(() => bridge.mirror.get<T>(path), [bridge, path]);
  const value = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return value === undefined ? fallback : value;
}
