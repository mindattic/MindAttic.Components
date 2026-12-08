import type { PageContribution } from "../contributions.js";

/** A location inside the app: the route path and its query. */
export interface RouteLocation {
  /** Leading "/", e.g. "/projects/42". */
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
}

export interface NavigateOptions {
  /** Replace the current history entry instead of adding one. */
  readonly replace?: boolean;
}

/** The page's route pattern: its path, or "/" + its id. */
export function pagePattern(page: Pick<PageContribution, "id" | "path">): string {
  return page.path ?? `/${page.id}`;
}

/** Splits "/a/b?x=1" into its path and query. */
export function parseLocation(text: string): RouteLocation {
  const at = text.indexOf("?");
  const rawPath = at < 0 ? text : text.slice(0, at);
  const query = Object.fromEntries(new URLSearchParams(at < 0 ? "" : text.slice(at + 1)));
  const path = `/${rawPath.split("/").filter(Boolean).join("/")}`;
  return { path, query };
}

/** "/a/b" plus { x: "1" } as "/a/b?x=1". */
export function formatLocation({ path, query }: RouteLocation): string {
  const search = new URLSearchParams(query).toString();
  return search ? `${path}?${search}` : path;
}

/**
 * The location of a page with these params: `:name` segments of its pattern take their param (encoded); every other
 * param goes in the query. Throws when a `:name` segment has no param.
 */
export function pageLocation(
  page: Pick<PageContribution, "id" | "path">,
  params: Readonly<Record<string, string>> = {},
): RouteLocation {
  const used = new Set<string>();
  const segments = pagePattern(page)
    .split("/")
    .filter(Boolean)
    .map((segment) => {
      if (!segment.startsWith(":")) return segment;
      const name = segment.slice(1);
      const value = params[name];
      if (value === undefined) throw new Error(`Page "${page.id}" needs the param "${name}" (${pagePattern(page)}).`);
      used.add(name);
      return encodeURIComponent(value);
    });
  const query = Object.fromEntries(Object.entries(params).filter(([name]) => !used.has(name)));
  return { path: `/${segments.join("/")}`, query };
}

/** The hash href of a location, e.g. "#/projects/42?tab=log", for links. */
export function hashHref(location: RouteLocation): string {
  return `#${formatLocation(location)}`;
}

/** The location the window's hash names. */
export function currentLocation(): RouteLocation {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
  return locationOfHash(globalThis.location?.hash ?? "");
}

/** The location a window hash such as "#/projects/42?tab=log" names. */
export function locationOfHash(hash: string): RouteLocation {
  return parseLocation(decodeHash(hash));
}

function decodeHash(hash: string): string {
  return hash.startsWith("#") ? hash.slice(1) : hash;
}

/** Moves the window to a location ("/projects/42?tab=log" or a RouteLocation); the router follows the hash. */
export function navigateTo(target: string | RouteLocation, { replace = false }: NavigateOptions = {}): void {
  const location = typeof target === "string" ? parseLocation(target) : target;
  const href = hashHref(location);
  if (globalThis.location.hash === href) return;
  if (replace) globalThis.history.replaceState(globalThis.history.state, "", href);
  else globalThis.history.pushState(globalThis.history.state, "", href);
  globalThis.dispatchEvent(new HashChangeEvent("hashchange"));
}
