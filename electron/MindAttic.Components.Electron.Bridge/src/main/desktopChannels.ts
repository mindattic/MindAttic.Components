/**
 * The desktop-integration channels (deep links), spread into `IpcChannel`. Main serves them from
 * `@mindattic/electron-main`; the request and answer shapes are in `src/preload/desktop.ts`. Imports nothing.
 */
export const DesktopChannel = {
  /** Main → renderer (DeepLink): an `<app>://` link opened or focused the app. */
  deepLink: 'mindattic:desktop:deepLink',
  /** invoke() → DeepLink | null: the link the app was launched with, handed out once. */
  deepLinkTake: 'mindattic:desktop:deepLinkTake',
} as const;

/** The desktop channels a renderer may invoke or send on. */
export const DESKTOP_RENDERER_TO_MAIN_CHANNELS = [DesktopChannel.deepLinkTake] as const;

/** The desktop channels Main sends to a renderer. */
export const DESKTOP_MAIN_TO_RENDERER_CHANNELS = [DesktopChannel.deepLink] as const;
