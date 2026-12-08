/**
 * @mindattic/electron-tokens: the design tokens of the MindAttic Electron kit.
 * Colours come from MaPalette (dist/palette.css, `@mindattic/electron-tokens/palette.css`).
 */
import { tokenProperties, type TokenName } from "./generated/tokenNames.js";

export { tokenNames, tokenProperties, type TokenName } from "./generated/tokenNames.js";

/** The CSS reference for a colour token: `cssVar("MaAccent")` is `"var(--ma-accent)"`. */
export function cssVar(name: TokenName): string {
  return `var(${tokenProperties[name]})`;
}
