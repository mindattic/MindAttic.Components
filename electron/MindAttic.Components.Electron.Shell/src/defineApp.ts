import type { ReactNode } from "react";
import type { AboutInfo } from "./about/diagnostics.js";
import { aboutPlugin } from "./about/aboutContribution.js";
import { commandsPlugin } from "./commands/PaletteHost.js";
import { shortcutBindings } from "./commands/shortcutRegistry.js";
import type { Contributions, ShellPlugin } from "./contributions.js";
import { menuModel } from "./menus/menuBridge.js";
import { areaCommands } from "./routing/areas.js";
import { appearancePlugin } from "./settings/appearanceSection.js";
import { settingsPlugin } from "./settings/index.js";
import { settingFields } from "./settings/settingsStore.js";
import { createRegistry, type Registry } from "./registry.js";

/** An app: its own contributions plus its plugins'. */
export interface AppConfig extends Contributions {
  /** The app's name, e.g. "Tickets"; errors name the app's own contributions by it. */
  readonly name: string;
  /** The title bar text. Default: name. */
  readonly title?: string;
  /** The title bar icon: a glyph or element. */
  readonly icon?: ReactNode;
  /** Plugin packages whose contributions merge in after the app's, in this order. */
  readonly plugins?: readonly ShellPlugin[];
  /** What the About page (Help > About) shows besides the name and icon. */
  readonly about?: AboutInfo;
}

/** The defined app: what mountApp renders. */
export interface AppDefinition {
  readonly name: string;
  readonly title: string;
  readonly icon?: ReactNode;
  readonly plugins: readonly string[];
  readonly registry: Registry;
  readonly about?: AboutInfo;
}

/** The Shell's own contributions, merged after the app's plugins. */
const shellPlugins: readonly ShellPlugin[] = [commandsPlugin, settingsPlugin, appearancePlugin, aboutPlugin];

/**
 * Collects the app's and its plugins' contributions into one registry, with a "Go to <area>" command per area. Throws
 * DuplicateContributionError when two contributions of one kind share an id, naming both sources, so a clash fails startup instead of hiding a page; two
 * commands claiming one accelerator in one scope fail it the same way (DuplicateShortcutError), as do a repeated
 * setting key or a secret setting stored locally (SettingsError), and a menu
 * naming a parent no menu contribution has fails it the same way (UnknownMenuParentError).
 */
export function defineApp({ name, title, icon, plugins = [], about, ...contributions }: AppConfig): AppDefinition {
  const areas = [contributions, ...plugins].flatMap((source) => source.areas ?? []);
  const registry = createRegistry([
    { name: `app "${name}"`, contributions },
    ...[...plugins, ...shellPlugins].map((plugin) => ({ name: `plugin "${plugin.name}"`, contributions: plugin })),
    ...(areas.length
      ? [{ name: 'plugin "@mindattic/electron-shell areas"', contributions: { commands: areaCommands(areas) } }]
      : []),
  ]);
  shortcutBindings(registry);
  settingFields(registry);
  menuModel(registry, "app");
  menuModel(registry, "tray");
  return { name, title: title ?? name, icon, plugins: plugins.map((plugin) => plugin.name), registry, about };
}
