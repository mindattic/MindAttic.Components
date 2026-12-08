import { isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { net, protocol, type Session } from "electron";

/** The scheme the built renderer loads from: `app://<name>/index.html`. */
export const APP_SCHEME = "app";

/** Must run before the app is ready: makes `app://` a standard, secure origin with fetch support. */
export function registerAppScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true },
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

export interface AppProtocolOptions {
  readonly name: string;
  readonly rendererDir: string;
  /** Headers added to every response (the CSP). */
  readonly headers?: () => Record<string, string>;
}

/** Serves `rendererDir` on `app://<name>/` in `session`. Other hosts and paths outside the folder answer 404. */
export function handleAppProtocol(session: Session, options: AppProtocolOptions): void {
  session.protocol.handle(APP_SCHEME, async (request) => {
    const url = new URL(request.url);
    const file = url.host === options.name ? resolveInside(options.rendererDir, url.pathname) : undefined;
    if (!file) return new Response("Not found", { status: 404 });
    const response = await net.fetch(pathToFileURL(file).toString());
    if (!response.ok) return new Response("Not found", { status: 404 });
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(options.headers?.() ?? {})) headers.set(key, value);
    return new Response(response.body, { status: response.status, headers });
  });
}
