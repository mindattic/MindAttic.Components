import { applyTheme, defaultTheme, followSystem, themes, themeStorageKey } from "@mindattic/electron-tokens";
import type { ThemeChoice } from "@mindattic/electron-react";
import { useSyncExternalStore } from "react";

let choice: ThemeChoice | undefined;
const listeners = new Set<() => void>();

function isChoice(value: string | null | undefined): value is ThemeChoice {
  return value === "system" || themes.some((theme) => theme.name === value);
}

/** The saved theme choice, or undefined when none (or an unknown one) is saved. */
export function savedTheme(): ThemeChoice | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
    const saved = globalThis.localStorage?.getItem(themeStorageKey);
    return isChoice(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

function notify(): void {
  for (const listener of listeners) listener();
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
globalThis.addEventListener?.("storage", (event: StorageEvent) => {
  if (event.key !== themeStorageKey || !isChoice(event.newValue)) return;
  choice = event.newValue;
  notify();
});

/**
 * Applies the saved theme choice (else `fallback`) to `root` right away, so the first paint already shows it; System
 * follows prefers-color-scheme. mountApp calls it before the first render. Returns the choice.
 */
export function restoreTheme(
  fallback: ThemeChoice = defaultTheme,
  root: HTMLElement = document.documentElement,
): ThemeChoice {
  choice = savedTheme() ?? fallback;
  if (choice === "system") followSystem(root);
  else applyTheme(choice, root);
  return choice;
}

/** The current theme choice: the last set, else the saved one, else `fallback`. */
export function themeChoice(fallback: ThemeChoice = defaultTheme): ThemeChoice {
  return (choice ??= savedTheme() ?? fallback);
}

/** Saves a theme choice; the Shell's KitProvider applies it live in every window of the app. */
export function setThemeChoice(next: ThemeChoice): void {
  choice = next;
  try {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
    globalThis.localStorage?.setItem(themeStorageKey, next);
  } catch {
    // Storage unavailable: the choice still applies for this session.
  }
  notify();
}

/** The theme choice as React state; ShellRoot passes it to KitProvider. */
export function useThemeChoice(fallback: ThemeChoice = defaultTheme): ThemeChoice {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => themeChoice(fallback),
  );
}
