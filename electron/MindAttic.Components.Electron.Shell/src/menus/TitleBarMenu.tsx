import type { MenuCommand, MenuItemModel } from "@mindattic/electron-bridge";
import { MenuBar, type MenuItem } from "@mindattic/electron-react";
import { useEffect, useMemo } from "react";
import { useShell } from "../ShellContext.js";
import { connectNativeMenus, menuModel, runCommand } from "./menuBridge.js";

/** The model without role-only items (Electron's own edit and window actions), which only native menus can run. */
function withoutRoles(items: readonly MenuItemModel[]): MenuItem[] {
  return items
    .filter((item) => !(item.role && item.id === undefined))
    .map(({ role: _role, submenu, ...item }) => (submenu ? { ...item, submenu: withoutRoles(submenu) } : item));
}

export interface TitleBarMenuProps {
  /** Called for a chosen id no contributed command has. */
  readonly onCommand?: (command: MenuCommand) => void;
  /** Also send the menus to Main as the native app and tray menus. Default true. */
  readonly native?: boolean;
}

/**
 * The app menu contributions as the TitleBar's MenuBar; choosing an item runs the contributed command with its id.
 * The same model goes to Main as the native app and tray menus, whose clicks run the same commands.
 */
export function TitleBarMenu({ onCommand, native = true }: TitleBarMenuProps) {
  const { registry } = useShell();
  const items = useMemo(() => withoutRoles(menuModel(registry, "app")), [registry]);

  useEffect(() => {
    if (!native) return;
    return connectNativeMenus(registry, { onCommand });
  }, [registry, native, onCommand]);

  if (!items.length) return null;
  return (
    <MenuBar
      items={items}
      label="Application menu"
      onCommand={(item, checked) => {
        if (item.id === undefined || runCommand(registry, item.id)) return;
        onCommand?.({ id: item.id, source: "app", ...(checked === undefined ? {} : { checked }) });
      }}
    />
  );
}
