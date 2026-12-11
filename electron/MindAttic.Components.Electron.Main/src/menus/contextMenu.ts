import type { BrowserWindow } from "electron";
import { buildMenu, type MenuClickHandler } from "./buildMenu.js";
import type { MenuItemModel } from "./menuModel.js";

export interface ContextMenuPosition {
  readonly x?: number;
  readonly y?: number;
}

/** Pops a context menu built from the model up over `window`; resolves when it closes. */
export function popupContextMenu(
  window: BrowserWindow,
  items: readonly MenuItemModel[],
  onClick: MenuClickHandler,
  position: ContextMenuPosition = {},
): Promise<void> {
  return new Promise((resolve) => {
    if (!items.length) {
      resolve();
      return;
    }
    const at = typeof position.x === "number" && typeof position.y === "number" ? { x: Math.round(position.x), y: Math.round(position.y) } : {};
    buildMenu(items, onClick).popup({ window, ...at, callback: () => { resolve(); } });
  });
}
