import { resolve } from "node:path";
import { IpcChannel } from "@mindattic/electron-bridge/main";
import type { DeepLink } from "@mindattic/electron-bridge/preload";
import { app, ipcMain, type BrowserWindow } from "electron";
import { APP_SCHEME } from "../appProtocol.js";
import { senderWindow } from "../windows/windowControls.js";

const SCHEME_PATTERN = /^[a-z][a-z0-9+.-]*$/;
const RESERVED_SCHEMES = new Set([
  APP_SCHEME,
  "http",
  "https",
  "file",
  "ftp",
  "ws",
  "wss",
  "data",
  "blob",
  "javascript",
  "about",
  "devtools",
  "chrome",
  "mailto",
]);
const MAX_LINK_LENGTH = 2048;

/** Throws unless `scheme` can be an app's deep-link protocol: lower-case, not a web or built-in scheme. */
export function assertDeepLinkScheme(scheme: string): void {
  if (!SCHEME_PATTERN.test(scheme) || RESERVED_SCHEMES.has(scheme)) {
    throw new Error(`createApp: protocol "${scheme}" must be a lower-case scheme of the app's own, not a web or built-in one.`);
  }
}

/**
 * Parses `raw` as a `<scheme>://` link. Any other scheme, an over-long link, or a path with control characters or
 * bad escapes answers undefined. `x://a/./b/../c//` and `x:///a/c` both route to `/a/c`.
 */
export function parseDeepLink(scheme: string, raw: unknown): DeepLink | undefined {
  if (typeof raw !== "string" || raw.length > MAX_LINK_LENGTH) return undefined;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.protocol !== `${scheme}:`) return undefined;
  const segments: string[] = [];
  for (const part of `${url.host}/${url.pathname}`.split("/")) {
    let segment: string;
    try {
      segment = decodeURIComponent(part);
    } catch {
      return undefined;
    }
    // eslint-disable-next-line no-control-regex -- control characters are exactly what a path segment must not hold.
    if (/[\u0000-\u001f\u007f\\]/.test(segment)) return undefined;
    // An encoded slash belongs to the segment (an id such as machine/session, M.COMP-T683): it stays encoded in the path,
    // so it is never split or read as "..", and the app decodes it with the rest of its route.
    if (segment.includes("/")) {
      segments.push(part);
      continue;
    }
    if (segment === "" || segment === ".") continue;
    if (segment === "..") segments.pop();
    else segments.push(segment);
  }
  const query: Record<string, string> = {};
  for (const [key, value] of url.searchParams) if (!(key in query)) query[key] = value;
  return { url: raw, path: `/${segments.join("/")}`, query };
}

/** The first `<scheme>://` link on a command line (Windows and Linux pass the link as an argument). */
export function findDeepLink(scheme: string, argv: readonly string[]): DeepLink | undefined {
  for (const arg of argv) {
    const link = parseDeepLink(scheme, arg);
    if (link) return link;
  }
  return undefined;
}

/**
 * Makes this app the OS handler for `<scheme>://`. Under `electron .` in dev it registers the Electron binary with the
 * app's entry as its argument, so links reach the dev build too.
 */
export function registerDeepLinkProtocol(scheme: string): boolean {
  const entry = process.argv[1];
  if (process.defaultApp && entry !== undefined) {
    return app.setAsDefaultProtocolClient(scheme, process.execPath, [resolve(entry)]);
  }
  return app.setAsDefaultProtocolClient(scheme);
}

/** For an app without a protocol, which has no router: the renderer still takes its launch link, and there is none. */
export function answerNoDeepLink(origin: string): void {
  ipcMain.handle(IpcChannel.deepLinkTake, (event): null => {
    senderWindow(event, origin);
    return null;
  });
}

export interface DeepLinkRouterOptions {
  readonly scheme: string;
  /** The renderer's origin: only its main frame may take the launch link. */
  readonly origin: string;
  readonly getWindow: () => BrowserWindow | undefined;
  /** Called for every valid link, before it reaches the renderer. */
  readonly onLink?: (link: DeepLink) => void;
}

/**
 * Routes `<scheme>://` links to the renderer: the launch link waits until the renderer takes it, later ones (a second
 * launch's argv, macOS `open-url`) restore and focus the main window and are sent as `deepLink` events. Links of any
 * other scheme are ignored. Create it before the app is ready so macOS's launch `open-url` is not missed.
 */
export class DeepLinkRouter {
  #pending: DeepLink | undefined;

  constructor(private readonly options: DeepLinkRouterOptions) {
    assertDeepLinkScheme(options.scheme);
    this.#pending = findDeepLink(options.scheme, process.argv);
    app.on("open-url", (event, url) => {
      event.preventDefault();
      this.route(url);
    });
    ipcMain.handle(IpcChannel.deepLinkTake, (event): DeepLink | null => {
      senderWindow(event, options.origin);
      const link = this.#pending ?? null;
      this.#pending = undefined;
      return link;
    });
  }

  /** The app's deep-link scheme. */
  get scheme(): string {
    return this.options.scheme;
  }

  /** Routes the first link in a second launch's command line. */
  routeArgv(argv: readonly string[]): void {
    const link = findDeepLink(this.options.scheme, argv);
    if (link) this.#deliver(link);
  }

  /** Routes one link; answers false when it is not a valid link of this app's scheme. */
  route(raw: string): boolean {
    const link = parseDeepLink(this.options.scheme, raw);
    if (!link) return false;
    this.#deliver(link);
    return true;
  }

  #deliver(link: DeepLink): void {
    this.options.onLink?.(link);
    const window = this.options.getWindow();
    if (!window || window.isDestroyed() || window.webContents.isLoading()) {
      this.#pending = link;
      return;
    }
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    window.webContents.send(IpcChannel.deepLink, link);
  }
}
