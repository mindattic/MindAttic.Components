import { Tray } from "electron";
import { buildMenu, type MenuClickHandler } from "./buildMenu.js";
import type { MenuItemModel, TrayModel } from "./menuModel.js";

/** The app's tray icon with its menu built from the model. */
export class AppTray {
  readonly #tray: Tray;

  constructor(model: TrayModel, onClick: MenuClickHandler, onActivate: () => void, onDoubleClick: () => void) {
    this.#tray = new Tray(model.icon);
    this.#tray.on("click", onActivate);
    this.#tray.on("double-click", onDoubleClick);
    this.setToolTip(model.toolTip ?? "");
    this.setMenu(model.menu ?? [], onClick);
  }

  setToolTip(toolTip: string): void {
    this.#tray.setToolTip(toolTip);
  }

  setMenu(items: readonly MenuItemModel[], onClick: MenuClickHandler): void {
    this.#tray.setContextMenu(items.length ? buildMenu(items, onClick) : null);
  }

  destroy(): void {
    if (!this.#tray.isDestroyed()) this.#tray.destroy();
  }
}
