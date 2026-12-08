import type { CallOptions } from '../client/BridgeClient.js';
import type { BridgeEvents } from '../client/events.js';
import type { StateInfo, StateMirror } from '../client/StateMirror.js';
import type { ContractSpec, EventName, EventOf, MethodName, ParamsOf, ResultOf, StateOf, StatePath } from './defineContract.js';

/** Anything that calls host methods: a BridgeClient or a BridgeConnection. */
export interface MethodCaller {
  call<R = unknown>(method: string, params?: object, options?: CallOptions): Promise<R>;
}

export interface TypedClientOptions {
  readonly client: MethodCaller;
  readonly mirror?: StateMirror;
  readonly events?: BridgeEvents;
}

export type TypedMethods<C extends ContractSpec> = {
  readonly [M in MethodName<C>]: (params: ParamsOf<C, M>, options?: CallOptions) => Promise<ResultOf<C, M>>;
};

export interface TypedClient<C extends ContractSpec> {
  readonly contract: C;
  /** One function per method, by wire name: `api.methods['gallery.items.rename']({ itemId, name })`. */
  readonly methods: TypedMethods<C>;
  call<M extends MethodName<C>>(method: M, params: ParamsOf<C, M>, options?: CallOptions): Promise<ResultOf<C, M>>;
  /** Subscribes to a state path through the mirror. */
  state<P extends StatePath<C>>(path: P, listener: (value: StateOf<C, P>, info: StateInfo) => void): () => void;
  /** Listens to an event through BridgeEvents. */
  on<E extends EventName<C>>(name: E, listener: (payload: EventOf<C, E>) => void): () => void;
}

/** A typed view of the client over one contract; wrong method names, params, paths or events fail tsc. */
export function createTypedClient<const C extends ContractSpec>(contract: C, options: TypedClientOptions): TypedClient<C> {
  const call = (method: string, params: object, callOptions: CallOptions = {}) => {
    const timeoutMs = callOptions.timeoutMs ?? contract.methods[method]?.timeoutMs;
    return options.client.call(method, params, timeoutMs === undefined ? callOptions : { ...callOptions, timeoutMs });
  };
  const methods = new Proxy(
    {},
    {
      get: (_target, name) =>
        typeof name === 'string' && Object.hasOwn(contract.methods, name) ? (params: object, callOptions?: CallOptions) => call(name, params, callOptions) : undefined,
      has: (_target, name) => typeof name === 'string' && Object.hasOwn(contract.methods, name),
      ownKeys: () => Object.keys(contract.methods),
      getOwnPropertyDescriptor: (_target, name) =>
        typeof name === 'string' && Object.hasOwn(contract.methods, name) ? { enumerable: true, configurable: true } : undefined,
    },
  ) as TypedMethods<C>;
  return {
    contract,
    methods,
    call: (method, params, callOptions) => call(method, params as object, callOptions) as Promise<never>,
    state: (path, listener) => {
      if (!options.mirror) throw new Error('createTypedClient needs a mirror to subscribe to state.');
      return options.mirror.subscribe(path, listener);
    },
    on: (name, listener) => {
      if (!options.events) throw new Error('createTypedClient needs BridgeEvents to listen to events.');
      return options.events.on(name, (payload) => listener(payload as never));
    },
  };
}
