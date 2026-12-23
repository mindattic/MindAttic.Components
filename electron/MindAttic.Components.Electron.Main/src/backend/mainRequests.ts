import { DEFAULT_BACKEND, BridgeError } from "@mindattic/electron-bridge";
import type { BrowserWindow } from "electron";

/** What a handler knows about the request besides its params. */
export interface MainRequestContext {
  /** The supervised backend that asked. */
  readonly backend: string;
  readonly method: string;
  /** Aborts when the backend cancels or stops waiting, or its connection closes: close a dialog, drop the work. */
  readonly signal: AbortSignal;
  /** The app's main window (a dialog's parent), when one is open. */
  readonly window: BrowserWindow | undefined;
}

/**
 * Answers one method: the returned value (or promise) is the result, which must survive JSON; nothing is sent as null.
 * `params` is what the backend sent, so check it. Throw `new BridgeError("refused", "...")` (or another wire error name)
 * for a typed error; any other error reaches the backend as `internal` with its message.
 */
export type MainRequestHandler = (params: Record<string, unknown>, context: MainRequestContext) => unknown;

/** One of `mainRequests`: a handler for the `"default"` backend, or for the one named. */
export type MainRequestSpec = MainRequestHandler | { readonly backend: string; readonly handle: MainRequestHandler };

/** Prefixes an app's requests may not use: the protocol's own, and `main.` for the kit's. */
const RESERVED = ["session.", "state.", "host.", "event.", "main."];
const METHOD_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+)+$/;

/** Throws when an app's `mainRequests` names a bad or reserved method, or a backend Main does not supervise. */
export function assertMainRequests(requests: Readonly<Record<string, MainRequestSpec>>, supervised: (backend: string) => boolean): void {
  for (const [method, spec] of Object.entries(requests)) {
    if (!METHOD_PATTERN.test(method) || RESERVED.some((prefix) => method.startsWith(prefix))) {
      throw new Error(`createApp: main request "${method}" must be dotted, like "gallery.file.pick", and not start with a reserved prefix.`);
    }
    const backend = typeof spec === "function" ? DEFAULT_BACKEND : spec.backend;
    if (!supervised(backend)) throw new Error(`createApp: main request "${method}" needs a supervised backend "${backend}".`);
  }
}

/** The methods Main answers, by backend. A method no one registered for that backend is an error, never a guess. */
export class MainRequestRegistry {
  readonly #handlers = new Map<string, Map<string, MainRequestHandler>>();

  /** Registers one handler; a method has one handler per backend. */
  add(backend: string, method: string, handler: MainRequestHandler): void {
    const methods = this.#handlers.get(backend) ?? new Map<string, MainRequestHandler>();
    if (methods.has(method)) throw new Error(`Main already answers "${method}" for backend "${backend}".`);
    this.#handlers.set(backend, methods.set(method, handler));
  }

  /** Registers an app's `mainRequests`. */
  addAll(requests: Readonly<Record<string, MainRequestSpec>>): void {
    for (const [method, spec] of Object.entries(requests)) {
      if (typeof spec === "function") this.add(DEFAULT_BACKEND, method, spec);
      else this.add(spec.backend, method, spec.handle);
    }
  }

  /** Whether any method is registered for the backend, so Main needs a connection to it. */
  has(backend: string): boolean {
    return this.#handlers.has(backend);
  }

  /** Runs the backend's handler for the request; rejects with `methodNotFound` when there is none. */
  async answer(params: Record<string, unknown>, context: MainRequestContext): Promise<unknown> {
    const handler = this.#handlers.get(context.backend)?.get(context.method);
    if (!handler) {
      throw new BridgeError("methodNotFound", `Main has no handler for ${context.method}.`, { data: { method: context.method } });
    }
    return await handler(params, context);
  }
}
