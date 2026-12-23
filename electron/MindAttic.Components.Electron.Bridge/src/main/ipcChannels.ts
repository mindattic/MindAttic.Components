/**
 * Every IPC channel the preload may use: nothing else crosses from the renderer to Main. This module imports nothing,
 * so the sandboxed preload can bundle it.
 *
 * Bridge channels are served by `attachSocketRelay`, stream channels by `attachStreamRelay`. Window, dialog and app
 * channels are served by Main (`@mindattic/electron-main`) with `ipcMain.handle`, with the request and answer shapes
 * in `src/preload/api.ts`.
 * Desktop channels (deep links, menus, shortcuts) come from `desktopChannels.ts`, embedded browser ones from
 * `browserChannels.ts`.
 */
import { BROWSER_MAIN_TO_RENDERER_CHANNELS, BROWSER_RENDERER_TO_MAIN_CHANNELS, BrowserChannel } from './browserChannels.js';
import { DESKTOP_MAIN_TO_RENDERER_CHANNELS, DESKTOP_RENDERER_TO_MAIN_CHANNELS, DesktopChannel } from './desktopChannels.js';

/** The backend an app with a single `backend` (or `bridgeEndpoint`) has, and the one an unnamed bridge talks to. */
export const DEFAULT_BACKEND = 'default';

/** The switch Main adds to a window's renderer arguments when the OS draws its frame; the preload reads it. */
export const NATIVE_FRAME_SWITCH = '--mindattic-native-frame';

/** The switch, followed by the `app://<name>` origin, Main adds when the app serves approved media; `mediaUrl` needs it. */
export const MEDIA_ORIGIN_SWITCH = '--mindattic-media-origin=';

/**
 * Bridge channels are namespaced by backend: every bridge frame's first argument is the backend's name, and each
 * window has one relay per backend.
 */
export const IpcChannel = {
  /** invoke(backend) → connection id: open a relay connection to that backend for the calling window (closes its previous one). */
  bridgeOpen: 'mindattic:bridge:open',
  /** send(backend, id, text): one frame from the renderer to the host. */
  bridgeSend: 'mindattic:bridge:send',
  /** send(backend, id, code, reason): the renderer closes its connection. */
  bridgeClose: 'mindattic:bridge:close',
  /** Main → renderer (backend, id, text): one frame from the host. */
  bridgeMessage: 'mindattic:bridge:message',
  /** Main → renderer (backend, id, code, reason): the connection closed. */
  bridgeClosed: 'mindattic:bridge:closed',

  /** invoke(name, requestId, params) → true: open the named stream; its MessagePort follows on `streamPort`. */
  streamOpen: 'mindattic:stream:open',
  /** Main → renderer ({ requestId }, [port]): the port of a stream the renderer opened. */
  streamPort: 'mindattic:stream:port',

  /** invoke(): minimize the calling window. */
  windowMinimize: 'mindattic:window:minimize',
  /** invoke() → boolean: maximize or restore the calling window; answers whether it is now maximized. */
  windowToggleMaximize: 'mindattic:window:toggleMaximize',
  /** invoke(): close the calling window. */
  windowClose: 'mindattic:window:close',
  /** invoke(ShowWindowOptions): show, restore and focus the calling window. */
  windowShow: 'mindattic:window:show',
  /** invoke(): hide the calling window; its page keeps running. */
  windowHide: 'mindattic:window:hide',
  /** invoke() → boolean: whether the calling window is maximized. */
  windowIsMaximized: 'mindattic:window:isMaximized',
  /** Main → renderer (maximized: boolean): sent when the window is maximized or restored. */
  windowMaximizedChanged: 'mindattic:window:maximizedChanged',
  /** invoke(active: boolean): whether the main window's page has a handler for its close. */
  windowCloseGuard: 'mindattic:window:closeGuard',
  /** invoke(id, 'close' | 'stay' | 'hold' | 'failed'): the page's answer to a close request. */
  windowCloseAnswer: 'mindattic:window:closeAnswer',
  /** Main → renderer (id, reason: CloseReason): the window is about to close; the same id again asks whether it still holds. */
  windowCloseRequested: 'mindattic:window:closeRequested',

  /** invoke(OpenFileOptions) → string[]: the chosen paths, empty when cancelled. */
  dialogOpenFile: 'mindattic:dialog:openFile',
  /** invoke(SaveFileOptions) → string | null: the chosen path, null when cancelled. */
  dialogSaveFile: 'mindattic:dialog:saveFile',
  /** invoke(MessageBoxOptions) → number: the index of the button pressed. */
  dialogMessage: 'mindattic:dialog:message',

  /** invoke() → AppInfo. */
  appInfo: 'mindattic:app:info',
  /** invoke(): quit the app. */
  appQuit: 'mindattic:app:quit',

  ...DesktopChannel,
  ...BrowserChannel,
} as const;

export type IpcChannelName = (typeof IpcChannel)[keyof typeof IpcChannel];

/** The channels a renderer may invoke or send on. */
export const RENDERER_TO_MAIN_CHANNELS: readonly IpcChannelName[] = [
  IpcChannel.bridgeOpen,
  IpcChannel.bridgeSend,
  IpcChannel.bridgeClose,
  IpcChannel.streamOpen,
  IpcChannel.windowMinimize,
  IpcChannel.windowToggleMaximize,
  IpcChannel.windowClose,
  IpcChannel.windowShow,
  IpcChannel.windowHide,
  IpcChannel.windowIsMaximized,
  IpcChannel.windowCloseGuard,
  IpcChannel.windowCloseAnswer,
  IpcChannel.dialogOpenFile,
  IpcChannel.dialogSaveFile,
  IpcChannel.dialogMessage,
  IpcChannel.appInfo,
  IpcChannel.appQuit,
  ...DESKTOP_RENDERER_TO_MAIN_CHANNELS,
  ...BROWSER_RENDERER_TO_MAIN_CHANNELS,
];

/** The channels Main sends to a renderer. */
export const MAIN_TO_RENDERER_CHANNELS: readonly IpcChannelName[] = [
  IpcChannel.bridgeMessage,
  IpcChannel.bridgeClosed,
  IpcChannel.streamPort,
  IpcChannel.windowMaximizedChanged,
  IpcChannel.windowCloseRequested,
  ...DESKTOP_MAIN_TO_RENDERER_CHANNELS,
  ...BROWSER_MAIN_TO_RENDERER_CHANNELS,
];
