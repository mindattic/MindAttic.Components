import { BridgeContext, Button, Spinner, useBridges } from "@mindattic/electron-react";
import { useContext } from "react";
import { useBannerState, type BannerOptions } from "./useBannerState.js";

export type ConnectionBannerProps = BannerOptions;

function Banner(props: ConnectionBannerProps) {
  const banner = useBannerState(props);
  const { label } = props;
  let text = "";
  if (banner.kind === "connecting" && banner.slow) text = `${label ?? "The app"} is still starting…`;
  else if (banner.kind === "connecting") text = `Connecting to ${label ?? "the backend"}…`;
  else if (banner.kind === "reconnecting") {
    text = `${label ? `${label}: r` : "R"}econnecting (attempt ${String(banner.attempt)}, next in ${String(banner.seconds)} s)`;
  } else if (banner.kind === "down") text = label ? `${label} is down.` : "The backend is down.";
  const shown = banner.kind !== "hidden";
  return (
    <div
      role="status"
      aria-live="polite"
      className={shown ? `ma-connection-banner ma-connection-banner--${banner.kind}` : "ma-connection-banner--hidden"}
    >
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
 * A strip under the title bar while the Bridge is not open: connecting (only after a 1 s grace; after 5 s it says
 * the app is still starting), reconnecting with the attempt and a countdown and Retry now, or down with Retry. Clears
 * when the connection opens, with a "Reconnected" toast. Announced politely; nothing renders without a Bridge. With
 * several backends (and no `backend` given) it shows one line per backend that is not open, named by its label, so one
 * backend down leaves the others' lines clear.
 */
export function ConnectionBanner(props: ConnectionBannerProps) {
  const nearest = useContext(BridgeContext);
  const bridges = useBridges();
  if (!nearest) return null;
  if (props.backend !== undefined || bridges.size <= 1) return <Banner {...props} />;
  return (
    <>
      {[...bridges.values()].map((entry) => (
        <Banner key={entry.name} {...props} backend={entry.name} label={entry.label ?? entry.name} />
      ))}
    </>
  );
}
