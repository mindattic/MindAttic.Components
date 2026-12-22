import { IpcChannel } from "@mindattic/electron-bridge/main";
import { BrowserWindow, ipcMain, type BaseWindow } from "electron";
import { senderWindow } from "../windows/windowControls.js";
import { applyAppMenu, type MenuClickHandler } from "./buildMenu.js";
import { popupContextMenu } from "./contextMenu.js";
import {
  commandId,
  sanitizeMenuItems,
  withChecked,
  type MenuCommand,
  type MenuItemModel,
  type MenuModel,
  type MenuModelUpdate,
  type MenuSource,
} from "./menuModel.js";
import { AppTray } from "./tray.js";

export interface MenuHostOptions {
  readonly model: MenuModel;
  /** The renderer's origin: only its main frames may change menus or pop them up. */
  readonly origin: string;
  readonly getWindow: () => BrowserWindow | undefined;
  /** Whether a click on the tray icon shows the main window. Default: true. */
  readonly showOnTrayClick?: boolean;
  /** Called for every command, before it reaches the renderer. */
  readonly onCommand?: (command: MenuCommand) => void;
}

/**
 * Owns the app's menu model: builds the application menu, the tray and context menus from it, rebuilds them when it
 * changes (`update` in main, `window.mindattic.desktop.setMenus` in a renderer) and sends each click's command id to
 * the renderer as a MenuCommand. Create it once the app is ready.
 */
export class MenuHost {
  #appMenu: readonly MenuItemModel[] | null | undefined;
  #trayMenu: readonly MenuItemModel[];
  #trayDoubleClick: string | undefined;
  #contextMenus: Record<string, readonly MenuItemModel[]>;
  readonly #tray: AppTray | undefined;

  constructor(private readonly options: MenuHostOptions) {
    const { model } = options;
    this.#appMenu = model.appMenu === null ? null : model.appMenu && sanitizeMenuItems(model.appMenu);
    this.#trayMenu = sanitizeMenuItems(model.tray?.menu ?? []);
    this.#trayDoubleClick = commandId(model.tray?.doubleClick);
    this.#contextMenus = {};
    for (const [name, items] of Object.entries(model.contextMenus ?? {})) this.#contextMenus[name] = sanitizeMenuItems(items);
    if (this.#appMenu !== undefined) applyAppMenu(this.#appMenu, this.#handler("app"));
    else if (process.platform !== "darwin") applyAppMenu(null, this.#handler("app"));
    this.#tray = model.tray
      ? new AppTray(
          { ...model.tray, menu: this.#trayMenu },
          this.#handler("tray"),
          () => {
            if (options.showOnTrayClick ?? true) this.#showWindow();
          },
          () => {
            if (this.#trayDoubleClick !== undefined) this.#handler("tray")(this.#trayDoubleClick, undefined, undefined);
          },
        )
      : undefined;

    ipcMain.handle(IpcChannel.menuSetModel, (event, raw: unknown) => {
      senderWindow(event, options.origin);
      this.update(raw && typeof raw === "object" ? raw : {});
    });
    ipcMain.handle(IpcChannel.menuPopup, (event, raw: unknown) => {
      const window = senderWindow(event, options.origin);
      const request = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      const name = typeof request.menu === "string" ? request.menu : undefined;
      const items = name !== undefined ? this.#contextMenus[name] : sanitizeMenuItems(request.menu);
      if (!items) throw new Error(`No context menu named "${String(name)}".`);
      const position = {
        x: typeof request.x === "number" ? request.x : undefined,
        y: typeof request.y === "number" ? request.y : undefined,
      };
      return popupContextMenu(window, items, this.#handler("context", name, window), position);
    });
  }

  /** The model as it is now, including clicked checkbox and radio states. */
  get model(): MenuModelUpdate {
    return {
      ...(this.#appMenu !== undefined ? { appMenu: this.#appMenu } : {}),
      trayMenu: this.#trayMenu,
      ...(this.#trayDoubleClick !== undefined ? { trayDoubleClick: this.#trayDoubleClick } : {}),
      contextMenus: { ...this.#contextMenus },
    };
  }

  /** Replaces the parts of the model given and rebuilds the native menus they feed. Untrusted input is sanitized. */
  update(update: MenuModelUpdate): void {
    if (update.appMenu !== undefined) {
      this.#appMenu = update.appMenu === null ? null : sanitizeMenuItems(update.appMenu);
      applyAppMenu(this.#appMenu, this.#handler("app"));
    }
    if (update.trayMenu !== undefined) {
      this.#trayMenu = sanitizeMenuItems(update.trayMenu);
      this.#tray?.setMenu(this.#trayMenu, this.#handler("tray"));
    }
    if (update.trayDoubleClick !== undefined) this.#trayDoubleClick = commandId(update.trayDoubleClick);
    if (typeof update.trayToolTip === "string") this.#tray?.setToolTip(update.trayToolTip);
    if (update.contextMenus && typeof update.contextMenus === "object") {
      for (const [name, items] of Object.entries(update.contextMenus)) this.#contextMenus[name] = sanitizeMenuItems(items);
    }
  }

  /** Removes the tray icon (on quit). */
  dispose(): void {
    this.#tray?.destroy();
  }

  #handler(source: MenuSource, menu?: string, target?: BrowserWindow): MenuClickHandler {
    return (id, checked, focused) => {
      if (checked !== undefined) this.#record(source, id, checked, menu);
      const command: MenuCommand = {
        id,
        source,
        ...(checked !== undefined ? { checked } : {}),
        ...(menu !== undefined ? { menu } : {}),
      };
      this.options.onCommand?.(command);
      const window = target ?? this.#windowOf(focused) ?? this.options.getWindow();
      if (window && !window.isDestroyed()) window.webContents.send(IpcChannel.menuCommand, command);
    };
  }

  #record(source: MenuSource, id: string, checked: boolean, menu?: string): void {
    if (source === "app" && this.#appMenu) this.#appMenu = withChecked(this.#appMenu, id, checked);
    else if (source === "tray") this.#trayMenu = withChecked(this.#trayMenu, id, checked);
    else if (source === "context" && menu !== undefined && this.#contextMenus[menu]) {
      this.#contextMenus[menu] = withChecked(this.#contextMenus[menu], id, checked);
    }
  }

  #windowOf(window: BaseWindow | undefined): BrowserWindow | undefined {
    return window instanceof BrowserWindow ? window : undefined;
  }

  #showWindow(): void {
    const window = this.options.getWindow();
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
}
