import { BRIDGE_PATH, CloseCode, DEFAULT_MAX_FRAME_BYTES, webSocketTransport, type Capability, type Transport, type TransportFactory } from '@mindattic/electron-bridge';
import { createNodeHost, type MethodHandler, type NodeHost } from '@mindattic/electron-bridge/node';
import type { AddressInfo } from 'node:net';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import { CallLog } from './callLog.js';
import { DROPPED, Faults } from './faults.js';
import { memoryTransport } from './memoryTransport.js';

export interface FakeHostOptions {
  /** Host name in the hello result. Default `Fake.UiHost`. */
  readonly name?: string;
  readonly version?: string;
  /** When set, `session.hello` must carry it or the socket closes with 4401. */
  readonly token?: string;
  /** Scripted handlers by method name; throw a BridgeError to answer a typed error. */
  // Each handler declares its own params type, which only `any` admits side by side.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly methods?: Readonly<Record<string, MethodHandler<any>>>;
  /** Initial state by path; each starts at seq 1. */
  readonly state?: Readonly<Record<string, unknown>>;
  /** The flags the host offers; default every flag. */
  readonly capabilities?: readonly Capability[];
  readonly patchWindow?: number;
  readonly helloTimeoutMs?: number;
  /** The WebSocket path. Default `/bridge`. */
  readonly path?: string;
  /** Frames over this size close the socket with 1009. Default 4 MiB. */
  readonly maxFrameBytes?: number;
}

/** One frame on a FakeHost connection, in the golden fixtures' format (protocol/README.md). */
export type FakeFrame =
  | { readonly connection: number; readonly from: 'client' | 'server'; readonly message: unknown }
  | { readonly connection: number; readonly from: 'client'; readonly raw: string }
  | { readonly connection: number; readonly from: 'client' | 'server'; readonly close: { readonly code: number; readonly reason: string } };

/**
 * A scripted host on the Bridge protocol (docs/electron/PROTOCOL.md) for renderer and app tests. The protocol itself
 * (hello, token auth, calls, state snapshots and patches by seq, resume, events, shutdown) is the Bridge's Node host;
 * FakeHost serves it on `ws://127.0.0.1:<port>/bridge` and logs every frame and call on the way through.
 *
 *   const host = await new FakeHost({ token: 't', methods: { 'app.items.list': () => [] }, state: { 'app.items': [] } }).start();
 *   const client = new BridgeClient({ transport: host.loopback(), token: 't' });
 *   ...
 *   await host.stop();
 */
export class FakeHost {
  /** Every request and notification clients sent, with the host's answers. */
  readonly calls = new CallLog();
  /** Every frame on every connection, in wire order. */
  readonly frames: FakeFrame[] = [];
  /** Delays, errors, silence, dropped sockets, refused resumes and wrong versions to inject. */
  readonly faults = new Faults();
  readonly #options: FakeHostOptions;
  readonly #host: NodeHost;
  /** Each open connection's host end, and how to close it from the host's side. */
  readonly #connections = new Map<Transport, (code: number, reason: string) => void>();
  #server: WebSocketServer | undefined;
  #port = 0;
  #nextConnection = 1;

  constructor(options: FakeHostOptions = {}) {
    this.#options = options;
    const { methods, state, path: _path, maxFrameBytes: _maxFrameBytes, ...host } = options;
    this.#host = createNodeHost({ ...host, name: options.name ?? 'Fake.UiHost' });
    for (const [name, handler] of Object.entries(methods ?? {})) this.#host.mapMethod(name, handler);
    for (const [statePath, value] of Object.entries(state ?? {})) this.#host.setState(statePath, value);
  }

  /** The state epoch in hello results and snapshots. */
  get epoch(): string {
    return this.#host.epoch;
  }

  /** The loopback port; 0 until `start()` resolved. */
  get port(): number {
    return this.#port;
  }

