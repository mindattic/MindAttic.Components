import type { Session } from "electron";

export type CspDirective =
  | "default-src"
  | "script-src"
  | "style-src"
  | "img-src"
  | "font-src"
  | "connect-src"
  | "media-src"
  | "worker-src"
  | "frame-src"
  | "object-src"
  | "base-uri"
  | "form-action"
  | "frame-ancestors";

/** Sources an app adds to the kit's CSP, per directive. Script directives take quoted keywords only (no host). */
export type CspAdditions = Partial<Record<CspDirective, readonly string[]>>;

const BASE: Record<CspDirective, readonly string[]> = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "data:", "blob:"],
  "font-src": ["'self'", "data:"],
  "connect-src": ["'self'"],
  "media-src": ["'self'", "blob:"],
  "worker-src": ["'self'", "blob:"],
  "frame-src": ["'none'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

const SCRIPT_DIRECTIVES: readonly CspDirective[] = ["script-src", "worker-src", "default-src"];

/**
 * The renderer's Content-Security-Policy. Scripts come only from the app's own origin. In dev the Vite dev server
 * (a loopback origin) also needs its inline React refresh preamble and its hot-reload socket.
 */
export function buildCsp(options: { devServerUrl?: string | undefined; additions?: CspAdditions } = {}): string {
  const directives = new Map<CspDirective, string[]>(
    Object.entries(BASE).map(([name, sources]) => [name as CspDirective, [...sources]]),
  );
  for (const [name, sources] of Object.entries(options.additions ?? {}) as [CspDirective, readonly string[]][]) {
    for (const source of sources) {
      if (SCRIPT_DIRECTIVES.includes(name) && !source.startsWith("'")) {
        throw new Error(`CSP: ${name} takes keyword sources only; ${source} would allow remote script.`);
      }
      directives.get(name)?.push(source);
    }
  }
  if (options.devServerUrl) {
    const dev = new URL(options.devServerUrl);
    const socket = `${dev.protocol === "https:" ? "wss:" : "ws:"}//${dev.host}`;
    directives.get("script-src")?.push("'unsafe-inline'");
    directives.get("connect-src")?.push(socket);
  }
  return [...directives].map(([name, sources]) => `${name} ${[...new Set(sources)].join(" ")}`).join("; ");
}

/** Adds the CSP header to every response from `origins` in `session` (the dev server; app:// sets its own). */
export function applyCspHeader(session: Session, policy: string, origins: readonly string[]): void {
  session.webRequest.onHeadersReceived((details, callback) => {
    let origin: string | undefined;
    try {
      origin = new URL(details.url).origin;
    } catch {
      origin = undefined;
    }
    if (!origin || !origins.includes(origin)) {
      callback({});
      return;
    }
    const headers = Object.fromEntries(
      Object.entries(details.responseHeaders ?? {}).filter(([key]) => key.toLowerCase() !== "content-security-policy"),
    );
    callback({ responseHeaders: { ...headers, "Content-Security-Policy": [policy] } });
  });
}
