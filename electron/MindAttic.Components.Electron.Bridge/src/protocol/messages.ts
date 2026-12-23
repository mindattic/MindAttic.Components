import type { Capability } from './capabilities.js';

// ---- JSON-RPC 2.0 envelope (PROTOCOL.md section 1) ----

export type JsonRpcId = number;

export interface RpcRequest<P = Record<string, unknown>> {
  readonly jsonrpc: '2.0';
  readonly id: JsonRpcId;
  readonly method: string;
  readonly params: P;
}

export interface RpcNotification<P = Record<string, unknown>> {
  readonly jsonrpc: '2.0';
  readonly method: string;
  readonly params: P;
}

export interface RpcError {
  readonly code: number;
  readonly message: string;
  readonly data?: unknown;
}

export interface RpcSuccess<R = unknown> {
  readonly jsonrpc: '2.0';
  readonly id: JsonRpcId;
  readonly result: R;
}

export interface RpcFailure {
  readonly jsonrpc: '2.0';
  /** `null` for a parse error or a rejected batch. */
  readonly id: JsonRpcId | null;
  readonly error: RpcError;
}

export type RpcResponse<R = unknown> = RpcSuccess<R> | RpcFailure;

/** Anything the client sends; responses only on Main's own connection (section 4.1). */
export type ClientMessage = RpcRequest | RpcNotification<CancelParams> | RpcResponse;

/** Anything the host sends; requests and `$/cancel` only on Main's own connection (section 4.1). */
export type ServerMessage = RpcResponse | ServerNotification | RpcRequest | RpcNotification<CancelParams>;

// ---- session.hello (section 3) ----

export interface HelloParams {
  /** Required on the wire; omitted by a renderer on the desktop transport and added by Main's relay. */
  readonly token?: string;
  readonly protocolVersion: number;
  readonly client: string;
  readonly clientVersion: string;
  readonly capabilities: readonly string[];
  /** The caller's role, e.g. `electron`, `chathost`, `test`; hosts that check roles read it (section 3). */
  readonly role?: string;
}

export interface HelloResult {
  readonly protocolVersion: number;
  readonly minProtocolVersion: number;
  readonly host: string;
  readonly hostVersion: string;
  readonly pid: number;
  readonly sessionId: string;
  readonly epoch: string;
  readonly capabilities: readonly string[];
}

// ---- calls (section 4) ----

export interface CancelParams {
  readonly id: JsonRpcId;
}

// ---- state (sections 5 and 6) ----

export type JsonPatchOp =
  | { readonly op: 'add'; readonly path: string; readonly value: unknown }
  | { readonly op: 'remove'; readonly path: string }
  | { readonly op: 'replace'; readonly path: string; readonly value: unknown }
  | { readonly op: 'move'; readonly from: string; readonly path: string }
  | { readonly op: 'copy'; readonly from: string; readonly path: string }
  | { readonly op: 'test'; readonly path: string; readonly value: unknown };

export interface StateSubscribeParams {
  readonly paths: readonly string[];
}

export interface StateSubscribeResult {
  readonly paths: readonly string[];
}

export interface StateUnsubscribeParams {
  readonly paths: readonly string[];
}

export type StateUnsubscribeResult = Record<string, never>;

export interface StateResumeParams {
  readonly epoch: string;
  /** The last seq the client holds, per path. */
  readonly paths: Readonly<Record<string, number>>;
}

export interface StateResumeResult {
  readonly replayed: readonly string[];
  readonly snapshots: readonly string[];
}

export interface StateSnapshotParams<T = unknown> {
  readonly path: string;
  readonly epoch: string;
  readonly seq: number;
  readonly value: T;
}

export interface StatePatchParams {
  readonly path: string;
  readonly seq: number;
  readonly ops: readonly JsonPatchOp[];
}

// ---- shutdown (section 8) ----

export interface HostShutdownParams {
  readonly reason?: string;
}

