import type { Transport, TransportFactory } from '../client/transport.js';
import { CAPABILITIES, effectiveCapabilities, type Capability } from '../protocol/capabilities.js';
import { CloseCode, RpcErrorCode, type RpcErrorName } from '../protocol/codes.js';
import { BridgeError } from '../protocol/errors.js';
import { CANCEL_METHOD, EVENT_PREFIX, type JsonRpcId } from '../protocol/messages.js';
import { isVersionInRange, MIN_PROTOCOL_VERSION, PROTOCOL_VERSION } from '../protocol/version.js';
import { MethodRegistry, type MethodHandler } from './methodRegistry.js';
import { DEFAULT_PATCH_WINDOW, StateStore, type StateChange } from './stateStore.js';

export interface NodeHostOptions {
  /** Host name in the hello result, e.g. `Gallery.NodeHost`. */
  readonly name: string;
  readonly version?: string;
  /** When set, `session.hello` must carry it (the relay adds it); an in-process host usually needs none. */
  readonly token?: string;
  /** The flags this host offers; default every flag. */
  readonly capabilities?: readonly Capability[];
  readonly patchWindow?: number;
  readonly helloTimeoutMs?: number;
  /** Called after a client's `host.shutdown` closed every session. */
  readonly onShutdown?: (reason: string) => void;
}

/** The in-process host of an app with no .NET backend (ARCHITECTURE.md section 2), on the same protocol. */
export interface NodeHost {
  readonly name: string;
  readonly version: string;
  readonly epoch: string;
  mapMethod<P = Record<string, unknown>, R = unknown>(name: string, handler: MethodHandler<P, R>): void;
  setState(path: string, value: unknown): void;
  updateState<T>(path: string, change: (current: T | undefined) => T): void;
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public API: callers name the value's type
  getState<T = unknown>(path: string): T | undefined;
  /** Sends `event.<name>` to every session with `events` effective. */
  emit(name: string, payload?: Record<string, unknown>): void;
  /** An in-process TransportFactory: pass it as `endpoint` to `attachSocketRelay`, or to a BridgeClient in Node. */
  endpoint(): TransportFactory;
  /** Serves one accepted connection, e.g. a loopback socket (`listenNodeHost`); `token`, when given, is the one its `session.hello` must carry. */
  accept(transport: Transport, token?: string): void;
  /** Tells every session it is going down (`host.shuttingDown`) and closes them with 1001, or 1012 when restarting. */
  shutdown(reason?: string, restart?: boolean): void;
}

export function createNodeHost(options: NodeHostOptions): NodeHost {
  return new InProcessHost(options);
}

class InProcessHost implements NodeHost {
  readonly epoch = randomHex(4);
  readonly #options: NodeHostOptions;
  readonly #methods = new MethodRegistry();
  readonly #state: StateStore;
  readonly #sessions = new Set<Session>();
  #nextSession = 1;
  #stopped = false;

