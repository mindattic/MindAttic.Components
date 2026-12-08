import type { ConnectionCallOptions, ConnectionStatus } from "@mindattic/electron-bridge";
import type {
  ContractSpec,
  EventName,
  EventOf,
  MethodName,
  ParamsOf,
  ResultOf,
  StateOf,
  StatePath,
} from "@mindattic/electron-bridge/contract";
import { useConnectionState } from "./useConnectionState.js";
import { useBackendCall, type HostCall } from "./useHostCall.js";
import { useBackendEvent } from "./useHostEvent.js";
import { useBackendState } from "./useHostState.js";

export interface HostHooks<C extends ContractSpec> {
  useHostState<P extends StatePath<C>>(path: P): StateOf<C, P> | undefined;
  useHostState<P extends StatePath<C>>(path: P, fallback: StateOf<C, P>): StateOf<C, P>;
  useHostCall<M extends MethodName<C>>(method: M, defaults?: ConnectionCallOptions): HostCall<ParamsOf<C, M>, ResultOf<C, M>>;
  useHostEvent<E extends EventName<C>>(name: E, handler: (payload: EventOf<C, E>) => void): void;
  /** The bound backend's connection status. */
  useConnectionState(): ConnectionStatus;
}

export interface HostHooksOptions {
  /**
   * The backend the hooks talk to: the name of its BridgeProvider (`mountApp({ bridges })` names them after Main's
   * `createApp({ backends })`). Default: the nearest BridgeProvider.
   */
  readonly backend?: string;
}

/**
 * The host hooks typed by the app's contract: `export const { useHostState, useHostCall } = createHostHooks(contract)`
 * makes a wrong path, method, params or event fail tsc. Pass the same contract to <BridgeProvider contract>. With
 * several backends, bind each contract's hooks to its backend: `createHostHooks(chatContract, { backend: "chat" })`.
 */
export function createHostHooks<const C extends ContractSpec>(_contract: C, { backend }: HostHooksOptions = {}): HostHooks<C> {
  return {
    useHostState: ((path: string, fallback?: unknown) => useBackendState(backend, path, fallback)) as HostHooks<C>["useHostState"],
    useHostCall: ((method: string, defaults?: ConnectionCallOptions) => useBackendCall(backend, method, defaults)) as HostHooks<C>["useHostCall"],
    useHostEvent: ((name: string, handler: (payload: never) => void) => useBackendEvent(backend, name, handler)) as HostHooks<C>["useHostEvent"],
    useConnectionState: () => useConnectionState(backend),
  };
}
