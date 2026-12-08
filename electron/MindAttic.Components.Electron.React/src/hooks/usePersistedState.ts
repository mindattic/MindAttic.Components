import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from "react";

export interface PersistedStateOptions<T> {
  /** Where the value lives; default localStorage. */
  readonly storage?: Storage;
  /** Turns the value into text; default JSON.stringify. */
  readonly serialize?: (value: T) => string;
  /** Turns stored text back into a value; default JSON.parse. A throw falls back to the initial value. */
  readonly deserialize?: (text: string) => T;
}

function defaultStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * useState that survives reloads: the value is saved under `key` (localStorage by default) on every set, read back
 * on mount, and followed when another window of the app changes it.
 */
export function usePersistedState<T>(
  key: string,
  initial: T | (() => T),
  { storage, serialize = JSON.stringify, deserialize = JSON.parse as (text: string) => T }: PersistedStateOptions<T> = {},
): [T, Dispatch<SetStateAction<T>>] {
  const store = storage ?? defaultStorage();
  const read = useCallback((): T => {
    try {
      const text = store?.getItem(key);
      if (text != null) return deserialize(text);
    } catch {
      // Unreadable or unparsable: fall back to the initial value.
    }
    return typeof initial === "function" ? (initial as () => T)() : initial;
    // Like useState, the initial value is read once per key, not tracked.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, key, deserialize]);

  const [state, setState] = useState(() => ({ key, value: read() }));
  let value = state.value;
  if (state.key !== key) {
    value = read();
    setState({ key, value });
  }

  const setValue = useCallback<Dispatch<SetStateAction<T>>>(
    (action) => {
      setState((prev) => {
        const next = typeof action === "function" ? (action as (prev: T) => T)(prev.value) : action;
        try {
          store?.setItem(key, serialize(next));
        } catch {
          // Storage full or unavailable: the value still holds for this session.
        }
        return { key, value: next };
      });
    },
    [store, key, serialize],
  );

  useEffect(() => {
    if (!store || typeof window === "undefined") return;
    const onStorage = (event: StorageEvent) => {
      if (event.storageArea === store && event.key === key) setState({ key, value: read() });
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [store, key, read]);

  return [value, setValue];
}
