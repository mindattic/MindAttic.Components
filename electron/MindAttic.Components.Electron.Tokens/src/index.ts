/**
 * @mindattic/electron-tokens: the design tokens of the MindAttic Electron kit.
 * Colours come from MaPalette (`@mindattic/electron-tokens/palette.css`); type, spacing, radii, motion,
 * focus ring and the bundled Outfit font from src/scale.json (`@mindattic/electron-tokens/scale.css`);
 * the web package's themes as `themes/<name>.css`. `@mindattic/electron-tokens/all.css` is all of them in one file.
 */
import { tokenProperties, type TokenName } from "./generated/tokenNames.js";

export { tokenNames, tokenProperties, type TokenName } from "./generated/tokenNames.js";
export { scale } from "./generated/scale.js";
export {
  applyTheme,
  currentTheme,
  defaultTheme,
  followSystem,
  onThemeChange,
  themes,
  themeStorageKey,
  type ThemeKind,
  type ThemeName,
} from "./theme.js";

/** The CSS reference for a colour token: `cssVar("MaAccent")` is `"var(--ma-accent)"`. */
export function cssVar(name: TokenName): string {
  return `var(${tokenProperties[name]})`;
}
