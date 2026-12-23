import type { IpcRenderer, WebUtils } from 'electron';
import { DesktopChannel } from '../main/desktopChannels.js';

/** A validated `<app>://` link: `myapp://projects/42?tab=log` is `{ path: '/projects/42', query: { tab: 'log' } }`. */
export interface DeepLink {
  /** The link as received. */
  readonly url: string;
  /** The normalised route: leading `/`, decoded segments, no `.` or `..`, no empty or trailing segments. */
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
}

/** The Electron roles a menu item may take instead of a command id (standard edit and window actions). */
export type MenuItemRole =
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'pasteAndMatchStyle'
  | 'delete'
  | 'selectAll'
  | 'reload'
  | 'forceReload'
  | 'toggleDevTools'
  | 'resetZoom'
  | 'zoomIn'
  | 'zoomOut'
  | 'togglefullscreen'
  | 'minimize'
  | 'close'
  | 'quit'
  | 'about'
  | 'hide'
  | 'hideOthers'
  | 'unhide'
  | 'front'
  | 'appMenu'
  | 'fileMenu'
  | 'editMenu'
  | 'viewMenu'
  | 'windowMenu';

/**
 * One item of the app menu, the tray menu or a context menu: a plain object, so Shell's menu contributions and a
 * command palette can share it. `type` defaults to `submenu` when `submenu` is set, else `normal`.
 */
export interface MenuItemModel {
  /** The command id sent in a MenuCommand when the item is clicked. Required unless the item has a role, a submenu or is a separator. */
  readonly id?: string;
  readonly type?: 'normal' | 'separator' | 'submenu' | 'checkbox' | 'radio';
  readonly label?: string;
  /** An Electron accelerator, e.g. `CmdOrCtrl+Shift+P`. In the app menu it fires while the app is focused. */
  readonly accelerator?: string;
  /**
   * False: the item shows `accelerator` but the menu does not fire it, because the renderer binds that key itself
   * (the Shell does for its commands' accelerators), so the command runs once. Default: true.
   */
  readonly registerAccelerator?: boolean;
  /** Default: true. */
  readonly enabled?: boolean;
  /** Default: true. */
  readonly visible?: boolean;
  /** For checkbox and radio items. Consecutive radio items form one group. */
  readonly checked?: boolean;
  readonly toolTip?: string;
  readonly role?: MenuItemRole;
  readonly submenu?: readonly MenuItemModel[];
}

/** What a renderer may replace. Fields left out stay as they are; `appMenu: null` removes the app menu. */
export interface MenuModelUpdate {
  readonly appMenu?: readonly MenuItemModel[] | null;
  readonly trayMenu?: readonly MenuItemModel[];
  readonly trayToolTip?: string;
  /** The command id a double-click on the tray icon sends (source `tray`); null for none. */
  readonly trayDoubleClick?: string | null;
  /** Named context menus, replaced by name. */
  readonly contextMenus?: Readonly<Record<string, readonly MenuItemModel[]>>;
}

export type MenuSource = 'app' | 'tray' | 'context' | 'notification';

/** Sent when a menu item with an id is clicked, or the tray icon is double-clicked or a notification clicked and has a command for it. */
export interface MenuCommand {
  readonly id: string;
  readonly source: MenuSource;
  /** The item's state after the click, for checkbox and radio items. */
  readonly checked?: boolean;
  /** The context menu's name, when it was popped up by name. */
  readonly menu?: string;
}

export interface ContextMenuRequest {
  /** A named context menu from the model, or the items to show. */
  readonly menu: string | readonly MenuItemModel[];
  /** Window coordinates; default: the cursor. */
  readonly x?: number;
  readonly y?: number;
}

/** `global` fires even when the app is in the background; `local` only while one of its windows is focused. */
export type ShortcutScope = 'global' | 'local';

/** A shortcut an app declares: a plain object, so Shell's useShortcut and command palette can share it. */
export interface ShortcutModel {
  /** The command id sent in a ShortcutEvent. */
  readonly id: string;
  /** An Electron accelerator, e.g. `CmdOrCtrl+Shift+K`. */
  readonly accelerator: string;
  readonly scope: ShortcutScope;
  readonly label?: string;
}

export interface ShortcutEvent {
  readonly id: string;
  readonly accelerator: string;
  readonly scope: ShortcutScope;
}

/**
 * A shortcut that did not register: `conflict` when another application holds a global accelerator, `duplicate`
 * when an earlier declared shortcut already uses it, `invalid` when the accelerator does not parse.
 */
export interface ShortcutFailure {
  readonly id: string;
  readonly accelerator: string;
  readonly scope: ShortcutScope;
  readonly reason: 'conflict' | 'duplicate' | 'invalid';
  /** The id of the shortcut it duplicates. */
  readonly conflictsWith?: string;
}

export interface ShortcutStatus {
  readonly shortcuts: readonly ShortcutModel[];
  readonly failures: readonly ShortcutFailure[];
}

/** A secondary window to open on one of the app's own routes. */
export interface OpenWindowRequest {
  /** The route, as the Shell's hash router names it: `/terminal` or `/projects/42?tab=log`. */
  readonly route: string;
  /**
   * The window's key: opening a key that is already open focuses that window and moves it to `route`. Its placement
   * and zoom are saved under the key. Default: the route's path. `main` is the main window's and may not be used.
   */
  readonly key?: string;
  /** The size the first time the key opens; later opens restore the saved placement. */
  readonly width?: number;
  readonly height?: number;
}

