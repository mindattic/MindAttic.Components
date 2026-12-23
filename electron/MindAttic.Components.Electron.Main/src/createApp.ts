import { DEFAULT_BACKEND, type TransportFactory } from "@mindattic/electron-bridge";
import { attachSocketRelay, attachStreamRelay, loopbackEndpoint, type StreamTarget } from "@mindattic/electron-bridge/main";
import { app, ipcMain, session, type BrowserWindow } from "electron";
import { appOrigin, handleAppProtocol, registerAppScheme } from "./appProtocol.js";
import { ApprovedMedia, SET_APPROVED_MEDIA } from "./approvedMedia.js";
import { linkMainRequests } from "./backend/mainLink.js";
import { MainRequestRegistry } from "./backend/mainRequests.js";
import { BackendSupervisor, type BackendOptions, type BackendState } from "./backend/supervisor.js";
import { EmbeddedBrowsers } from "./browser/embeddedBrowsers.js";
import { enableCrashDumps, logChildProcessCrashes } from "./crash.js";
import { answerNoDeepLink, DeepLinkRouter, registerDeepLinkProtocol } from "./desktop/deepLinks.js";
import { NotificationHost } from "./desktop/notifications.js";
import { ShortcutHost } from "./desktop/shortcuts.js";
import { LaunchHost, resolveLaunch, TOUR_ENV_VAR } from "./launch.js";
import { MindAtticLogger } from "./log/logger.js";
import { forwardRendererConsole } from "./log/rendererConsole.js";
import { MenuHost } from "./menus/menuHost.js";
import { approvedMediaBackend, isEndpointBackend, resolveOptions, type CreateAppOptions, type ResolvedAppOptions } from "./options.js";
import { applyCspHeader, buildCsp, type CspAdditions } from "./security/csp.js";
import { lockNavigation } from "./security/navigation.js";
import { denyPermissionsByDefault } from "./security/permissions.js";
import { acquireSingleInstance } from "./singleInstance.js";
import { AppWindows, MAIN_WINDOW_KEY } from "./windows/appWindows.js";
import { DEFAULT_CLOSE_TIMEOUT_MS, type CloseGuard } from "./windows/closeGuard.js";
import { createWindow } from "./windows/createWindow.js";
import { registerDialogs } from "./windows/dialogs.js";
import { guardWindowClose, registerCloseGuard } from "./windows/guardWindowClose.js";
import { isTrustedSender, registerWindowControls } from "./windows/windowControls.js";
import { resolveMainWindowMode } from "./windows/windowMode.js";
import { WindowStateStore } from "./windows/windowState.js";

export interface MindAtticApp {
  readonly options: ResolvedAppOptions;
  /** The renderer's origin: the dev server's in dev, else `app://<name>`. */
  readonly origin: string;
  /** The URL the main window loads. */
  readonly rendererUrl: string;
  /** The main process's MindAttic.Log logger. */
  readonly logger: MindAtticLogger;
  /** The `"default"` backend's supervisor, when the app has one. */
  readonly backend: BackendSupervisor | undefined;
  /** Every supervised backend's supervisor by name (`"default"` for `backend`); fixed endpoints have none. */
  readonly backends: Readonly<Record<string, BackendSupervisor>>;
  /** The main window, until it closes. */
  readonly mainWindow: BrowserWindow | undefined;
  /** Every window of the app by key: `main` and the secondary windows opened on a route. */
  readonly windows: AppWindows;
  /** Routes `<protocol>://` links to the renderer, when the app has a `protocol`. */
  readonly deepLinks: DeepLinkRouter | undefined;
  /** The launch arguments and tour mode the renderer reads with `desktop.launchInfo()`. */
  readonly launch: LaunchHost;
  /** The app menu, tray and context menus; the renderer's `setMenus` replaces them. */
  readonly menus: MenuHost;
  /** The app's global and local shortcuts, when it has `shortcuts`. */
  readonly shortcuts: ShortcutHost | undefined;
  /** Native notifications; a click focuses the app and routes the notification's link, or only sends its command. */
  readonly notifications: NotificationHost;
  /** The embedded browsers' open views, for Main's own use. */
  readonly browsers: EmbeddedBrowsers;
}

