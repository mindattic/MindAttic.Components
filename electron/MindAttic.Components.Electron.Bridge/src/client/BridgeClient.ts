import { CAPABILITIES, effectiveCapabilities, type Capability } from '../protocol/capabilities.js';
import { BridgeError } from '../protocol/errors.js';
import {
  CANCEL_METHOD,
  isNotification,
  isRequest,
  isResponse,
  METHOD_CAPABILITY,
  type HelloParams,
  type HelloResult,
  type JsonRpcId,
  type ProtocolMethod,
  type ServerNotification,
} from '../protocol/messages.js';
import { PROTOCOL_VERSION } from '../protocol/version.js';
import { PendingCalls } from './pendingCalls.js';
import { RequestResponder, type HostRequestHandler } from './requestResponder.js';
import type { Transport, TransportFactory } from './transport.js';

export const DEFAULT_CALL_TIMEOUT_MS = 30_000;
export const DEFAULT_HELLO_TIMEOUT_MS = 10_000;

export interface BridgeClientOptions {
  readonly transport: TransportFactory;
  /**
   * The hello token, or a function that returns one per connection (the browser transport fetches a single-use
   * token each time). Leave it out on the desktop renderer: Main's relay adds the token.
   */
  readonly token?: string | (() => string | undefined | Promise<string | undefined>);
  readonly client?: string;
  readonly clientVersion?: string;
  /** The role sent in hello (`role`), e.g. `electron`; left out when not set. */
  readonly role?: string;
  /** The flags this client offers; defaults to every flag this package supports. */
  readonly capabilities?: readonly Capability[];
  /** The timeout of a call that names none. */
  readonly defaultTimeoutMs?: number;
  readonly helloTimeoutMs?: number;
  /**
   * Answers the host's requests (PROTOCOL.md section 4.1). For Main's own connection, which also offers
   * `MAIN_REQUESTS_CAPABILITY`; a host sends requests to no other. Without it a request is ignored.
   */
  readonly onRequest?: HostRequestHandler;
}

export interface CallOptions {
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

export type NotificationListener = (notification: ServerNotification) => void;
export type CloseListener = (code: number, reason: string) => void;

/** The JSON-RPC client of docs/electron/PROTOCOL.md: hello, calls with timeouts and cancellation, notifications. */
export class BridgeClient {
  readonly #options: BridgeClientOptions;
  readonly #pending = new PendingCalls();
  readonly #notificationListeners = new Set<NotificationListener>();
  readonly #closeListeners = new Set<CloseListener>();
  #transport: Transport | undefined;
  #hello: HelloResult | undefined;
  #capabilities: ReadonlySet<Capability> = new Set();
  #responder: RequestResponder | undefined;
  #nextId = 1;
  #stopListening: () => void = () => undefined;

  constructor(options: BridgeClientOptions) {
    this.#options = options;
  }

  /** The host's hello result for the open connection, if any. */
  get hello(): HelloResult | undefined {
    return this.#hello;
  }

  /** The flags both sides listed on the open connection. */
  get capabilities(): ReadonlySet<Capability> {
    return this.#capabilities;
  }

  get connected(): boolean {
    return this.#hello !== undefined;
  }

