import { useEffect, useRef } from "react";
import { useBridge } from "./BridgeProvider.js";

/**
 * Calls `handler` for every host event named `name` (without the `event.` prefix) while the component is mounted.
 * The handler may change between renders without resubscribing.
 */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public generic: callers name the payload type.
export function useHostEvent<T = Record<string, unknown>>(name: string, handler: (payload: T) => void): void {
  useBackendEvent(undefined, name, handler);
}

/** useHostEvent on the BridgeProvider named `backend` (the nearest when undefined). */
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- public generic: callers name the payload type.
export function useBackendEvent<T = Record<string, unknown>>(backend: string | undefined, name: string, handler: (payload: T) => void): void {
  const { api } = useBridge(backend);
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => api.on(name as never, (payload) => { handlerRef.current(payload as T); }), [api, name]);
}
