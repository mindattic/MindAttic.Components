import { EVENT_PREFIX, isEventMethod } from '../protocol/messages.js';
import type { BridgeClient } from './BridgeClient.js';

export type EventListener<T = Record<string, unknown>> = (payload: T, name: string) => void;

/** Delivers the host's named events (`event.<name>` notifications, PROTOCOL.md section 7) to listeners by name. */
export class BridgeEvents {
  readonly #listeners = new Map<string, Set<EventListener<never>>>();
  readonly #any = new Set<EventListener>();
  readonly #stop: () => void;

  constructor(client: BridgeClient) {
    this.#stop = client.onNotification((notification) => {
      if (!isEventMethod(notification.method)) return;
      const name = notification.method.slice(EVENT_PREFIX.length);
      const payload = notification.params as Record<string, unknown>;
      for (const listener of [...(this.#listeners.get(name) ?? [])]) (listener as EventListener)(payload, name);
      for (const listener of [...this.#any]) listener(payload, name);
    });
  }

  /** Calls `listener` for every event named `name`; returns a function that stops it. */
  on<T = Record<string, unknown>>(name: string, listener: EventListener<T>): () => void {
    let set = this.#listeners.get(name);
    if (!set) this.#listeners.set(name, (set = new Set()));
    set.add(listener as EventListener<never>);
    return () => {
      set.delete(listener as EventListener<never>);
      if (set.size === 0) this.#listeners.delete(name);
    };
  }

  /** Calls `listener` for every event. */
  onAny(listener: EventListener): () => void {
    this.#any.add(listener);
    return () => this.#any.delete(listener);
  }

  dispose(): void {
    this.#stop();
    this.#listeners.clear();
    this.#any.clear();
  }
}
