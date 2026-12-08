import { usePersistedState } from "../../hooks/usePersistedState.js";

const NO_STORAGE: Storage = {
  length: 0,
  clear: () => undefined,
  getItem: () => null,
  key: () => null,
  removeItem: () => undefined,
  setItem: () => undefined,
};

/**
 * A layout value that is controlled when `value` is given, saved under `persistKey` when one is given, and held in
 * memory otherwise. `onChange` hears every change either way.
 */
export function useStoredState<T>(
  value: T | undefined,
  defaultValue: T,
  onChange: ((value: T) => void) | undefined,
  persistKey: string | undefined,
): [T, (next: T) => void] {
  const [own, setOwn] = usePersistedState<T>(persistKey ?? "", defaultValue, persistKey ? {} : { storage: NO_STORAGE });
  const set = (next: T) => {
    if (value === undefined) setOwn(next);
    onChange?.(next);
  };
  return [value ?? own, set];
}
