// Settings and the theme choice in the web view's localStorage, under the keys the Electron Shell uses: a setting as
// JSON at "ma-settings.<key>" (settingsStore.ts), the theme choice as its name at the Tokens' themeStorageKey
// (restoreTheme.ts). The theme list is the Tokens package's generated data, never a list written here. Loaded by
// MaJsModule as "storage"; MaLocalSettings and MaThemeChoice read and write through it.
import { themes as tokenThemes } from "../../../../../electron/MindAttic.Components.Electron.Tokens/src/generated/themes.js";
import { themeStorageKey } from "../../../../../electron/MindAttic.Components.Electron.Tokens/src/theme.js";

/** A theme the Tokens package ships. */
export interface Theme {
  readonly name: string;
  readonly label: string;
  readonly kind: string;
}

const settingPrefix = "ma-settings.";

function storage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function read(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    storage()?.setItem(key, value);
  } catch {
    // Storage full or unavailable: the value still holds for this session.
  }
}

/** Every theme, in the Tokens package's order. */
export function themes(): readonly Theme[] {
  return tokenThemes;
}

/** The setting's saved JSON text, or null when none is saved. */
export function readSetting(key: string): string | null {
  return read(settingPrefix + key);
}

/** Saves the setting's JSON text. */
export function writeSetting(key: string, json: string): void {
  write(settingPrefix + key, json);
}

/** The saved theme choice ("system" or a theme's name), or null when none is saved. */
export function readTheme(): string | null {
  return read(themeStorageKey);
}

/** Saves the theme choice. */
export function writeTheme(choice: string): void {
  write(themeStorageKey, choice);
}

/** The theme System stands for now: "light" when the system prefers light, else "dark". */
export function systemTheme(): string {
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
