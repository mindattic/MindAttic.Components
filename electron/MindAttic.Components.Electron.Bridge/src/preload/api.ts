import type { IpcRenderer, IpcRendererEvent } from 'electron';
import { IpcChannel } from '../main/ipcChannels.js';
import { createDesktopApi, type MindatticDesktopApi } from './desktop.js';

export type * from './desktop.js';

/** The renderer's side of the socket relay: frames only, never a token. */
export interface MindatticBridgeApi {
  /** Opens a relay connection for this window and resolves its id once the host socket is open. */
  open(): Promise<number>;
  send(id: number, text: string): void;
  close(id: number, code?: number, reason?: string): void;
  onMessage(listener: (id: number, text: string) => void): () => void;
  onClose(listener: (id: number, code: number, reason: string) => void): () => void;
}

export interface MindatticWindowApi {
  minimize(): Promise<void>;
  /** Resolves whether the window is maximized afterwards. */
  toggleMaximize(): Promise<boolean>;
  close(): Promise<void>;
  isMaximized(): Promise<boolean>;
  onMaximizedChange(listener: (maximized: boolean) => void): () => void;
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
  readonly bridge: MindatticBridgeApi;
  readonly window: MindatticWindowApi;
  readonly dialog: MindatticDialogApi;
  readonly app: MindatticAppApi;
  readonly desktop: MindatticDesktopApi;
}

/**
 * Builds the API over `ipcRenderer`. Only the channels in IpcChannel are used, and listeners receive plain values,
 * never the IPC event (which would hand the renderer `ipcRenderer` itself).
 */
export function createMindatticApi(ipc: IpcRenderer): MindatticApi {
  const listen = <A extends unknown[]>(channel: string, listener: (...args: A) => void): (() => void) => {
    const wrapped = (_event: IpcRendererEvent, ...args: unknown[]) => listener(...(args as A));
    ipc.on(channel, wrapped);
    return () => {
      ipc.removeListener(channel, wrapped);
    };
  };
  return {
    bridge: {
      open: () => ipc.invoke(IpcChannel.bridgeOpen) as Promise<number>,
      send: (id, text) => ipc.send(IpcChannel.bridgeSend, id, text),
      close: (id, code, reason) => ipc.send(IpcChannel.bridgeClose, id, code, reason),
      onMessage: (listener) => listen<[number, string]>(IpcChannel.bridgeMessage, listener),
      onClose: (listener) => listen<[number, number, string]>(IpcChannel.bridgeClosed, listener),
    },
    window: {
      minimize: () => ipc.invoke(IpcChannel.windowMinimize) as Promise<void>,
      toggleMaximize: () => ipc.invoke(IpcChannel.windowToggleMaximize) as Promise<boolean>,
      close: () => ipc.invoke(IpcChannel.windowClose) as Promise<void>,
      isMaximized: () => ipc.invoke(IpcChannel.windowIsMaximized) as Promise<boolean>,
      onMaximizedChange: (listener) => listen<[boolean]>(IpcChannel.windowMaximizedChanged, listener),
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
    desktop: createDesktopApi(ipc, listen),
  };
}
