import {
  BridgeClient,
  BridgeConnection,
  BridgeEvents,
  browserBridgeUrl,
  browserSessionToken,
  DEFAULT_BACKEND,
  ipcTransport,
  StateMirror,
  webSocketTransport,
  type BridgeClientOptions,
  type ReconnectOptions,
} from "@mindattic/electron-bridge";
import { createTypedClient, type ContractSpec, type TypedClient } from "@mindattic/electron-bridge/contract";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { platform } from "../platform/usePlatform.js";

/** Everything the hooks read: the kept-alive connection, its state mirror and its events. */
export interface Bridge {
  /** The backend it reaches: a name from Main's `createApp({ backends })`, or `"default"`. */
  readonly backend: string;
  readonly client: BridgeClient;
  readonly connection: BridgeConnection;
  readonly mirror: StateMirror;
  readonly events: BridgeEvents;
  /** Stops the connection and releases the mirror and events. */
  dispose(): void;
}

export interface CreateBridgeOptions extends Partial<BridgeClientOptions> {
  /** The backend to reach, by its name in Main's `createApp({ backends })`. Default `"default"`. */
  readonly backend?: string;
  /** Backoff and resume options; the mirror is wired in for you. */
  readonly reconnect?: Omit<ReconnectOptions, "mirror">;
}

/**
 * Builds the renderer's Bridge to one backend: a BridgeClient, a StateMirror the connection resumes after every
 * reconnect, BridgeEvents and the BridgeConnection itself. The default transport follows the ShellApi: on desktop the
 * preload's ipcTransport to `backend`; in a browser a WebSocket to `/bridge` on the page's origin with a fresh
 * single-use token from `POST /bridge/session` for each connect. An app with several backends creates one per
 * backend, each reconnecting on its own.
 */
export function createBridge({ backend = DEFAULT_BACKEND, reconnect, transport, token, ...clientOptions }: CreateBridgeOptions = {}): Bridge {
  const inBrowser = transport === undefined && platform().kind === "browser";
  const client = inBrowser
    ? new BridgeClient({ ...clientOptions, token: token ?? browserSessionToken(), transport: webSocketTransport(() => browserBridgeUrl()) })
    : new BridgeClient({ ...clientOptions, token, transport: transport ?? ipcTransport(backend) });
  const mirror = new StateMirror(client);
  const events = new BridgeEvents(client);
  const connection = new BridgeConnection(client, { ...(inBrowser && token === undefined ? { retryUnauthorizedOnce: true } : {}), ...reconnect, mirror });
  return {
    backend,
    client,
    connection,
    mirror,
    events,
    dispose() {
      connection.stop();
      mirror.dispose();
      events.dispose();
    },
  };
}

const EMPTY_CONTRACT: ContractSpec = { name: "App", methods: {} };

export interface BridgeContextValue {
  /** The provider's name: its `name`, else the bridge's backend. */
  readonly name: string;
  /** What the connection banner and About call it. Default: none ("the backend"). */
  readonly label?: string;
  readonly bridge: Bridge;
  /** The app's contract over the connection; untyped here, typed by createHostHooks. */
  readonly api: TypedClient<ContractSpec>;
}

export const BridgeContext = createContext<BridgeContextValue | undefined>(undefined);

/** Every enclosing BridgeProvider by name, outermost first. */
export const BridgeRegistryContext = createContext<ReadonlyMap<string, BridgeContextValue>>(new Map());

export interface BridgeProviderProps {
  /** From createBridge(); create it once, outside render. */
  readonly bridge: Bridge;
  /** The name hooks bound to a backend look it up by. Default: the bridge's backend. */
  readonly name?: string;
  /** What the connection banner and About call this backend. */
  readonly label?: string;
  /** The app's contract (defineContract), so calls use its per-method timeouts. */
  readonly contract?: ContractSpec;
  /** Start the connection on mount and stop it on unmount. Default true. */
  readonly autoStart?: boolean;
  readonly children?: ReactNode;
}

/**
 * Gives the host hooks (useHostState, useHostCall, useHostEvent, useConnectionState) their Bridge. Nest one per
 * backend: unbound hooks use the nearest provider, and hooks bound with `createHostHooks(contract, { backend })` or
 * `useConnectionState(backend)` find theirs by name.
 */
export function BridgeProvider({ bridge, name = bridge.backend, label, contract = EMPTY_CONTRACT, autoStart = true, children }: BridgeProviderProps) {
  const value = useMemo<BridgeContextValue>(
    () => ({
      name,
      label,
      bridge,
      api: createTypedClient(contract, { client: bridge.connection, mirror: bridge.mirror, events: bridge.events }),
    }),
    [name, label, bridge, contract],
  );
  const parent = useContext(BridgeRegistryContext);
  const registry = useMemo(() => new Map([...parent, [name, value]]), [parent, name, value]);

  useEffect(() => {
    if (!autoStart) return;
    void bridge.connection.start();
    return () => { bridge.connection.stop(); };
  }, [bridge, autoStart]);

  return (
    <BridgeRegistryContext value={registry}>
      <BridgeContext value={value}>{children}</BridgeContext>
    </BridgeRegistryContext>
  );
}

/** The Bridge and typed client from the nearest BridgeProvider, or from the enclosing one named `backend`. */
export function useBridge(backend?: string): BridgeContextValue {
  const nearest = useContext(BridgeContext);
  const registry = useContext(BridgeRegistryContext);
  const value = backend === undefined ? nearest : registry.get(backend);
  if (!value) {
    throw new Error(
      backend === undefined
        ? "Host hooks must be called inside a <BridgeProvider>."
        : `Host hooks for backend "${backend}" must be called inside its <BridgeProvider>.`,
    );
  }
  return value;
}

/** Every enclosing BridgeProvider by name, outermost first; empty outside any. */
export function useBridges(): ReadonlyMap<string, BridgeContextValue> {
  return useContext(BridgeRegistryContext);
}
