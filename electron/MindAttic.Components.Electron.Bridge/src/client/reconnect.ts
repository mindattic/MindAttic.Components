import { closeAction, CloseCode } from '../protocol/codes.js';
import { BridgeError } from '../protocol/errors.js';
import type { BridgeClient, CallOptions } from './BridgeClient.js';
import { DEFAULT_CALL_TIMEOUT_MS } from './BridgeClient.js';
import { backoffDelay, DEFAULT_BACKOFF, type BackoffOptions } from './backoff.js';
import { ConnectionStateStore, type ConnectionStatus } from './connectionState.js';
import type { StateMirror } from './StateMirror.js';

export interface ReconnectOptions {
  readonly backoff?: Partial<BackoffOptions>;
  /** The mirror to resume (or re-snapshot) after every connect. */
  readonly mirror?: StateMirror;
  /**
   * Retry once at once after a 4401 before going down. Set it on the browser transport, whose token function fetches
   * a fresh single-use session token per connect (PROTOCOL.md section 9).
   */
  readonly retryUnauthorizedOnce?: boolean;
  /** Used for jitter; tests pass a fixed one. */
  readonly random?: () => number;
}

export interface ConnectionCallOptions extends CallOptions {
  /** Wait for the connection to open instead of failing fast with notConnected. The timeout covers the wait. */
  readonly waitForConnection?: boolean;
}

const FATAL: ReadonlySet<string> = new Set(['unauthorized', 'protocolMismatch', 'badHello']);

/**
 * Keeps a BridgeClient connected (PROTOCOL.md sections 6 and 9): reconnects with capped, jittered exponential backoff,
 * resumes the mirror's paths from their last seq (or takes snapshots when the host cannot resume), and exposes the
 * connection status as an observable store.
 */
export class BridgeConnection {
  readonly client: BridgeClient;
  readonly status = new ConnectionStateStore();
  readonly #options: ReconnectOptions;
  readonly #backoff: BackoffOptions;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #attempt = 0;
  #connecting = false;
  #stopped = false;
  #unauthorizedRetried = false;
  #hasConnected = false;

