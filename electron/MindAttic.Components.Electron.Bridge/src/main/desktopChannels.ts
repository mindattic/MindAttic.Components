/**
 * The desktop-integration channels (deep links, menus), spread into `IpcChannel`. Main serves them from
 * `@mindattic/electron-main`; the request and answer shapes are in `src/preload/desktop.ts`. Imports nothing.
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
} as const;

/** The desktop channels a renderer may invoke or send on. */
export const DESKTOP_RENDERER_TO_MAIN_CHANNELS = [
  DesktopChannel.deepLinkTake,
  DesktopChannel.menuSetModel,
  DesktopChannel.menuPopup,
] as const;

/** The desktop channels Main sends to a renderer. */
export const DESKTOP_MAIN_TO_RENDERER_CHANNELS = [DesktopChannel.deepLink, DesktopChannel.menuCommand] as const;
