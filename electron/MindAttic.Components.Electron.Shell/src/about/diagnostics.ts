import type { AppInfo, HelloResult } from "@mindattic/electron-bridge";
import { platform } from "@mindattic/electron-react";
import type { ReactNode } from "react";

/** The kit's version: the build replaces this placeholder with package.json's version (scripts/inject-version.mjs). */
export const kitVersion = "__MINDATTIC_KIT_VERSION__";

/** What defineApp({ about }) says about the app; every field is optional. */
export interface AboutInfo {
  /** Default: the version Main reports (app.getVersion()). */
  readonly version?: string;
  /** e.g. "© 2026 MindAttic". */
  readonly copyright?: string;
  readonly description?: string;
  /** Default: the app's title bar icon. */
  readonly icon?: ReactNode;
  readonly links?: readonly { readonly label: string; readonly href: string }[];
  /** Where the app writes its logs, for support. */
  readonly logFolder?: string;
}

/** The runtime versions: from the ShellApi when its shell knows them, else parsed from the user agent. */
export interface RuntimeVersions {
  readonly electron?: string;
  readonly chromium?: string;
  readonly node?: string;
}

export function runtimeVersions(): RuntimeVersions {
  const exposed = platform().versions;
  if (exposed) return { electron: exposed.electron, chromium: exposed.chrome, node: exposed.node };
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
  const agent = globalThis.navigator?.userAgent ?? "";
  return { electron: /Electron\/([\d.]+)/.exec(agent)?.[1], chromium: /Chrome\/([\d.]+)/.exec(agent)?.[1] };
}

/** The operating system as the browser reports it, e.g. "Windows NT 10.0; Win64; x64". */
export function operatingSystem(): string {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
  const agent = globalThis.navigator?.userAgent ?? "";
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
  return /\(([^)]+)\)/.exec(agent)?.[1] ?? globalThis.navigator?.platform ?? "unknown";
}

/** Main's app info (name, version, platform), or undefined outside Electron. */
export function mainAppInfo(): Promise<AppInfo | undefined> {
  return platform().appInfo();
}

/** A connected backend's hello. */
export type BackendFacts = Pick<HelloResult, "host" | "hostVersion" | "protocolVersion">;

/** Everything the About page shows. */
export interface Diagnostics {
  readonly app: { readonly name: string; readonly version?: string; readonly copyright?: string };
  /** The backend's hello, or undefined when none is connected. */
  readonly backend?: BackendFacts;
  /** Each backend by its label, when the app has more than one; replaces `backend`. */
  readonly backends?: readonly { readonly label: string; readonly backend?: BackendFacts }[];
  readonly runtime: RuntimeVersions;
  readonly kit: string;
  readonly os: string;
  readonly platform?: string;
  readonly logFolder?: string;
}

/**
 * The diagnostics as plain text for the clipboard. Only the listed fields go in: never the hello token, its hash, a
 * session id or any setting.
 */
export function formatDiagnostics(diagnostics: Diagnostics): string {
  const { app, backend, backends, runtime, kit, os, platform, logFolder } = diagnostics;
  const describe = (facts: BackendFacts | undefined) =>
    facts ? `${facts.host} ${facts.hostVersion} (protocol ${String(facts.protocolVersion)})` : "not connected";
  const lines = [
    `${app.name} ${app.version ?? "(version unknown)"}`,
    ...(app.copyright ? [app.copyright] : []),
    "",
    ...(backends && backends.length > 1
      ? backends.map((entry) => `Backend ${entry.label}: ${describe(entry.backend)}`)
      : [`Backend: ${describe(backend)}`]),
    ...(runtime.electron ? [`Electron: ${runtime.electron}`] : []),
    `Chromium: ${runtime.chromium ?? "unknown"}`,
    ...(runtime.node ? [`Node: ${runtime.node}`] : []),
    `MindAttic kit: ${kit}`,
    `OS: ${os}${platform ? ` (${platform})` : ""}`,
    `Log folder: ${logFolder ?? "unknown"}`,
  ];
  return lines.join("\n");
}
