import type { ITheme } from "@xterm/xterm";
import { withAlpha } from "../Charts/chartTheme.js";

/**
 * The xterm.js theme from the --ma-* variables that apply to `element`, read again after every theme switch. Each
 * colour can be overridden by a --ma-term-* variable (e.g. --ma-term-red); the ANSI palette otherwise comes from the
 * status and accent tokens.
 */
export function readTerminalTheme(element: Element): ITheme {
  const style = getComputedStyle(element);
  const token = (name: string, fallback: string) => style.getPropertyValue(`--ma-${name}`).trim() || fallback;
  const term = (name: string, otherwise: string) => style.getPropertyValue(`--ma-term-${name}`).trim() || otherwise;

  const background = term("background", token("surface", "#1e1e1e"));
  const foreground = term("foreground", token("text", "#d4d4d4"));
  const muted = token("muted", "#808080");
  const accent = token("accent", "#3794ff");
  const red = term("red", token("bad", "#f14c4c"));
  const green = term("green", token("good", "#23d18b"));
  const yellow = term("yellow", token("warn", "#f5f543"));
  const blue = term("blue", accent);
  const magenta = term("magenta", token("other", "#d670d6"));
  const cyan = term("cyan", token("link", "#29b8db"));

  return {
    background,
    foreground,
    cursor: term("cursor", accent),
    cursorAccent: background,
    selectionBackground: term("selection", withAlpha(accent, 0.35)),
    selectionInactiveBackground: withAlpha(muted, 0.3),
    scrollbarSliderBackground: withAlpha(muted, 0.3),
    scrollbarSliderHoverBackground: withAlpha(muted, 0.5),
    scrollbarSliderActiveBackground: withAlpha(muted, 0.7),
    black: term("black", token("chrome", "#000000")),
    red,
    green,
    yellow,
    blue,
    magenta,
    cyan,
    white: term("white", foreground),
    brightBlack: term("bright-black", muted),
    brightRed: term("bright-red", red),
    brightGreen: term("bright-green", green),
    brightYellow: term("bright-yellow", yellow),
    brightBlue: term("bright-blue", blue),
    brightMagenta: term("bright-magenta", magenta),
    brightCyan: term("bright-cyan", cyan),
    brightWhite: term("bright-white", foreground),
  };
}
