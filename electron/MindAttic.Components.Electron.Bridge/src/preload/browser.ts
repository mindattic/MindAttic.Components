import type { IpcRenderer } from 'electron';
import { BrowserChannel } from '../main/browserChannels.js';

/** One embedded browser of the calling window. */
export interface BrowserRef {
  /** A name in Main's `createApp({ browsers })`. */
  readonly name: string;
  /** Which of several views under that name, e.g. an account. Letters, digits and `. _ @ -`. Default: the only one. */
  readonly instance?: string;
}

export interface BrowserAttachRequest extends BrowserRef {
  /** The page a new view opens; one that is already open keeps its page. Default: the browser's `url` in Main. */
  readonly url?: string;
}

/** Where the view goes, in the page's CSS pixels. A view that is not visible keeps running. */
export interface BrowserLayout {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly visible: boolean;
}

export type BrowserCommand =
  /** Loads an http(s) address (or `about:blank`); anything else is refused. */
  | { readonly type: 'navigate'; readonly url: string }
  | { readonly type: 'back' | 'forward' | 'reload' | 'stop' }
  /** Moves the keyboard focus into the page. */
  | { readonly type: 'focus' }
  /** Ends the view and its page; the partition's cookies and logins stay. */
  | { readonly type: 'close' }
  /** While locked, the page's right-click menu and keys don't go back, forward or reload. */
  | { readonly type: 'lock'; readonly locked: boolean }
  /** Opens the find bar, or asks the open one to take the keyboard again. */
  | { readonly type: 'openFind' }
  /**
   * Looks for `text` (at most 1000 characters) in the page and opens the find bar: the same text again goes to the next
   * match, or the one before with `forward: false`. `""` stops the search and leaves the bar open.
   */
  | { readonly type: 'find'; readonly text: string; readonly forward?: boolean }
  /** Closes the find bar and clears what it marked. */
  | { readonly type: 'stopFind' };

/** The open find bar of a view. */
export interface BrowserFind {
  /** Goes up each time Find is asked for, so the bar takes the keyboard again. */
  readonly request: number;
  /** The text last looked for. */
  readonly text: string;
  /** The marked match, from 1; 0 when there is none. */
  readonly active: number;
  /** Absent while nothing has been looked for in this page, and until Chromium has answered. */
  readonly matches?: number;
}

export interface BrowserLoadError {
  /** Chromium's net error code, e.g. -105. */
  readonly code: number;
  readonly description: string;
  readonly url: string;
}

export interface BrowserState {
  readonly name: string;
  readonly instance: string;
  readonly url: string;
  readonly title: string;
  readonly loading: boolean;
  readonly canGoBack: boolean;
  readonly canGoForward: boolean;
  /** Why the page last asked for did not load. */
  readonly error?: BrowserLoadError;
  /** Set while the find bar is open: Ctrl+F or Find in the page's menu, or an `openFind` or `find` command. */
  readonly find?: BrowserFind;
  /** The page's process died; `reload` starts it again. */
  readonly crashed: boolean;
  /** The view is gone (closed here or by its own page); attaching opens a new one. */
  readonly closed: boolean;
  /** The view's CDP target id, to pick it out on the app's DevTools port (`createApp({ remoteDebuggingPort })`). */
  readonly targetId: string;
}

/** `window.mindattic.browser`: places and drives the web pages Main shows inside this window. Electron only. */
export interface MindatticBrowserApi {
  /** Opens this window's view of a browser, hidden until its first `layout`, or takes up the one already open. */
  attach(request: BrowserAttachRequest): Promise<BrowserState>;
  layout(ref: BrowserRef, layout: BrowserLayout): Promise<void>;
  /** Runs a command; rejects when the view is not open or the address is refused. */
  command(ref: BrowserRef, command: BrowserCommand): Promise<void>;
  /** Called with the new state whenever one of this window's views changes. */
  onState(listener: (state: BrowserState) => void): () => void;
}

// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- lets each caller type its listener's arguments
type Listen = <A extends unknown[]>(channel: string, listener: (...args: A) => void) => () => void;

export function createBrowserApi(ipc: Pick<IpcRenderer, 'invoke'>, listen: Listen): MindatticBrowserApi {
  return {
    attach: (request) => ipc.invoke(BrowserChannel.browserAttach, request) as Promise<BrowserState>,
    layout: (ref, layout) => ipc.invoke(BrowserChannel.browserLayout, ref, layout) as Promise<void>,
    command: (ref, command) => ipc.invoke(BrowserChannel.browserCommand, ref, command) as Promise<void>,
    onState: (listener) => listen<[BrowserState]>(BrowserChannel.browserState, listener),
  };
}
