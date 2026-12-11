import { Menu, type BaseWindow, type MenuItemConstructorOptions } from "electron";
import type { MenuItemModel } from "./menuModel.js";

/** Called when an item with an id is clicked: its id, its checked state after the click, and the focused window. */
export type MenuClickHandler = (id: string, checked: boolean | undefined, window: BaseWindow | undefined) => void;

function template(items: readonly MenuItemModel[], onClick: MenuClickHandler): MenuItemConstructorOptions[] {
  return items.map((item): MenuItemConstructorOptions => {
    const { id, submenu, ...rest } = item;
    const options: MenuItemConstructorOptions = { ...rest };
    if (submenu) options.submenu = template(submenu, onClick);
    if (id && !item.role && item.type !== "separator" && !submenu) {
      options.id = id;
      options.click = (menuItem, window) => {
        const checkable = item.type === "checkbox" || item.type === "radio";
        // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Electron creates the BaseWindow it passes to click natively.
        onClick(id, checkable ? menuItem.checked : undefined, window);
      };
    }
    return options;
  });
}

/** Builds a native menu from the model; clicking an item with an id calls `onClick`. */
export function buildMenu(items: readonly MenuItemModel[], onClick: MenuClickHandler): Menu {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Electron's Menu.buildFromTemplate returns a native Menu.
  return Menu.buildFromTemplate(template(items, onClick));
}

/** Sets the application menu from the model, or removes it for null. */
export function applyAppMenu(items: readonly MenuItemModel[] | null, onClick: MenuClickHandler): void {
  Menu.setApplicationMenu(items ? buildMenu(items, onClick) : null);
}
