import { join } from "node:path";
import { DEFAULT_BACKEND, type TransportFactory } from "@mindattic/electron-bridge";
import type { StreamFrame } from "@mindattic/electron-bridge/main";
import { app } from "electron";
import { assertMediaRoots, type MediaRoots } from "./appProtocol.js";
import { assertMainRequests, type MainRequestSpec } from "./backend/mainRequests.js";
import type { BackendOptions } from "./backend/supervisor.js";
import type { BrowserOptions } from "./browser/browserOptions.js";
import { assertBrowsers } from "./browser/browserOptions.js";
import type { ShortcutModel } from "./desktop/shortcuts.js";
import type { LaunchMapping, LaunchOptions } from "./launch.js";
import type { MenuModel } from "./menus/menuModel.js";
import type { CspAdditions } from "./security/csp.js";
import type { ExternalLinkAllowList } from "./security/navigation.js";

/** The environment variable `mindattic-electron dev` sets to the Vite dev server URL. */
export const DEV_SERVER_URL_ENV = "MINDATTIC_DEV_SERVER_URL";

export interface WindowOptions {
  readonly width?: number;
  readonly height?: number;
  readonly minWidth?: number;
  readonly minHeight?: number;
  /** Default: the app's title. */
  readonly title?: string;
  /** Frameless window for a renderer that draws its own title bar. Default: false. */
  readonly frameless?: boolean;
  readonly backgroundColor?: string;
  /**
   * Whether the main window is shown once its first paint is ready. False starts a tray app: the window stays hidden
   * until something shows it, and the app keeps running with no visible window. Default: true.
   */
  readonly show?: boolean;
  /**
   * Whether closing the main window hides it and keeps the app running until it quits (the preload's `app.quit()` or
   * a `quit` menu role). Default: false.
   */
  readonly hideOnClose?: boolean;
  /** Keeps the main window above other apps' windows. Default: false. */
  readonly alwaysOnTop?: boolean;
  /** Leaves the main window out of the taskbar. Default: false. */
  readonly skipTaskbar?: boolean;
  /** False fixes the main window at `width` x `height`, whatever size was saved. Default: true. */
  readonly resizable?: boolean;
  /** Opens the main window centred instead of where it was last. Default: false. */
  readonly center?: boolean;
}

