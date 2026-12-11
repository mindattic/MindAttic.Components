import { MessageChannelMain, type IpcMain, type IpcMainInvokeEvent, type MessagePortMain, type WebContents } from 'electron';
import { CloseCode } from '../protocol/codes.js';
import { DEFAULT_MAX_FRAME_BYTES, utf8ByteLength } from '../protocol/frames.js';
import { IpcChannel } from './ipcChannels.js';

/** Close codes a stream's last message carries besides the socket's own: 1013 when its backend isn't running. */
export const StreamCloseCode = {
  normal: CloseCode.normal,
  tooBig: CloseCode.tooBig,
  backendDown: 1013,
} as const;

/** The last message on a stream's port: the socket closed, or never opened. */
export interface StreamClosed {
  readonly type: 'closed';
  readonly code: number;
  readonly reason: string;
}

/** Whether `value` is the closed message Main sends last on a stream's port. */
export function isStreamClosed(value: unknown): value is StreamClosed {
  return typeof value === 'object' && value !== null && (value as Record<string, unknown>).type === 'closed';
}

/** A socket message: text, or binary bytes. */
export type StreamFrame = string | Uint8Array<ArrayBuffer>;

/** One named stream: a socket Main opens per request, to a backend path that is not the Bridge's. */
export interface StreamTarget {
  /** The socket URL, read per open (`ws://127.0.0.1:<port>/term`); undefined while the backend is down. */
  readonly url: () => string | undefined;
  /** The backend's token, read per open; undefined while the backend is down. Leave it out for a socket that takes none. */
  readonly token?: () => string | undefined;
  /**
   * The first frame Main sends once the socket opens, built here from the token and the page's `params` so the token
   * stays in Main. Throw to refuse the request (the page's `openStream` rejects). Default: none.
   */
  readonly firstFrame?: (token: string | undefined, params: unknown) => StreamFrame | undefined;
}

export interface StreamRelayOptions {
  /** Electron's `ipcMain`. */
  readonly ipcMain: IpcMain;
  /** The window's `webContents`; only its main frame may open a stream. */
  readonly webContents: WebContents;
  /** The streams the page may open, by name (`window.mindattic.openStream(name, params)`). */
  readonly streams: Readonly<Record<string, StreamTarget>>;
  /** A further check on the sender, e.g. Main's origin check. The sender must be the window's main frame either way. */
  readonly allowSender?: (event: IpcMainInvokeEvent) => boolean;
  /** Page messages over this size close the stream with 1009. Default 4 MiB. */
  readonly maxFrameBytes?: number;
}

export interface StreamRelay {
  readonly webContents: WebContents;
  /** Closes the window's streams and stops serving it. Called on its own when the webContents is destroyed. */
  dispose(): void;
}

/**
 * Serves one window's secondary streams: each `openStream(name, params)` from the page's main frame gets its own socket
 * to the stream's backend path and a MessagePort that carries the socket's messages both ways, text as strings and
 * binary as Uint8Array, unchanged. Main sends the stream's first frame (with the token) itself, so the token never
 * reaches the renderer. The port's last message is a StreamClosed. Navigating or closing the window closes its streams.
 * One relay per window; attaching a second for the same webContents replaces the first.
 */
export function attachStreamRelay(options: StreamRelayOptions): StreamRelay {
  const router = routerFor(options.ipcMain);
  const relay = new Relay(options, () => { router.remove(relay); });
  router.add(relay);
  return relay;
}

class Relay implements StreamRelay {
  readonly webContents: WebContents;
  readonly #options: StreamRelayOptions;
  readonly #onDispose: () => void;
  readonly #unwatch: () => void;
  readonly #open = new Set<(code: number, reason: string) => void>();
  #disposed = false;

  constructor(options: StreamRelayOptions, onDispose: () => void) {
    this.webContents = options.webContents;
    this.#options = options;
    this.#onDispose = onDispose;
    const onDestroyed = () => { this.dispose(); };
    const onNavigate = () => { this.#closeAll('renderer navigated'); };
    this.webContents.once('destroyed', onDestroyed);
    this.webContents.on('did-navigate', onNavigate);
    this.webContents.on('render-process-gone', onNavigate);
    this.#unwatch = () => {
      this.webContents.removeListener('destroyed', onDestroyed);
      this.webContents.removeListener('did-navigate', onNavigate);
      this.webContents.removeListener('render-process-gone', onNavigate);
    };
  }

  allows(event: IpcMainInvokeEvent): boolean {
    return this.#options.allowSender?.(event) ?? true;
  }

