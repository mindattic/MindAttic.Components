import {
  BridgeClient,
  BridgeConnection,
  BridgeEvents,
  ipcTransport,
  StateMirror,
  type BridgeClientOptions,
  type ReconnectOptions,
} from "@mindattic/electron-bridge";
import { createTypedClient, type ContractSpec, type TypedClient } from "@mindattic/electron-bridge/contract";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";

/** Everything the hooks read: the kept-alive connection, its state mirror and its events. */
export interface Bridge {
  readonly client: BridgeClient;
  readonly connection: BridgeConnection;
  readonly mirror: StateMirror;
  readonly events: BridgeEvents;
  /** Stops the connection and releases the mirror and events. */
  dispose(): void;
}

export interface CreateBridgeOptions extends Partial<BridgeClientOptions> {
  /** Backoff and resume options; the mirror is wired in for you. */
  readonly reconnect?: Omit<ReconnectOptions, "mirror">;
}

/**
 * Builds the renderer's Bridge: a BridgeClient (default transport: the desktop preload's ipcTransport), a
 * StateMirror the connection resumes after every reconnect, BridgeEvents and the BridgeConnection itself.
 */
export function createBridge({ reconnect, transport = ipcTransport(), ...clientOptions }: CreateBridgeOptions = {}): Bridge {
  const client = new BridgeClient({ ...clientOptions, transport });
  const mirror = new StateMirror(client);
  const events = new BridgeEvents(client);
  const connection = new BridgeConnection(client, { ...reconnect, mirror });
  return {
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
  readonly bridge: Bridge;
  /** The app's contract over the connection; untyped here, typed by createHostHooks. */
  readonly api: TypedClient<ContractSpec>;
}

export const BridgeContext = createContext<BridgeContextValue | undefined>(undefined);

export interface BridgeProviderProps {
  /** From createBridge(); create it once, outside render. */
  readonly bridge: Bridge;
  /** The app's contract (defineContract), so calls use its per-method timeouts. */
  readonly contract?: ContractSpec;
  /** Start the connection on mount and stop it on unmount. Default true. */
  readonly autoStart?: boolean;
  readonly children?: ReactNode;
}

/** Gives the host hooks (useHostState, useHostCall, useHostEvent, useConnectionState) their Bridge. */
export function BridgeProvider({ bridge, contract = EMPTY_CONTRACT, autoStart = true, children }: BridgeProviderProps) {
  const value = useMemo<BridgeContextValue>(
    () => ({
      bridge,
      api: createTypedClient(contract, { client: bridge.connection, mirror: bridge.mirror, events: bridge.events }),
    }),
    [bridge, contract],
  );

  useEffect(() => {
    if (!autoStart) return;
    void bridge.connection.start();
    return () => bridge.connection.stop();
  }, [bridge, autoStart]);

  return <BridgeContext value={value}>{children}</BridgeContext>;
}

/** The Bridge and typed client from the nearest BridgeProvider. */
export function useBridge(): BridgeContextValue {
  const value = useContext(BridgeContext);
  if (!value) throw new Error("Host hooks must be called inside a <BridgeProvider>.");
  return value;
}
