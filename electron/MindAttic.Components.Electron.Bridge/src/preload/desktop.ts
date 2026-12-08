import type { IpcRenderer } from 'electron';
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
  /** Named context menus, replaced by name. */
  readonly contextMenus?: Readonly<Record<string, readonly MenuItemModel[]>>;
}

export type MenuSource = 'app' | 'tray' | 'context';

/** Sent when a menu item with an id is clicked. */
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

export interface MindatticDesktopApi {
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
}

type Listen = <A extends unknown[]>(channel: string, listener: (...args: A) => void) => () => void;

export function createDesktopApi(ipc: IpcRenderer, listen: Listen): MindatticDesktopApi {
  return {
    takeDeepLink: () => ipc.invoke(DesktopChannel.deepLinkTake) as Promise<DeepLink | null>,
    onDeepLink: (listener) => listen<[DeepLink]>(DesktopChannel.deepLink, listener),
    setMenus: (update) => ipc.invoke(DesktopChannel.menuSetModel, update) as Promise<void>,
    popupContextMenu: (request) => ipc.invoke(DesktopChannel.menuPopup, request) as Promise<void>,
    onMenuCommand: (listener) => listen<[MenuCommand]>(DesktopChannel.menuCommand, listener),
    shortcuts: () => ipc.invoke(DesktopChannel.shortcutStatus) as Promise<ShortcutStatus>,
    onShortcut: (listener) => listen<[ShortcutEvent]>(DesktopChannel.shortcutFired, listener),
    onShortcutFailures: (listener) => listen<[ShortcutFailure[]]>(DesktopChannel.shortcutFailed, listener),
  };
}
