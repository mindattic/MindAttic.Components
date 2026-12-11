import type { ComponentType, ReactNode } from "react";
import type { MenuItemModel } from "@mindattic/electron-bridge";
import type { SettingField, SettingsStorage } from "./settings/settingsStore.js";

/**
 * What every contribution has: an id unique among contributions of its kind across the app and every plugin. A
 * contribution is a plain object, so a plugin package adds to any app the same way the app itself does.
 */
export interface Contribution {
  readonly id: string;
  /** Sorts within its kind, lowest first; equal orders keep contribution order (the app first, then each plugin). */
  readonly order?: number;
}

/** What a routed page receives. */
export interface PageProps {
  /** The route's parameters: `:name` segments of the page's path, then the query string. */
  readonly params: Readonly<Record<string, string>>;
}

/** A page: a sidebar entry and a route. */
export interface PageContribution extends Contribution {
  readonly title: string;
  /** An icon glyph or element for the sidebar. */
  readonly icon?: ReactNode;
  /** The route, e.g. "/projects/:id"; `:name` segments become params. Default "/" + id. */
  readonly path?: string;
  /** List it in the sidebar. Default true; a detail page reached by navigate() sets false. */
  readonly sidebar?: boolean;
  /** The id of the area it belongs to; its path is then under the area's path. Default: the first area, path unprefixed. */
  readonly areaId?: string;
  /** Stay mounted, hidden and inert, while another page shows (a Terminal stays attached). Default false: unmounted. */
  readonly keepAlive?: boolean;
  readonly component: ComponentType<PageProps>;
}

/** A command: runs from the palette, a shortcut or a menu item whose id is the command's id. */
export interface CommandContribution extends Contribution {
  readonly title: string;
  /** Groups commands in the palette, e.g. "File". */
  readonly category?: string;
  readonly icon?: ReactNode;
  /** An Electron accelerator, e.g. "CmdOrCtrl+Shift+P"; the same string drives menus, the palette and the keys. */
  readonly accelerator?: string;
  /** Where the accelerator fires. Default "global". */
  readonly scope?: CommandScope;
  readonly run: () => void | Promise<void>;
  /** Default: always enabled. */
  readonly enabled?: () => boolean;
  /** Whether the command applies now; when false the palette hides it and its accelerator does nothing. Default: always. */
  readonly when?: () => boolean;
}

/** Where a command's accelerator fires: anywhere in the window, while focus is in the page area, or in panel `id`. */
export type CommandScope = "global" | "page" | `panel:${string}`;

/** Where a menu contribution shows: the TitleBar's menu and the native app menu, or the tray menu. */
export type MenuLocation = "app" | "tray";

/**
 * A menu item for the app or tray menu. `item` is Main's MenuItemModel: its `id` is the command id it runs (a
 * contributed command, or any id the app answers through onMenuCommand). A top-level menu ("File") is a contribution
 * whose item has a `submenu`; other contributions join it by naming it as `parent`.
 */
export interface MenuContribution extends Contribution {
  /** Default "app". */
  readonly location?: MenuLocation;
  /** The id of the menu contribution whose submenu this item joins; leave it out for a top-level item. */
  readonly parent?: string;
  readonly item: MenuItemModel;
}

/** Where a panel opens. */
export type PanelArea = "side" | "bottom";

/** A panel the user opens beside or below the page area. */
export interface PanelContribution extends Contribution {
  readonly title: string;
  readonly icon?: ReactNode;
  /** Default "side". */
  readonly area?: PanelArea;
  /** Open on first start. Default false. */
  readonly defaultOpen?: boolean;
  /** The id of the area it belongs to. Default: the first area. */
  readonly areaId?: string;
  readonly component: ComponentType;
}

/**
 * A top-level area: a tab in the strip above the sidebar, with its own sidebar pages and panels. Its pages' routes are
 * under its path, so a deep link to one opens the area.
 */
export interface AreaContribution extends Contribution {
  readonly title: string;
  readonly icon?: ReactNode;
  /**
   * Content in the area's tab (TabStrip's badge), e.g. a count or a health dot; unlike the icon it is read by screen
   * readers, so give it an accessible name (a Badge label). Shown in the tab only, not where the icon also shows.
   */
  readonly badge?: ReactNode;
  /** Switches to the area, e.g. "CmdOrCtrl+1"; the "Go to <title>" command carries it. */
  readonly accelerator?: string;
  /** The route prefix of its pages, e.g. "/code". Default "/" + id. */
  readonly path?: string;
  /** The id of the page the area opens on first. Default: its page at the area's path, else its first sidebar page. */
  readonly defaultPage?: string;
  /** The sidebar's content: false for none, a component in place of the area's SidebarNav. Default SidebarNav. */
  readonly sidebar?: false | ComponentType;
  /** Once opened, stay mounted, hidden and inert, while another area shows, on the page it last showed. Default false. */
  readonly keepAlive?: boolean;
}

/** An area as an app or plugin declares it, with the pages and panels that belong to it. */
export interface AreaConfig extends AreaContribution {
  readonly pages?: readonly Omit<PageContribution, "areaId">[];
  readonly panels?: readonly Omit<PanelContribution, "areaId">[];
}

/** A section of the Settings page: typed fields the page renders, a custom component, or both. */
export interface SettingsContribution extends Contribution {
  readonly title: string;
  readonly description?: string;
  /** Each has a key unique across sections and a default; useSetting(key) reads it. */
  readonly fields?: readonly SettingField[];
  /** Where the fields' values live. Default "local"; a section with a secret field must use the backend. */
  readonly storage?: SettingsStorage;
  /** Rendered after the fields. */
  readonly component?: ComponentType;
}

/** An item in the status bar. */
export interface StatusItemContribution extends Contribution {
  /** Default "start". */
  readonly align?: "start" | "end";
  readonly component: ComponentType;
}

/** Everything an app or a plugin can contribute. */
export interface Contributions {
  /** Top-level areas; without any the app has one sidebar and no tab strip. Pages and panels may name one as areaId. */
  readonly areas?: readonly AreaConfig[];
  readonly pages?: readonly PageContribution[];
  readonly commands?: readonly CommandContribution[];
  readonly menus?: readonly MenuContribution[];
  readonly panels?: readonly PanelContribution[];
  readonly settings?: readonly SettingsContribution[];
  readonly statusItems?: readonly StatusItemContribution[];
}

/** The contribution kinds, as named in Contributions. */
export type ContributionKind = keyof Contributions;

export const contributionKinds: readonly ContributionKind[] = ["areas", "pages", "commands", "menus", "panels", "settings", "statusItems"];

/** A plugin package's contributions; `name` is how a duplicate-id error names it. */
export interface ShellPlugin extends Contributions {
  readonly name: string;
}

/** Declares a plugin. Identity at runtime; it types the object. */
export function definePlugin(plugin: ShellPlugin): ShellPlugin {
  return plugin;
}
