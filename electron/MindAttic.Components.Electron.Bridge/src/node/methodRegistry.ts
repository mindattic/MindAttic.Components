/** What a method handler gets besides its params. */
export interface MethodContext {
  /** Aborted by `$/cancel` or when the session closes. */
  readonly signal: AbortSignal;
  readonly sessionId: string;
}

/**
 * A host method. Throw a BridgeError to answer a typed error (`new BridgeError('notFound', ...)` answers 1002, a
 * `remote` error answers its `rpcCode`); anything else answers -32603.
 */
export type MethodHandler<P = Record<string, unknown>, R = unknown> = (params: P, context: MethodContext) => R | Promise<R>;

const RESERVED_PREFIXES = ['session.', 'state.', 'host.', 'event.', '$/'];

/** The app's methods by name (PROTOCOL.md section 4). */
export class MethodRegistry {
  readonly #handlers = new Map<string, MethodHandler>();

  /** Registers `name`; a reserved prefix or a second registration of the same name throws. */
  map<P = Record<string, unknown>, R = unknown>(name: string, handler: MethodHandler<P, R>): void {
    if (RESERVED_PREFIXES.some((prefix) => name.startsWith(prefix))) throw new Error(`${name} uses a prefix reserved for the protocol.`);
    if (this.#handlers.has(name)) throw new Error(`${name} is already mapped.`);
    this.#handlers.set(name, handler as MethodHandler);
  }

  get(name: string): MethodHandler | undefined {
    return this.#handlers.get(name);
  }

  get names(): readonly string[] {
    return [...this.#handlers.keys()];
  }
}
