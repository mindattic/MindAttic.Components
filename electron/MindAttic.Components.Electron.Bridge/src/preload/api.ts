import type { IpcRenderer, IpcRendererEvent, WebUtils } from 'electron';
import { DEFAULT_BACKEND, IpcChannel, MEDIA_ORIGIN_SWITCH, NATIVE_FRAME_SWITCH } from '../main/ipcChannels.js';
import { createBrowserApi, type MindatticBrowserApi } from './browser.js';
import { createCloseRequests, type CloseRequestHandler } from './closeRequests.js';
import { createDesktopApi, type MindatticDesktopApi } from './desktop.js';
import { createOpenStream, type MindatticStream } from './streams.js';

export type * from './browser.js';
export type { CloseReason, CloseRequest, CloseRequestHandler } from './closeRequests.js';
export type * from './desktop.js';
export type * from './streams.js';

/** The renderer's side of one backend's socket relay: frames only, never a token. */
export interface MindatticBridgeApi {
  /** The backend this relay reaches. */
  readonly backend: string;
  /** Opens a relay connection to the backend for this window and resolves its id once the host socket is open. */
  open(): Promise<number>;
  send(id: number, text: string): void;
  close(id: number, code?: number, reason?: string): void;
  onMessage(listener: (id: number, text: string) => void): () => void;
  onClose(listener: (id: number, code: number, reason: string) => void): () => void;
}

export interface ShowWindowOptions {
  /** Move the window to the centre of its screen first. */
  readonly center?: boolean;
}

export interface MindatticWindowApi {
  /** True when the OS draws the window's frame and title bar, so the renderer draws no title bar of its own. */
  readonly nativeFrame?: boolean;
  minimize(): Promise<void>;
  /** Resolves whether the window is maximized afterwards. */
  toggleMaximize(): Promise<boolean>;
  close(): Promise<void>;
  /**
   * Shows, restores and focuses this window: how a tray app (`createApp({ window: { show: false } })`) opens its hidden
   * window. The page's `visibilitychange` event tells it was shown or hidden. Electron only.
   */
  show?(options?: ShowWindowOptions): Promise<void>;
  /** Hides this window without closing it; its page keeps running. Electron only. */
  hide?(): Promise<void>;
  isMaximized(): Promise<boolean>;
  onMaximizedChange(listener: (maximized: boolean) => void): () => void;
  /**
   * Asks `handler` before the main window closes or the app quits, and waits for its answer; returns how to stop. A
   * window hidden by its close (`hideOnClose`) is asked only on quit. Main window only. Electron only.
   */
  onCloseRequest?(handler: CloseRequestHandler): () => void;
}

export interface FileFilter {
  readonly name: string;
  readonly extensions: readonly string[];
}

export interface OpenFileOptions {
  readonly title?: string;
  readonly defaultPath?: string;
  readonly filters?: readonly FileFilter[];
  readonly multiple?: boolean;
  readonly directory?: boolean;
}

export interface SaveFileOptions {
  readonly title?: string;
  readonly defaultPath?: string;
  readonly filters?: readonly FileFilter[];
}

export interface MessageBoxOptions {
  readonly type?: 'none' | 'info' | 'error' | 'question' | 'warning';
  readonly title?: string;
  readonly message: string;
  readonly detail?: string;
  readonly buttons?: readonly string[];
  readonly defaultId?: number;
  readonly cancelId?: number;
}

export interface MindatticDialogApi {
  /** The chosen paths; empty when cancelled. */
  openFile(options?: OpenFileOptions): Promise<string[]>;
  /** The chosen path; null when cancelled. */
  saveFile(options?: SaveFileOptions): Promise<string | null>;
  /** The index of the button pressed. */
  message(options: MessageBoxOptions): Promise<number>;
}

export interface AppInfo {
  readonly name: string;
  readonly version: string;
  readonly platform: string;
}

export interface MindatticAppApi {
  info(): Promise<AppInfo>;
  quit(): Promise<void>;
}

