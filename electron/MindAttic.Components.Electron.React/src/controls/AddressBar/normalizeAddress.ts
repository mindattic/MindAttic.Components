/**
 * The address typed text means, as WPF's AddressBar reads it: an http(s) or about: address as it is; text with a dot
 * and no space, or a localhost one, with its scheme added; anything else as a search when `searchUrlTemplate` holds a
 * `{query}` placeholder, else with https:// before it. Another scheme's address stays as typed, for the browser to
 * refuse: a local path must not go to a search engine. Undefined for no text.
 */
export function normalizeAddress(text: string, searchUrlTemplate?: string): string | undefined {
  const typed = text.trim();
  if (!typed) return undefined;
  if (/^([a-z][a-z0-9+.-]*:\/\/|about:|file:)/i.test(typed)) return typed;
  const local = /^(localhost|127\.0\.0\.1)(?=[:/?#]|$)/i.test(typed);
  if (!/\s/.test(typed) && (local || typed.includes("."))) {
    return `${local ? "http" : "https"}://${typed}`;
  }
  if (searchUrlTemplate?.includes("{query}")) return searchUrlTemplate.replace("{query}", () => encodeURIComponent(typed));
  return `https://${typed}`;
}
