import { CloseCode, MIN_PROTOCOL_VERSION, PROTOCOL_VERSION, RpcErrorCode } from '@mindattic/electron-bridge';

/** Close code 1006: the socket dropped with no close frame. FakeHost cuts the connection without a handshake. */
export const DROPPED = 1006;

export interface FaultOptions {
  /** How many matching frames the fault applies to before it lapses. Default every one until cleared. */
  readonly times?: number;
}

export interface WrongVersionOptions extends FaultOptions {
  /** The version the hello result names. Default one past this package's protocol. */
  readonly protocolVersion?: number;
  /** Refuse the hello with close 4426 instead of answering it with another version. */
  readonly close?: boolean;
}

export interface FaultError {
  readonly code: number;
  readonly message?: string;
  readonly data?: unknown;
}

/** A fault that is armed; `clear()` disarms it early. */
export interface ArmedFault {
  clear(): void;
}

/** What a fault can do with one client frame. */
export interface FaultRoute {
  readonly connection: number;
  /** Passes the frame on to the host. */
  forward(): void;
  /** Answers the client in the host's place. */
  answer(message: object): void;
  /** Closes the connection from the host's side; `DROPPED` cuts it without a close frame. */
  close(code: number, reason: string): void;
}

type Action = (id: number | undefined, route: FaultRoute) => void;

interface Rule {
  readonly method: string;
  readonly action: Action;
  remaining: number;
}

/**
 * The faults a FakeHost injects, each matched by method name (`session.hello` and `state.resume` included), so a
 * test can drive the client's timeout, error, reconnect and version paths. The first armed rule that matches a frame
 * handles it; frames no rule matches reach the host.
 */
export class Faults {
  readonly #rules: Rule[] = [];
  /** Hello request ids per connection whose result goes out with another protocol version. */
  readonly #versionRewrites = new Map<number, { id: number; protocolVersion: number }>();

  /** Holds `method` for `ms` before the host sees it. */
  delay(method: string, ms: number, options?: FaultOptions): ArmedFault {
    return this.#arm(method, options, (_id, route) => void setTimeout(() => { route.forward(); }, ms));
  }

  /** Answers `method` with this error; the host never sees it. */
  fail(method: string, error: FaultError, options?: FaultOptions): ArmedFault {
    return this.#arm(method, options, (id, route) => {
      if (id === undefined) return;
      const { code, message = 'Injected fault.', data } = error;
      route.answer({ jsonrpc: '2.0', id, error: data === undefined ? { code, message } : { code, message, data } });
    });
  }

  /** Swallows `method`: no answer ever comes, so the client's timeout fires (or its hello timeout, for `session.hello`). */
  noAnswer(method: string, options?: FaultOptions): ArmedFault {
    return this.#arm(method, options, () => undefined);
  }

  /** Drops the socket when `method` arrives, with no close frame (1006), so the client reconnects. */
  dropOn(method: string, options?: FaultOptions): ArmedFault {
    return this.#arm(method, options, (_id, route) => { route.close(DROPPED, ''); });
  }

  /** Answers `state.resume` with an error (default 1004 refused), so the client falls back to fresh snapshots. */
  refuseResume(error: FaultError = { code: RpcErrorCode.refused, message: 'Resume refused.' }, options?: FaultOptions): ArmedFault {
    return this.fail('state.resume', error, options);
  }

  /** Answers `session.hello` with another protocol version, or closes it with 4426 when `close` is set. */
  wrongVersion(options: WrongVersionOptions = {}): ArmedFault {
    const protocolVersion = options.protocolVersion ?? PROTOCOL_VERSION + 1;
    return this.#arm('session.hello', options, (id, route) => {
      if (options.close || id === undefined) {
        route.close(CloseCode.protocolMismatch, JSON.stringify({ protocolVersion, minProtocolVersion: Math.min(MIN_PROTOCOL_VERSION, protocolVersion) }));
        return;
      }
      this.#versionRewrites.set(route.connection, { id, protocolVersion });
      route.forward();
    });
  }

  /** Disarms every fault. */
  clear(): void {
    this.#rules.length = 0;
  }

  /** @internal FakeHost routes each client frame through here. */
  route(method: string | undefined, id: number | undefined, route: FaultRoute): void {
    const rule = method === undefined ? undefined : this.#rules.find((candidate) => candidate.method === method);
    if (!rule) {
      route.forward();
      return;
    }
    if (--rule.remaining <= 0) this.#rules.splice(this.#rules.indexOf(rule), 1);
    rule.action(id, route);
  }

  /** @internal FakeHost passes each host message through here before the client gets it. */
  rewrite(connection: number, message: Record<string, unknown>): Record<string, unknown> {
    const pending = this.#versionRewrites.get(connection);
    if (!pending || message.id !== pending.id) return message;
    this.#versionRewrites.delete(connection);
    const result = message.result;
    if (typeof result !== 'object' || result === null) return message;
    return { ...message, result: { ...result, protocolVersion: pending.protocolVersion } };
  }

  #arm(method: string, options: FaultOptions | undefined, action: Action): ArmedFault {
    const rule: Rule = { method, action, remaining: options?.times ?? Infinity };
    this.#rules.push(rule);
    return {
      clear: () => {
        const index = this.#rules.indexOf(rule);
        if (index >= 0) this.#rules.splice(index, 1);
      },
    };
  }
}
