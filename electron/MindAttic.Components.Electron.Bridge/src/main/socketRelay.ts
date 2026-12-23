import type { IpcMain, IpcMainEvent, IpcMainInvokeEvent, WebContents } from 'electron';
import type { Transport, TransportFactory } from '../client/transport.js';
import { MAIN_REQUESTS_CAPABILITY } from '../protocol/capabilities.js';
import { CloseCode } from '../protocol/codes.js';
import { DEFAULT_MAX_FRAME_BYTES, utf8ByteLength } from '../protocol/frames.js';
import { BRIDGE_PATH } from '../protocol/messages.js';
import { webSocketTransport } from '../transports/webSocketTransport.js';
import { DEFAULT_BACKEND, IpcChannel } from './ipcChannels.js';

/** Where a loopback host listens; a DiscoveryFile fits as is. */
export interface LoopbackTarget {
  readonly port: number;
  readonly path?: string;
}

/**
 * The socket endpoint: `ws://127.0.0.1:<port><path>`. Pass a function when the backend can restart on another port
 * (read the discovery file again); it is called per connection.
 */
export function loopbackEndpoint(target: LoopbackTarget | (() => LoopbackTarget)): TransportFactory {
  return webSocketTransport(() => {
    const { port, path } = typeof target === 'function' ? target() : target;
    return `ws://127.0.0.1:${String(port)}${path ?? BRIDGE_PATH}`;
  });
}

export interface SocketRelayOptions {
  /** Electron's `ipcMain`. */
  readonly ipcMain: IpcMain;
  /** The window's `webContents`; only its main frame may use the relay. */
  readonly webContents: WebContents;
  /**
   * The backend this relay reaches: the renderer's `window.mindattic.bridgeFor(name)` and `ipcTransport(name)`.
   * Default: `"default"`, which `window.mindattic.bridge` and `ipcTransport()` use.
   */
  readonly backend?: string;
  /** Opens one host connection per renderer connect: `loopbackEndpoint(...)` or an in-process `nodeHost.endpoint()`. */
  readonly endpoint: TransportFactory;
  /**
   * Added to the renderer's `session.hello` (PROTOCOL.md section 2.4); a function is read per hello, so a restarted
   * backend's new token is used. Leave it out for a host that takes none; a token the renderer sent is then removed.
   */
  readonly token?: string | (() => string | undefined);
  /** Renderer frames over this size close the connection with 1009. Default 4 MiB. */
  readonly maxFrameBytes?: number;
}

export interface SocketRelay {
  readonly webContents: WebContents;
  readonly backend: string;
  /** Closes the window's connection and stops relaying. Called on its own when the webContents is destroyed. */
  dispose(): void;
}

interface Connection {
  readonly id: number;
  readonly transport: Transport;
  readonly stop: () => void;
}

/**
 * Relays one window's Bridge frames between its renderer (over the allow-listed IPC channels) and one backend's host.
 * The renderer never sees the token: the relay adds it to `session.hello` on the way out. One relay per window and
 * backend; attaching a second relay for the same webContents and backend replaces the first.
 */
export function attachSocketRelay(options: SocketRelayOptions): SocketRelay {
  const router = routerFor(options.ipcMain);
  const relay = new Relay(options, () => { router.remove(relay); });
  router.add(relay);
  return relay;
}

class Relay implements SocketRelay {
  readonly webContents: WebContents;
  readonly backend: string;
  readonly #options: SocketRelayOptions;
  readonly #onDispose: () => void;
  readonly #unwatch: () => void;
  #current: Connection | undefined;
  #nextId = 1;
  #disposed = false;

  constructor(options: SocketRelayOptions, onDispose: () => void) {
    this.webContents = options.webContents;
    this.backend = options.backend ?? DEFAULT_BACKEND;
    this.#options = options;
    this.#onDispose = onDispose;
    const onDestroyed = () => { this.dispose(); };
    const onNavigate = () => { this.#closeCurrent(CloseCode.normal, 'renderer navigated'); };
    this.webContents.once('destroyed', onDestroyed);
    this.webContents.on('did-navigate', onNavigate);
    this.webContents.on('render-process-gone', onNavigate);
    this.#unwatch = () => {
      this.webContents.removeListener('destroyed', onDestroyed);
      this.webContents.removeListener('did-navigate', onNavigate);
      this.webContents.removeListener('render-process-gone', onNavigate);
    };
  }

