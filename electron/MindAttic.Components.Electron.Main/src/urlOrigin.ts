/**
 * The origin of `url`, or undefined when it does not parse or has none. Node's URL answers "null" for a scheme it does
 * not know, such as `app://`, so a URL with a host answers `<scheme>://<host>` instead.
 */
export function urlOrigin(url: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }
  if (parsed.origin !== "null") return parsed.origin;
  return parsed.host ? `${parsed.protocol}//${parsed.host}` : undefined;
}
