import type { IpcRenderer } from 'electron';
import { DesktopChannel } from '../main/desktopChannels.js';

/** A validated `<app>://` link: `myapp://projects/42?tab=log` is `{ path: '/projects/42', query: { tab: 'log' } }`. */
export interface DeepLink {
  /** The link as received. */
  readonly url: string;
  /** The normalised route: leading `/`, decoded segments, no `.` or `..`, no empty or trailing segments. */
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
}

export interface MindatticDesktopApi {
  /** The link the app was launched with, or null; each link is handed out once. */
  takeDeepLink(): Promise<DeepLink | null>;
  /** Called for every link that arrives while the app runs (a second launch, or macOS open-url). */
  onDeepLink(listener: (link: DeepLink) => void): () => void;
}

type Listen = <A extends unknown[]>(channel: string, listener: (...args: A) => void) => () => void;

export function createDesktopApi(ipc: IpcRenderer, listen: Listen): MindatticDesktopApi {
  return {
    takeDeepLink: () => ipc.invoke(DesktopChannel.deepLinkTake) as Promise<DeepLink | null>,
    onDeepLink: (listener) => listen<[DeepLink]>(DesktopChannel.deepLink, listener),
  };
}
