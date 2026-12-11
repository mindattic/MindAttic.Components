import { themes } from "./generated/themes.js";

export { themes };

/** A theme's `data-theme` value, e.g. "dark", "light", "cyberspace". */
export type ThemeName = (typeof themes)[number]["name"];

/** Whether a theme is dark or light (its `color-scheme`). */
export type ThemeKind = (typeof themes)[number]["kind"];

/** The theme used when none is set: MaPalette Dark, the `:root` palette. */
export const defaultTheme: ThemeName = "dark";

/**
 * The storage key an app keeps the user's theme choice under. Persistence belongs to the React package;
 * Tokens only names the key so every app uses the same one.
 */
export const themeStorageKey = "mindattic.theme";

const listeners = new Set<(name: ThemeName) => void>();
let stopFollowing: (() => void) | undefined;

function isThemeName(name: string | undefined): name is ThemeName {
  return themes.some((t) => t.name === name);
}

function setTheme(name: ThemeName, root: HTMLElement): void {
  if (root.dataset.theme === name) return;
  root.dataset.theme = name;
  for (const listener of listeners) listener(name);
}

/**
 * Switches to the theme called `name` by setting `data-theme` on `root`; every --ma-* variable follows
 * live, with no reload. Stops {@link followSystem}.
 * @throws RangeError when no theme has that name.
 */
export function applyTheme(name: ThemeName, root: HTMLElement = document.documentElement): void {
  if (!isThemeName(name)) throw new RangeError(`There is no '${String(name)}' theme.`);
  stopFollowing?.();
  setTheme(name, root);
}

/** The theme `root` shows: its `data-theme`, or {@link defaultTheme} when that is unset or unknown. */
export function currentTheme(root: HTMLElement = document.documentElement): ThemeName {
  const name = root.dataset.theme;
  return isThemeName(name) ? name : defaultTheme;
}

/**
 * Follows the system's `prefers-color-scheme` (Light when it prefers light, otherwise Dark) and keeps
 * following it as it changes, until {@link applyTheme} is called or the returned function is.
 */
export function followSystem(root: HTMLElement = document.documentElement): () => void {
  stopFollowing?.();
  const query = window.matchMedia("(prefers-color-scheme: light)");
  const follow = (): void => {
    setTheme(query.matches ? "light" : "dark", root);
  };
  query.addEventListener("change", follow);
  const stop = (): void => {
    query.removeEventListener("change", follow);
    if (stopFollowing === stop) stopFollowing = undefined;
  };
  stopFollowing = stop;
  follow();
  return stop;
}

/** Calls `callback` with the new theme's name after every change; returns the function that unsubscribes. */
export function onThemeChange(callback: (name: ThemeName) => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