/**
 * Resolves once the supervised backend is running, so a renderer's connect waits out a slow start or a restart (up to
 * its discoveryTimeoutMs per try) instead of failing and backing off; rejects when it is down or stopped.
 */
function whenRunning(supervisor: BackendSupervisor): Promise<void> {
  const settled = (state: BackendState): Error | true | undefined =>
    state === "running" ? true : state === "down" || state === "stopped" ? new Error(`The backend is ${state}.`) : undefined;
  const now = settled(supervisor.state);
  if (now === true) return Promise.resolve();
  if (now) return Promise.reject(now);
  return new Promise((resolve, reject) => {
    const stop = supervisor.onStateChange((state) => {
      const result = settled(state);
      if (!result) return;
      stop();
      if (result === true) resolve();
      else reject(result);
    });
  });
}

/**
 * Starts a MindAttic Electron app: takes the single-instance lock (a second launch hands its argv to the first and
 * exits), serves the built renderer on `app://<name>/` or loads the dev server URL in dev, and opens the main
 * window with the app's preload. Call it once, at the top of the main entry, before the app is ready. Don't `await` it
 * at the top level of an ES module main: Electron's ready event waits for that module to finish, so it never resolves.
 *
 * Resolves to undefined in a second instance, which is already quitting.
 */
