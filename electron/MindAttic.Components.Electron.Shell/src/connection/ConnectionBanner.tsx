import { BridgeContext, Button, Spinner } from "@mindattic/electron-react";
import { useContext } from "react";
import { useBannerState, type BannerOptions } from "./useBannerState.js";

export type ConnectionBannerProps = BannerOptions;

function Banner(props: ConnectionBannerProps) {
  const banner = useBannerState(props);
  let text = "";
  if (banner.kind === "connecting") text = "Connecting to the backend…";
  else if (banner.kind === "reconnecting") text = `Reconnecting (attempt ${banner.attempt}, next in ${banner.seconds} s)`;
  else if (banner.kind === "down") text = "The backend is down.";
  const shown = banner.kind !== "hidden";
  return (
    <div role="status" aria-live="polite" className={shown ? `ma-connection-banner ma-connection-banner--${banner.kind}` : "ma-connection-banner--hidden"}>
      {shown && (
        <>
          {banner.kind !== "down" && <Spinner size="sm" />}
          <span className="ma-connection-banner__text" title={banner.kind === "down" ? banner.message : undefined}>
            {text}
          </span>
          {banner.kind !== "connecting" && (
            <Button size="sm" onClick={banner.retry}>
              {banner.kind === "down" ? "Retry" : "Retry now"}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

/**
 * A strip under the title bar while the Bridge is not open: connecting (only after a 1 s grace), reconnecting with
 * the attempt and a countdown and Retry now, or down with Retry. Clears when the connection opens, with a
 * "Reconnected" toast. Announced politely; nothing renders without a Bridge.
 */
export function ConnectionBanner(props: ConnectionBannerProps) {
  return useContext(BridgeContext) ? <Banner {...props} /> : null;
}
