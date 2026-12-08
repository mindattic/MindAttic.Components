import { useEffect, useRef } from "react";
import { useBridge } from "./BridgeProvider.js";

/**
 * Calls `handler` for every host event named `name` (without the `event.` prefix) while the component is mounted.
 * The handler may change between renders without resubscribing.
 */
export function useHostEvent<T = Record<string, unknown>>(name: string, handler: (payload: T) => void): void {
  const { api } = useBridge();
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => api.on(name as never, (payload) => handlerRef.current(payload as T)), [api, name]);
}
