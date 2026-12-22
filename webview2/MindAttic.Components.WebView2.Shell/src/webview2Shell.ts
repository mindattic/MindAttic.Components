import type { AppInfo } from "@mindattic/electron-bridge";
import { browserShell, type ShellApi, type ShellCapabilities, type ShellVersions } from "@mindattic/electron-react";
import { request, webview } from "./channel.js";
import { deepLinks } from "./deepLinks.js";
import { dialog, pickFiles } from "./dialog.js";
import { notify } from "./notify.js";
import { window } from "./window.js";
import { zoom } from "./zoom.js";

const off: ShellCapabilities = {
  windowControls: false,
  nativeFrame: false,
  nativeMenus: false,
  fileDialogs: false,
  deepLinks: false,
  globalShortcuts: false,
  notifications: false,
  zoom: false,
  secondaryWindows: false,
  droppedFilePaths: false,
};

export interface WebView2ShellOptions {
  /** How long to wait for the host's shell_capabilities before taking every flag as off. Default 5000 ms. */
  readonly capabilitiesTimeoutMs?: number;
}

/** The flags the host reports, each off unless it answers true; all off when it refuses or does not answer in time. */
async function capabilities(timeoutMs: number): Promise<ShellCapabilities> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), timeoutMs)));
  try {
    const reported = await Promise.race([
      request<Partial<Record<keyof ShellCapabilities, unknown>> | null>("shell_capabilities"),
      timeout,
    ]);
    const flags: Record<string, boolean> = { ...off };
    for (const name of Object.keys(off) as (keyof ShellCapabilities)[]) flags[name] = reported?.[name] === true;
    return flags as unknown as ShellCapabilities;
  } catch {
    return off;
  } finally {
    clearTimeout(timer);
  }
}

/** The platform as Node names it, which is what an Electron app's AppInfo carries. */
function platformName(): string {
  const agent = globalThis.navigator?.userAgent ?? "";
  if (/Windows/.test(agent)) return "win32";
  if (/Mac OS X|Macintosh/.test(agent)) return "darwin";
  if (/Linux/.test(agent)) return "linux";
  return "unknown";
}

async function appInfo(): Promise<AppInfo | undefined> {
  try {
    const info = await request<{ name?: unknown; version?: unknown; platform?: unknown } | null>("app_info");
    if (typeof info?.name !== "string" || typeof info.version !== "string") return undefined;
    return { name: info.name, version: info.version, platform: typeof info.platform === "string" ? info.platform : platformName() };
  } catch {
    return undefined;
  }
}

/** Chromium's and WebView2's versions from the user agent; WebView2 names itself with its Edg/ part. */
function versions(): ShellVersions {
  const agent = globalThis.navigator?.userAgent ?? "";
  const chrome = /Chrome\/([\d.]+)/.exec(agent)?.[1];
  const edge = /Edg\/([\d.]+)/.exec(agent)?.[1];
  return { chrome, webview: edge ? `WebView2 ${edge}` : undefined };
}

/** Opens `url` in the default browser through the host's open_external; a refusal is written to the console. */
function openExternal(url: string): void {
  void request<void>("open_external", { url }).catch((error: unknown) => console.warn(error instanceof Error ? error.message : error));
}

/** Opens the page on `route` (an app route such as /terminal) in another window through the host's window_open. */
async function openWindow(route: string): Promise<void> {
  await request<void>("window_open", { route });
}

/** Sets the title of the host's window and the page's own. */
export async function setWindowTitle(title: string): Promise<void> {
  document.title = title;
  await request<void>("set_title", { title });
}

/**
 * The ShellApi of a page in a .NET window's WebView2, over the message protocol in the README; browserShell() outside
 * WebView2. The capability flags are read once from the host's shell_capabilities; files come through the native
 * dialogs with fileDialogs on (local paths) and `<input type="file">` without it, the frameless window is minimized,
 * maximized, closed and dragged through the host's window verbs, zoom through zoom_get and zoom_set, notifications
 * through notify, links leave through open_external, the app's own deep links come through deep_link_take and the
 * deep-link event with deepLinks on, and a route opens in a window of its own through window_open with
 * secondaryWindows on.
 */
export async function webview2Shell(options: WebView2ShellOptions = {}): Promise<ShellApi> {
  const browser = browserShell();
  if (!webview()) return browser;
  const flags = await capabilities(options.capabilitiesTimeoutMs ?? 5000);
  return {
    kind: "webview2",
    capabilities: flags,
    versions: versions(),
    window: flags.windowControls ? window : undefined,
    dialog: flags.fileDialogs ? dialog : undefined,
    pickFiles: flags.fileDialogs ? pickFiles : browser.pickFiles,
    zoom: flags.zoom ? zoom : undefined,
    deepLinks: flags.deepLinks ? deepLinks : undefined,
    openExternal,
    appInfo,
    ...(flags.notifications ? { notify } : {}),
    ...(flags.secondaryWindows ? { openWindow } : {}),
  };
}
