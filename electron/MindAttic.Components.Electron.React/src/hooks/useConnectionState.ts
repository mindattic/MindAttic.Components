import type { ConnectionStatus } from "@mindattic/electron-bridge";
import { useSyncExternalStore } from "react";
import { useBridge } from "./BridgeProvider.js";

/**
 * The connection's status (idle, connecting, open, reconnecting or down, with attempt, retryAt and error): the
 * nearest BridgeProvider's, or the one named `backend`.
 */
export function useConnectionState(backend?: string): ConnectionStatus {
  const { status } = useBridge(backend).bridge.connection;
  return useSyncExternalStore(status.subscribe, status.getSnapshot, status.getSnapshot);
}
