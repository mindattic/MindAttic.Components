import type { RpcError } from '@mindattic/electron-bridge';

/** One request or notification a client sent to a FakeHost, and its answer once the host gave one. */
export interface LoggedCall {
  /** Which connection sent it, counting from 1 per FakeHost. */
  readonly connection: number;
  /** The request id; undefined for a notification such as `$/cancel`. */
  readonly id: number | undefined;
  readonly method: string;
  /** The params as sent; a `session.hello` token is replaced by `"<redacted>"`. */
  readonly params: Readonly<Record<string, unknown>>;
  /** `Date.now()` when the host received it. */
  readonly at: number;
  /** Set when the host answered with a result. */
  readonly result?: unknown;
  /** Set when the host answered with an error. */
  readonly error?: RpcError;
  readonly answered: boolean;
}

export type CallPredicate = (call: LoggedCall) => boolean;

interface Entry {
  connection: number;
  id: number | undefined;
  method: string;
  params: Readonly<Record<string, unknown>>;
  at: number;
  result?: unknown;
  error?: RpcError;
  answered: boolean;
}

interface Waiter {
  readonly matches: CallPredicate;
  readonly resolve: (call: LoggedCall) => void;
}

/** What the renderer asked a FakeHost for, in arrival order, so a test can assert on it. */
export class CallLog {
  readonly #entries: Entry[] = [];
  readonly #waiters = new Set<Waiter>();

  /** Every call and notification, oldest first. */
  get all(): readonly LoggedCall[] {
    return this.#entries;
  }

  /** The calls of `method`, oldest first. */
  of(method: string): readonly LoggedCall[] {
    return this.#entries.filter((call) => call.method === method);
  }

  count(method?: string): number {
    return method === undefined ? this.#entries.length : this.of(method).length;
  }

  last(method?: string): LoggedCall | undefined {
    const calls = method === undefined ? this.#entries : this.of(method);
    return calls[calls.length - 1];
  }

  /** Forgets every logged call; pending `waitFor`s keep waiting. */
  clear(): void {
    this.#entries.length = 0;
  }

  /**
   * Resolves with the first logged call of `method` that matches `predicate`, already logged or still to come;
   * rejects after `timeoutMs` (default 5 s).
   */
  waitFor(method: string, predicate: CallPredicate = () => true, timeoutMs = 5_000): Promise<LoggedCall> {
    const matches: CallPredicate = (call) => call.method === method && predicate(call);
    const found = this.#entries.find(matches);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const waiter: Waiter = {
        matches,
        resolve: (call) => {
          clearTimeout(timer);
          this.#waiters.delete(waiter);
          resolve(call);
        },
      };
      const timer = setTimeout(() => {
        this.#waiters.delete(waiter);
        reject(new Error(`No ${method} call arrived within ${String(timeoutMs)} ms.`));
      }, timeoutMs);
      this.#waiters.add(waiter);
    });
  }

  /** @internal FakeHost logs a client frame. */
  record(connection: number, id: number | undefined, method: string, params: Record<string, unknown>): void {
    const logged = method === 'session.hello' && 'token' in params ? { ...params, token: '<redacted>' } : params;
    const entry: Entry = { connection, id, method, params: logged, at: Date.now(), answered: false };
    this.#entries.push(entry);
    for (const waiter of [...this.#waiters]) if (waiter.matches(entry)) waiter.resolve(entry);
  }

  /** @internal FakeHost logs the host's answer to request `id` on `connection`. */
  answer(connection: number, id: number, response: { readonly result?: unknown; readonly error?: RpcError }): void {
    const entry = this.#entries.find((call) => call.connection === connection && call.id === id && !call.answered);
    if (!entry) return;
    entry.answered = true;
    if (response.error) entry.error = response.error;
    else entry.result = response.result;
  }
}
