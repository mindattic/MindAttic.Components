import { BridgeError } from '../protocol/errors.js';
import { isFailure, type JsonRpcId, type RpcResponse } from '../protocol/messages.js';

interface Pending {
  readonly method: string;
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: BridgeError) => void;
  readonly dispose: () => void;
}

export interface TrackOptions {
  readonly timeoutMs: number;
  readonly signal?: AbortSignal | undefined;
  /** Called when the call gives up locally (timeout or abort), so the client can send `$/cancel`. */
  readonly onGiveUp: (id: JsonRpcId) => void;
}

/** The calls awaiting a response, each with its timer and abort listener. */
export class PendingCalls {
  readonly #calls = new Map<JsonRpcId, Pending>();

  get size(): number {
    return this.#calls.size;
  }

  /** Tracks call `id`; the promise settles on its response, its timeout, its signal or `rejectAll`. */
  track<R>(id: JsonRpcId, method: string, options: TrackOptions): Promise<R> {
    return new Promise<R>((resolve, reject) => {
      const { timeoutMs, signal, onGiveUp } = options;
      const giveUp = (error: BridgeError) => {
        if (!this.#calls.has(id)) return;
        this.#take(id);
        onGiveUp(id);
        reject(error);
      };
      const onAbort = () => { giveUp(new BridgeError('cancelled', `${method} was cancelled.`, { method, cause: signal?.reason })); };
      const timer = setTimeout(
        () => { giveUp(new BridgeError('timeout', `${method} got no answer within ${String(timeoutMs)} ms.`, { method, data: { timeoutMs } })); },
        timeoutMs,
      );
      signal?.addEventListener('abort', onAbort, { once: true });
      this.#calls.set(id, {
        method,
        resolve: resolve as (result: unknown) => void,
        reject,
        dispose: () => {
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
        },
      });
    });
  }

  /** Settles the call a response answers. A response for an unknown id (already given up) is dropped. */
  settle(response: RpcResponse): void {
    if (response.id === null) return;
    const pending = this.#take(response.id);
    if (!pending) return;
    if (isFailure(response)) pending.reject(BridgeError.fromRpc(response.error, pending.method));
    else pending.resolve(response.result);
  }

  /** Rejects every pending call; `error` is built per call so each names its method. */
  rejectAll(error: (method: string) => BridgeError): void {
    const calls = [...this.#calls.values()];
    for (const pending of calls) pending.dispose();
    this.#calls.clear();
    for (const pending of calls) pending.reject(error(pending.method));
  }

  #take(id: JsonRpcId): Pending | undefined {
    const pending = this.#calls.get(id);
    if (!pending) return undefined;
    this.#calls.delete(id);
    pending.dispose();
    return pending;
  }
}