  /** Opens a transport and performs `session.hello`. Rejects with a typed BridgeError (e.g. protocolMismatch). */
  async connect(): Promise<HelloResult> {
    if (this.#transport) throw new Error('The client is already connected or connecting.');
    const transport = await this.#options.transport();
    this.#attach(transport);
    try {
      const hello = await this.#sendHello(transport);
      if (hello.protocolVersion !== PROTOCOL_VERSION) {
        throw new BridgeError('protocolMismatch', `The host answered protocol ${String(hello.protocolVersion)}; this client speaks ${String(PROTOCOL_VERSION)}.`, {
          method: 'session.hello',
          data: { protocolVersion: hello.protocolVersion, minProtocolVersion: hello.minProtocolVersion },
        });
      }
      this.#hello = hello;
      this.#capabilities = effectiveCapabilities(this.#offered(), hello.capabilities);
      return hello;
    } catch (error) {
      transport.close(1000, 'hello failed');
      this.#detach(transport, 1000, 'hello failed');
      throw error;
    }
  }

  /** Calls a host method. Every call has a timeout; an aborted signal sends `$/cancel` and rejects as cancelled. */
  call<R = unknown>(method: string, params: object = {}, options: CallOptions = {}): Promise<R> {
    const needed = (METHOD_CAPABILITY as Partial<Record<string, Capability>>)[method as ProtocolMethod];
    if (needed && this.connected && !this.#capabilities.has(needed)) {
      return Promise.reject(new BridgeError('capabilityMissing', `${method} needs the ${needed} capability.`, { method, data: { capability: needed } }));
    }
    return this.#request<R>(method, params, options, true);
  }

  /** Listens to every notification the host sends (state, events, host.shuttingDown). */
  onNotification(listener: NotificationListener): () => void {
    this.#notificationListeners.add(listener);
    return () => this.#notificationListeners.delete(listener);
  }

  /** Listens for the connection closing, after every pending call has been rejected. */
  onClose(listener: CloseListener): () => void {
    this.#closeListeners.add(listener);
    return () => this.#closeListeners.delete(listener);
  }

  /** Closes the connection; pending calls reject with connectionClosed. */
  close(code = 1000, reason = 'client closed'): void {
    this.#transport?.close(code, reason);
  }

  #request<R>(method: string, params: object, options: CallOptions, requireHello: boolean): Promise<R> {
    const transport = this.#transport;
    if (!transport || (requireHello && !this.connected)) {
      return Promise.reject(new BridgeError('notConnected', `${method} was called while the client is not connected.`, { method }));
    }
    if (options.signal?.aborted) {
      return Promise.reject(new BridgeError('cancelled', `${method} was cancelled.`, { method, cause: options.signal.reason }));
    }
    const id = this.#nextId++;
    const promise = this.#pending.track<R>(id, method, {
      timeoutMs: options.timeoutMs ?? this.#options.defaultTimeoutMs ?? DEFAULT_CALL_TIMEOUT_MS,
      signal: options.signal,
      onGiveUp: (givenUp) => { this.#cancel(givenUp); },
    });
    transport.send(JSON.stringify({ jsonrpc: '2.0', id, method, params }));
    return promise;
  }

  #cancel(id: JsonRpcId): void {
    if (!this.#transport || !this.#capabilities.has('cancel')) return;
    this.#transport.send(JSON.stringify({ jsonrpc: '2.0', method: CANCEL_METHOD, params: { id } }));
  }

  async #sendHello(transport: Transport): Promise<HelloResult> {
    const token = typeof this.#options.token === 'function' ? await this.#options.token() : this.#options.token;
    const params: HelloParams = {
      ...(token === undefined ? {} : { token }),
      protocolVersion: PROTOCOL_VERSION,
      client: this.#options.client ?? 'electron-bridge',
      clientVersion: this.#options.clientVersion ?? '1.0.0',
      capabilities: this.#offered(),
      ...(this.#options.role === undefined ? {} : { role: this.#options.role }),
    };
    const closed = new Promise<never>((_, reject) => {
      const stop = transport.onClose((code, reason) => {
        stop();
        reject(BridgeError.fromClose(code, reason) ?? new BridgeError('connectionClosed', 'The host closed the connection during hello.', { method: 'session.hello', data: { code, reason } }));
      });
    });
    closed.catch(() => undefined);
    return Promise.race([
      this.#request<HelloResult>('session.hello', params, { timeoutMs: this.#options.helloTimeoutMs ?? DEFAULT_HELLO_TIMEOUT_MS }, false),
      closed,
    ]);
  }

  #offered(): readonly Capability[] {
    return this.#options.capabilities ?? CAPABILITIES;
  }

  #attach(transport: Transport): void {
    this.#transport = transport;
    this.#responder = this.#options.onRequest && new RequestResponder(this.#options.onRequest, (text) => { transport.send(text); });
    const stopMessages = transport.onMessage((text) => { this.#receive(text); });
    const stopClose = transport.onClose((code, reason) => { this.#detach(transport, code, reason); });
    this.#stopListening = () => {
      stopMessages();
      stopClose();
    };
  }

  #detach(transport: Transport, code: number, reason: string): void {
    if (this.#transport !== transport) return;
    this.#stopListening();
    this.#transport = undefined;
    this.#responder?.close();
    this.#responder = undefined;
    this.#hello = undefined;
    this.#capabilities = new Set();
    this.#pending.rejectAll(
      (method) => BridgeError.fromClose(code, reason) ?? new BridgeError('connectionClosed', `The connection closed before ${method} was answered.`, { method, data: { code, reason } }),
    );
    for (const listener of [...this.#closeListeners]) listener(code, reason);
  }

  #receive(text: string): void {
    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (isResponse(message)) {
      this.#pending.settle(message);
    } else if (isRequest(message)) {
      this.#responder?.answer(message);
    } else if (this.#responder && isNotification(message) && (message.method as string) === CANCEL_METHOD) {
      this.#responder.cancel(message.params);
    } else if (isNotification(message)) {
      for (const listener of [...this.#notificationListeners]) listener(message);
    }
  }
}