export type HostShutdownResult = Record<string, never>;

export interface HostShuttingDownParams {
  readonly reason: string;
  readonly restart: boolean;
}

// ---- method and notification maps ----

/** Protocol-reserved requests: params, result and the capability each needs. */
export interface ProtocolMethods {
  'session.hello': { params: HelloParams; result: HelloResult; capability: never };
  'state.subscribe': { params: StateSubscribeParams; result: StateSubscribeResult; capability: 'state' };
  'state.unsubscribe': { params: StateUnsubscribeParams; result: StateUnsubscribeResult; capability: 'state' };
  'state.resume': { params: StateResumeParams; result: StateResumeResult; capability: 'state.resume' };
  'host.shutdown': { params: HostShutdownParams; result: HostShutdownResult; capability: 'shutdown' };
}

export type ProtocolMethod = keyof ProtocolMethods;

export const METHOD_CAPABILITY: Readonly<Record<ProtocolMethod, Capability | undefined>> = {
  'session.hello': undefined,
  'state.subscribe': 'state',
  'state.unsubscribe': 'state',
  'state.resume': 'state.resume',
  'host.shutdown': 'shutdown',
};

/** Protocol-reserved notifications from the host. `event.<name>` notifications are an app's own. */
export interface ProtocolNotifications {
  'state.snapshot': StateSnapshotParams;
  'state.patch': StatePatchParams;
  'host.shuttingDown': HostShuttingDownParams;
}

export const EVENT_PREFIX = 'event.';
export const CANCEL_METHOD = '$/cancel';

export type ServerNotification =
  | { readonly jsonrpc: '2.0'; readonly method: 'state.snapshot'; readonly params: StateSnapshotParams }
  | { readonly jsonrpc: '2.0'; readonly method: 'state.patch'; readonly params: StatePatchParams }
  | { readonly jsonrpc: '2.0'; readonly method: 'host.shuttingDown'; readonly params: HostShuttingDownParams }
  | { readonly jsonrpc: '2.0'; readonly method: `event.${string}`; readonly params: Record<string, unknown> };

// ---- discovery and token handoff (section 2) ----

/** `%LOCALAPPDATA%\MindAttic\<App>\uihost.json`. */
export interface DiscoveryFile {
  readonly protocolVersion: number;
  readonly minProtocolVersion: number;
  readonly host: string;
  readonly hostVersion: string;
  readonly pid: number;
  readonly startedAt: string;
  readonly port: number;
  readonly path: string;
  readonly epoch: string;
  /** `sha256:<lowercase hex>` of the token; never the token. */
  readonly tokenHash: string;
}

export const TOKEN_ENV_VAR = 'MINDATTIC_UIHOST_TOKEN';
export const PORT_ENV_VAR = 'MINDATTIC_UIHOST_PORT';
export const DISCOVERY_FILE_NAME = 'uihost.json';
export const TOKEN_FILE_NAME = 'uihost.token';
export const BRIDGE_PATH = '/bridge';
export const SESSION_TOKEN_PATH = '/bridge/session';

/** The browser transport's `POST /bridge/session` answer. */
export interface SessionTokenResponse {
  readonly token: string;
  readonly expiresInSeconds: number;
}

// ---- guards ----

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isResponse(message: unknown): message is RpcResponse {
  return isObject(message) && 'id' in message && ('result' in message || 'error' in message);
}

export function isRequest(message: unknown): message is RpcRequest {
  return isObject(message) && typeof message.id === 'number' && typeof message.method === 'string';
}

export function isFailure(message: RpcResponse): message is RpcFailure {
  return 'error' in message;
}

export function isNotification(message: unknown): message is ServerNotification {
  return isObject(message) && !('id' in message) && typeof message.method === 'string';
}

export function isEventMethod(method: string): method is `event.${string}` {
  return method.startsWith(EVENT_PREFIX) && method.length > EVENT_PREFIX.length;
}
