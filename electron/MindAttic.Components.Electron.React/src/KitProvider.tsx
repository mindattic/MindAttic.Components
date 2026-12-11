import {
  applyTheme,
  currentTheme,
  defaultTheme as tokensDefaultTheme,
  followSystem,
  onThemeChange,
  themeStorageKey,
  themes,
  type ThemeName,
} from "@mindattic/electron-tokens";
import { createContext, useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from "react";

/** A theme by name, or "system" to follow the system's light or dark preference. */
export type ThemeChoice = ThemeName | "system";

export interface ThemeContextValue {
  /** The theme on screen, e.g. "dark" while following a system that prefers dark. */
  readonly theme: ThemeName;
  /** What the user chose: a theme name or "system". */
  readonly choice: ThemeChoice;
  /** Switches every control live; the choice is saved when the provider persists. */
  readonly setTheme: (choice: ThemeChoice) => void;
  /** Every theme the tokens ship, with its kind (dark or light). */
  readonly themes: typeof themes;
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export interface KitProviderProps {
  /** Controlled theme choice; leave it out to let the provider own it (and persist it). */
  readonly theme?: ThemeChoice;
  /** The first choice when uncontrolled and nothing is saved. Default: the tokens' default theme (dark). */
  readonly defaultTheme?: ThemeChoice;
  /** Called with the new choice whenever setTheme runs. */
  readonly onThemeChange?: (choice: ThemeChoice) => void;
  /** Save the uncontrolled choice in localStorage under the tokens' themeStorageKey. Default true. */
  readonly persist?: boolean;
  /** The element that carries data-theme and the .ma-kit class. Default document.documentElement. */
  readonly root?: HTMLElement;
  readonly children?: ReactNode;
}

function isChoice(value: string | null | undefined): value is ThemeChoice {
  return value === "system" || themes.some((t) => t.name === value);
}

function readSaved(): ThemeChoice | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- localStorage is missing outside a browser window (a worker, a test or server render).
    const saved = globalThis.localStorage?.getItem(themeStorageKey);
    return isChoice(saved) ? saved : undefined;
  } catch {
    return undefined;
  }
}

function save(choice: ThemeChoice): void {
  try {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- localStorage is missing outside a browser window (a worker, a test or server render).
    globalThis.localStorage?.setItem(themeStorageKey, choice);
  } catch {
    // Storage can be unavailable (a sandboxed or private page); the choice still applies for this session.
  }
}

/**
 * Themes every control below it: applies the chosen theme (or follows the system) on the root element, where every
 * --ma-* variable switches live, and turns on the kit's base styles with the .ma-kit class.
 */
export function KitProvider({
  theme,
  defaultTheme = tokensDefaultTheme,
  onThemeChange: onChoiceChange,
  persist = true,
  root,
  children,
}: KitProviderProps) {
  const [ownChoice, setOwnChoice] = useState<ThemeChoice>(() => (persist ? readSaved() : undefined) ?? defaultTheme);
  const choice = theme ?? ownChoice;
  const element = root ?? (typeof document === "undefined" ? undefined : document.documentElement);
  const [shown, setShown] = useState<ThemeName>(() => (element ? currentTheme(element) : tokensDefaultTheme));

  useLayoutEffect(() => {
    if (!element) return;
    element.classList.add("ma-kit");
    return () => { element.classList.remove("ma-kit"); };
  }, [element]);

  useLayoutEffect(() => {
    if (!element) return;
    const stop = onThemeChange(() => { setShown(currentTheme(element)); });
    let stopFollowing: (() => void) | undefined;
    if (choice === "system") stopFollowing = followSystem(element);
    else applyTheme(choice, element);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads back the theme the DOM now carries after applying the choice.
    setShown(currentTheme(element));
    return () => {
      stop();
      stopFollowing?.();
    };
  }, [choice, element]);

  useEffect(() => {
    if (persist && theme === undefined) save(ownChoice);
  }, [persist, theme, ownChoice]);

  const setTheme = useCallback(
    (next: ThemeChoice) => {
      if (theme === undefined) setOwnChoice(next);
      onChoiceChange?.(next);
    },
    [theme, onChoiceChange],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({ theme: shown, choice, setTheme, themes }),
    [shown, choice, setTheme],
  );

  return <ThemeContext value={value}>{children}</ThemeContext>;
}
