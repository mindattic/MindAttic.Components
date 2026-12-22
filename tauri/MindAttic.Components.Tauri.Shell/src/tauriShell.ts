import type { AppInfo } from "@mindattic/electron-bridge";
import { browserShell, type ShellApi, type ShellCapabilities, type ShellVersions } from "@mindattic/electron-react";
import { getName, getTauriVersion, getVersion } from "@tauri-apps/api/app";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { dialog, pickFiles } from "./dialog.js";
import { invokeKit } from "./invoke.js";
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

/** The flags the Rust side reports, each off unless it answers true; all off when the command does not answer. */
async function capabilities(): Promise<ShellCapabilities> {
  try {
    const reported = await invokeKit<Partial<Record<keyof ShellCapabilities, unknown>> | null>("shell_capabilities");
    const flags: Record<string, boolean> = { ...off };
    for (const name of Object.keys(off) as (keyof ShellCapabilities)[]) flags[name] = reported?.[name] === true;
    return flags as unknown as ShellCapabilities;
  } catch {
    return off;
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
    const [name, version] = await Promise.all([getName(), getVersion()]);
    return { name, version, platform: platformName() };
  } catch {
    return undefined;
  }
}

async function versions(): Promise<ShellVersions> {
  const agent = globalThis.navigator?.userAgent ?? "";
  const chrome = /Chrome\/([\d.]+)/.exec(agent)?.[1];
  const edge = /Edg\/([\d.]+)/.exec(agent)?.[1];
  const webkit = /AppleWebKit\/([\d.]+)/.exec(agent)?.[1];
  let webview: string | undefined;
  if (edge) webview = `WebView2 ${edge}`;
  else if (!chrome && webkit) webview = `WebKit ${webkit}`;
  let tauri: string | undefined;
  try {
    tauri = await getTauriVersion();
  } catch {
    // The page is not in a Tauri window.
  }
  return { tauri, chrome, webview };
}

/** Opens `url` in the default browser through the plugin's open_external; a refusal is written to the console. */
function openExternal(url: string): void {
  void invokeKit<string | null>("open_external", { url }).then(
    (refusal) => refusal && console.warn(refusal),
    (error: unknown) => console.warn(error),
  );
}

/** Opens the page on `route` (an app route such as /terminal) in another window through the plugin's window_open. */
async function openWindow(route: string): Promise<void> {
  await invokeKit<void>("window_open", { route });
}

/** Sets the title of the window the page is in, and the page's own. */
export async function setWindowTitle(title: string): Promise<void> {
  document.title = title;
  await getCurrentWindow().setTitle(title);
}

/**
 * The ShellApi of a page in a Tauri window. The capability flags are read once from the plugin's shell_capabilities
 * command; files come through the native dialogs with fileDialogs on (local paths) and `<input type="file">` without it
 * (contents, no path), the frameless window is minimized, maximized, closed and dragged through the plugin's window commands, zoom goes through the plugin's zoom_get and zoom_set, notifications through its notify, links leave through the plugin's open_external and, with secondaryWindows on, a route opens in a window of its own through its window_open. Each later capability is one file here, joined below when its flag is on.
 */
export async function tauriShell(): Promise<ShellApi> {
  const browser = browserShell();
  const [flags, runtime] = await Promise.all([capabilities(), versions()]);
  return {
    kind: "tauri",
    capabilities: flags,
    versions: runtime,
    window: flags.windowControls ? window : undefined,
    dialog: flags.fileDialogs ? dialog : undefined,
    pickFiles: flags.fileDialogs ? pickFiles : browser.pickFiles,
    zoom: flags.zoom ? zoom : undefined,
    openExternal,
    appInfo,
    ...(flags.notifications ? { notify } : {}),
    ...(flags.secondaryWindows ? { openWindow } : {}),
  };
}