  /** `ws://127.0.0.1:<port>/bridge`. */
  get url(): string {
    if (!this.#server) throw new Error('FakeHost is not started; await start() first.');
    return `ws://127.0.0.1:${String(this.#port)}${this.#options.path ?? BRIDGE_PATH}`;
  }

  /** The token `session.hello` must carry, if any. */
  get token(): string | undefined {
    return this.#options.token;
  }

  /** The number of open connections. */
  get connectionCount(): number {
    return this.#connections.size;
  }

  /** Listens on 127.0.0.1 on a free port. */
  async start(): Promise<this> {
    if (this.#server) return this;
    const server = new WebSocketServer({
      host: '127.0.0.1',
      port: 0,
      path: this.#options.path ?? BRIDGE_PATH,
      maxPayload: this.#options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES,
      verifyClient: ({ origin, req }, callback) => { callback(!origin || origin === `http://${req.headers.host ?? ''}`, 403); },
    });
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    server.on('connection', (socket) => void this.accept(socketTransport(socket)));
    this.#server = server;
    this.#port = (server.address() as AddressInfo).port;
    return this;
  }

  /** A TransportFactory for a BridgeClient: a WebSocket to this host's loopback URL. */
  loopback(): TransportFactory {
    return webSocketTransport(() => this.url);
  }

  /** A TransportFactory for a BridgeClient that reaches this host in memory: no socket, and no `start()` needed. */
  memory(): TransportFactory {
    return memoryTransport(this);
  }

  mapMethod<P = Record<string, unknown>, R = unknown>(name: string, handler: MethodHandler<P, R>): void {
    this.#host.mapMethod(name, handler);
  }

  /** Sets a path; subscribers get `state.patch` (or a snapshot without `state.patch`) at the next seq. */
  setState(path: string, value: unknown): void {
    this.#host.setState(path, value);
  }

  updateState<T>(path: string, change: (current: T | undefined) => T): void {
    this.#host.updateState(path, change);
  }

  // The caller names the type it expects, as on the Bridge's NodeHost.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
  getState<T = unknown>(path: string): T | undefined {
    return this.#host.getState<T>(path);
  }

  /** Sends `event.<name>` to every session with `events` effective. */
  emit(name: string, payload?: Record<string, unknown>): void {
    this.#host.emit(name, payload);
  }

  /**
   * Sends `host.shuttingDown` and closes every session: 1012 when `restart` (clients reconnect and resume against the
   * same epoch), else 1001 and the host takes no more sessions.
   */
  shutdown(reason?: string, restart = false): void {
    this.#host.shutdown(reason, restart);
  }

  /** Closes every open connection with `code`; the default cuts them with no close frame (1006), so clients reconnect. */
  drop(code: number = DROPPED, reason = ''): void {
    for (const close of [...this.#connections.values()]) close(code, reason);
  }

  /** Closes every connection with 1001 and stops listening. */
  async stop(): Promise<void> {
    for (const close of [...this.#connections.values()]) close(CloseCode.goingAway, 'shutdown');
    const server = this.#server;
    this.#server = undefined;
    if (server) await new Promise<void>((resolve) => { server.close(() => { resolve(); }); });
  }

  async [Symbol.asyncDispose](): Promise<void> {
    await this.stop();
  }

  /** Serves one client connection: `transport` is the host's end of it (a socket, or an in-memory pair). */
  async accept(transport: Transport): Promise<void> {
    const connection = this.#nextConnection++;
    let session: Transport;
    try {
      session = await this.#host.endpoint()();
    } catch {
      transport.close(CloseCode.goingAway, 'shutdown');
      return;
    }
    let closed = false;
    const closeFromHost = (code: number, reason: string) => {
      if (!closed) this.frames.push({ connection, from: 'server', close: { code, reason } });
      closed = true;
      transport.close(code, reason);
    };
    this.#connections.set(transport, closeFromHost);
    const toClient = (message: Record<string, unknown>) => {
      const text = JSON.stringify(message);
      this.#fromServer(connection, text);
      transport.send(text);
    };
    transport.onMessage((text) => {
      const message = this.#fromClient(connection, text);
      const method = isObject(message) && typeof message.method === 'string' ? message.method : undefined;
      const id = isObject(message) && typeof message.id === 'number' ? message.id : undefined;
      this.faults.route(method, id, { connection, forward: () => { session.send(text); }, answer: toClient, close: closeFromHost });
    });
    session.onMessage((text) => {
      const message = parse(text);
      if (isObject(message)) toClient(this.faults.rewrite(connection, message));
      else {
        this.#fromServer(connection, text);
        transport.send(text);
      }
    });
    session.onClose(closeFromHost);
    transport.onClose((code, reason) => {
      if (!closed) this.frames.push({ connection, from: 'client', close: { code, reason } });
      closed = true;
      this.#connections.delete(transport);
      session.close(code, reason);
    });
  }

  #fromClient(connection: number, text: string): unknown {
    const message = parse(text);
    if (message === undefined) {
      this.frames.push({ connection, from: 'client', raw: text });
      return undefined;
    }
    this.frames.push({ connection, from: 'client', message });
    if (isObject(message) && typeof message.method === 'string') {
      const id = typeof message.id === 'number' ? message.id : undefined;
      this.calls.record(connection, id, message.method, isObject(message.params) ? message.params : {});
    }
    return message;
  }

  #fromServer(connection: number, text: string): void {
    const message = parse(text);
    this.frames.push({ connection, from: 'server', message });
    if (isObject(message) && typeof message.id === 'number' && !('method' in message)) {
      this.calls.answer(connection, message.id, message);
    }
  }
}

/** The host's end of one accepted WebSocket. Text frames only: a binary frame closes with 1003. */
function socketTransport(socket: WebSocket): Transport {
  const messages = new Set<(text: string) => void>();
  const closes = new Set<(code: number, reason: string) => void>();
  const early: string[] = [];
  socket.on('message', (data: RawData, isBinary: boolean) => {
    if (isBinary) {
      socket.close(CloseCode.unsupportedData, 'binary frame');
      return;
    }
    // Under the default binaryType a message arrives as one Buffer.
    const text = (data as Buffer).toString();
    if (messages.size === 0) early.push(text);
    else for (const listener of [...messages]) listener(text);
  });
  socket.on('close', (code: number, reason: Buffer) => {
    for (const listener of [...closes]) listener(code, reason.toString());
    closes.clear();
    messages.clear();
  });
  return {
    send: (text) => {
      if (socket.readyState === socket.OPEN) socket.send(text);
    },
    onMessage: (listener) => {
      messages.add(listener);
      for (const text of early.splice(0)) listener(text);
      return () => messages.delete(listener);
    },
    onClose: (listener) => {
      closes.add(listener);
      return () => closes.delete(listener);
    },
    close: (code, reason) => {
      if (socket.readyState !== socket.OPEN && socket.readyState !== socket.CONNECTING) return;
      if (code === DROPPED) {
        socket.terminate();
        return;
      }
      try {
        socket.close(code, reason);
      } catch {
        socket.close(CloseCode.normal, reason);
      }
    },
  };
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