export interface CreateAppOptions {
  /** The app's short name: the host of its `app://<name>/` renderer URL. Lower-case letters, digits and dashes. */
  readonly name: string;
  /** The window title. Default: `name`. */
  readonly title?: string;
  /** The folder holding the built renderer's index.html. Default: `<app path>/dist/renderer`. */
  readonly rendererDir?: string;
  /** The renderer page inside `rendererDir`. Default: `index.html`. */
  readonly rendererEntry?: string;
  /**
   * The app's bundled preload, which imports `@mindattic/electron-bridge/preload`.
   * Default: `<app path>/dist/preload/index.cjs`, where `mindattic-electron build` writes it.
   */
  readonly preload?: string;
  /** The dev server URL. Default: the `MINDATTIC_DEV_SERVER_URL` environment variable; unset in production. */
  readonly devServerUrl?: string;
  readonly window?: WindowOptions;
  /**
   * How long the main window's page may take to answer a close or quit (`window.mindattic.window.onCloseRequest`)
   * before the window closes without it, in milliseconds. A page showing a question lifts it. Default: 10000.
   */
  readonly closeTimeoutMs?: number;
  /**
   * The app's deep-link scheme: `x` makes `x://path` open or focus the app and route `/path` to the renderer
   * (`window.mindattic.desktop.takeDeepLink` and `onDeepLink`). Default: none.
   */
  readonly protocol?: string;
  /**
   * Whether createApp makes this app the OS handler for `protocol` (read once, before the app is ready). When it is
   * false, links of the scheme that reach the app (argv, `open-url`, notifications) still route, but launching one
   * does not open this app. Default: true.
   */
  readonly registerProtocol?: boolean | (() => boolean);
  /**
   * The app menu, tray and named context menus. Clicks reach the renderer as `onMenuCommand` events and the renderer
   * can replace the model with `setMenus` (`window.mindattic.desktop`). Default: no app menu until the renderer
   * sends one (Electron's default menu on macOS), no tray.
   */
  readonly menus?: MenuModel;
  /**
   * Global shortcuts (registered with the OS) and local ones (only while an app window is focused). Fired ones reach
   * the renderer as `onShortcut` events; failed registrations are logged and sent as `onShortcutFailures`.
   */
  readonly shortcuts?: readonly ShortcutModel[];
  /** Origins (`https://mindattic.com`) or protocols (`mailto:`) whose links open in the default browser. Default: none. */
  readonly externalLinks?: ExternalLinkAllowList;
  /**
   * Electron permission names the renderer may be granted (e.g. `clipboard-read`), besides `clipboard-sanitized-write`
   * (copying), which the app's own pages always have. Default: none.
   */
  readonly permissions?: readonly string[];
  /** Sources added to the kit's CSP. Script directives take quoted keywords only. */
  readonly csp?: CspAdditions;
  /**
   * The app id its logs and crash dumps go under (`%APPDATA%\MindAttic\Logging\<logName>`, MindAttic.Log's
   * Application). Default: the backend's appName, else the title.
   */
  readonly logName?: string;
  /** How long a log write waits on another process's lock on the log database, in milliseconds. Default: 2000. */
  readonly logBusyTimeoutMs?: number;
  /** How many unwritten log lines are kept while the log database stays locked. Default: 10000. */
  readonly logMaxQueuedLines?: number;
  /**
   * Where each window's Bridge relay connects when there is no `backend`: an in-process Node host's `endpoint()`.
   * With a `backend`, the relay connects to it and adds its token.
   */
  readonly bridgeEndpoint?: TransportFactory;
  /** The app's .NET (or other) backend: found or started, supervised, shut down on quit. It is the backend named `"default"`. */
  readonly backend?: BackendOptions;
  /**
   * More backends by name, each with its own discovery, supervisor, restarts, token and relay per window: a backend
   * exe (or a live one found by its `appName`'s discovery file), or a fixed `{ endpoint }` such as an in-process Node
   * host's. The renderer reaches one with `ipcTransport(name)`. `"default"` may be named here instead of `backend`.
   */
  readonly backends?: Readonly<Record<string, BackendSpec>>;
  /**
   * Secondary sockets the renderer opens by name with `window.mindattic.openStream(name, params)`, e.g. a terminal's
   * binary `/term`. Main opens each one to a supervised backend's path and sends its first frame, so the token stays in
   * Main; text and binary messages pass through unchanged over a MessagePort. Only the app's main frame may open one.
   */
  readonly streams?: Readonly<Record<string, StreamOptions>>;
  /**
   * What the app's own backend may ask Main to do, by method: `{ "gallery.file.pick": (params, { window, signal }) =>
   * ... }`. The backend asks with `IElectronMain.RequestAsync` (PROTOCOL.md section 4.1). Only a supervised backend can
   * ask, on Main's own connection to it; the renderer can neither send nor answer one, and a method not named here is an
   * error. Name another backend with `{ backend, handle }`. Default: none.
   */
  readonly mainRequests?: Readonly<Record<string, MainRequestSpec>>;
  /**
   * The hello `role` Main's own backend connections send (PROTOCOL.md section 3); the client name stays
   * `electron-main`. Overrides `backend.role`. The renderer's role is the Shell's `mountApp` `role` option.
   */
  readonly bridgeRole?: string;
  /**
   * The app's own launch switches by name, read from the first launch's command line and from each second launch's:
   * `{ ticket: "--ticket", compact: { switch: "--compact", kind: "flag" } }`. The renderer reads them with
   * `window.mindattic.desktop.launchInfo()` and `onLaunch`. `--tour` is always read: it sets `launchInfo().tour`, gives
   * the backends `MINDATTIC_TOUR=1` and ignores the saved window state. Write a value that looks like a URL
   * (`usc:X`) as `--select=usc:X`: Chromium refuses to start with a switch after a bare one. Default: none.
   *
   * `{ commandLine: true, switches: { ticket: "--ticket" } }` also gives the renderer each launch's `argv`, for bare
   * paths and arguments no mapping names, and its `workingDirectory`, to resolve relative paths against.
   */
  readonly launch?: LaunchMapping | LaunchOptions;
  /**
   * Local folders the renderer may read by name, served read-only by Main on `app://<name>/media/<root>/<path>`
   * (`{ shots: "D:\\Shots" }` serves `D:\Shots\a\b.png` as `app://<name>/media/shots/a/b.png`): GET and HEAD only,
   * nothing outside the folder. The page may show them and read them with fetch(), in dev too. Never `file://`, never
   * a backend route. Default: none.
   */
  readonly media?: MediaRoots;
  /**
   * Serves local files by absolute path, network paths included, from the folders and single files the app's own
   * backend approves while it runs (`IElectronMedia.ApproveAsync`, PROTOCOL.md section 4.2). The page makes the URL
   * with `mediaUrl(file)`; a file nothing approved is a 404, and the page has no way to approve one. `true` takes the
   * list from the `"default"` backend, a name from that one; it must be supervised. Default: false.
   */
  readonly approvedMedia?: boolean | string;
  /**
   * The web pages the app shows inside its windows, by name: each window gets its own view of one, with no preload, no
   * access to the app and its own cookies (`partition`). The renderer places one with `<EmbeddedBrowser name>` and can
   * open only the names here. Default: none.
   */
  readonly browsers?: Readonly<Record<string, BrowserOptions>>;
  /**
   * Opens Chromium's DevTools (CDP) port on 127.0.0.1, so the app's own backend can drive an embedded browser; every
   * page of the app is reachable on it by any program on this computer. Not opened in a tour, and a
   * `--remote-debugging-port` on the command line wins. Default: none.
   */
  readonly remoteDebuggingPort?: number;
  /**
   * Called in the first instance when a second launch hands over its command line. The main window is already
   * restored and focused.
   */
  readonly onSecondInstance?: (argv: readonly string[], workingDirectory: string) => void;
}

