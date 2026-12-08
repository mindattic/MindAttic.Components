import type { BridgeError } from '../protocol/errors.js';

/** `idle` before start; `down` after giving up, a fatal close, or stop. */
export type ConnectionState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'down';

export interface ConnectionStatus {
  readonly state: ConnectionState;
  /** The retry number while reconnecting, 0 otherwise. */
  readonly attempt: number;
  /** Epoch ms of the next retry while reconnecting. */
  readonly retryAt?: number;
  /** Why the connection is reconnecting or down. */
  readonly error?: BridgeError;
  /** Epoch ms when this status began. */
  readonly since: number;
}

export type ConnectionStatusListener = (status: ConnectionStatus) => void;

/**
 * The observable connection status. `getSnapshot` returns the same object until the status changes, so React's
 * `useSyncExternalStore(store.subscribe, store.getSnapshot)` works on it directly.
 */
export class ConnectionStateStore {
  #status: ConnectionStatus = { state: 'idle', attempt: 0, since: Date.now() };
  readonly #listeners = new Set<ConnectionStatusListener>();

  get current(): ConnectionStatus {
    return this.#status;
  }

  readonly getSnapshot = (): ConnectionStatus => this.#status;

  readonly subscribe = (listener: ConnectionStatusListener): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  set(status: Omit<ConnectionStatus, 'since'>): void {
    this.#status = { ...status, since: Date.now() };
    for (const listener of [...this.#listeners]) listener(this.#status);
  }
}
