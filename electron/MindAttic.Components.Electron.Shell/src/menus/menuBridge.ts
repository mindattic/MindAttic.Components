import type { MenuCommand, MenuItemModel, MindatticDesktopApi } from "@mindattic/electron-bridge";
import { platform, type ShellApi } from "@mindattic/electron-react";
import type { MenuContribution, MenuLocation } from "../contributions.js";
import type { Registered, Registry } from "../registry.js";

/** Thrown at startup when a menu contribution names a parent no menu contribution has. */
export class UnknownMenuParentError extends Error {
  override readonly name = "UnknownMenuParentError";

  constructor(
    readonly id: string,
    readonly parent: string,
    readonly source: string,
  ) {
    super(`Menu "${id}" from ${source} names the parent "${parent}", which no menu contribution has.`);
  }
}

/**
 * The menu model for one location: its top-level contributions in order, each submenu holding the item's own submenu
 * entries and then the contributions that name it as parent. An item whose id is a command takes the command's title
 * and accelerator when it has none of its own. The Shell binds a command's accelerator in the window, so an item
 * showing that accelerator has registerAccelerator: false and the key runs the command once; a key only the menu
 * item names stays the native menu's.
 */
export function menuModel(registry: Registry, location: MenuLocation): MenuItemModel[] {
  const ids = new Set(registry.menus.map((menu) => menu.id));
  for (const menu of registry.menus) {
    if (menu.parent !== undefined && !ids.has(menu.parent))
      throw new UnknownMenuParentError(menu.id, menu.parent, menu.source);
  }
  const build = (menu: Registered<MenuContribution>, path: readonly string[]): MenuItemModel => {
    if (path.includes(menu.id))
      throw new Error(`Menu "${menu.id}" from ${menu.source} is its own ancestor (${[...path, menu.id].join(" > ")}).`);
    const command =
      menu.item.id === undefined ? undefined : registry.commands.find((candidate) => candidate.id === menu.item.id);
    const children = registry.menus
      .filter((child) => child.parent === menu.id)
      .map((child) => build(child, [...path, menu.id]));
    const accelerator = menu.item.accelerator ?? command?.accelerator;
    const item: MenuItemModel = {
      ...menu.item,
      label: menu.item.label ?? command?.title,
      accelerator,
      ...(accelerator !== undefined && accelerator === command?.accelerator ? { registerAccelerator: false } : {}),
    };
    return children.length ? { ...item, submenu: [...(menu.item.submenu ?? []), ...children] } : item;
  };
  return registry.menus
    .filter((menu) => menu.parent === undefined && (menu.location ?? "app") === location)
    .map((menu) => build(menu, []));
}

/** Runs the contributed command `id` unless it is disabled. False when no command has that id. */
export function runCommand(registry: Registry, id: string): boolean {
  const command = registry.commands.find((candidate) => candidate.id === id);
  if (!command) return false;
  if (command.enabled?.() === false) return true;
  void Promise.resolve()
    .then(() => command.run())
    .catch((error: unknown) => {
      console.error(`Command "${id}" from ${command.source} failed.`, error);
    });
  return true;
}

function shellMenus(): ShellApi["menus"] {
  const shell = platform();
  return shell.capabilities.nativeMenus ? shell.menus : undefined;
}

export interface NativeMenuOptions {
  /** Called for a clicked id no contributed command has (e.g. an item the app handles itself). */
  readonly onCommand?: (command: MenuCommand) => void;
  /** Default: the ShellApi's menus; without the nativeMenus capability (a browser) nothing is sent. */
  readonly desktop?: Pick<MindatticDesktopApi, "setMenus" | "onMenuCommand">;
}

/**
 * Sends the app and tray menu models to Main, which builds the native menus from them, and runs the contributed
 * command for each click Main sends back. Returns the unsubscribe.
 */
export function connectNativeMenus(
  registry: Registry,
  { onCommand, desktop = shellMenus() }: NativeMenuOptions = {},
): () => void {
  if (!desktop) return () => undefined;
  const appMenu = menuModel(registry, "app");
  const trayMenu = menuModel(registry, "tray");
  if (appMenu.length || trayMenu.length) {
    void desktop
      .setMenus({ ...(appMenu.length ? { appMenu } : {}), ...(trayMenu.length ? { trayMenu } : {}) })
      .catch((error: unknown) => {
        console.error("Sending the menus to Main failed.", error);
      });
  }
  return desktop.onMenuCommand((command) => {
    if (!runCommand(registry, command.id)) onCommand?.(command);
  });
}
