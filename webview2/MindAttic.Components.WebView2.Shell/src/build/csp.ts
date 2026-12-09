export type WebView2CspDirective =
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
  | "form-action";

/** Sources an app adds to the kit's CSP, per directive. Script directives take quoted keywords only (no host). */
export type WebView2CspAdditions = Partial<Record<WebView2CspDirective, readonly string[]>>;

/** The virtual host name MindAttic.Components.WebView2.Host maps the bundle folder to unless told otherwise. */
export const WEBVIEW2_DEFAULT_HOST = "app.mindattic.example";

const BASE_CSP: Record<WebView2CspDirective, readonly string[]> = {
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
};

const SCRIPT_DIRECTIVES: readonly WebView2CspDirective[] = ["script-src", "worker-src", "default-src"];

/**
 * A WebView2 page's Content-Security-Policy, the Electron renderer's policy for a bundle served from
 * https://<virtual host>/ ('self' is that origin, app.mindattic.example by default): scripts only from it, inline
 * styles, data: and blob: images, nothing framed and no plugins. The host talks to the page over
 * window.chrome.webview, which no directive governs. frame-ancestors is left out because a meta tag cannot carry it.
 */
export function webview2Csp(additions: WebView2CspAdditions = {}): string {
  const directives = new Map<WebView2CspDirective, string[]>(
    Object.entries(BASE_CSP).map(([name, sources]) => [name as WebView2CspDirective, [...sources]]),
  );
  for (const [name, sources] of Object.entries(additions) as [WebView2CspDirective, readonly string[]][]) {
    for (const source of sources) {
      if (SCRIPT_DIRECTIVES.includes(name) && !source.startsWith("'")) {
        throw new Error(`CSP: ${name} takes keyword sources only; ${source} would allow remote script.`);
      }
      const list = directives.get(name);
      if (!list) throw new Error(`CSP: ${name} is not a directive the kit sets.`);
      list.push(source);
    }
  }
  return [...directives].map(([name, sources]) => `${name} ${[...new Set(sources)].join(" ")}`).join("; ");
}

/** The meta tag that carries `policy` in a page's head. */
export function cspMetaTag(policy: string): string {
  return `<meta http-equiv="Content-Security-Policy" content="${policy.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}" />`;
}
