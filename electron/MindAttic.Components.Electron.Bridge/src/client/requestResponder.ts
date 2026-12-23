import { RpcErrorCode, type RpcErrorName } from '../protocol/codes.js';
import { BridgeError, isBridgeError } from '../protocol/errors.js';
import { DEFAULT_MAX_FRAME_BYTES, utf8ByteLength } from '../protocol/frames.js';
import type { JsonRpcId, RpcError, RpcRequest } from '../protocol/messages.js';

/**
 * Answers one request from the host with its result (`undefined` is sent as `null`). A thrown BridgeError named after a
 * wire error (`refused`, `notFound`, ...) is answered with that code, anything else as `internal`. `signal` aborts when
 * the host cancels or gives up, or the connection closes.
 */
export type HostRequestHandler = (method: string, params: Record<string, unknown>, signal: AbortSignal) => unknown;

/** Answers the host's requests on one connection (PROTOCOL.md section 4.1): one response per request, none after `close`. */
export class RequestResponder {
  readonly #handler: HostRequestHandler;
  readonly #send: (text: string) => void;
  readonly #running = new Map<JsonRpcId, AbortController>();
  #closed = false;

  constructor(handler: HostRequestHandler, send: (text: string) => void) {
    this.#handler = handler;
    this.#send = send;
  }

  answer(request: RpcRequest): void {
    if (this.#closed) return;
    const { id, method } = request;
    if (this.#running.has(id)) {
      this.#fail(id, { code: RpcErrorCode.invalidRequest, message: `The id ${String(id)} is already in flight.` });
      return;
    }
    const params: unknown = request.params;
    if (typeof params !== 'object' || params === null || Array.isArray(params)) {
      this.#fail(id, { code: RpcErrorCode.invalidParams, message: 'params must be an object.', data: { fields: [] } });
      return;
    }
    const abort = new AbortController();
    this.#running.set(id, abort);
    void this.#run(id, method, request.params, abort);
  }

  /** `$/cancel` from the host; an unknown or answered id is ignored. */
  cancel(params: unknown): void {
    const id = typeof params === 'object' && params !== null ? (params as { id?: unknown }).id : undefined;
    if (typeof id === 'number') this.#running.get(id)?.abort(new BridgeError('cancelled', 'The host cancelled the request.'));
  }

  /** The connection closed: aborts every running handler and sends nothing more. */
  close(): void {
    this.#closed = true;
    const running = [...this.#running.values()];
    this.#running.clear();
    for (const abort of running) abort.abort(new BridgeError('connectionClosed', 'The host connection closed.'));
  }

  async #run(id: JsonRpcId, method: string, params: Record<string, unknown>, abort: AbortController): Promise<void> {
    try {
      const result = await this.#handler(method, params, abort.signal);
      const text = JSON.stringify({ jsonrpc: '2.0', id, result: result ?? null });
      // The transport closes on an oversized frame; one bad answer must not end the connection.
      if (utf8ByteLength(text) > DEFAULT_MAX_FRAME_BYTES) throw new Error(`The answer to ${method} is over the frame size limit.`);
      if (!this.#closed) this.#send(text);
    } catch (error) {
      this.#fail(id, abort.signal.aborted ? { code: RpcErrorCode.cancelled, message: 'Cancelled.' } : wireError(error));
    } finally {
      this.#running.delete(id);
    }
  }

  #fail(id: JsonRpcId, error: RpcError): void {
    if (this.#closed) return;
    let text: string;
    try {
      text = JSON.stringify({ jsonrpc: '2.0', id, error });
    } catch {
      text = JSON.stringify({ jsonrpc: '2.0', id, error: { code: error.code, message: error.message } });
    }
    this.#send(text);
  }
}

function wireError(error: unknown): RpcError {
  const message = error instanceof Error ? error.message : String(error);
  if (!isBridgeError(error)) return { code: RpcErrorCode.internal, message };
  const code = error.rpcCode ?? (RpcErrorCode as Partial<Record<string, number>>)[error.code as RpcErrorName] ?? RpcErrorCode.internal;
  return { code, message, ...(error.data === undefined ? {} : { data: error.data }) };
}
