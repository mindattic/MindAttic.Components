import { stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { net, protocol, type Session } from "electron";
import { mediaHeaders } from "./mediaHeaders.js";

/** The scheme the built renderer loads from: `app://<name>/index.html`. */
export const APP_SCHEME = "app";

/**
 * Must run before the app is ready: makes `app://` a standard, secure origin with fetch support. `readFromOtherOrigins`
 * lets pages of another origin fetch from it, which the dev server's page needs for media roots. Electron doesn't check
 * a handled scheme's Access-Control-Allow-Origin, so leave it off in a built app.
 */
export function registerAppScheme(readFromOtherOrigins = false): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: readFromOtherOrigins, codeCache: true },
    },
  ]);
}

/**
 * The origin of `url`, or undefined when it does not parse or has none. Node's URL answers "null" for a scheme it does
 * not know, such as `app://`, so a URL with a host answers `<scheme>://<host>` instead.
 */
export function urlOrigin(url: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.origin !== "null") return parsed.origin;
  return parsed.host ? `${parsed.protocol}//${parsed.host}` : undefined;
}

/** The renderer's origin for an app name. */
export function appOrigin(name: string): string {
  return `${APP_SCHEME}://${name}`;
}

/**
 * Resolves a request path inside `root`, or returns undefined when it would leave it (`..`, encoded separators,
 * absolute paths, NUL bytes).
 */
export function resolveInside(root: string, requestPath: string): string | undefined {
  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return undefined;
  }
  if (decoded.includes("\0")) return undefined;
  const base = resolve(root);
  const file = resolve(base, `.${sep}${decoded.replace(/^[/\\]+/, "")}`);
  const rel = relative(base, file);
  if (rel === "" || rel.startsWith("..") || isAbsolute(rel)) return undefined;
  return file;
}

/** The path prefix media roots are served under: `app://<name>/media/<root>/<path>`. */
export const MEDIA_PATH = "/media/";

/** Media root names: lower-case letters, digits and dashes. */
export const MEDIA_ROOT_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Local folders served read-only by name, from `createApp({ media })`. */
export type MediaRoots = Readonly<Record<string, string>>;

/** Throws unless every root has a valid name and an absolute folder. */
export function assertMediaRoots(media: MediaRoots): void {
  for (const [root, folder] of Object.entries(media)) {
    if (!MEDIA_ROOT_PATTERN.test(root)) throw new Error(`createApp: media root "${root}" must be lower-case letters, digits and dashes.`);
    if (!isAbsolute(folder)) throw new Error(`createApp: media root "${root}" must be an absolute folder.`);
  }
}

/** The file a `/media/<root>/<path>` request path names inside its root, or undefined for any other or unsafe path. */
export function resolveMediaPath(media: MediaRoots, requestPath: string): string | undefined {
  if (!requestPath.startsWith(MEDIA_PATH)) return undefined;
  const rest = requestPath.slice(MEDIA_PATH.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return undefined;
  const root = rest.slice(0, slash);
  const folder = Object.hasOwn(media, root) ? media[root] : undefined;
  return folder === undefined ? undefined : resolveInside(folder, rest.slice(slash));
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

export interface AppProtocolOptions {
  readonly name: string;
  readonly rendererDir: string;
  /** Headers added to every renderer response (the CSP). */
  readonly headers?: () => Record<string, string>;
  /** Local folders served read-only on `app://<name>/media/<root>/<path>`. Default: none. */
  readonly media?: MediaRoots;
  /** The dev server's origin, whose pages may read media roots as the built app's own can. Default: no other origin. */
  readonly mediaReadableBy?: string;
}

/**
 * Serves `rendererDir` on `app://<name>/` in `session`, and each media root on `app://<name>/media/<root>/` (GET and
 * HEAD only; a Range header is honoured, so video seeks). Other hosts and paths outside the folders answer 404.
 */
export function handleAppProtocol(session: Session, options: AppProtocolOptions): void {
  const media = options.media ?? {};
  const hasMedia = Object.keys(media).length > 0;
  session.protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== options.name) return new Response("Not found", { status: 404 });
    if (hasMedia && url.pathname.startsWith(MEDIA_PATH)) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      const file = resolveMediaPath(media, url.pathname);
      if (!file || !(await isFile(file))) return new Response("Not found", { status: 404 });
      const range = request.headers.get("Range");
      const response = await net.fetch(pathToFileURL(file).toString(), {
        method: request.method,
        ...(range ? { headers: { Range: range } } : {}),
      });
      if (!response.ok) return new Response("Not found", { status: 404 });
      const headers = new Headers(response.headers);
      for (const [key, value] of Object.entries(mediaHeaders(options.mediaReadableBy))) headers.set(key, value);
      return new Response(response.body, { status: response.status, headers });
    }
    const file = resolveInside(options.rendererDir, url.pathname);
    if (!file) return new Response("Not found", { status: 404 });
    const response = await net.fetch(pathToFileURL(file).toString());
    if (!response.ok) return new Response("Not found", { status: 404 });
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(options.headers?.() ?? {})) headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  });
}