  async open(): Promise<number> {
    this.#closeCurrent(CloseCode.normal, 'renderer reconnected');
    const id = this.#nextId++;
    const transport = await this.#options.endpoint();
    if (this.#disposed || id !== this.#nextId - 1) {
      transport.close(CloseCode.normal, 'superseded');
      throw new Error('The relay connection was superseded.');
    }
    const stopMessages = transport.onMessage((text) => { this.#toRenderer(IpcChannel.bridgeMessage, id, text); });
    const stopClose = transport.onClose((code, reason) => { this.#closed(id, code, reason); });
    this.#current = {
      id,
      transport,
      stop: () => {
        stopMessages();
        stopClose();
      },
    };
    return id;
  }

  send(id: unknown, text: unknown): void {
    const current = this.#current;
    if (!current || current.id !== id || typeof text !== 'string') return;
    if (utf8ByteLength(text) > (this.#options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES)) {
      this.#closeCurrent(CloseCode.normal, 'frame too big');
      this.#toRenderer(IpcChannel.bridgeClosed, current.id, CloseCode.tooBig, 'frame too big');
      return;
    }
    current.transport.send(this.#withToken(text));
  }

  close(id: unknown, code: unknown, reason: unknown): void {
    const current = this.#current;
    if (!current || current.id !== id) return;
    current.transport.close(clientCloseCode(code), typeof reason === 'string' ? reason.slice(0, 120) : 'renderer closed');
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#unwatch();
    this.#closeCurrent(CloseCode.normal, 'window closed');
    this.#onDispose();
  }

  #closed(id: number, code: number, reason: string): void {
    if (this.#current?.id === id) {
      this.#current.stop();
      this.#current = undefined;
    }
    this.#toRenderer(IpcChannel.bridgeClosed, id, code, reason);
  }

  /** Closes the open connection without telling the renderer, which has moved on from it. */
  #closeCurrent(code: number, reason: string): void {
    const current = this.#current;
    if (!current) return;
    this.#current = undefined;
    current.stop();
    current.transport.close(code, reason);
  }

  #toRenderer(channel: string, ...args: unknown[]): void {
    if (!this.webContents.isDestroyed()) this.webContents.send(channel, this.backend, ...args);
  }

  #withToken(text: string): string {
    if (!text.includes('session.hello')) return text;
    const token = typeof this.#options.token === 'function' ? this.#options.token() : this.#options.token;
    return withHelloToken(text, token);
  }
}

/**
 * Sets `params.token` on a `session.hello` frame (or removes it when `token` is undefined) and removes the
 * `main.requests` capability, which only Main's own connection may offer: with the token added here, a renderer that
 * kept it would be sent the host's requests to Main. Any other frame, or text that is not JSON, comes back unchanged.
 */
export function withHelloToken(text: string, token: string | undefined): string {
  let message: unknown;
  try {
    message = JSON.parse(text);
  } catch {
    return text;
  }
  if (!isObject(message) || message.method !== 'session.hello' || !isObject(message.params)) return text;
  const { token: _renderers, ...params } = message.params;
  if (Array.isArray(params.capabilities)) {
    params.capabilities = params.capabilities.filter((name) => name !== MAIN_REQUESTS_CAPABILITY);
  }
  return JSON.stringify({ ...message, params: token === undefined ? params : { ...params, token } });
}

/** A WebSocket client may close with 1000 or 3000 to 4999 only. */
function clientCloseCode(code: unknown): number {
  return typeof code === 'number' && Number.isInteger(code) && (code === CloseCode.normal || (code >= 3000 && code <= 4999)) ? code : CloseCode.normal;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Registers the bridge channels once per ipcMain and routes each message to its window's relay for the named backend. */
class Router {
  readonly #relays = new Map<number, Map<string, Relay>>();

  constructor(ipcMain: IpcMain) {
    ipcMain.handle(IpcChannel.bridgeOpen, (event, backend: unknown) => {
      const relay = this.#relayFor(event, backend);
      if (!relay) throw new Error('This frame may not open a Bridge connection to that backend.');
      return relay.open();
    });
    ipcMain.on(IpcChannel.bridgeSend, (event, backend: unknown, id: unknown, text: unknown) => this.#relayFor(event, backend)?.send(id, text));
    ipcMain.on(IpcChannel.bridgeClose, (event, backend: unknown, id: unknown, code: unknown, reason: unknown) =>
      this.#relayFor(event, backend)?.close(id, code, reason),
    );
  }

  add(relay: Relay): void {
    let relays = this.#relays.get(relay.webContents.id);
    if (!relays) {
      relays = new Map();
      this.#relays.set(relay.webContents.id, relays);
    }
    relays.get(relay.backend)?.dispose();
    relays.set(relay.backend, relay);
  }

  remove(relay: Relay): void {
    const relays = this.#relays.get(relay.webContents.id);
    if (relays?.get(relay.backend) !== relay) return;
    relays.delete(relay.backend);
    if (relays.size === 0) this.#relays.delete(relay.webContents.id);
  }

  /** The sender's relay for the backend, only when the message comes from that window's main frame. */
  #relayFor(event: IpcMainEvent | IpcMainInvokeEvent, backend: unknown): Relay | undefined {
    if (typeof backend !== 'string') return undefined;
    const relay = this.#relays.get(event.sender.id)?.get(backend);
    if (relay?.webContents !== event.sender) return undefined;
    const frame = event.senderFrame;
    const main = event.sender.mainFrame;
    if (frame?.processId !== main.processId || frame.routingId !== main.routingId) return undefined;
    return relay;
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
