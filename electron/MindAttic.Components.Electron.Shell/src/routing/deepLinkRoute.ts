import type { DeepLink, MindatticDesktopApi } from "@mindattic/electron-bridge";
import { platform } from "@mindattic/electron-react";
import type { RouteLocation } from "./navigate.js";

/** A deep link as an app location: `myapp://projects/42?tab=log` is "/projects/42" with { tab: "log" }. */
export function deepLinkLocation(link: DeepLink): RouteLocation {
  return { path: link.path, query: link.query };
}

type DeepLinkSource = Pick<MindatticDesktopApi, "takeDeepLink" | "onDeepLink">;

function shellDeepLinks(): DeepLinkSource | undefined {
  const shell = platform();
  return shell.capabilities.deepLinks ? shell.deepLinks : undefined;
}

/**
 * Hands every deep link to `open`: the one the app was launched with (taken once), then each that arrives while it
 * runs. Without the ShellApi's deepLinks capability (a browser) it does nothing. Returns the unsubscribe.
 */
export function listenForDeepLinks(
  open: (location: RouteLocation) => void,
  desktop: DeepLinkSource | undefined = shellDeepLinks(),
): () => void {
  if (!desktop) return () => undefined;
  let live = true;
  const off = desktop.onDeepLink((link) => {
    open(deepLinkLocation(link));
  });
  void desktop.takeDeepLink().then((link) => {
    if (live && link) open(deepLinkLocation(link));
  });
  return () => {
    live = false;
    off();
  };
}
