import { BridgeError, PROTOCOL_VERSION, type HelloResult, type RpcError } from '@mindattic/electron-bridge';
import type { MindatticBridgeApi } from '@mindattic/electron-bridge/preload';
import type { Page } from '@playwright/test';

export interface BridgeWaitOptions {
  /** Default 10 s; `waitForConnection` 30 s. */
  readonly timeoutMs?: number;
}

export interface HostEventOptions<P> extends BridgeWaitOptions {
  /** Runs once the listener is connected, so an event it causes cannot be missed (`() => host.emit(...)`). */
  readonly trigger?: () => unknown;
  /** Only an event whose payload passes this resolves the wait. */
  readonly predicate?: (payload: P) => boolean;
}

type RelayOp =
  | { readonly op: 'hello'; readonly timeoutMs: number }
  | { readonly op: 'state'; readonly path: string; readonly timeoutMs: number }
  | { readonly op: 'call'; readonly method: string; readonly params: unknown; readonly timeoutMs: number }
  | { readonly op: 'listen'; readonly timeoutMs: number }
  | { readonly op: 'take'; readonly listener: number; readonly method: string; readonly from: number; readonly timeoutMs: number }
  | { readonly op: 'stop'; readonly listener: number; readonly timeoutMs: number };

type RelayResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly error: RpcError | { readonly local: 'timeout' | 'connectionClosed' | 'notConnected'; readonly message: string } };

/**
 * Runs inside the window: a short-lived Bridge session over the window's own relay (`window.mindattic.bridge`), so
 * the frames take the app's real path through Main (which adds the token) to the host. Self-contained: Playwright
 * serializes it into the page.
 */
async function relayInPage(request: RelayOp & { readonly protocolVersion: number }): Promise<RelayResult> {
  interface Message { id?: number; method?: string; params?: Record<string, unknown>; result?: unknown; error?: unknown }
  interface Session {
    readonly id: number;
    readonly messages: Message[];
    readonly wake: Set<() => void>;
    hello: unknown;
    closed: { code: number; reason: string } | undefined;
    call(method: string, params: unknown): Promise<unknown>;
    close(): void;
  }
  type LocalCode = 'timeout' | 'connectionClosed' | 'notConnected';
  const failure = (local: LocalCode, message: string) => ({ local, message });
  // A rejection reason is an Error; the catch below turns it back into the plain `failure` the page can return.
  const failed = (local: LocalCode, message: string) => Object.assign(new Error(message), { local });
  const bridge = (window as unknown as { mindattic?: { bridge?: MindatticBridgeApi } }).mindattic?.bridge;
  if (!bridge) {
    return { ok: false, error: failure('notConnected', 'window.mindattic.bridge is missing: does the preload import @mindattic/electron-bridge/preload?') };
  }
  const scope = globalThis as typeof globalThis & { __mindatticTestRelays?: Map<number, Session> };
  const store = (scope.__mindatticTestRelays ??= new Map<number, Session>());
  const deadline = Date.now() + request.timeoutMs;
  const withDeadline = <T>(promise: Promise<T>, what: string): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => { reject(failed('timeout', `${what} timed out after ${String(request.timeoutMs)} ms`)); }, Math.max(0, deadline - Date.now()));
      void promise.then(resolve, reject).finally(() => { clearTimeout(timer); });
    });
  const waitFor = (session: Session, find: () => Message | undefined, what: string): Promise<Message> =>
    withDeadline(
      new Promise<Message>((resolve, reject) => {
        const check = () => {
          const found = find();
          if (found) {
            session.wake.delete(check);
            resolve(found);
          } else if (session.closed) {
            session.wake.delete(check);
            reject(failed('connectionClosed', `the connection closed (${String(session.closed.code)} ${session.closed.reason})`));
          }
        };
        session.wake.add(check);
        check();
      }),
      what,
    );
  const connect = async (capabilities: string[]): Promise<Session> => {
    const id = await withDeadline(bridge.open(), 'opening the relay');
    const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: unknown) => void }>();
    let nextId = 1;
    const session: Session = {
      id,
      messages: [],
      wake: new Set(),
      hello: undefined,
      closed: undefined,
      call: (method, params) =>
        withDeadline(
          new Promise((resolve, reject) => {
            if (session.closed) { reject(failed('connectionClosed', `the connection closed (${String(session.closed.code)})`)); return; }
            const requestId = nextId++;
            pending.set(requestId, { resolve, reject });
            bridge.send(id, JSON.stringify({ jsonrpc: '2.0', id: requestId, method, params }));
          }),
          method,
        ),
      close: () => {
        offMessage();
        offClose();
        store.delete(id);
        if (!session.closed) bridge.close(id, 1000, 'test helper done');
      },
    };
    const offMessage = bridge.onMessage((from: number, text: string) => {
      if (from !== id) return;
      const message = JSON.parse(text) as Message;
      const waiting = message.id === undefined ? undefined : pending.get(message.id);
      if (message.id !== undefined && waiting && message.method === undefined) {
        pending.delete(message.id);
        if (message.error) waiting.reject(message.error);
        else waiting.resolve(message.result);
      } else if (message.method !== undefined) {
        session.messages.push(message);
        session.wake.forEach((check) => { check(); });
      }
    });
    const offClose = bridge.onClose((from: number, code: number, reason: string) => {
      if (from !== id) return;
      session.closed = { code, reason };
      for (const waiting of pending.values()) waiting.reject(failed('connectionClosed', `the connection closed (${String(code)} ${reason})`));
      pending.clear();
      session.wake.forEach((check) => { check(); });
    });
    try {
      session.hello = await session.call('session.hello', {
        protocolVersion: request.protocolVersion,
        client: 'electron-testing',
        clientVersion: '1.0.0',
        capabilities,
      });
    } catch (error) {
      session.close();
      throw error;
    }
    return session;
  };

  let session: Session | undefined;
  let keep = false;
  try {
    switch (request.op) {
      case 'hello': {
        session = await connect([]);
        return { ok: true, value: session.hello };
      }
      case 'state': {
        session = await connect(['state']);
        const s = session;
        await s.call('state.subscribe', { paths: [request.path] });
        const snapshot = await waitFor(
          s,
          () => s.messages.find((message) => message.method === 'state.snapshot' && message.params?.path === request.path),
          `the ${request.path} snapshot`,
        );
        return { ok: true, value: snapshot.params?.value };
      }
      case 'call': {
        session = await connect([]);
        return { ok: true, value: await session.call(request.method, request.params) };
      }
      case 'listen': {
        session = await connect(['events']);
        store.set(session.id, session);
        keep = true;
        return { ok: true, value: session.id };
      }
      case 'take': {
        const s = store.get(request.listener);
        if (!s) return { ok: false, error: failure('notConnected', 'the event listener is gone (the window reloaded?)') };
        keep = true;
        await waitFor(s, () => s.messages.slice(request.from).find((message) => message.method === request.method), request.method);
        return {
          ok: true,
          value: s.messages.slice(request.from).map((message) => (message.method === request.method ? message.params ?? {} : null)),
        };
      }
      case 'stop':
        store.get(request.listener)?.close();
        return { ok: true, value: undefined };
      default:
        return { ok: false, error: failure('notConnected', 'unknown relay operation') };
    }
  } catch (error) {
    const known = error as { local?: LocalCode; code?: unknown; message?: unknown } | null | undefined;
    if (typeof known?.local === 'string') return { ok: false, error: failure(known.local, String(known.message)) };
    if (typeof known?.code === 'number') return { ok: false, error: error as RpcError };
    return { ok: false, error: failure('notConnected', String(known?.message ?? error)) };
  } finally {
    if (session && !keep) session.close();
  }
}

