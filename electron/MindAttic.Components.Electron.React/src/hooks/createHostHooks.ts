import type { ConnectionCallOptions } from "@mindattic/electron-bridge";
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
import { useHostCall, type HostCall } from "./useHostCall.js";
import { useHostEvent } from "./useHostEvent.js";
import { useHostState } from "./useHostState.js";

export interface HostHooks<C extends ContractSpec> {
  useHostState<P extends StatePath<C>>(path: P): StateOf<C, P> | undefined;
  useHostState<P extends StatePath<C>>(path: P, fallback: StateOf<C, P>): StateOf<C, P>;
  useHostCall<M extends MethodName<C>>(method: M, defaults?: ConnectionCallOptions): HostCall<ParamsOf<C, M>, ResultOf<C, M>>;
  useHostEvent<E extends EventName<C>>(name: E, handler: (payload: EventOf<C, E>) => void): void;
}

/**
 * The host hooks typed by the app's contract: `export const { useHostState, useHostCall } = createHostHooks(contract)`
 * makes a wrong path, method, params or event fail tsc. Pass the same contract to <BridgeProvider contract>.
 */
export function createHostHooks<const C extends ContractSpec>(_contract: C): HostHooks<C> {
  return {
    useHostState: useHostState as HostHooks<C>["useHostState"],
    useHostCall: useHostCall as HostHooks<C>["useHostCall"],
    useHostEvent: useHostEvent as HostHooks<C>["useHostEvent"],
  };
}
