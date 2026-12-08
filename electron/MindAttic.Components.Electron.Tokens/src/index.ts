/**
 * @mindattic/electron-tokens: the design tokens of the MindAttic Electron kit.
 * Colours come from MaPalette (`@mindattic/electron-tokens/palette.css`); type, spacing, radii, motion,
 * focus ring and the bundled Outfit font from src/scale.json (`@mindattic/electron-tokens/scale.css`).
 */
import { tokenProperties, type TokenName } from "./generated/tokenNames.js";

export { tokenNames, tokenProperties, type TokenName } from "./generated/tokenNames.js";
export { scale } from "./generated/scale.js";

/** The CSS reference for a colour token: `cssVar("MaAccent")` is `"var(--ma-accent)"`. */
export function cssVar(name: TokenName): string {
  return `var(${tokenProperties[name]})`;
}
