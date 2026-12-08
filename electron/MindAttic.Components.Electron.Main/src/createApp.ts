import { app, BrowserWindow, session } from "electron";
import { appOrigin, handleAppProtocol, registerAppScheme } from "./appProtocol.js";
import { resolveOptions, type CreateAppOptions, type ResolvedAppOptions } from "./options.js";
import { applyCspHeader, buildCsp } from "./security/csp.js";
import { lockNavigation } from "./security/navigation.js";
import { denyPermissionsByDefault } from "./security/permissions.js";
import { secureWebPreferences } from "./security/webPreferences.js";
import { acquireSingleInstance } from "./singleInstance.js";

export interface MindAtticApp {
  readonly options: ResolvedAppOptions;
  /** The renderer's origin: the dev server's in dev, else `app://<name>`. */
  readonly origin: string;
  /** The URL the main window loads. */
  readonly rendererUrl: string;
  /** The main window, until it closes. */
  readonly mainWindow: BrowserWindow | undefined;
}

/**
 * Starts a MindAttic Electron app: takes the single-instance lock (a second launch hands its argv to the first and
 * exits), serves the built renderer on `app://<name>/` or loads the dev server URL in dev, and opens the main
 * window with the app's preload. Call it once, at the top of the main entry, before the app is ready.
 *
 * Resolves to undefined in a second instance, which is already quitting.
 */
export async function createApp(options: CreateAppOptions): Promise<MindAtticApp | undefined> {
  const resolved = resolveOptions(options);
  let mainWindow: BrowserWindow | undefined;
  if (!acquireSingleInstance(() => mainWindow, resolved.onSecondInstance)) return undefined;

  registerAppScheme();
  await app.whenReady();

  const origin = resolved.devServerUrl ? new URL(resolved.devServerUrl).origin : appOrigin(resolved.name);
  const rendererUrl = resolved.devServerUrl ?? `${appOrigin(resolved.name)}/${resolved.rendererEntry}`;
  const policy = buildCsp({ devServerUrl: resolved.devServerUrl, additions: resolved.csp ?? {} });
  handleAppProtocol(session.defaultSession, {
    name: resolved.name,
    rendererDir: resolved.rendererDir,
    headers: () => ({ "Content-Security-Policy": policy }),
  });
  if (resolved.devServerUrl) applyCspHeader(session.defaultSession, policy, [origin]);
  denyPermissionsByDefault(session.defaultSession, origin, resolved.permissions);
  app.on("web-contents-created", (_event, contents) => lockNavigation(contents, origin, resolved.externalLinks ?? []));

  const open = (): BrowserWindow => {
    const windowOptions = resolved.window ?? {};
    const window = new BrowserWindow({
      title: windowOptions.title ?? resolved.title,
      width: windowOptions.width ?? 1280,
      height: windowOptions.height ?? 800,
      minWidth: windowOptions.minWidth ?? 640,
      minHeight: windowOptions.minHeight ?? 400,
      frame: !windowOptions.frameless,
      show: false,
      ...(windowOptions.backgroundColor ? { backgroundColor: windowOptions.backgroundColor } : {}),
      webPreferences: secureWebPreferences(resolved.preload),
    });
    window.once("ready-to-show", () => window.show());
    window.on("closed", () => {
      if (mainWindow === window) mainWindow = undefined;
    });
    void window.loadURL(rendererUrl);
    return window;
  };

  mainWindow = open();
  app.on("activate", () => {
    if (!mainWindow) mainWindow = open();
  });
  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });

  return {
    options: resolved,
    origin,
    rendererUrl,
    get mainWindow() {
      return mainWindow;
    },
  };
}
