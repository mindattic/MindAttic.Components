/**
 * @mindattic/electron-shell: the app frame every MindAttic Electron app gets from defineApp. Apps and plugin packages
 * contribute areas, pages, commands, menus, panels, settings sections and status items as plain objects; defineApp merges
 * them into one registry (a duplicate id fails startup naming both sources) and mountApp renders it.
 */
export {
  contributionKinds,
  definePlugin,
  type AreaConfig,
  type AreaContribution,
  type CommandContribution,
  type CommandScope,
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
  UnknownAreaError,
  areaPath,
  type ContributionSource,
  type Registered,
  type Registry,
} from "./registry.js";
export { defineApp, type AppConfig, type AppDefinition } from "./defineApp.js";
export { ShellContext, useShell } from "./ShellContext.js";
export { mountApp, ShellRoot, type MountedApp, type ShellBridgeOptions, type ShellOptions, type ShellRootProps } from "./mountApp.js";
export {
  Router,
  PageView,
  useRoute,
  useNavigate,
  RouteScope,
  matchPattern,
  resolveRoute,
  type Route,
  type RouterProps,
  type PageViewProps,
} from "./routing/router.js";
export {
  navigateTo,
  currentLocation,
  pageLocation,
  pagePattern,
  parseLocation,
  formatLocation,
  hashHref,
  type RouteLocation,
  type NavigateOptions,
} from "./routing/navigate.js";
export { deepLinkLocation, listenForDeepLinks } from "./routing/deepLinkRoute.js";
export { openArea, areaLocation, areaIdOf } from "./routing/areas.js";
export { AppFrame, type AppFrameProps } from "./layout/AppFrame.js";
export { SidebarNav, type SidebarNavProps } from "./layout/SidebarNav.js";
export { AreaTabs, type AreaTabsProps } from "./layout/AreaTabs.js";
export { StatusItems, type StatusItemsProps } from "./layout/StatusItems.js";
export {
  PanelHost,
  PanelsProvider,
  PanelToggles,
  usePanels,
  type Panels,
  type PanelHostProps,
  type PanelsProviderProps,
} from "./layout/PanelHost.js";
export {
  menuModel,
  runCommand,
  connectNativeMenus,
  UnknownMenuParentError,
  type NativeMenuOptions,
} from "./menus/menuBridge.js";
export { TitleBarMenu, type TitleBarMenuProps } from "./menus/TitleBarMenu.js";
export * from "./commands/index.js";
export * from "./settings/index.js";
export * from "./connection/index.js";
export { AboutPage } from "./about/AboutPage.js";
export { aboutPlugin, openAbout } from "./about/aboutContribution.js";
export {
  formatDiagnostics,
  kitVersion,
  mainAppInfo,
  operatingSystem,
  runtimeVersions,
  type AboutInfo,
  type BackendFacts,
  type Diagnostics,
  type RuntimeVersions,
} from "./about/diagnostics.js";
