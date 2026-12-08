import { CloseCode, rpcErrorName, type RpcErrorName } from './codes.js';
import type { RpcError } from './messages.js';

/** Client-side failures that never appear on the wire (PROTOCOL.md section 10). */
export type LocalErrorName =
  | 'timeout'
  | 'notConnected'
  | 'connectionClosed'
  | 'protocolMismatch'
  | 'unauthorized'
  | 'badHello'
  | 'capabilityMissing';

/** Every `BridgeError.code`: a wire error by name, a client-side failure, or `remote` for an app's own code. */
export type BridgeErrorCode = RpcErrorName | LocalErrorName | 'remote';

export interface BridgeErrorInit {
  readonly data?: unknown;
  readonly method?: string | undefined;
  readonly rpcCode?: number | undefined;
  readonly cause?: unknown;
}

/** The one error type every Bridge failure rejects with. */
export class BridgeError extends Error {
  override readonly name = 'BridgeError';
  readonly code: BridgeErrorCode;
  readonly data: unknown;
  readonly method: string | undefined;
  /** The numeric wire code, when the error came from the host. */
  readonly rpcCode: number | undefined;

  constructor(code: BridgeErrorCode, message: string, init: BridgeErrorInit = {}) {
    super(message, init.cause === undefined ? undefined : { cause: init.cause });
    this.code = code;
    this.data = init.data;
    this.method = init.method;
    this.rpcCode = init.rpcCode;
  }

  /** Builds the error for a wire `error` object answering `method`. */
  static fromRpc(error: RpcError, method?: string): BridgeError {
    return new BridgeError(rpcErrorName(error.code) ?? 'remote', error.message, {
      data: error.data,
      method,
      rpcCode: error.code,
    });
  }

  /** Builds the error for a close during or after hello; `undefined` when the code is not an error of its own. */
  static fromClose(code: number, reason: string): BridgeError | undefined {
    switch (code) {
      case CloseCode.unauthorized:
        return new BridgeError('unauthorized', 'The host refused the token.', { data: { code, reason } });
      case CloseCode.badHello:
        return new BridgeError('badHello', 'The host refused the hello.', { data: { code, reason } });
      case CloseCode.protocolMismatch:
        return new BridgeError('protocolMismatch', 'The host does not speak this protocol version.', {
          data: { code, reason, ...parseVersionReason(reason) },
        });
      default:
        return undefined;
    }
  }
}

export function isBridgeError(value: unknown): value is BridgeError {
  return value instanceof BridgeError;
}

function parseVersionReason(reason: string): { protocolVersion?: number; minProtocolVersion?: number } {
  try {
    const parsed: unknown = JSON.parse(reason);
    if (typeof parsed === 'object' && parsed !== null) {
      const { protocolVersion, minProtocolVersion } = parsed as Record<string, unknown>;
      return {
        ...(typeof protocolVersion === 'number' ? { protocolVersion } : {}),
        ...(typeof minProtocolVersion === 'number' ? { minProtocolVersion } : {}),
      };
    }
  } catch {
    // The reason is free text when it is not the documented JSON.
  }
  return {};
}
