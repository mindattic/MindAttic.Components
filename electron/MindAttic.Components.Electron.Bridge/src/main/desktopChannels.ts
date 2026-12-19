/**
 * The desktop-integration channels (deep links, menus, shortcuts, windows, zoom, notifications and launch info), spread into
 * `IpcChannel`. Main serves them from `@mindattic/electron-main`; the request and answer shapes are in
 * `src/preload/desktop.ts`. Imports nothing.
 */
export const DesktopChannel = {
  /** Main → renderer (DeepLink): an `<app>://` link opened or focused the app. */
  deepLink: 'mindattic:desktop:deepLink',
  /** invoke() → DeepLink | null: the link the app was launched with, handed out once. */
  deepLinkTake: 'mindattic:desktop:deepLinkTake',
  /** invoke(MenuModelUpdate): replace the app menu, tray menu or tooltip, or named context menus. */
  menuSetModel: 'mindattic:desktop:menuSetModel',
  /** invoke(ContextMenuRequest): pop a context menu up over the calling window; resolves when it closes. */
  menuPopup: 'mindattic:desktop:menuPopup',
  /** Main → renderer (MenuCommand): a menu item was clicked. */
  menuCommand: 'mindattic:desktop:menuCommand',
  /** invoke() → ShortcutStatus: the declared shortcuts and the ones that failed to register. */
  shortcutStatus: 'mindattic:desktop:shortcutStatus',
  /** Main → renderer (ShortcutEvent): a global shortcut fired, or a local one while this window was focused. */
  shortcutFired: 'mindattic:desktop:shortcutFired',
  /** Main → renderer (ShortcutFailure[]): shortcuts that failed to register, sent whenever registration runs. */
  shortcutFailed: 'mindattic:desktop:shortcutFailed',
  /** invoke(OpenWindowRequest) → key: open or focus the app's window with that key on a route. */
  windowOpen: 'mindattic:desktop:windowOpen',
  /** invoke() → key: the key of the calling window (`main` for the main window). */
  windowKey: 'mindattic:desktop:windowKey',
  /** invoke() → number: the calling window's zoom factor. */
  zoomGet: 'mindattic:desktop:zoomGet',
  /** invoke(factor) → number: set the calling window's zoom factor; answers the factor applied. */
  zoomSet: 'mindattic:desktop:zoomSet',
  /** Main → renderer (factor: number): the window's zoom factor changed. */
  zoomChanged: 'mindattic:desktop:zoomChanged',
  /** invoke(NotificationRequest) → boolean: show a native notification; answers false where the OS has none. */
  notify: 'mindattic:desktop:notify',
  /** invoke() → LaunchInfo: the app's launch arguments and whether it runs as a tour. */
  launchInfo: 'mindattic:desktop:launchInfo',
  /** Main → renderer (LaunchInfo): a second launch handed its command line over. */
  launch: 'mindattic:desktop:launch',
} as const;

/** The desktop channels a renderer may invoke or send on. */
export const DESKTOP_RENDERER_TO_MAIN_CHANNELS = [
  DesktopChannel.deepLinkTake,
  DesktopChannel.menuSetModel,
  DesktopChannel.menuPopup,
  DesktopChannel.shortcutStatus,
  DesktopChannel.windowOpen,
  DesktopChannel.windowKey,
  DesktopChannel.zoomGet,
  DesktopChannel.zoomSet,
  DesktopChannel.notify,
  DesktopChannel.launchInfo,
] as const;

/** The desktop channels Main sends to a renderer. */
export const DESKTOP_MAIN_TO_RENDERER_CHANNELS = [
  DesktopChannel.deepLink,
  DesktopChannel.menuCommand,
  DesktopChannel.shortcutFired,
  DesktopChannel.shortcutFailed,
  DesktopChannel.zoomChanged,
  DesktopChannel.launch,
] as const;
