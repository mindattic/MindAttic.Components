import type { ConnectionStatus } from "@mindattic/electron-bridge";
import { toast, useBridge, useConnectionState } from "@mindattic/electron-react";
import { useCallback, useEffect, useRef, useState } from "react";

/** What the connection banner shows. */
export type BannerState =
  | { readonly kind: "hidden" }
  | { readonly kind: "connecting" }
  | {
      readonly kind: "reconnecting";
      readonly attempt: number;
      /** Whole seconds to the next retry. */ readonly seconds: number;
    }
  | { readonly kind: "down"; readonly message?: string };

export interface BannerOptions {
  /** The backend whose connection it shows, by its BridgeProvider name. Default: the nearest. */
  readonly backend?: string;
  /** The backend's name in the banner and toast. Default: "the backend". */
  readonly label?: string;
  /** How long a first connect may take before the connecting banner shows, in ms. Default 1000. */
  readonly graceMs?: number;
  /** Toast when the connection opens again after reconnecting or down. Default true. */
  readonly toastOnReconnect?: boolean;
}

/** The banner for a status at time `now`: connecting only after the grace period, reconnecting with its countdown. */
export function bannerFor(status: ConnectionStatus, now: number, graceMs = 1000): BannerState {
  switch (status.state) {
    case "connecting":
      return now - status.since >= graceMs ? { kind: "connecting" } : { kind: "hidden" };
    case "reconnecting":
      return {
        kind: "reconnecting",
        attempt: status.attempt,
        seconds: Math.max(0, Math.ceil(((status.retryAt ?? now) - now) / 1000)),
      };
    case "down":
      return { kind: "down", message: status.error?.message };
    default:
      return { kind: "hidden" };
  }
}

/**
 * The connection banner's state from useConnectionState, re-evaluated each second while a countdown or the grace
 * period runs, with retry() (the connection's retry-now) and a "Reconnected" toast when it opens again.
 */
export function useBannerState({
  backend,
  label,
  graceMs = 1000,
  toastOnReconnect = true,
}: BannerOptions = {}): BannerState & {
  readonly retry: () => void;
} {
  const { connection } = useBridge(backend).bridge;
  const status = useConnectionState(backend);
  const [now, setNow] = useState(() => Date.now());
  const lost = useRef(false);

  const ticking = status.state === "reconnecting" || (status.state === "connecting" && now - status.since < graceMs);
  useEffect(() => {
    setNow(Date.now());
    if (!ticking) return;
    const timer = setInterval(
      () => {
        setNow(Date.now());
      },
      status.state === "connecting" ? 100 : 1000,
    );
    return () => {
      clearInterval(timer);
    };
  }, [ticking, status]);

  useEffect(() => {
    if (status.state === "reconnecting" || status.state === "down") lost.current = true;
    else if (status.state === "open" && lost.current) {
      lost.current = false;
      if (toastOnReconnect) toast({ kind: "success", message: `Reconnected to ${label ?? "the backend"}.` });
    }
  }, [status.state, toastOnReconnect, label]);

  const retry = useCallback(() => {
    connection.retryNow();
  }, [connection]);
  return { ...bannerFor(status, now, graceMs), retry };
}
