import type { BridgeError } from '../protocol/errors.js';
import type { ServerNotification, StatePatchParams, StateResumeParams, StateSnapshotParams } from '../protocol/messages.js';
import type { BridgeClient } from './BridgeClient.js';
import { applyPatch } from './jsonPatch.js';

export interface StateInfo {
  readonly path: string;
  readonly epoch: string;
  readonly seq: number;
}

export type StateListener<T = unknown> = (value: T, info: StateInfo) => void;

export interface StateMirrorOptions {
  /** Called when a subscribe or re-sync call fails; the path keeps its last value. */
  readonly onError?: (error: BridgeError, path: string) => void;
}

interface Entry {
  readonly listeners: Set<StateListener<never>>;
  value: unknown;
  epoch: string;
  seq: number;
  hasValue: boolean;
  /** Waiting for a snapshot after a gap: patches are dropped until it arrives. */
  awaitingSnapshot: boolean;
}

/**
 * The client's copy of the host's state paths (PROTOCOL.md section 5): a snapshot, then RFC 6902 patches applied in
 * seq order. A gap or a patch that fails asks for a fresh snapshot. Values are replaced, never mutated, so a
 * listener can compare by reference.
 */
export class StateMirror {
  readonly #client: BridgeClient;
  readonly #options: StateMirrorOptions;
  readonly #entries = new Map<string, Entry>();
  readonly #stop: () => void;

  constructor(client: BridgeClient, options: StateMirrorOptions = {}) {
    this.#client = client;
    this.#options = options;
    this.#stop = client.onNotification((notification) => { this.#receive(notification); });
  }

  /** Calls `listener` with the path's value now (if held) and on every change; returns a function that stops it. */
  subscribe<T = unknown>(path: string, listener: StateListener<T>): () => void {
    let entry = this.#entries.get(path);
    if (!entry) {
      entry = { listeners: new Set(), value: undefined, epoch: '', seq: 0, hasValue: false, awaitingSnapshot: true };
      this.#entries.set(path, entry);
      this.#requestSnapshot([path]);
    } else if (entry.hasValue) {
      listener(entry.value as T, { path, epoch: entry.epoch, seq: entry.seq });
    }
    const held = entry;
    held.listeners.add(listener);
    return () => {
      held.listeners.delete(listener);
      if (held.listeners.size > 0 || this.#entries.get(path) !== held) return;
      this.#entries.delete(path);
      if (this.#client.connected) this.#client.call('state.unsubscribe', { paths: [path] }).catch(() => undefined);
    };
  }

  /** The path's current value, or undefined before its first snapshot. */
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public API: callers name the value's type
  get<T = unknown>(path: string): T | undefined {
    return this.#entries.get(path)?.value as T | undefined;
  }

  /** Every subscribed path. */
  get paths(): readonly string[] {
    return [...this.#entries.keys()];
  }

  /** The `state.resume` params for the in-sync paths, or undefined when there are none. */
  resumeParams(): StateResumeParams | undefined {
    let epoch: string | undefined;
    const paths: Record<string, number> = {};
    for (const [path, entry] of this.#entries) {
      if (!entry.hasValue || entry.awaitingSnapshot) continue;
      epoch ??= entry.epoch;
      paths[path] = entry.seq;
    }
    return epoch === undefined ? undefined : { epoch, paths };
  }

  /** Asks for a fresh snapshot of every subscribed path (after a reconnect without resume). */
  resubscribeAll(): void {
    const paths = this.paths;
    for (const entry of this.#entries.values()) entry.awaitingSnapshot = true;
    if (paths.length > 0) this.#requestSnapshot(paths);
  }

  dispose(): void {
    this.#stop();
    this.#entries.clear();
  }

  #receive(notification: ServerNotification): void {
    if (notification.method === 'state.snapshot') this.#snapshot(notification.params);
    else if (notification.method === 'state.patch') this.#patch(notification.params);
  }

  #snapshot({ path, epoch, seq, value }: StateSnapshotParams): void {
    const entry = this.#entries.get(path);
    if (!entry) return;
    Object.assign(entry, { value, epoch, seq, hasValue: true, awaitingSnapshot: false });
    this.#emit(path, entry);
  }

  #patch({ path, seq, ops }: StatePatchParams): void {
    const entry = this.#entries.get(path);
    if (!entry || !entry.hasValue || entry.awaitingSnapshot || seq <= entry.seq) return;
    if (seq !== entry.seq + 1) {
      this.#resync(path, entry);
      return;
    }
    try {
      entry.value = applyPatch(entry.value, ops);
    } catch {
      this.#resync(path, entry);
      return;
    }
    entry.seq = seq;
    this.#emit(path, entry);
  }

  #resync(path: string, entry: Entry): void {
    entry.awaitingSnapshot = true;
    this.#requestSnapshot([path]);
  }

  #requestSnapshot(paths: readonly string[]): void {
    if (!this.#client.connected) return;
    this.#client.call('state.subscribe', { paths }).catch((error: unknown) => {
      for (const path of paths) this.#options.onError?.(error as BridgeError, path);
    });
  }

  #emit(path: string, entry: Entry): void {
    const info: StateInfo = { path, epoch: entry.epoch, seq: entry.seq };
    for (const listener of [...entry.listeners]) (listener as StateListener)(entry.value, info);
  }
}