/** A native notification. */
export interface NotificationRequest {
  readonly title: string;
  readonly body: string;
  /**
   * An `<app>://` link of the app's own `protocol`: clicking the notification focuses the app and routes the link like
   * any deep link (`onDeepLink`). Without a link or a command, a click only focuses the app.
   */
  readonly link?: string;
  /**
   * The command id a click sends to the main window's page (`onMenuCommand`, source `notification`) without showing or
   * focusing the window. Not together with `link`.
   */
  readonly command?: string;
}

/**
 * What the app was started with: the switches its `createApp({ launch })` mapping names, read from the command line,
 * and whether it runs as a tour (`--tour`: safe demo state, nothing is sent, deployed, deleted or bought).
 */
export interface LaunchInfo {
  /** By the mapping's names: a value switch's value, or true for a flag. Switches not on the command line are absent. */
  readonly args: Readonly<Record<string, string | true>>;
  readonly tour: boolean;
  /**
   * The user's own arguments in the order typed, bare paths and mapped switches included; without the exe, an unpacked
   * start's app path, `--tour` and Chromium's, Electron's and Node's switches. Only with
   * `createApp({ launch: { commandLine: true } })`.
   */
  readonly argv?: readonly string[];
  /** The folder this launch was started in, which relative paths in `argv` start from. Present when `argv` is. */
  readonly workingDirectory?: string;
}

export interface MindatticDesktopApi {
  /** The launch arguments: the first launch's, or the latest second launch's once one has handed its command line over. */
  launchInfo(): Promise<LaunchInfo>;
  /** Called when a second launch hands over its command line; `tour` stays the first launch's. */
  onLaunch(listener: (info: LaunchInfo) => void): () => void;
  /** The link the app was launched with, or null; each link is handed out once. */
  takeDeepLink(): Promise<DeepLink | null>;
  /** Called for every link that arrives while the app runs (a second launch, or macOS open-url). */
  onDeepLink(listener: (link: DeepLink) => void): () => void;
  /** Replaces parts of the menu model; the native menus are rebuilt from it. */
  setMenus(update: MenuModelUpdate): Promise<void>;
  /** Shows a context menu over this window; resolves when it closes. Clicks arrive through onMenuCommand. */
  popupContextMenu(request: ContextMenuRequest): Promise<void>;
  onMenuCommand(listener: (command: MenuCommand) => void): () => void;
  /** The declared shortcuts and the ones that failed to register. */
  shortcuts(): Promise<ShortcutStatus>;
  onShortcut(listener: (event: ShortcutEvent) => void): () => void;
  onShortcutFailures(listener: (failures: readonly ShortcutFailure[]) => void): () => void;
  /**
   * Opens a window of the app on a route, with the main window's security defaults and one Bridge relay per backend,
   * or focuses the one already open under the key. Resolves the window's key.
   */
  openWindow(request: OpenWindowRequest): Promise<string>;
  /** The key of the window this page is in: `main`, or the key it was opened under. */
  windowKey(): Promise<string>;
  /** This window's zoom factor (1 is 100%). */
  getZoom(): Promise<number>;
  /** Sets this window's zoom factor, clamped to 0.25-5, and saves it with the window state. Resolves the factor applied. */
  setZoom(factor: number): Promise<number>;
  /** Called with the new factor when this window's zoom changes (setZoom, or Ctrl+wheel). */
  onZoomChanged(listener: (factor: number) => void): () => void;
  /** Shows a native notification. Resolves false where the OS has no notifications. */
  notify(request: NotificationRequest): Promise<boolean>;
  /** The absolute path of a dropped or picked file, or null for a File that is not on disk. */
  pathForFile(file: File): string | null;
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- lets each caller type its listener's arguments
type Listen = <A extends unknown[]>(channel: string, listener: (...args: A) => void) => () => void;

export function createDesktopApi(
  ipc: IpcRenderer,
  listen: Listen,
  webUtils: Pick<WebUtils, 'getPathForFile'>,
): MindatticDesktopApi {
  return {
    launchInfo: () => ipc.invoke(DesktopChannel.launchInfo) as Promise<LaunchInfo>,
    onLaunch: (listener) => listen<[LaunchInfo]>(DesktopChannel.launch, listener),
    takeDeepLink: () => ipc.invoke(DesktopChannel.deepLinkTake) as Promise<DeepLink | null>,
    onDeepLink: (listener) => listen<[DeepLink]>(DesktopChannel.deepLink, listener),
    setMenus: (update) => ipc.invoke(DesktopChannel.menuSetModel, update) as Promise<void>,
    popupContextMenu: (request) => ipc.invoke(DesktopChannel.menuPopup, request) as Promise<void>,
    onMenuCommand: (listener) => listen<[MenuCommand]>(DesktopChannel.menuCommand, listener),
    shortcuts: () => ipc.invoke(DesktopChannel.shortcutStatus) as Promise<ShortcutStatus>,
    onShortcut: (listener) => listen<[ShortcutEvent]>(DesktopChannel.shortcutFired, listener),
    onShortcutFailures: (listener) => listen<[ShortcutFailure[]]>(DesktopChannel.shortcutFailed, listener),
    openWindow: (request) => ipc.invoke(DesktopChannel.windowOpen, request) as Promise<string>,
    windowKey: () => ipc.invoke(DesktopChannel.windowKey) as Promise<string>,
    getZoom: () => ipc.invoke(DesktopChannel.zoomGet) as Promise<number>,
    setZoom: (factor) => ipc.invoke(DesktopChannel.zoomSet, factor) as Promise<number>,
    onZoomChanged: (listener) => listen<[number]>(DesktopChannel.zoomChanged, listener),
    notify: (request) => ipc.invoke(DesktopChannel.notify, request) as Promise<boolean>,
    pathForFile: (file) => {
      try {
        return webUtils.getPathForFile(file) || null;
      } catch {
        return null;
      }
    },
  };
}
