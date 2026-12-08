import { join } from "node:path";
import type { TransportFactory } from "@mindattic/electron-bridge";
import { app } from "electron";
import type { BackendOptions } from "./backend/supervisor.js";
import type { ShortcutModel } from "./desktop/shortcuts.js";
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
   * The app's deep-link scheme: `x` makes `x://path` open or focus the app and route `/path` to the renderer
   * (`window.mindattic.desktop.takeDeepLink` and `onDeepLink`). Default: none.
   */
  readonly protocol?: string;
  /**
   * The app menu, tray and named context menus. Clicks reach the renderer as `onMenuCommand` events and the renderer
   * can replace the model with `setMenus` (`window.mindattic.desktop`). Default: Electron's menu, no tray.
   */
  readonly menus?: MenuModel;
  /**
   * Global shortcuts (registered with the OS) and local ones (only while an app window is focused). Fired ones reach
   * the renderer as `onShortcut` events; failed registrations are logged and sent as `onShortcutFailures`.
   */
  readonly shortcuts?: readonly ShortcutModel[];
  /** Origins (`https://mindattic.com`) or protocols (`mailto:`) whose links open in the default browser. Default: none. */
  readonly externalLinks?: ExternalLinkAllowList;
  /** Electron permission names the renderer may be granted (e.g. `clipboard-sanitized-write`). Default: none. */
  readonly permissions?: readonly string[];
  /** Sources added to the kit's CSP. Script directives take quoted keywords only. */
  readonly csp?: CspAdditions;
  /**
   * The app id its logs and crash dumps go under (`%APPDATA%\MindAttic\Logging\<logName>`, MindAttic.Log's
   * Application). Default: the backend's appName, else the title.
   */
  readonly logName?: string;
  /**
   * Where each window's Bridge relay connects when there is no `backend`: an in-process Node host's `endpoint()`.
   * With a `backend`, the relay connects to it and adds its token.
   */
  readonly bridgeEndpoint?: TransportFactory;
  /** The app's .NET (or other) backend: found or started, supervised, shut down on quit. */
  readonly backend?: BackendOptions;
  /**
   * The hello `role` Main's own backend connections send (PROTOCOL.md section 3); the client name stays
   * `electron-main`. Overrides `backend.role`. The renderer's role is the Shell's `mountApp` `role` option.
   */
  readonly bridgeRole?: string;
  /**
   * Called in the first instance when a second launch hands over its command line. The main window is already
   * restored and focused.
   */
  readonly onSecondInstance?: (argv: readonly string[], workingDirectory: string) => void;
}

/** The options with every default filled in. */
export interface ResolvedAppOptions extends CreateAppOptions {
  readonly title: string;
  readonly rendererDir: string;
  readonly rendererEntry: string;
  readonly preload: string;
  readonly devServerUrl: string | undefined;
}

const NAME_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function resolveOptions(options: CreateAppOptions): ResolvedAppOptions {
  if (!NAME_PATTERN.test(options.name)) {
    throw new Error(`createApp: name "${options.name}" must be lower-case letters, digits and dashes.`);
  }
  const appPath = app.getAppPath();
  const devServerUrl = options.devServerUrl ?? process.env[DEV_SERVER_URL_ENV];
  return {
    ...options,
    title: options.title ?? options.name,
    rendererDir: options.rendererDir ?? join(appPath, "dist", "renderer"),
    rendererEntry: options.rendererEntry ?? "index.html",
    preload: options.preload ?? join(appPath, "dist", "preload", "index.cjs"),
    devServerUrl: devServerUrl ? devServerUrl : undefined,
  };
}