async function relay(page: Page, request: RelayOp, method: string): Promise<unknown> {
  const result = await page.evaluate(relayInPage, { ...request, protocolVersion: PROTOCOL_VERSION });
  if (result.ok) return result.value;
  const error = result.error;
  if ('local' in error) throw new BridgeError(error.local, error.message, { method });
  throw BridgeError.fromRpc(error, method);
}

/**
 * Waits until the window's relay reaches the host and `session.hello` succeeds through Main (which adds the token),
 * retrying while the backend starts. Resolves the host's hello result.
 */
export async function waitForConnection(page: Page, options: BridgeWaitOptions = {}): Promise<HelloResult> {
  const deadline = Date.now() + (options.timeoutMs ?? 30_000);
  for (;;) {
    const attemptMs = Math.min(5_000, Math.max(1, deadline - Date.now()));
    try {
      return (await relay(page, { op: 'hello', timeoutMs: attemptMs }, 'session.hello')) as HelloResult;
    } catch (error) {
      if (Date.now() >= deadline) {
        throw new BridgeError('timeout', `The window did not connect to the host: ${(error as Error).message}`, { cause: error });
      }
      await page.waitForTimeout(250);
    }
  }
}

/** Reads a host state path through the window's relay: subscribes, takes the snapshot's value, disconnects. */
export async function hostState<T = unknown>(page: Page, path: string, options: BridgeWaitOptions = {}): Promise<T> {
  return (await relay(page, { op: 'state', path, timeoutMs: options.timeoutMs ?? 10_000 }, 'state.subscribe')) as T;
}

/** Calls a host method through the window's relay; rejects with a BridgeError carrying the host's error. */
export async function callHost<R = unknown>(
  page: Page,
  method: string,
  params?: Record<string, unknown> | readonly unknown[],
  options: BridgeWaitOptions = {},
): Promise<R> {
  return (await relay(page, { op: 'call', method, params, timeoutMs: options.timeoutMs ?? 10_000 }, method)) as R;
}

/**
 * Waits for the host's `event.<name>` on a connection through the window's relay and resolves its payload. Connects
 * first, then runs `trigger`, so the event cannot slip past.
 *
 *   const toast = await waitForHostEvent(window, 'toast', { trigger: () => fakeHost.emit('toast', { message: 'Hi' }) });
 */
export async function waitForHostEvent<P = Record<string, unknown>>(
  page: Page,
  name: string,
  options: HostEventOptions<P> = {},
): Promise<P> {
  const method = name.startsWith('event.') ? name : `event.${name}`;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const deadline = Date.now() + timeoutMs;
  const listener = (await relay(page, { op: 'listen', timeoutMs }, 'session.hello')) as number;
  try {
    await options.trigger?.();
    let from = 0;
    for (;;) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new BridgeError('timeout', `${method} did not arrive within ${String(timeoutMs)} ms`, { method });
      const seen = (await relay(page, { op: 'take', listener, method, from, timeoutMs: remaining }, method)) as (P | null)[];
      from += seen.length;
      const match = seen.find((payload): payload is P => payload !== null && (options.predicate?.(payload) ?? true));
      if (match !== undefined) return match;
    }
  } finally {
    await relay(page, { op: 'stop', listener, timeoutMs: 5_000 }, method).catch(() => undefined);
  }
}
