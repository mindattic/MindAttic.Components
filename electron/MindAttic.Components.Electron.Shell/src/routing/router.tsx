import { EmptyState } from "@mindattic/electron-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { AreaContribution, PageContribution } from "../contributions.js";
import { areaPath, type Registered } from "../registry.js";
import { areaIdOf, rememberAreaLocation } from "./areas.js";
import { useShell } from "../ShellContext.js";
import { listenForDeepLinks } from "./deepLinkRoute.js";
import {
  locationOfHash,
  navigateTo,
  pageLocation,
  pagePattern,
  type RouteLocation,
  type NavigateOptions,
} from "./navigate.js";

/** The page on screen and its params (path params, then the query). */
export interface Route {
  readonly location: RouteLocation;
  /** Undefined when no page matches the location. */
  readonly page?: Registered<PageContribution>;
  /** The area on screen: the page's, or the one whose path the location is under, else the first. Undefined without areas. */
  readonly area?: Registered<AreaContribution>;
  readonly params: Readonly<Record<string, string>>;
}

/** The path params of `path` under `pattern` ("/projects/:id"), or undefined when it does not match. */
export function matchPattern(pattern: string, path: string): Record<string, string> | undefined {
  const want = pattern.split("/").filter(Boolean);
  const have = path.split("/").filter(Boolean);
  if (want.length !== have.length) return undefined;
  const params: Record<string, string> = {};
  for (const [index, segment] of want.entries()) {
    const value = have[index];
    if (value === undefined) return undefined;
    if (segment.startsWith(":")) params[segment.slice(1)] = decodeURIComponent(value);
    else if (segment !== value) return undefined;
  }
  return params;
}

function areaHome(
  pages: readonly Registered<PageContribution>[],
  area: Registered<AreaContribution>,
): Registered<PageContribution> | undefined {
  return (
    pages.find((page) => page.id === area.defaultPage) ??
    pages.find((page) => pagePattern(page) === areaPath(area)) ??
    pages.find((page) => page.sidebar !== false && !pagePattern(page).includes(":")) ??
    pages[0]
  );
}

/**
 * The first page (in registry order) whose pattern matches; "/" is the first sidebar page. With areas, "/" and an
 * area's own path are that area's default page ("/" the first area's).
 */
export function resolveRoute(
  pages: readonly Registered<PageContribution>[],
  location: RouteLocation,
  areas: readonly Registered<AreaContribution>[] = [],
): Route {
  const query = { ...location.query };
  const areaOf = (page: Registered<PageContribution>) => areas.find((area) => area.id === areaIdOf(areas, page));
  const inArea = (area: Registered<AreaContribution>) => pages.filter((page) => areaIdOf(areas, page) === area.id);
  const [first] = areas;
  if (location.path === "/") {
    if (first && !pages.some((page) => pagePattern(page) === "/"))
      return { location, page: areaHome(inArea(first), first), area: first, params: query };
    const home =
      pages.find((page) => pagePattern(page) === "/") ?? pages.find((page) => page.sidebar !== false) ?? pages[0];
    return { location, page: home, area: home && areaOf(home), params: query };
  }
  for (const page of pages) {
    const params = matchPattern(pagePattern(page), location.path);
    if (params) return { location, page, area: areaOf(page), params: { ...query, ...params } };
  }
  const area = areas.find((candidate) => location.path === areaPath(candidate));
  if (area) return { location, page: areaHome(inArea(area), area), area, params: query };
  const under = areas.find((candidate) => location.path.startsWith(`${areaPath(candidate)}/`)) ?? first;
  return { location, area: under, params: query };
}

function subscribe(onChange: () => void): () => void {
  globalThis.addEventListener("hashchange", onChange);
  return () => {
    globalThis.removeEventListener("hashchange", onChange);
  };
}

function hashSnapshot(): string {
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the DOM types claim this global, but it is missing outside a browser (Node, tests)
  return globalThis.location?.hash ?? "";
}

const RouteContext = createContext<Route | undefined>(undefined);

export interface RouterProps {
  /** Route the app's deep links (Main's takeDeepLink and onDeepLink). Default true. */
  readonly deepLinks?: boolean;
  readonly children?: ReactNode;
}

/** Follows the window's hash: resolves it against the registry's pages and routes incoming deep links to it. */
export function Router({ deepLinks = true, children }: RouterProps) {
  const { registry } = useShell();
  const hash = useSyncExternalStore(subscribe, hashSnapshot, () => "");
  const route = useMemo(() => resolveRoute(registry.pages, locationOfHash(hash), registry.areas), [registry, hash]);

  useEffect(() => {
    if (route.area) rememberAreaLocation(route.area.id, route.location);
  }, [route]);

  useEffect(() => {
    if (!deepLinks) return;
    return listenForDeepLinks((location) => {
      navigateTo(location);
    });
  }, [deepLinks]);

  return <RouteContext value={route}>{children}</RouteContext>;
}

/** Gives its children `route` as the current route, e.g. the route a hidden keep-alive area last showed. */
export function RouteScope({ route, children }: { readonly route: Route; readonly children?: ReactNode }) {
  return <RouteContext value={route}>{children}</RouteContext>;
}

/** The current route. */
export function useRoute(): Route {
  const route = useContext(RouteContext);
  if (!route) throw new Error("useRoute must be called inside a <Router>.");
  return route;
}

/** Navigates to a page by id with params (`:name` path params, the rest as query). Throws for an unknown page id. */
export function useNavigate(): (
  pageId: string,
  params?: Readonly<Record<string, string>>,
  options?: NavigateOptions,
) => void {
  const { registry } = useShell();
  return useCallback(
    (pageId, params, options) => {
      const page = registry.pages.find((candidate) => candidate.id === pageId);
      if (!page) throw new Error(`navigate: no page has the id "${pageId}".`);
      navigateTo(pageLocation(page, params), options);
    },
    [registry],
  );
}

export interface PageViewProps {
  /** Shown when no page matches. Default: an EmptyState naming the path. */
  readonly notFound?: ReactNode;
}

/**
 * Renders the routed page with its params. A keepAlive page, once shown, stays mounted (hidden and inert, with the
 * params it last had) while other pages show; other pages unmount when the route leaves them.
 */
export function PageView({ notFound }: PageViewProps) {
  const { registry } = useShell();
  const { page, params, location } = useRoute();
  const [kept] = useState(
    () => new Map<string, { readonly page: Registered<PageContribution>; readonly params: Route["params"] }>(),
  );
  if (page?.keepAlive) kept.set(page.id, { page, params });
  const missing = !page && <>{notFound ?? <EmptyState title="Page not found" description={location.path} />}</>;
  if (!registry.pages.some((candidate) => candidate.keepAlive)) {
    if (!page) return missing;
    const Page = page.component;
    return <Page key={page.id} params={params} />;
  }
  const shown = page && !page.keepAlive ? [{ page, params }] : [];
  return (
    <>
      {[...kept.values(), ...shown].map(({ page: entry, params: entryParams }) => {
        const Page = entry.component;
        const active = entry.id === page?.id;
        return (
          <div key={entry.id} className="ma-shell-keep" hidden={!active} inert={!active}>
            <Page params={entryParams} />
          </div>
        );
      })}
      {missing}
    </>
  );
}