export async function createApp(options: CreateAppOptions): Promise<MindAtticApp | undefined> {
  const resolved = resolveOptions(options);
  const mode = resolveMainWindowMode(resolved.window);
  let mainWindow: BrowserWindow | undefined;
  let deepLinks: DeepLinkRouter | undefined;
  const onSecondInstance = (argv: readonly string[], workingDirectory: string): void => {
    deepLinks?.routeArgv(argv);
    launch.relay(argv, workingDirectory);
    resolved.onSecondInstance?.(argv, workingDirectory);
  };
  if (!acquireSingleInstance(() => mainWindow, onSecondInstance, mode.showOnSecondInstance)) return undefined;

  const origin = resolved.devServerUrl ? new URL(resolved.devServerUrl).origin : appOrigin(resolved.name);
  const launch = new LaunchHost({ ...resolveLaunch(resolved.launch), origin, getWindow: () => mainWindow });
  const tour = launch.info.tour;
  if (resolved.protocol) {
    deepLinks = new DeepLinkRouter({ scheme: resolved.protocol, origin, getWindow: () => mainWindow });
    const register = resolved.registerProtocol ?? true;
    if (typeof register === "function" ? register() : register) registerDeepLinkProtocol(resolved.protocol);
  } else {
    answerNoDeepLink(origin);
  }

  const supervised = Object.values(resolved.allBackends).filter((spec): spec is BackendOptions => !isEndpointBackend(spec));
  const logName = resolved.logName ?? supervised[0]?.appName ?? resolved.title;
  enableCrashDumps(logName);
  registerAppScheme(resolved.devServerUrl !== undefined);
  if (resolved.remoteDebuggingPort !== undefined && !tour && !app.commandLine.hasSwitch("remote-debugging-port")) {
    app.commandLine.appendSwitch("remote-debugging-address", "127.0.0.1");
    app.commandLine.appendSwitch("remote-debugging-port", String(resolved.remoteDebuggingPort));
  }
  await app.whenReady();

  const logger = await MindAtticLogger.open(logName, {
    busyTimeoutMs: resolved.logBusyTimeoutMs,
    maxQueuedLines: resolved.logMaxQueuedLines,
  });
  logger.captureProcessErrors();
  logChildProcessCrashes(logger);
  app.on("will-quit", () => { logger.close(); });
  logger.info("main", `${app.getName()} ${app.getVersion()} started.`);

  const rendererUrl = resolved.devServerUrl ?? `${appOrigin(resolved.name)}/${resolved.rendererEntry}`;
  const mediaBackend = approvedMediaBackend(resolved);
  const approvedMedia = mediaBackend === undefined ? undefined : new ApprovedMedia();
  const hasMedia = approvedMedia !== undefined || Object.keys(resolved.media ?? {}).length > 0;
  const mediaOrigin = appOrigin(resolved.name);
  const csp: CspAdditions =
    hasMedia && resolved.devServerUrl
      ? {
          ...resolved.csp,
          "img-src": [...(resolved.csp?.["img-src"] ?? []), mediaOrigin],
          "media-src": [...(resolved.csp?.["media-src"] ?? []), mediaOrigin],
          "connect-src": [...(resolved.csp?.["connect-src"] ?? []), mediaOrigin],
        }
      : (resolved.csp ?? {});
  const policy = buildCsp({ devServerUrl: resolved.devServerUrl, additions: csp });
  handleAppProtocol(session.defaultSession, {
    name: resolved.name,
    rendererDir: resolved.rendererDir,
    headers: () => ({ "Content-Security-Policy": policy }),
    ...(resolved.media ? { media: resolved.media } : {}),
    ...(approvedMedia ? { approvedMedia } : {}),
    ...(resolved.devServerUrl ? { mediaReadableBy: origin } : {}),
  });
  if (resolved.devServerUrl) applyCspHeader(session.defaultSession, policy, [origin]);
  denyPermissionsByDefault(session.defaultSession, origin, resolved.permissions);
  const browsers = new EmbeddedBrowsers({ origin, browsers: resolved.browsers ?? {}, log: logger.forCategory("browser") });
  app.on("web-contents-created", (_event, contents) => {
    // An embedded browser's page is the web's, not the app's: EmbeddedBrowsers sets its rules.
    if (browsers.isCreating) return;
    lockNavigation(contents, origin, resolved.externalLinks ?? []);
    forwardRendererConsole(contents, logger);
  });

  const mainRequests = new MainRequestRegistry();
  mainRequests.addAll(resolved.mainRequests ?? {});
  if (approvedMedia && mediaBackend !== undefined) {
    mainRequests.add(mediaBackend, SET_APPROVED_MEDIA, (params) => approvedMedia.replace(params));
  }
  const supervisors: Record<string, BackendSupervisor> = {};
  const relays: { readonly name: string; readonly endpoint: TransportFactory; readonly token?: () => string | undefined }[] = [];
  for (const [name, spec] of Object.entries(resolved.allBackends)) {
    if (isEndpointBackend(spec)) {
      relays.push({ name, endpoint: spec.endpoint });
      continue;
    }
    const backendOptions: BackendOptions = {
      ...spec,
      ...(name === DEFAULT_BACKEND && resolved.bridgeRole !== undefined ? { role: resolved.bridgeRole } : {}),
      ...(tour ? { env: { ...spec.env, [TOUR_ENV_VAR]: "1" } } : {}),
    };
    const category = name === DEFAULT_BACKEND ? "backend" : `backend:${name}`;
    const log = logger.forCategory(category);
    const supervisor = new BackendSupervisor(backendOptions, log);
    supervisors[name] = supervisor;
    if (approvedMedia && name === mediaBackend) {
      // A list lives only as long as the host that sent it: a restarted one, or another that took over, sends its own.
      supervisor.onStateChange((state) => {
        if (state !== "running") approvedMedia.clear();
      });
    }
    if (mainRequests.has(name)) {
      linkMainRequests({ backend: name, supervisor, requests: mainRequests, getWindow: () => mainWindow, log, role: backendOptions.role });
    }
    if (name === DEFAULT_BACKEND && resolved.bridgeEndpoint) relays.push({ name, endpoint: resolved.bridgeEndpoint });
    else {
      const loopback = loopbackEndpoint(supervisor.target);
      const endpoint: TransportFactory = async () => {
        await supervisor.refresh();
        await whenRunning(supervisor);
        return loopback();
      };
      relays.push({ name, endpoint, token: supervisor.token });
    }
    supervisor.start().catch(() => undefined);
  }
  const backend = supervisors[DEFAULT_BACKEND];
  const streams: Record<string, StreamTarget> = {};
  for (const [name, stream] of Object.entries(resolved.streams ?? {})) {
    const supervisor = supervisors[stream.backend ?? DEFAULT_BACKEND];
    if (!supervisor) throw new Error(`createApp: stream "${name}" has no supervised backend.`);
    const firstFrame = stream.firstFrame;
    streams[name] = {
      url: () => (supervisor.state === "running" ? `ws://127.0.0.1:${String(supervisor.target().port)}${stream.path}` : undefined),
      token: supervisor.token,
      // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- the relay passes the supervisor's token as it is; firstFrame's public type promises a string.
      ...(firstFrame ? { firstFrame: (token, params) => firstFrame(token!, params) } : {}),
    };
  }
  // Before the supervisors' own before-quit: the page may still need its backend to save.
  let closeGuard: CloseGuard | undefined;
  let quitting = false;
  app.on("before-quit", (event) => {
    if (!quitting && closeGuard?.holds("quit")) event.preventDefault();
    else quitting = true;
  });
  if (Object.keys(supervisors).length > 0) {
    let stopped = false;
    app.on("before-quit", (event) => {
      if (stopped || !quitting) return;
      event.preventDefault();
      stopped = true;
      void Promise.allSettled(Object.values(supervisors).map((supervisor) => supervisor.stop())).finally(() => {
        app.quit();
      });
    });
  }

  registerWindowControls(origin);
  registerCloseGuard(origin);
  registerDialogs(origin);
  const menus = new MenuHost({ model: resolved.menus ?? {}, origin, getWindow: () => mainWindow, showOnTrayClick: mode.show });
  app.on("will-quit", () => { menus.dispose(); });
  const shortcuts = resolved.shortcuts
    ? new ShortcutHost(
        { origin, getWindow: () => mainWindow, log: logger.forCategory("shortcuts") },
        resolved.shortcuts,
      )
    : undefined;

  const notifications = new NotificationHost({ origin, getWindow: () => mainWindow, deepLinks });

  const states = new WindowStateStore(undefined, { remember: !tour });
  const windows = new AppWindows({
    origin,
    rendererUrl,
    states,
    create: (key, url, size) => {
      const window = createWindow({
        ...resolved.window,
        // A tray app's modal is its main window only: windows opened on a route are ordinary ones.
        ...(key === MAIN_WINDOW_KEY ? {} : { alwaysOnTop: false, skipTaskbar: false, resizable: true, center: false }),
        ...size,
        show: key === MAIN_WINDOW_KEY ? mode.show : true,
        title: resolved.window?.title ?? resolved.title,
        key,
        url,
        preload: resolved.preload,
        states,
        ...(approvedMedia ? { mediaOrigin } : {}),
      });
      for (const relay of relays) {
        attachSocketRelay({
          ipcMain,
          webContents: window.webContents,
          backend: relay.name,
          endpoint: relay.endpoint,
          ...(relay.token ? { token: relay.token } : {}),
        });
      }
      if (Object.keys(streams).length > 0) {
        attachStreamRelay({
          ipcMain,
          webContents: window.webContents,
          streams,
          allowSender: (event) => isTrustedSender(event, origin),
        });
      }
      shortcuts?.attach(window);
      return window;
    },
  });
  const open = (): BrowserWindow => {
    const window = windows.open(MAIN_WINDOW_KEY);
    const guard = guardWindowClose(window, {
      timeoutMs: resolved.closeTimeoutMs ?? DEFAULT_CLOSE_TIMEOUT_MS,
      log: (message) => { logger.warn("main", message); },
    });
    closeGuard = guard;
    window.on("close", (event) => {
      if (quitting) return;
      if (mode.hideOnClose) {
        event.preventDefault();
        window.hide();
      } else if (guard.holds("close")) event.preventDefault();
    });
    window.on("closed", () => {
      if (closeGuard === guard) closeGuard = undefined;
      if (mainWindow === window) mainWindow = undefined;
    });
    return window;
  };

  mainWindow = open();
  app.on("activate", () => {
    mainWindow ??= open();
  });
  app.on("window-all-closed", () => {
    if (mode.quitOnAllClosed && process.platform !== "darwin") app.quit();
  });

  return {
    options: resolved,
    origin,
    rendererUrl,
    logger,
    backend,
    backends: supervisors,
    get mainWindow() {
      return mainWindow;
    },
    windows,
    deepLinks,
    launch,
    menus,
    shortcuts,
    notifications,
    browsers,
  };
}
