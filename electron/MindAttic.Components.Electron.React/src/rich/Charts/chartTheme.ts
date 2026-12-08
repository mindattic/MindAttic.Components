/** A series colour by token: each maps to the --ma-* variable of the same name. */
export type ChartColor = "accent" | "good" | "warn" | "bad" | "other" | "star" | "link" | "rec" | "muted";

/** The order series take colours in when they name none. */
export const seriesColors: readonly ChartColor[] = ["accent", "good", "warn", "other", "star", "link", "bad", "rec"];

/** The colours and font a chart draws with, read from the --ma-* tokens on screen. */
export interface ChartTheme {
  readonly text: string;
  readonly muted: string;
  readonly grid: string;
  readonly surface: string;
  readonly font: string;
  readonly colors: Readonly<Record<ChartColor, string>>;
}

const fallback: ChartTheme = {
  text: "#e6e6e6",
  muted: "#9a9a9a",
  grid: "#3a3a3a",
  surface: "#1e1e1e",
  font: "11px system-ui, sans-serif",
  colors: {
    accent: "#3b82f6",
    good: "#2fbf71",
    warn: "#f5a524",
    bad: "#ff7a7d",
    other: "#b48cff",
    star: "#f5c542",
    link: "#3b82f6",
    rec: "#ff7a7d",
    muted: "#9a9a9a",
  },
};

/**
 * Reads the chart's colours from the --ma-* variables that apply to `element`, so a chart drawn on a canvas follows
 * the theme the way CSS controls do; read again after every theme switch.
 */
export function readChartTheme(element: Element): ChartTheme {
  const style = getComputedStyle(element);
  const token = (name: string, otherwise: string) => style.getPropertyValue(`--ma-${name}`).trim() || otherwise;
  const size = token("text-sm", "11");
  const family = token("font-family", "system-ui, sans-serif");
  const colors = {} as Record<ChartColor, string>;
  for (const name of Object.keys(fallback.colors) as ChartColor[]) colors[name] = token(name, fallback.colors[name]);
  return {
    text: token("text", fallback.text),
    muted: token("muted", fallback.muted),
    grid: token("chart-grid", fallback.grid),
    surface: token("surface", fallback.surface),
    font: `${/^\d+(\.\d+)?$/.test(size) ? `${size}px` : size} ${family}`,
    colors,
  };
}

/** `color` at `alpha` opacity, for area fills and dimmed marks; colours it can't parse come back unchanged. */
export function withAlpha(color: string, alpha: number): string {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(color)?.[1];
  if (hex && (hex.length === 3 || hex.length === 4 || hex.length === 6 || hex.length === 8)) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
    const own = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    return `rgba(${r}, ${g}, ${b}, ${own * alpha})`;
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(color);
  return rgb ? `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${alpha})` : color;
}
