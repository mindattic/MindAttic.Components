import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { mergeConfig, type Plugin, type UserConfig } from "vite";
import { rendererPreset, type WorkerOptions } from "./renderer.js";

export type WebCspDirective =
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

/** Sources an app adds to the web CSP, per directive. Script directives take quoted keywords only (no host). */
export type WebCspAdditions = Partial<Record<WebCspDirective, readonly string[]>>;

export interface WebPresetOptions {
  /** The app folder the other paths resolve against. Default: the current directory. */
  root?: string;
  /** The folder holding index.html. Default: src/renderer, the same page the desktop build uses. */
  rendererRoot?: string;
  /** Default: dist/web. */
  outDir?: string;
  /** The URL path the bundle is served under, e.g. /app/. Default: /. */
  base?: string;
  /** Browser targets. Default: chrome120, edge120, firefox121, safari17. */
  targets?: readonly string[];
  /** Sources added to the CSP, as in Main's `csp` option. */
  csp?: WebCspAdditions;
  /** Response headers added to (or replacing) the preset's. */
  headers?: Record<string, string>;
  /** The headers file the host serves the bundle with. Default: dist/web.headers.json. */
  headersFile?: string;
  /** As in rendererPreset. */
  worker?: (defaults: WorkerOptions) => WorkerOptions;
  /** Merged over the preset last. */
  config?: UserConfig;
}

const BASE_CSP: Record<WebCspDirective, readonly string[]> = {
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

const SCRIPT_DIRECTIVES: readonly WebCspDirective[] = ["script-src", "worker-src", "default-src"];

/**
 * The web bundle's Content-Security-Policy: the desktop renderer's policy (scripts only from the page's own origin,
 * the Bridge socket on the same origin), sent by the host as a header since there is no Main to set it.
 */
export function webCsp(additions: WebCspAdditions = {}): string {
  const directives = new Map<WebCspDirective, string[]>(
    Object.entries(BASE_CSP).map(([name, sources]) => [name as WebCspDirective, [...sources]]),
  );
  for (const [name, sources] of Object.entries(additions) as [WebCspDirective, readonly string[]][]) {
    for (const source of sources) {
      if (SCRIPT_DIRECTIVES.includes(name) && !source.startsWith("'")) {
        throw new Error(`CSP: ${name} takes keyword sources only; ${source} would allow remote script.`);
      }
      directives.get(name)?.push(source);
    }
  }
  return [...directives].map(([name, sources]) => `${name} ${[...new Set(sources)].join(" ")}`).join("; ");
}

/** The headers the host sends with every file of the web bundle. */
export function webHeaders(options: Pick<WebPresetOptions, "csp" | "headers"> = {}): Record<string, string> {
  return {
    "Content-Security-Policy": webCsp(options.csp),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Opener-Policy": "same-origin",
    ...options.headers,
  };
}

function headersFilePlugin(file: string, headers: Record<string, string>): Plugin {
  return {
    name: "mindattic-web-headers",
    apply: "build",
    closeBundle() {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify(headers, null, 2)}\n`);
    },
  };
}

/**
 * Vite config for the browser build of the React renderer: rendererPreset's React plugin and CSP-safe output (no
 * inline scripts, no inlined assets), served from `base` on the host's origin for browser targets, with no preload
 * and no Electron. Writes `headersFile` (JSON, header name to value, CSP included) for the .NET host to send.
 */
export function webPreset(options: WebPresetOptions = {}): UserConfig {
  const root = options.root ?? process.cwd();
  const renderer = rendererPreset({
    root,
    rendererRoot: options.rendererRoot,
    outDir: options.outDir ?? "dist/web",
    worker: options.worker,
  });
  renderer.base = options.base ?? "/";
  renderer.build = {
    ...renderer.build,
    target: [...(options.targets ?? ["chrome120", "edge120", "firefox121", "safari17"])],
  };
  renderer.plugins = [
    ...(renderer.plugins ?? []),
    headersFilePlugin(resolve(root, options.headersFile ?? "dist/web.headers.json"), webHeaders(options)),
  ];
  return mergeConfig(renderer, options.config ?? {}) as UserConfig;
}
