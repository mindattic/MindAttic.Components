import { attachSocketRelay, loopbackEndpoint } from "@mindattic/electron-bridge/main";
import { app, ipcMain, session, type BrowserWindow } from "electron";
import { appOrigin, handleAppProtocol, registerAppScheme } from "./appProtocol.js";
import { BackendSupervisor } from "./backend/supervisor.js";
import { enableCrashDumps, logChildProcessCrashes } from "./crash.js";
import { DeepLinkRouter, registerDeepLinkProtocol } from "./desktop/deepLinks.js";
import { ShortcutHost } from "./desktop/shortcuts.js";
import { MindAtticLogger } from "./log/logger.js";
import { forwardRendererConsole } from "./log/rendererConsole.js";
import { MenuHost } from "./menus/menuHost.js";
import { resolveOptions, type CreateAppOptions, type ResolvedAppOptions } from "./options.js";
import { applyCspHeader, buildCsp } from "./security/csp.js";
import { lockNavigation } from "./security/navigation.js";
import { denyPermissionsByDefault } from "./security/permissions.js";
import { acquireSingleInstance } from "./singleInstance.js";
import { createWindow } from "./windows/createWindow.js";
import { registerDialogs } from "./windows/dialogs.js";
import { registerWindowControls } from "./windows/windowControls.js";
import { WindowStateStore } from "./windows/windowState.js";

export interface MindAtticApp {
  readonly options: ResolvedAppOptions;
  /** The renderer's origin: the dev server's in dev, else `app://<name>`. */
  readonly origin: string;
  /** The URL the main window loads. */
  readonly rendererUrl: string;
  /** The main process's MindAttic.Log logger. */
  readonly logger: MindAtticLogger;
  /** The backend's supervisor, when the app has one. */
  readonly backend: BackendSupervisor | undefined;
  /** The main window, until it closes. */
  readonly mainWindow: BrowserWindow | undefined;
  /** Routes `<protocol>://` links to the renderer, when the app has a `protocol`. */
  readonly deepLinks: DeepLinkRouter | undefined;
  /** The app menu, tray and context menus, when the app has `menus`. */
  readonly menus: MenuHost | undefined;
  /** The app's global and local shortcuts, when it has `shortcuts`. */
  readonly shortcuts: ShortcutHost | undefined;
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
  let deepLinks: DeepLinkRouter | undefined;
  const onSecondInstance = (argv: readonly string[], workingDirectory: string): void => {
    deepLinks?.routeArgv(argv);
    resolved.onSecondInstance?.(argv, workingDirectory);
  };
  if (!acquireSingleInstance(() => mainWindow, onSecondInstance)) return undefined;

  const origin = resolved.devServerUrl ? new URL(resolved.devServerUrl).origin : appOrigin(resolved.name);
  if (resolved.protocol) {
    deepLinks = new DeepLinkRouter({ scheme: resolved.protocol, origin, getWindow: () => mainWindow });
    registerDeepLinkProtocol(resolved.protocol);
  }

  const logName = resolved.logName ?? resolved.backend?.appName ?? resolved.title;
  enableCrashDumps(logName);
  registerAppScheme();
  await app.whenReady();

  const logger = await MindAtticLogger.open(logName);
  logger.captureProcessErrors();
  logChildProcessCrashes(logger);
  app.on("will-quit", () => logger.close());
  logger.info("main", `${app.getName()} ${app.getVersion()} started.`);

  const rendererUrl = resolved.devServerUrl ?? `${appOrigin(resolved.name)}/${resolved.rendererEntry}`;
  const policy = buildCsp({ devServerUrl: resolved.devServerUrl, additions: resolved.csp ?? {} });
  handleAppProtocol(session.defaultSession, {
    name: resolved.name,
    rendererDir: resolved.rendererDir,
    headers: () => ({ "Content-Security-Policy": policy }),
  });
  if (resolved.devServerUrl) applyCspHeader(session.defaultSession, policy, [origin]);
  denyPermissionsByDefault(session.defaultSession, origin, resolved.permissions);
  app.on("web-contents-created", (_event, contents) => {
    lockNavigation(contents, origin, resolved.externalLinks ?? []);
    forwardRendererConsole(contents, logger);
  });

  const backendOptions =
    resolved.backend && resolved.bridgeRole !== undefined ? { ...resolved.backend, role: resolved.bridgeRole } : resolved.backend;
  const backend = backendOptions ? new BackendSupervisor(backendOptions, logger.forCategory("backend")) : undefined;
  if (backend) {
    backend.start().catch(() => undefined);
    let stopped = false;
    app.on("before-quit", (event) => {
      if (stopped) return;
      event.preventDefault();
      stopped = true;
      void backend.stop().finally(() => app.quit());
    });
  }

  registerWindowControls(origin);
  registerDialogs(origin);
  const menus = resolved.menus ? new MenuHost({ model: resolved.menus, origin, getWindow: () => mainWindow }) : undefined;
  if (menus) app.on("will-quit", () => menus.dispose());
  const shortcuts = resolved.shortcuts
    ? new ShortcutHost(
        { origin, getWindow: () => mainWindow, log: logger.forCategory("shortcuts") },
        resolved.shortcuts,
      )
    : undefined;

  const endpoint = resolved.bridgeEndpoint ?? (backend ? loopbackEndpoint(backend.target) : undefined);
  const states = new WindowStateStore();
  const open = (): BrowserWindow => {
    const window = createWindow({
      ...resolved.window,
      title: resolved.window?.title ?? resolved.title,
      key: "main",
      url: rendererUrl,
      preload: resolved.preload,
      states,
    });
    if (endpoint) {
      attachSocketRelay({
        ipcMain,
        webContents: window.webContents,
        endpoint,
        ...(backend && !resolved.bridgeEndpoint ? { token: backend.token } : {}),
      });
    }
    shortcuts?.attach(window);
    window.on("closed", () => {
      if (mainWindow === window) mainWindow = undefined;
    });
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
    logger,
    backend,
    get mainWindow() {
      return mainWindow;
    },
    deepLinks,
    menus,
    shortcuts,
  };
}
