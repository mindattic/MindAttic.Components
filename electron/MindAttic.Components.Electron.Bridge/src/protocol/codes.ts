/** JSON-RPC error codes on the wire (PROTOCOL.md section 10). */
export const RpcErrorCode = {
  parseError: -32700,
  invalidRequest: -32600,
  methodNotFound: -32601,
  invalidParams: -32602,
  internal: -32603,
  cancelled: -32800,
  hostUnavailable: 1001,
  notFound: 1002,
  conflict: 1003,
  refused: 1004,
  busy: 1005,
  forbidden: 1006,
} as const;

export type RpcErrorName = keyof typeof RpcErrorCode;
export type RpcErrorCodeValue = (typeof RpcErrorCode)[RpcErrorName];

/** The first code an app may define for its own errors. */
export const APP_ERROR_CODE_MIN = 2000;

/** WebSocket close codes (PROTOCOL.md sections 3 and 9). */
export const CloseCode = {
  normal: 1000,
  goingAway: 1001,
  unsupportedData: 1003,
  tooBig: 1009,
  keepaliveTimeout: 1011,
  serviceRestart: 1012,
  badHello: 4400,
  unauthorized: 4401,
  helloTimeout: 4408,
  protocolMismatch: 4426,
  tooFarBehind: 4429,
} as const;

export type CloseCodeName = keyof typeof CloseCode;
export type CloseCodeValue = (typeof CloseCode)[CloseCodeName];

/** What the client does after a close (PROTOCOL.md section 9). */
export type CloseAction = 'stay-closed' | 'down' | 'reconnect';

export function closeAction(code: number): CloseAction {
  switch (code) {
    case CloseCode.normal:
      return 'stay-closed';
    case CloseCode.goingAway:
    case CloseCode.badHello:
    case CloseCode.unauthorized:
    case CloseCode.protocolMismatch:
      return 'down';
    default:
      return 'reconnect';
  }
}

export function rpcErrorName(code: number): RpcErrorName | undefined {
  for (const [name, value] of Object.entries(RpcErrorCode)) {
    if (value === code) return name as RpcErrorName;
  }
  return undefined;
}
