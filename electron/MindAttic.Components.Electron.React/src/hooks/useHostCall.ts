import type { BridgeError, ConnectionCallOptions } from "@mindattic/electron-bridge";
import { useCallback, useEffect, useRef, useState } from "react";
import { useBridge } from "./BridgeProvider.js";

export interface HostCall<P, R> {
  /**
   * Calls the method. Resolves with the result, or with undefined when the call failed; the failure is in `error`,
   * so an onClick needs no catch. Pass `signal` to cancel it.
   */
  readonly call: (params: P, options?: ConnectionCallOptions) => Promise<R | undefined>;
  /** The latest call's result. */
  readonly data: R | undefined;
  /** The latest call's failure, cleared when the next call starts. */
  readonly error: BridgeError | undefined;
  readonly loading: boolean;
  /** Clears data, error and loading; a call in flight still runs but no longer updates the state. */
  readonly reset: () => void;
}

interface CallState<R> {
  readonly data?: R;
  readonly error?: BridgeError;
  readonly loading: boolean;
}

/**
 * A host method with loading and error state. Only the latest call updates the state, so an older reply that lands
 * late never overwrites a newer one; calls are never cancelled behind the caller's back (a save keeps running).
 */
export function useHostCall<P extends object = object, R = unknown>(
  method: string,
  defaults?: ConnectionCallOptions,
): HostCall<P, R> {
  return useBackendCall<P, R>(undefined, method, defaults);
}

/** useHostCall on the BridgeProvider named `backend` (the nearest when undefined). */
export function useBackendCall<P extends object = object, R = unknown>(
  backend: string | undefined,
  method: string,
  defaults?: ConnectionCallOptions,
): HostCall<P, R> {
  const { api } = useBridge(backend);
  const [state, setState] = useState<CallState<R>>({ loading: false });
  const latest = useRef(0);
  const mounted = useRef(true);
  const defaultsRef = useRef(defaults);

  useEffect(() => {
    defaultsRef.current = defaults;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const call = useCallback(
    async (params: P, options?: ConnectionCallOptions): Promise<R | undefined> => {
      const id = ++latest.current;
      const isLatest = () => mounted.current && latest.current === id;
      setState((prev) => ({ data: prev.data, loading: true }));
      try {
        const result = (await api.call(method as never, params as never, { ...defaultsRef.current, ...options })) as R;
        if (isLatest()) setState({ data: result, loading: false });
        return result;
      } catch (error) {
        if (isLatest()) setState((prev) => ({ data: prev.data, error: error as BridgeError, loading: false }));
        return undefined;
      }
    },
    [api, method],
  );

  const reset = useCallback(() => {
    latest.current++;
    setState({ loading: false });
  }, []);

  return { call, data: state.data, error: state.error, loading: state.loading, reset };
}
