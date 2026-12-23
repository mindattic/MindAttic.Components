/**
 * The embedded browser channels, spread into `IpcChannel`. Main serves them from `@mindattic/electron-main`
 * (`createApp({ browsers })`); the request and answer shapes are in `src/preload/browser.ts`. Imports nothing.
 */
export const BrowserChannel = {
  /** invoke(BrowserAttachRequest) → BrowserState: open the window's view of that browser, or take up the one it has. */
  browserAttach: 'mindattic:browser:attach',
  /** invoke(BrowserRef, BrowserLayout): place the view over the page, or hide it. */
  browserLayout: 'mindattic:browser:layout',
  /** invoke(BrowserRef, BrowserCommand): navigate, back, forward, reload, stop, focus or close. */
  browserCommand: 'mindattic:browser:command',
  /** Main → renderer (BrowserState): a view of this window changed. */
  browserState: 'mindattic:browser:state',
} as const;

/** The browser channels a renderer may invoke. */
export const BROWSER_RENDERER_TO_MAIN_CHANNELS = [
  BrowserChannel.browserAttach,
  BrowserChannel.browserLayout,
  BrowserChannel.browserCommand,
] as const;

/** The browser channels Main sends to a renderer. */
export const BROWSER_MAIN_TO_RENDERER_CHANNELS = [BrowserChannel.browserState] as const;