  open(event: IpcMainInvokeEvent, name: unknown, requestId: unknown, params: unknown): true {
    if (typeof name !== 'string' || !Object.hasOwn(this.#options.streams, name)) throw new Error('This window has no stream by that name.');
    if (typeof requestId !== 'number' || !Number.isSafeInteger(requestId)) throw new Error('A stream request needs a numeric requestId.');
    const target = this.#options.streams[name];
    if (!target) throw new Error('This window has no stream by that name.');
    const url = target.url();
    const token = target.token?.();
    const down = url === undefined || (target.token !== undefined && token === undefined);
    const firstFrame = down ? undefined : target.firstFrame?.(token, params);
    const { port1, port2 } = new MessageChannelMain();
    if (down) {
      port1.start();
      port1.postMessage(closed(StreamCloseCode.backendDown, "The backend isn't running."));
      port1.close();
    } else {
      this.#relay(port1, url, firstFrame);
    }
    event.sender.postMessage(IpcChannel.streamPort, { requestId }, [port2]);
    return true;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#unwatch();
    this.#closeAll('window closed');
    this.#onDispose();
  }

  #closeAll(reason: string): void {
    for (const close of [...this.#open]) close(StreamCloseCode.normal, reason);
  }

  #relay(port: MessagePortMain, url: string, firstFrame: StreamFrame | undefined): void {
    const maxFrameBytes = this.#options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES;
    const socket = new WebSocket(url);
    socket.binaryType = 'arraybuffer';
    const held: StreamFrame[] = [];
    let done = false;

    const finish = (code: number, reason: string) => {
      if (done) return;
      done = true;
      this.#open.delete(shutDown);
      port.postMessage(closed(code, reason));
      port.close();
    };
    const closeSocket = (code: number, reason: string) => {
      if (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING) socket.close(code, reason);
    };
    const shutDown = (code: number, reason: string) => {
      closeSocket(code, reason);
      finish(code, reason);
    };
    this.#open.add(shutDown);

    socket.addEventListener('open', () => {
      if (firstFrame !== undefined) socket.send(firstFrame);
      for (const data of held.splice(0)) socket.send(data);
    });
    socket.addEventListener('message', ({ data }: MessageEvent) => {
      if (done) return;
      if (typeof data === 'string') port.postMessage(data);
      else if (data instanceof ArrayBuffer) port.postMessage(new Uint8Array(data));
    });
    socket.addEventListener('close', ({ code, reason }: CloseEvent) => { finish(code, reason); });
    socket.addEventListener('error', () => { closeSocket(CloseCode.normal, 'socket error'); });

    port.on('message', ({ data }: { data: unknown }) => {
      const input = pageData(data);
      if (input === undefined || done) return;
      const size = typeof input === 'string' ? utf8ByteLength(input) : input.byteLength;
      if (size > maxFrameBytes) {
        shutDown(StreamCloseCode.tooBig, 'frame too big');
        return;
      }
      if (socket.readyState === WebSocket.OPEN) socket.send(input);
      else if (socket.readyState === WebSocket.CONNECTING) held.push(input);
    });
    port.on('close', () => {
      done = true;
      this.#open.delete(shutDown);
      closeSocket(CloseCode.normal, 'renderer closed');
    });
    port.start();
  }
}

function closed(code: number, reason: string): StreamClosed {
  return { type: 'closed', code, reason };
}

/** A page message as a socket frame: a string, or the bytes of a Uint8Array or ArrayBuffer; anything else is dropped. */
function pageData(data: unknown): StreamFrame | undefined {
  if (typeof data === 'string') return data;
  if (data instanceof Uint8Array) return data as Uint8Array<ArrayBuffer>;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  return undefined;
}

/** Registers the stream channel once per ipcMain and routes each request to its window's relay. */
class Router {
  readonly #relays = new Map<number, Relay>();

  constructor(ipcMain: IpcMain) {
    ipcMain.handle(IpcChannel.streamOpen, (event, name: unknown, requestId: unknown, params: unknown) => {
      const relay = this.#relayFor(event);
      if (!relay) throw new Error('This frame may not open a stream.');
      return relay.open(event, name, requestId, params);
    });
  }

  add(relay: Relay): void {
    this.#relays.get(relay.webContents.id)?.dispose();
    this.#relays.set(relay.webContents.id, relay);
  }

  remove(relay: Relay): void {
    if (this.#relays.get(relay.webContents.id) === relay) this.#relays.delete(relay.webContents.id);
  }

  /** The sender's relay, only when the request comes from that window's main frame and passes the relay's check. */
  #relayFor(event: IpcMainInvokeEvent): Relay | undefined {
    const relay = this.#relays.get(event.sender.id);
    if (relay?.webContents !== event.sender) return undefined;
    const frame = event.senderFrame;
    const main = event.sender.mainFrame;
    if (frame?.processId !== main.processId || frame.routingId !== main.routingId) return undefined;
    return relay.allows(event) ? relay : undefined;
  }
}

const routers = new WeakMap<IpcMain, Router>();

function routerFor(ipcMain: IpcMain): Router {
  let router = routers.get(ipcMain);
  if (!router) {
    router = new Router(ipcMain);
    routers.set(ipcMain, router);
  }
  return router;
}
