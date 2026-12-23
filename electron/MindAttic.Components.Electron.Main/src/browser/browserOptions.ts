/** One of `createApp({ browsers })`: a web page the app shows inside its windows. */
export interface BrowserOptions {
  /**
   * Where its cookies, logins and storage live: `persist:<name>` keeps them between runs, another name lasts until the
   * app quits. A function gives each `instance` its own, e.g. one login per account.
   */
  readonly partition: string | ((instance: string) => string);
  /** The page a new view opens. Default: `about:blank`. */
  readonly url?: string;
  /**
   * What a page asking for a new window gets: `pane` opens its address in the same view, `deny` nothing. No second
   * window ever opens. Default: `pane`.
   */
  readonly popups?: "pane" | "deny";
  /**
   * What the page's own alert, confirm and leave-page dialogs do: `show` asks the person, `accept` answers OK and logs
   * their kind (not their text), so a page driven by automation never waits on one. Electron has no prompt(): it throws
   * in the page either way. Default: `show`.
   */
  readonly dialogs?: "show" | "accept";
  /** Electron permission names the page may be granted (e.g. `clipboard-sanitized-write`). Default: none. */
  readonly permissions?: readonly string[];
}

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const INSTANCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._@-]{0,127}$/;

/** Throws unless every browser has a kit name, a partition of its own and an address a view may open. */
export function assertBrowsers(browsers: Readonly<Record<string, BrowserOptions>>): void {
  for (const [name, spec] of Object.entries(browsers)) {
    if (!NAME_PATTERN.test(name)) {
      throw new Error(`createApp: browser name "${name}" must be lower-case letters, digits and dashes.`);
    }
    if (typeof spec.partition === "string") assertPartition(name, spec.partition);
    if (spec.url !== undefined && browserUrl(spec.url) === undefined) {
      throw new Error(`createApp: browser "${name}" url must be an http(s) address.`);
    }
  }
}

/** The partition of one instance; an empty one would be the app's own session, so it throws. */
export function partitionFor(name: string, spec: BrowserOptions, instance: string): string {
  const partition = typeof spec.partition === "string" ? spec.partition : spec.partition(instance);
  assertPartition(name, partition);
  return partition;
}

function assertPartition(name: string, partition: string): void {
  if (partition === "" || partition === "persist:") throw new Error(`createApp: browser "${name}" needs a partition name.`);
}

/** The instance of a renderer's request (`""` when it names none), or undefined when it is not a valid one. */
export function browserInstance(value: unknown): string | undefined {
  if (value === undefined || value === "") return "";
  return typeof value === "string" && INSTANCE_PATTERN.test(value) ? value : undefined;
}

/** The address a view may be sent to, normalised: http, https or `about:blank`; undefined for anything else. */
export function browserUrl(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  if (value === "about:blank") return value;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Whole window pixels for a rectangle in the page's CSS pixels at `zoom`, with no gap or overlap between neighbours. */
export function windowBounds(
  rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  zoom: number,
): { x: number; y: number; width: number; height: number } {
  const x = Math.round(rect.x * zoom);
  const y = Math.round(rect.y * zoom);
  return {
    x,
    y,
    width: Math.max(0, Math.round((rect.x + rect.width) * zoom) - x),
    height: Math.max(0, Math.round((rect.y + rect.height) * zoom) - y),
  };
}

/** A browser's zoom steps. */
const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
/** Chromium gives a factor back a hair off what it was set to. */
const ZOOM_TOLERANCE = 0.005;

/** The zoom after one step in or out of `current`, held to 25%-500%; 0 is back to 100%. */
export function zoomStep(current: number, direction: -1 | 0 | 1): number {
  if (direction === 0) return 1;
  const next =
    direction > 0
      ? ZOOM_STEPS.find((step) => step > current + ZOOM_TOLERANCE)
      : ZOOM_STEPS.filter((step) => step < current - ZOOM_TOLERANCE).at(-1);
  return next ?? (direction > 0 ? ZOOM_STEPS.at(-1) : ZOOM_STEPS[0]) ?? 1;
}

/** The longest text Find looks for. */
const MAX_FIND_LENGTH = 1000;

/** The text of a renderer's find command, or undefined when it is not a valid one. */
export function findText(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= MAX_FIND_LENGTH ? value : undefined;
}
