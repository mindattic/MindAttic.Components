import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { MEDIA_FILE_PATH } from "@mindattic/electron-bridge";
import { net, protocol, type Session } from "electron";
import { mediaFileOf, type ApprovedMedia } from "./approvedMedia.js";
import { mediaHeaders } from "./mediaHeaders.js";
import { parseRange } from "./mediaRange.js";

export { urlOrigin } from "./urlOrigin.js";

/** The scheme the built renderer loads from: `app://<name>/index.html`. */
export const APP_SCHEME = "app";

/**
 * Must run before the app is ready: makes `app://` a standard, secure origin with fetch support, whose files
 * `<audio>` and `<video>` can stream. `readFromOtherOrigins` lets pages of another origin fetch from it, which the dev server's page needs for media roots. Electron doesn't check
 * a handled scheme's Access-Control-Allow-Origin, so leave it off in a built app.
 */
export function registerAppScheme(readFromOtherOrigins = false): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: readFromOtherOrigins, codeCache: true },
    },
  ]);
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

/** The size of the file at `path`, or undefined when it is not a file. */
async function fileSize(path: string): Promise<number | undefined> {
  try {
    const stats = await stat(path);
    return stats.isFile() ? stats.size : undefined;
  } catch {
    return undefined;
  }
}

/** Answers a media request: the whole file, or the bytes its Range header asks for, which is how a player seeks. */
async function serveMedia(request: Request, file: string, readableBy: string | undefined): Promise<Response> {
  const size = await fileSize(file);
  if (size === undefined) return new Response("Not found", { status: 404 });
  const response = await net.fetch(pathToFileURL(file).toString(), { method: request.method });
  if (!response.ok) return new Response("Not found", { status: 404 });
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(mediaHeaders(readableBy))) headers.set(key, value);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Content-Length", String(size));
  // Electron's file: answers ignore Range, so a part of the file is read here.
  const range = request.method === "GET" ? parseRange(request.headers.get("Range"), size) : undefined;
  if (range === undefined) return new Response(response.body, { status: response.status, headers });
  await response.body?.cancel();
  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${String(size)}`);
    headers.set("Content-Length", "0");
    return new Response(null, { status: 416, headers });
  }
  headers.set("Content-Range", `bytes ${String(range.start)}-${String(range.end)}/${String(size)}`);
  headers.set("Content-Length", String(range.end - range.start + 1));
  const part = Readable.toWeb(createReadStream(file, { start: range.start, end: range.end })) as ReadableStream<Uint8Array>;
  return new Response(part, { status: 206, headers });
}

export interface AppProtocolOptions {
  readonly name: string;
  readonly rendererDir: string;
  /** Headers added to every renderer response (the CSP). */
  readonly headers?: () => Record<string, string>;
  /** Local folders served read-only on `app://<name>/media/<root>/<path>`. Default: none. */
  readonly media?: MediaRoots;
  /** The backend's approved folders and files, served by path on `app://<name>/media-file/`. Default: none. */
  readonly approvedMedia?: ApprovedMedia;
  /** The dev server's origin, whose pages may read media as the built app's own can. Default: no other origin. */
  readonly mediaReadableBy?: string;
}

/**
 * Serves `rendererDir` on `app://<name>/` in `session`, and each media root on `app://<name>/media/<root>/` (GET and
 * HEAD only; a Range header is honoured, so video seeks). Files the backend approved are served the same way by their
 * absolute path on `app://<name>/media-file/`. Other hosts and paths outside the folders answer 404.
 */
export function handleAppProtocol(session: Session, options: AppProtocolOptions): void {
  const media = options.media ?? {};
  const approved = options.approvedMedia;
  const hasMedia = Object.keys(media).length > 0;
  session.protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== options.name) return new Response("Not found", { status: 404 });
    const byPath = approved !== undefined && url.pathname.startsWith(MEDIA_FILE_PATH);
    if (byPath || (hasMedia && url.pathname.startsWith(MEDIA_PATH))) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
      }
      const asked = byPath ? mediaFileOf(url.pathname) : undefined;
      const file = byPath ? asked && (await approved.resolve(asked)) : resolveMediaPath(media, url.pathname);
      return file ? serveMedia(request, file, options.mediaReadableBy) : new Response("Not found", { status: 404 });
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
