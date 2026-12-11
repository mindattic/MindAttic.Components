import type { JsonPatchOp } from '../protocol/messages.js';
import { diff } from './jsonPatchDiff.js';

/** The patches a host keeps per path for `state.resume` (PROTOCOL.md section 6). */
export const DEFAULT_PATCH_WINDOW = 256;

const PATH_PATTERN = /^[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)*$/;

export interface StateChange {
  readonly path: string;
  readonly seq: number;
  readonly ops: readonly JsonPatchOp[];
  readonly value: unknown;
}

interface Entry {
  value: unknown;
  seq: number;
  readonly history: StateChange[];
}

/**
 * The host's named state paths: each holds a JSON value and a gapless seq that starts at 1, and every change is
 * diffed into one RFC 6902 patch. Values are copied as JSON on the way in, so later changes to the caller's object
 * do not leak in.
 */
export class StateStore {
  readonly #entries = new Map<string, Entry>();
  readonly #listeners = new Set<(change: StateChange) => void>();
  readonly #patchWindow: number;

  constructor(patchWindow = DEFAULT_PATCH_WINDOW) {
    this.#patchWindow = patchWindow;
  }

  has(path: string): boolean {
    return this.#entries.has(path);
  }

  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- callers name the value's type
  get<T = unknown>(path: string): T | undefined {
    return this.#entries.get(path)?.value as T | undefined;
  }

  /** The value and seq of `path`, for a `state.snapshot`. */
  snapshot(path: string): { value: unknown; seq: number } | undefined {
    const entry = this.#entries.get(path);
    return entry && { value: entry.value, seq: entry.seq };
  }

  /** Sets `path`. A new path starts at seq 1; a change bumps the seq by one and notifies; an equal value does nothing. */
  set(path: string, value: unknown): void {
    if (!PATH_PATTERN.test(path)) throw new Error(`${path} is not a state path (segments of [A-Za-z0-9_-] joined by dots).`);
    const next = toJson(value);
    const entry = this.#entries.get(path);
    if (!entry) {
      this.#entries.set(path, { value: next, seq: 1, history: [] });
      return;
    }
    const ops = diff(entry.value, next);
    if (ops.length === 0) return;
    entry.value = next;
    entry.seq += 1;
    const change: StateChange = { path, seq: entry.seq, ops, value: next };
    entry.history.push(change);
    if (entry.history.length > this.#patchWindow) entry.history.shift();
    for (const listener of [...this.#listeners]) listener(change);
  }

  /** Sets `path` to what `change` returns for its current value. Return a new value; do not mutate the old one. */
  update<T>(path: string, change: (current: T | undefined) => T): void {
    this.set(path, change(this.get<T>(path)));
  }

  /** The patches after `seq`, in order, or undefined when the window no longer holds all of them. */
  patchesSince(path: string, seq: number): readonly StateChange[] | undefined {
    const entry = this.#entries.get(path);
    if (!entry || seq > entry.seq || seq < 1) return undefined;
    if (seq === entry.seq) return [];
    const first = entry.history[0];
    if (!first || first.seq > seq + 1) return undefined;
    return entry.history.filter((change) => change.seq > seq);
  }

  onChange(listener: (change: StateChange) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }
}

function toJson(value: unknown): unknown {
  return value === undefined ? null : (JSON.parse(JSON.stringify(value)) as unknown);
}
