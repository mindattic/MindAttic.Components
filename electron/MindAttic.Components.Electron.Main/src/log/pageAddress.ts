/**
 * A page's address as a log line may show it: scheme, host and path. The query, the fragment and a `user:password@`
 * part can carry a sign-in token, so they are left out. An address that holds its content itself (`data:`, `blob:`,
 * `javascript:`) gives only its scheme.
 */
export function pageAddress(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url === "" ? "an empty address" : "an address that is not valid";
  }
  const { protocol, host, pathname } = parsed;
  if (protocol === "about:") return `${protocol}${pathname}`;
  return parsed.href.startsWith(`${protocol}//`) ? `${protocol}//${host}${pathname}` : protocol;
}

/** Addresses inside other text: the self-contained schemes first, since `blob:` wraps an http(s) address. */
const ADDRESS =
  /\b(?:(blob:|javascript:)[^\s"'<>`]+|(data:)(?:[\w.+-]+\/[\w.+-]+)?(?:;[^\s,"'<>`]*)?,[^\s"'<>`]*|([a-z][a-z0-9+.-]*:\/\/)([^\s"'<>`]+))/gi;

/** What follows an address without being part of it: a stack frame's line and column, closing punctuation. */
const AFTER_ADDRESS = /(?::\d+){0,2}[).,;:\]}]*$/;

/**
 * `text` with every address in it cut as `pageAddress` cuts one, for text the kit did not write: a page's console
 * output, an error's message and stack. A stack frame keeps its line and column.
 */
export function withPageAddresses(text: string): string {
  return text.replace(ADDRESS, (_match, opaque?: string, data?: string, scheme?: string, rest?: string) => {
    if (scheme === undefined || rest === undefined) return opaque ?? data ?? "";
    const authority = /^[^/?#\\]*/.exec(rest)?.[0] ?? "";
    const address = rest.slice(authority.lastIndexOf("@") + 1);
    const cut = address.search(/[?#]/);
    if (cut < 0) return `${scheme}${address}`;
    return `${scheme}${address.slice(0, cut)}${AFTER_ADDRESS.exec(address.slice(cut + 1))?.[0] ?? ""}`;
  });
}
