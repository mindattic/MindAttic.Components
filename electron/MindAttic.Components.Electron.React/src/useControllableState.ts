import { useCallback, useState } from "react";

/**
 * A value that is controlled when `value` is given and owned by the component otherwise, as every control here is.
 * `setValue` calls `onChange` either way and updates the owned value only when uncontrolled.
 */
export function useControllableState<T>(
  value: T | undefined,
  defaultValue: T | (() => T),
  onChange?: (value: T) => void,
): [T, (next: T) => void] {
  const [own, setOwn] = useState(defaultValue);
  const controlled = value !== undefined;
  const setValue = useCallback(
    (next: T) => {
      if (!controlled) setOwn(() => next);
      onChange?.(next);
    },
    [controlled, onChange],
  );
  return [controlled ? value : own, setValue];
}