/** One of `streams`. */
export interface StreamOptions {
  /** The supervised backend (`backend` or one of `backends`) the socket connects to. Default: `"default"`. */
  readonly backend?: string;
  /** The socket path on that backend, e.g. `/term`. */
  readonly path: string;
  /**
   * The first frame Main sends once the socket opens, from the backend's token and the renderer's `params`. Throw to
   * refuse the request. Default: none.
   */
  readonly firstFrame?: (token: string, params: unknown) => StreamFrame | undefined;
}

/** A backend Main connects to without supervising it: an in-process Node host's `endpoint()` or another fixed one. */
export interface EndpointBackendOptions {
  readonly endpoint: TransportFactory;
}

/** One of `backends`: supervised (`BackendOptions`) or a fixed endpoint. */
export type BackendSpec = BackendOptions | EndpointBackendOptions;

export function isEndpointBackend(spec: BackendSpec): spec is EndpointBackendOptions {
  return "endpoint" in spec;
}

/** The options with every default filled in. */
export interface ResolvedAppOptions extends CreateAppOptions {
  readonly title: string;
  readonly rendererDir: string;
  readonly rendererEntry: string;
  readonly preload: string;
  readonly devServerUrl: string | undefined;
  /** Every backend by name: `backend` (or `bridgeEndpoint`) as `"default"`, then `backends`. */
  readonly allBackends: Readonly<Record<string, BackendSpec>>;
}

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** The backend whose approved media Main serves, when the app has `approvedMedia`. */
export function approvedMediaBackend(options: CreateAppOptions): string | undefined {
  const { approvedMedia } = options;
  return approvedMedia === true ? DEFAULT_BACKEND : approvedMedia === false ? undefined : approvedMedia;
}

export function resolveOptions(options: CreateAppOptions): ResolvedAppOptions {
  if (!NAME_PATTERN.test(options.name)) {
    throw new Error(`createApp: name "${options.name}" must be lower-case letters, digits and dashes.`);
  }
  const allBackends: Record<string, BackendSpec> = {};
  if (options.backend) allBackends[DEFAULT_BACKEND] = options.backend;
  else if (options.bridgeEndpoint) allBackends[DEFAULT_BACKEND] = { endpoint: options.bridgeEndpoint };
  for (const [name, spec] of Object.entries(options.backends ?? {})) {
    if (!NAME_PATTERN.test(name)) {
      throw new Error(`createApp: backend name "${name}" must be lower-case letters, digits and dashes.`);
    }
    if (name in allBackends) throw new Error(`createApp: backend "${name}" is also the app's backend or bridgeEndpoint.`);
    allBackends[name] = spec;
  }
  for (const [name, stream] of Object.entries(options.streams ?? {})) {
    if (!NAME_PATTERN.test(name)) {
      throw new Error(`createApp: stream name "${name}" must be lower-case letters, digits and dashes.`);
    }
    const backend = allBackends[stream.backend ?? DEFAULT_BACKEND];
    if (!backend || isEndpointBackend(backend)) {
      throw new Error(`createApp: stream "${name}" needs a supervised backend "${stream.backend ?? DEFAULT_BACKEND}".`);
    }
    if (!stream.path.startsWith("/")) throw new Error(`createApp: stream "${name}" path must start with "/".`);
  }
  const isSupervised = (name: string): boolean => {
    const spec = Object.hasOwn(allBackends, name) ? allBackends[name] : undefined;
    return spec !== undefined && !isEndpointBackend(spec);
  };
  assertMainRequests(options.mainRequests ?? {}, isSupervised);
  const mediaBackend = approvedMediaBackend(options);
  if (mediaBackend !== undefined && !isSupervised(mediaBackend)) {
    throw new Error(`createApp: approvedMedia needs a supervised backend "${mediaBackend}".`);
  }
  assertMediaRoots(options.media ?? {});
  assertBrowsers(options.browsers ?? {});
  const port = options.remoteDebuggingPort;
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new Error(`createApp: remoteDebuggingPort ${String(port)} must be a port number.`);
  }
  const appPath = app.getAppPath();
  const devServerUrl = options.devServerUrl ?? process.env[DEV_SERVER_URL_ENV];
  return {
    ...options,
    title: options.title ?? options.name,
    rendererDir: options.rendererDir ?? join(appPath, "dist", "renderer"),
    rendererEntry: options.rendererEntry ?? "index.html",
    preload: options.preload ?? join(appPath, "dist", "preload", "index.cjs"),
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- an empty string means no dev server too.
    devServerUrl: devServerUrl ? devServerUrl : undefined,
    allBackends,
  };
}
