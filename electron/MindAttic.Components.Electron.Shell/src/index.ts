/**
 * @mindattic/electron-shell: the app frame every MindAttic Electron app gets from defineApp. Apps and plugin packages
 * contribute pages, commands, menus, panels, settings sections and status items as plain objects; defineApp merges
 * them into one registry (a duplicate id fails startup naming both sources) and mountApp renders it.
 */
export {
  contributionKinds,
  definePlugin,
  type CommandContribution,
  type Contribution,
  type ContributionKind,
  type Contributions,
  type MenuContribution,
  type MenuLocation,
  type PageContribution,
  type PageProps,
  type PanelArea,
  type PanelContribution,
  type SettingsContribution,
  type ShellPlugin,
  type StatusItemContribution,
} from "./contributions.js";
export {
  createRegistry,
  findContribution,
  DuplicateContributionError,
  type ContributionSource,
  type Registered,
  type Registry,
} from "./registry.js";
export { defineApp, type AppConfig, type AppDefinition } from "./defineApp.js";
export { ShellContext, useShell } from "./ShellContext.js";
export { mountApp, ShellRoot, type MountedApp, type ShellOptions, type ShellRootProps } from "./mountApp.js";
