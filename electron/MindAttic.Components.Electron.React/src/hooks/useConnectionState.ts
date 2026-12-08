import type { ConnectionStatus } from "@mindattic/electron-bridge";
import { useSyncExternalStore } from "react";
import { useBridge } from "./BridgeProvider.js";

/** The connection's status (idle, connecting, open, reconnecting or down, with attempt, retryAt and error). */
export function useConnectionState(): ConnectionStatus {
  const { status } = useBridge().bridge.connection;
  return useSyncExternalStore(status.subscribe, status.getSnapshot, status.getSnapshot);
}