  constructor(client: BridgeClient, options: ReconnectOptions = {}) {
    this.client = client;
    this.#options = options;
    this.#backoff = { ...DEFAULT_BACKOFF, ...options.backoff };
    client.onClose((code, reason) => { this.#onClose(code, reason); });
  }

  /** Connects; a failure that is not fatal enters the reconnect loop. Resolves once the first attempt settles. */
  async start(): Promise<void> {
    this.#stopped = false;
    this.status.set({ state: 'connecting', attempt: 0 });
    await this.#tryConnect();
  }

  /** Closes the connection and stops reconnecting. */
  stop(): void {
    this.#stopped = true;
    this.#clearTimer();
    this.client.close(CloseCode.normal, 'client stopped');
    this.status.set({ state: 'down', attempt: 0 });
  }

  /** Tries to connect now instead of waiting out the backoff (reconnecting) or after giving up (down). */
  retryNow(): void {
    if (this.#connecting || this.status.current.state === 'open') return;
    this.#stopped = false;
    this.#clearTimer();
    this.status.set({ state: 'connecting', attempt: this.#attempt });
    void this.#tryConnect();
  }

  /** Calls a host method; while not open it fails fast with notConnected unless `waitForConnection` is set. */
  async call<R = unknown>(method: string, params: object = {}, options: ConnectionCallOptions = {}): Promise<R> {
    const { waitForConnection, ...callOptions } = options;
    if (this.status.current.state === 'open' || !waitForConnection) return this.client.call<R>(method, params, callOptions);
    const started = Date.now();
    const timeoutMs = options.timeoutMs ?? DEFAULT_CALL_TIMEOUT_MS;
    await this.#whenOpen(method, timeoutMs, options.signal);
    return this.client.call<R>(method, params, { ...callOptions, timeoutMs: Math.max(1, timeoutMs - (Date.now() - started)) });
  }

  #whenOpen(method: string, timeoutMs: number, signal: AbortSignal | undefined): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const finish = (error?: BridgeError) => {
        clearTimeout(timer);
        stop();
        signal?.removeEventListener('abort', onAbort);
        if (error) reject(error);
        else resolve();
      };
      const check = (status: ConnectionStatus) => {
        if (status.state === 'open') finish();
        else if (status.state === 'down') finish(new BridgeError('notConnected', `${method} cannot run: the connection is down.`, { method, cause: status.error }));
      };
      const onAbort = () => { finish(new BridgeError('cancelled', `${method} was cancelled.`, { method, cause: signal?.reason })); };
      const timer = setTimeout(() => { finish(new BridgeError('timeout', `${method} got no connection within ${String(timeoutMs)} ms.`, { method, data: { timeoutMs } })); }, timeoutMs);
      const stop = this.status.subscribe(check);
      if (signal?.aborted) onAbort();
      else {
        signal?.addEventListener('abort', onAbort, { once: true });
        check(this.status.current);
      }
    });
  }

  async #tryConnect(): Promise<void> {
    this.#connecting = true;
    try {
      await this.client.connect();
    } catch (error) {
      this.#connecting = false;
      const bridgeError = error instanceof BridgeError ? error : new BridgeError('connectionClosed', 'The connection could not be opened.', { cause: error });
      if (FATAL.has(bridgeError.code) && !this.#retryUnauthorized(bridgeError)) this.#down(bridgeError);
      else this.#scheduleRetry(bridgeError);
      return;
    }
    this.#connecting = false;
    if (this.#stopped) {
      this.client.close(CloseCode.normal, 'client stopped');
      return;
    }
    const resumed = this.#hasConnected;
    this.#hasConnected = true;
    this.#attempt = 0;
    this.#unauthorizedRetried = false;
    this.status.set({ state: 'open', attempt: 0 });
    this.#restoreState(resumed);
  }

  #restoreState(resumed: boolean): void {
    const mirror = this.#options.mirror;
    if (!mirror) return;
    const params = resumed && this.client.capabilities.has('state.resume') ? mirror.resumeParams() : undefined;
    if (!params) {
      mirror.resubscribeAll();
      return;
    }
    const missing = mirror.paths.filter((path) => !(path in params.paths));
    this.client.call('state.resume', params).catch(() => { mirror.resubscribeAll(); });
    if (missing.length > 0) this.client.call('state.subscribe', { paths: missing }).catch(() => undefined);
  }

  #onClose(code: number, reason: string): void {
    if (this.#stopped || this.#connecting) return;
    const error = BridgeError.fromClose(code, reason) ?? new BridgeError('connectionClosed', 'The connection closed.', { data: { code, reason } });
    switch (closeAction(code)) {
      case 'stay-closed':
        this.status.set({ state: 'down', attempt: 0, error });
        return;
      case 'down':
        if (this.#retryUnauthorized(error)) this.#scheduleRetry(error);
        else this.#down(error);
        return;
      case 'reconnect':
        this.#scheduleRetry(error);
    }
  }

  #retryUnauthorized(error: BridgeError): boolean {
    if (error.code !== 'unauthorized' || !this.#options.retryUnauthorizedOnce || this.#unauthorizedRetried) return false;
    this.#unauthorizedRetried = true;
    return true;
  }

  #scheduleRetry(error: BridgeError): void {
    if (this.#stopped) return;
    this.#attempt += 1;
    if (this.#attempt > this.#backoff.maxAttempts) {
      this.#down(error);
      return;
    }
    const delay = backoffDelay(this.#attempt, this.#backoff, this.#options.random);
    this.status.set({ state: 'reconnecting', attempt: this.#attempt, retryAt: Date.now() + delay, error });
    this.#clearTimer();
    this.#timer = setTimeout(() => {
      this.#timer = undefined;
      void this.#tryConnect();
    }, delay);
  }

  #down(error: BridgeError): void {
    this.#clearTimer();
    this.#attempt = 0;
    this.status.set({ state: 'down', attempt: 0, error });
  }

  #clearTimer(): void {
    if (this.#timer !== undefined) clearTimeout(this.#timer);
    this.#timer = undefined;
  }
}
