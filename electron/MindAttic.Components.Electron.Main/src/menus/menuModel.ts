import type { MenuItemModel, MenuItemRole } from "@mindattic/electron-bridge/preload";

export type {
  ContextMenuRequest,
  MenuCommand,
  MenuItemModel,
  MenuItemRole,
  MenuModelUpdate,
  MenuSource,
} from "@mindattic/electron-bridge/preload";

export interface TrayModel {
  /** The tray icon's file path (main-side only; a renderer can't change it). */
  readonly icon: string;
  readonly toolTip?: string;
  readonly menu?: readonly MenuItemModel[];
  /** The command id a double-click on the icon sends. Default: none. */
  readonly doubleClick?: string;
}

/** The app's native menus as one declarative model. */
export interface MenuModel {
  /** The application menu. Left out, Electron's default stays; null removes it. */
  readonly appMenu?: readonly MenuItemModel[] | null;
  readonly tray?: TrayModel;
  /** Context menus a renderer pops up by name. */
  readonly contextMenus?: Readonly<Record<string, readonly MenuItemModel[]>>;
}

const ROLES: ReadonlySet<MenuItemRole> = new Set<MenuItemRole>([
  "undo",
  "redo",
  "cut",
  "copy",
  "paste",
  "pasteAndMatchStyle",
  "delete",
  "selectAll",
  "reload",
  "forceReload",
  "toggleDevTools",
  "resetZoom",
  "zoomIn",
  "zoomOut",
  "togglefullscreen",
  "minimize",
  "close",
  "quit",
  "about",
  "hide",
  "hideOthers",
  "unhide",
  "front",
  "appMenu",
  "fileMenu",
  "editMenu",
  "viewMenu",
  "windowMenu",
]);
const TYPES = new Set(["normal", "separator", "submenu", "checkbox", "radio"]);
const MAX_DEPTH = 8;
const MAX_ITEMS = 2000;
const MAX_TEXT = 512;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.length <= MAX_TEXT ? value : undefined;
}

function flag(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

/** `raw` when it can be a command id (text of 1 to 512 characters), else undefined. */
export function commandId(raw: unknown): string | undefined {
  return raw === "" ? undefined : text(raw);
}

/**
 * Copies a menu model from an untrusted source (a renderer) keeping only known fields of the right type. Items
 * with nothing to do (no id, role, submenu, and not a separator) are dropped, as is anything past 8 levels deep or
 * 2000 items. Throws when `raw` is not an array.
 */
export function sanitizeMenuItems(raw: unknown): MenuItemModel[] {
  if (!Array.isArray(raw)) throw new Error("A menu must be an array of items.");
  let budget = MAX_ITEMS;
  const walk = (items: readonly unknown[], depth: number): MenuItemModel[] => {
    const out: MenuItemModel[] = [];
    for (const entry of items) {
      if (budget <= 0 || !entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const submenu = Array.isArray(item.submenu) && depth < MAX_DEPTH ? walk(item.submenu, depth + 1) : undefined;
      const type = typeof item.type === "string" && TYPES.has(item.type) ? (item.type as MenuItemModel["type"]) : undefined;
      const role = ROLES.has(item.role as MenuItemRole) ? (item.role as MenuItemRole) : undefined;
      const clean: MenuItemModel = {
        id: text(item.id),
        type: type ?? (submenu ? "submenu" : undefined),
        label: text(item.label),
        accelerator: text(item.accelerator),
        registerAccelerator: flag(item.registerAccelerator),
        enabled: flag(item.enabled),
        visible: flag(item.visible),
        checked: flag(item.checked),
        toolTip: text(item.toolTip),
        role,
        submenu,
      };
      if (clean.type !== "separator" && !clean.id && !clean.role && !clean.submenu) continue;
      budget--;
      out.push(Object.fromEntries(Object.entries(clean).filter(([, value]) => value !== undefined)));
    }
    return out;
  };
  return walk(raw, 0);
}

/**
 * The items with the clicked checkbox or radio item's new state recorded, so a rebuild keeps it. A checked radio
 * item unchecks the other radio items in its run of consecutive radio items.
 */
export function withChecked(items: readonly MenuItemModel[], id: string, checked: boolean): MenuItemModel[] {
  const out = items.map((item) => {
    const next = item.submenu ? { ...item, submenu: withChecked(item.submenu, id, checked) } : item;
    return next.id === id && (next.type === "checkbox" || next.type === "radio") ? { ...next, checked } : next;
  });
  const index = out.findIndex((item) => item.id === id && item.type === "radio");
  if (index < 0 || !checked) return out;
  for (const step of [-1, 1]) {
    for (let i = index + step; i >= 0 && i < out.length; i += step) {
      const item = out[i];
      if (item?.type !== "radio") break;
      out[i] = { ...item, checked: false };
    }
  }
  return out;
}
