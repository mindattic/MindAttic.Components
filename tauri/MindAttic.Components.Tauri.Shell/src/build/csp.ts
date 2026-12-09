export type TauriCspDirective =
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
export type TauriCspAdditions = Partial<Record<TauriCspDirective, readonly string[]>>;

const BASE_CSP: Partial<Record<TauriCspDirective, readonly string[]>> = {
  "default-src": ["'self'"],
  "script-src": ["'self'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "connect-src": ["ipc:", "http://ipc.localhost"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
};

const SCRIPT_DIRECTIVES: readonly TauriCspDirective[] = ["script-src", "worker-src", "default-src"];

/**
 * A Tauri page's Content-Security-Policy, for app.security.csp in tauri.conf.json: scripts only from the app's own
 * origin, inline styles, the plugin IPC (ipc: and http://ipc.localhost), no plugins and no <base>. A directive the
 * kit does not set starts from default-src's sources when an app adds to it, so an addition only ever widens.
 */
export function tauriCsp(additions: TauriCspAdditions = {}): string {
  const directives = new Map<TauriCspDirective, string[]>(
    Object.entries(BASE_CSP).map(([name, sources]) => [name as TauriCspDirective, [...sources]]),
  );
  for (const [name, sources] of Object.entries(additions) as [TauriCspDirective, readonly string[]][]) {
    for (const source of sources) {
      if (SCRIPT_DIRECTIVES.includes(name) && !source.startsWith("'")) {
        throw new Error(`CSP: ${name} takes keyword sources only; ${source} would allow remote script.`);
      }
      let list = directives.get(name);
      if (!list) {
        list = [...(directives.get("default-src") ?? [])];
        directives.set(name, list);
      }
      list.push(source);
    }
  }
  return [...directives].map(([name, sources]) => `${name} ${[...new Set(sources)].join(" ")}`).join("; ");
}