/** `window.mindattic`, exposed by `@mindattic/electron-bridge/preload`. */
export interface MindatticApi {
  /** The relay to the `"default"` backend: the app's `backend` or `bridgeEndpoint`. */
  readonly bridge: MindatticBridgeApi;
  /** The relay to a backend named in Main's `createApp({ backends })`. */
  bridgeFor(backend: string): MindatticBridgeApi;
  /**
   * Opens a stream named in Main's `createApp({ streams })`: Main opens its socket and sends the first frame, built
   * from `params` and the backend's token. Rejects when this frame may not, the name is unknown or Main refuses `params`.
   */
  openStream(name: string, params?: unknown): Promise<MindatticStream>;
  readonly window: MindatticWindowApi;
  readonly dialog: MindatticDialogApi;
  readonly app: MindatticAppApi;
  readonly desktop: MindatticDesktopApi;
  /** The web pages of Main's `createApp({ browsers })`, shown inside this window. Electron only. */
  readonly browser?: MindatticBrowserApi;
  /** The origin approved local files are served on, when the app has `createApp({ approvedMedia })`. Use `mediaUrl(file)`. */
  readonly mediaOrigin?: string;
}

/**
 * Builds the API over `ipcRenderer`. Only the channels in IpcChannel are used, and listeners receive plain values,
 * never the IPC event (which would hand the renderer `ipcRenderer` itself).
 */
export function createMindatticApi(
  ipc: IpcRenderer,
  webUtils: Pick<WebUtils, 'getPathForFile'>,
  argv: readonly string[] = [],
): MindatticApi {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- lets each caller type its listener's arguments
  const listen = <A extends unknown[]>(channel: string, listener: (...args: A) => void): (() => void) => {
    const wrapped = (_event: IpcRendererEvent, ...args: unknown[]) => { listener(...(args as A)); };
    ipc.on(channel, wrapped);
    return () => {
      ipc.removeListener(channel, wrapped);
    };
  };
  const bridgeFor = (backend: string): MindatticBridgeApi => ({
    backend,
    open: () => ipc.invoke(IpcChannel.bridgeOpen, backend) as Promise<number>,
    send: (id, text) => { ipc.send(IpcChannel.bridgeSend, backend, id, text); },
    close: (id, code, reason) => { ipc.send(IpcChannel.bridgeClose, backend, id, code, reason); },
    onMessage: (listener) =>
      listen<[string, number, string]>(IpcChannel.bridgeMessage, (from, id, text) => {
        if (from === backend) listener(id, text);
      }),
    onClose: (listener) =>
      listen<[string, number, number, string]>(IpcChannel.bridgeClosed, (from, id, code, reason) => {
        if (from === backend) listener(id, code, reason);
      }),
  });
  const mediaOrigin = argv.find((arg) => arg.startsWith(MEDIA_ORIGIN_SWITCH))?.slice(MEDIA_ORIGIN_SWITCH.length);
  return {
    bridge: bridgeFor(DEFAULT_BACKEND),
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-conversion -- the page can pass anything at run time
    bridgeFor: (backend) => bridgeFor(String(backend)),
    openStream: createOpenStream(ipc),
    window: {
      nativeFrame: argv.includes(NATIVE_FRAME_SWITCH),
      minimize: () => ipc.invoke(IpcChannel.windowMinimize) as Promise<void>,
      toggleMaximize: () => ipc.invoke(IpcChannel.windowToggleMaximize) as Promise<boolean>,
      close: () => ipc.invoke(IpcChannel.windowClose) as Promise<void>,
      show: (options = {}) => ipc.invoke(IpcChannel.windowShow, options) as Promise<void>,
      hide: () => ipc.invoke(IpcChannel.windowHide) as Promise<void>,
      isMaximized: () => ipc.invoke(IpcChannel.windowIsMaximized) as Promise<boolean>,
      onMaximizedChange: (listener) => listen<[boolean]>(IpcChannel.windowMaximizedChanged, listener),
      onCloseRequest: createCloseRequests(ipc, listen),
    },
    dialog: {
      openFile: (options = {}) => ipc.invoke(IpcChannel.dialogOpenFile, options) as Promise<string[]>,
      saveFile: (options = {}) => ipc.invoke(IpcChannel.dialogSaveFile, options) as Promise<string | null>,
      message: (options) => ipc.invoke(IpcChannel.dialogMessage, options) as Promise<number>,
    },
    app: {
      info: () => ipc.invoke(IpcChannel.appInfo) as Promise<AppInfo>,
      quit: () => ipc.invoke(IpcChannel.appQuit) as Promise<void>,
    },
    desktop: createDesktopApi(ipc, listen, webUtils),
    browser: createBrowserApi(ipc, listen),
    ...(mediaOrigin === undefined ? {} : { mediaOrigin }),
  };
}
