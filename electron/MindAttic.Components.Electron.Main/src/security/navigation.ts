import { shell, type WebContents } from "electron";

/** The protocols an external link may ever use, whatever the allow-list says. */
const EXTERNAL_PROTOCOLS = new Set(["https:", "http:", "mailto:"]);

/**
 * Which external links may open in the default browser. Each entry is an origin (`https://mindattic.com`) or a
 * protocol (`mailto:`). Empty (the default) opens nothing.
 */
export type ExternalLinkAllowList = readonly string[];

/** True when `url` may open in the default browser under `allowList`. */
export function isAllowedExternal(url: string, allowList: ExternalLinkAllowList): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (!EXTERNAL_PROTOCOLS.has(parsed.protocol)) return false;
  return allowList.some((entry) => entry === parsed.protocol || entry === parsed.origin);
}

/** Opens `url` in the default browser if the allow-list permits it; answers whether it did. */
export function openExternalIfAllowed(url: string, allowList: ExternalLinkAllowList): boolean {
  if (!isAllowedExternal(url, allowList)) return false;
  void shell.openExternal(url);
  return true;
}

/**
 * Locks `contents` to `appOrigin`: navigation and redirects elsewhere are stopped, new windows are refused, webviews
 * never attach. A link to an allow-listed external origin opens in the default browser instead.
 */
export function lockNavigation(contents: WebContents, appOrigin: string, allowList: ExternalLinkAllowList): void {
  const guard = (event: { preventDefault(): void }, url: string): void => {
    let origin: string | undefined;
    try {
      origin = new URL(url).origin;
    } catch {
      origin = undefined;
    }
    if (origin === appOrigin) return;
    event.preventDefault();
    openExternalIfAllowed(url, allowList);
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.setWindowOpenHandler(({ url }) => {
    openExternalIfAllowed(url, allowList);
    return { action: "deny" };
  });
  contents.on("will-attach-webview", (event) => event.preventDefault());
}