  constructor(options: NodeHostOptions) {
    this.#options = options;
    this.#state = new StateStore(options.patchWindow ?? DEFAULT_PATCH_WINDOW);
    this.#state.onChange((change) => {
      for (const session of this.#sessions) session.pushChange(change);
    });
  }

  mapMethod<P, R>(name: string, handler: MethodHandler<P, R>): void {
    this.#methods.map(name, handler);
  }

  setState(path: string, value: unknown): void {
    this.#state.set(path, value);
  }

  updateState<T>(path: string, change: (current: T | undefined) => T): void {
    this.#state.update(path, change);
  }

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public API: callers name the value's type
  getState<T = unknown>(path: string): T | undefined {
    return this.#state.get<T>(path);
  }

  emit(name: string, payload: Record<string, unknown> = {}): void {
    for (const session of this.#sessions) session.notify(`${EVENT_PREFIX}${name}`, payload, 'events');
  }

  endpoint(): TransportFactory {
    // eslint-disable-next-line @typescript-eslint/require-await -- async so a shut-down host or a throwing accept rejects instead of throwing
    return async () => {
      if (this.#stopped) throw new BridgeError('connectionClosed', `${this.#options.name} has shut down.`);
      const [client, server] = transportPair();
      this.accept(server);
      return client;
    };
  }

  accept(transport: Transport, token = this.#options.token): void {
    if (this.#stopped) {
      transport.close(CloseCode.goingAway, 'shutdown');
      return;
    }
    const session = new Session(this, transport, `s-${String(this.#nextSession++).padStart(4, '0')}`, token, () => this.#sessions.delete(session));
    this.#sessions.add(session);
  }

  shutdown(reason = 'shutdown', restart = false, except?: Session): void {
    for (const session of [...this.#sessions]) {
      if (session !== except) session.notify('host.shuttingDown', { reason, restart });
      session.close(restart ? CloseCode.serviceRestart : CloseCode.goingAway, restart ? 'restart' : 'shutdown');
    }
    if (!restart) this.#stopped = true;
  }

  get name(): string {
    return this.#options.name;
  }
  get version(): string {
    return this.#options.version ?? '1.0.0';
  }
  get options(): NodeHostOptions {
    return this.#options;
  }
  get methods(): MethodRegistry {
    return this.#methods;
  }
  get state(): StateStore {
    return this.#state;
  }
}

/** One client connection: hello, then calls, state and events (PROTOCOL.md sections 3 to 8). */
class Session {
  readonly #host: InProcessHost;
  readonly #transport: Transport;
  readonly #id: string;
  readonly #token: string | undefined;
  readonly #calls = new Map<JsonRpcId, AbortController>();
  readonly #subscribed = new Set<string>();
  #capabilities: ReadonlySet<Capability> | undefined;
  #helloTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(host: InProcessHost, transport: Transport, id: string, token: string | undefined, onClosed: () => void) {
    this.#host = host;
    this.#transport = transport;
    this.#id = id;
    this.#token = token;
    transport.onMessage((text) => { this.#receive(text); });
    transport.onClose(() => {
      clearTimeout(this.#helloTimer);
      for (const controller of this.#calls.values()) controller.abort();
      this.#calls.clear();
      onClosed();
    });
    this.#helloTimer = setTimeout(() => { this.close(CloseCode.helloTimeout, 'hello timeout'); }, host.options.helloTimeoutMs ?? 10_000);
  }

  close(code: number, reason: string): void {
    this.#transport.close(code, reason);
  }

  notify(method: string, params: object, capability?: Capability): void {
    if (!this.#capabilities || (capability && !this.#capabilities.has(capability))) return;
    this.#send({ jsonrpc: '2.0', method, params });
  }

  pushChange(change: StateChange): void {
    if (!this.#subscribed.has(change.path)) return;
    if (this.#capabilities?.has('state.patch')) this.notify('state.patch', { path: change.path, seq: change.seq, ops: change.ops });
    else this.#sendSnapshot(change.path);
  }

  #receive(text: string): void {
    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch {
      if (this.#capabilities) this.#error(null, RpcErrorCode.parseError, 'Parse error.');
      else this.close(CloseCode.badHello, 'expected session.hello');
      return;
    }
    if (!this.#capabilities) {
      this.#hello(message);
      return;
    }
    if (Array.isArray(message)) {
      this.#error(null, RpcErrorCode.invalidRequest, 'Batches are not supported.');
      return;
    }
    if (!isObject(message) || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      this.#error(null, RpcErrorCode.invalidRequest, 'Invalid request.');
      return;
    }
    const method = message.method;
    const params = isObject(message.params) ? message.params : {};
    const id = message.id;
    if (id === undefined) {
      if (method === CANCEL_METHOD && this.#capabilities.has('cancel') && typeof params.id === 'number') this.#calls.get(params.id)?.abort();
      return;
    }
    if (typeof id !== 'number' || !Number.isInteger(id)) {
      this.#error(null, RpcErrorCode.invalidRequest, 'Request ids are integers.');
      return;
    }
    void this.#call(id, method, params);
  }

  #hello(message: unknown): void {
    const params = isObject(message) && message.method === 'session.hello' && isObject(message.params) ? message.params : undefined;
    const id = isObject(message) ? message.id : undefined;
    if (!params || typeof id !== 'number' || typeof params.protocolVersion !== 'number' || !Array.isArray(params.capabilities)) {
      this.close(CloseCode.badHello, 'expected session.hello');
      return;
    }
    const expected = this.#token;
    if (expected !== undefined && !(typeof params.token === 'string' && constantTimeEqual(params.token, expected))) {
      this.close(CloseCode.unauthorized, 'unauthorized');
      return;
    }
    if (!isVersionInRange(params.protocolVersion, MIN_PROTOCOL_VERSION, PROTOCOL_VERSION)) {
      this.close(CloseCode.protocolMismatch, JSON.stringify({ protocolVersion: PROTOCOL_VERSION, minProtocolVersion: MIN_PROTOCOL_VERSION }));
      return;
    }
    clearTimeout(this.#helloTimer);
    const offered = this.#host.options.capabilities ?? CAPABILITIES;
    this.#capabilities = effectiveCapabilities(params.capabilities.filter((name): name is string => typeof name === 'string'), offered);
    this.#result(id, {
      protocolVersion: params.protocolVersion,
      minProtocolVersion: MIN_PROTOCOL_VERSION,
      host: this.#host.options.name,
      hostVersion: this.#host.version,
      pid: typeof process === 'undefined' ? 0 : process.pid,
      sessionId: this.#id,
      epoch: this.#host.epoch,
      capabilities: offered,
    });
  }

  async #call(id: number, method: string, params: Record<string, unknown>): Promise<void> {
    const has = (capability: Capability) => this.#capabilities?.has(capability) === true;
    switch (method) {
      case 'session.hello':
        { this.#error(id, RpcErrorCode.invalidRequest, 'The session already said hello.'); return; }
      case 'state.subscribe':
        if (has('state')) { this.#subscribe(id, params); return; }
        break;
      case 'state.unsubscribe':
        if (has('state')) {
          for (const path of stringArray(params.paths) ?? []) this.#subscribed.delete(path);
          this.#result(id, {}); return;
        }
        break;
      case 'state.resume':
        if (has('state.resume')) { this.#resume(id, params); return; }
        break;
      case 'host.shutdown':
        if (has('shutdown')) {
          const reason = typeof params.reason === 'string' ? params.reason : 'shutdown';
          this.#result(id, {});
          this.#host.shutdown(reason, false, this);
          this.#host.options.onShutdown?.(reason);
          return;
        }
        break;
    }
    const handler = this.#host.methods.get(method);
    if (!handler) { this.#error(id, RpcErrorCode.methodNotFound, `Unknown method ${method}.`, { method }); return; }
    const controller = new AbortController();
    this.#calls.set(id, controller);
    try {
      const result = await handler(params, { signal: controller.signal, sessionId: this.#id });
      if (this.#calls.get(id) === controller) this.#result(id, result ?? {});
    } catch (error) {
      if (this.#calls.get(id) !== controller) return;
      if (controller.signal.aborted) this.#error(id, RpcErrorCode.cancelled, 'Cancelled.');
      else if (error instanceof BridgeError) this.#error(id, wireCode(error), error.message, error.data);
      else this.#error(id, RpcErrorCode.internal, 'The method failed.');
    } finally {
      if (this.#calls.get(id) === controller) this.#calls.delete(id);
    }
  }

  #subscribe(id: number, params: Record<string, unknown>): void {
    const paths = stringArray(params.paths);
    if (!paths) { this.#error(id, RpcErrorCode.invalidParams, 'paths must be an array of strings.', { fields: ['paths'] }); return; }
    if (!this.#allKnown(id, paths)) return;
    for (const path of paths) this.#subscribed.add(path);
    this.#result(id, { paths });
    for (const path of paths) this.#sendSnapshot(path);
  }

  #resume(id: number, params: Record<string, unknown>): void {
    const seqs = isObject(params.paths) ? params.paths : undefined;
    if (typeof params.epoch !== 'string' || !seqs) { this.#error(id, RpcErrorCode.invalidParams, 'epoch and paths are required.', { fields: ['epoch', 'paths'] }); return; }
    const paths = Object.keys(seqs);
    if (!this.#allKnown(id, paths)) return;
    const sameEpoch = params.epoch === this.#host.epoch;
    const replays = new Map<string, readonly StateChange[]>();
    for (const path of paths) {
      const seq = seqs[path];
      const missed = sameEpoch && typeof seq === 'number' ? this.#host.state.patchesSince(path, seq) : undefined;
      if (missed && this.#capabilities?.has('state.patch')) replays.set(path, missed);
      this.#subscribed.add(path);
    }
    const snapshots = paths.filter((path) => !replays.has(path));
    this.#result(id, { replayed: [...replays.keys()], snapshots });
    for (const changes of replays.values()) for (const change of changes) this.notify('state.patch', { path: change.path, seq: change.seq, ops: change.ops });
    for (const path of snapshots) this.#sendSnapshot(path);
  }

  #allKnown(id: number, paths: readonly string[]): boolean {
    const unknown = paths.filter((path) => !this.#host.state.has(path));
    if (unknown.length === 0) return true;
    this.#error(id, RpcErrorCode.notFound, `There is no state path ${unknown.join(', ')}.`, { paths: unknown });
    return false;
  }

  #sendSnapshot(path: string): void {
    const snapshot = this.#host.state.snapshot(path);
    if (snapshot) this.notify('state.snapshot', { path, epoch: this.#host.epoch, seq: snapshot.seq, value: snapshot.value });
  }

  #result(id: number, result: unknown): void {
    this.#send({ jsonrpc: '2.0', id, result });
  }

  #error(id: number | null, code: number, message: string, data?: unknown): void {
    this.#send({ jsonrpc: '2.0', id, error: data === undefined ? { code, message } : { code, message, data } });
  }

  #send(message: object): void {
    this.#transport.send(JSON.stringify(message));
  }
}

/** Two connected in-process transports; frames and the close arrive asynchronously and in order, like a socket. */
export function transportPair(): [Transport, Transport] {
  interface Side { messages: Set<(text: string) => void>; closes: Set<(code: number, reason: string) => void> }
  const a: Side = { messages: new Set(), closes: new Set() };
  const b: Side = { messages: new Set(), closes: new Set() };
  let open = true;
  const make = (self: Side, other: Side): Transport => ({
    send: (text) => {
      if (open) queueMicrotask(() => { other.messages.forEach((listener) => { listener(text); }); });
    },
    onMessage: (listener) => {
      self.messages.add(listener);
      return () => self.messages.delete(listener);
    },
    onClose: (listener) => {
      self.closes.add(listener);
      return () => self.closes.delete(listener);
    },
    close: (code = CloseCode.normal, reason = '') => {
      if (!open) return;
      open = false;
      queueMicrotask(() => {
        for (const side of [a, b]) {
          for (const listener of [...side.closes]) listener(code, reason);
          side.closes.clear();
          side.messages.clear();
        }
      });
    },
  });
  return [make(a, b), make(b, a)];
}

function wireCode(error: BridgeError): number {
  if (error.rpcCode !== undefined) return error.rpcCode;
  return (RpcErrorCode as Partial<Record<string, number>>)[error.code as RpcErrorName] ?? RpcErrorCode.internal;
}

function stringArray(value: unknown): string[] | undefined {
  return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : undefined;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function constantTimeEqual(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

function randomHex(bytes: number): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
