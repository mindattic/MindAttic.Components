import {
  contributionKinds,
  type AreaContribution,
  type CommandContribution,
  type Contribution,
  type ContributionKind,
  type Contributions,
  type MenuContribution,
  type PageContribution,
  type PanelContribution,
  type SettingsContribution,
  type StatusItemContribution,
} from "./contributions.js";
import { pagePattern } from "./routing/navigate.js";

/** A contribution in the registry, with the name of the app or plugin that contributed it. */
export type Registered<T extends Contribution> = T & { readonly source: string };

/** Contributions from one app or plugin. */
export interface ContributionSource {
  /** How errors name it, e.g. `app "Tickets"` or `plugin "@mindattic/shell-about"`. */
  readonly name: string;
  readonly contributions: Contributions;
}

/** Every source's contributions merged, each kind sorted by order and then by contribution order. */
export interface Registry {
  /** The areas, without their pages and panels: those are in pages and panels with the area's id as areaId. */
  readonly areas: readonly Registered<AreaContribution>[];
  /** An area's pages have the area's path in front of their own. */
  readonly pages: readonly Registered<PageContribution>[];
  readonly commands: readonly Registered<CommandContribution>[];
  readonly menus: readonly Registered<MenuContribution>[];
  readonly panels: readonly Registered<PanelContribution>[];
  readonly settings: readonly Registered<SettingsContribution>[];
  readonly statusItems: readonly Registered<StatusItemContribution>[];
}

/** Thrown at startup when two contributions of one kind share an id. */
export class DuplicateContributionError extends Error {
  override readonly name = "DuplicateContributionError";

  constructor(
    readonly kind: ContributionKind,
    readonly id: string,
    readonly first: string,
    readonly second: string,
  ) {
    super(`Duplicate ${kind} id "${id}": contributed by ${first} and by ${second}.`);
  }
}

/** Thrown at startup when a page or panel names an area no contribution declares. */
export class UnknownAreaError extends Error {
  override readonly name = "UnknownAreaError";

  constructor(
    readonly kind: "pages" | "panels",
    readonly id: string,
    readonly areaId: string,
    readonly source: string,
  ) {
    super(`The ${kind} contribution "${id}" from ${source} names the area "${areaId}", which no contribution declares.`);
  }
}

/** The area's route prefix: its path, or "/" + its id. */
export function areaPath(area: Pick<AreaContribution, "id" | "path">): string {
  return `/${(area.path ?? area.id).split("/").filter(Boolean).join("/")}`;
}

/** The source's contributions with its areas' pages and panels moved into pages and panels, marked with the area's id. */
function flattenAreas({ areas = [], ...contributions }: Contributions): Contributions {
  return {
    ...contributions,
    areas: areas.map(({ pages: _pages, panels: _panels, ...area }) => area),
    pages: [
      ...(contributions.pages ?? []),
      ...areas.flatMap((area) => (area.pages ?? []).map((page) => ({ ...page, areaId: area.id }))),
    ],
    panels: [
      ...(contributions.panels ?? []),
      ...areas.flatMap((area) => (area.panels ?? []).map((panel) => ({ ...panel, areaId: area.id }))),
    ],
  };
}

function checkArea(
  areas: ReadonlySet<string>,
  kind: "pages" | "panels",
  contribution: Registered<PageContribution | PanelContribution>,
): void {
  if (contribution.areaId !== undefined && !areas.has(contribution.areaId))
    throw new UnknownAreaError(kind, contribution.id, contribution.areaId, contribution.source);
}

function merge(kind: ContributionKind, sources: readonly ContributionSource[]): Registered<Contribution>[] {
  const seen = new Map<string, string>();
  const merged: Registered<Contribution>[] = [];
  for (const source of sources) {
    for (const contribution of (source.contributions[kind] ?? []) as readonly Contribution[]) {
      const earlier = seen.get(contribution.id);
      if (earlier !== undefined) throw new DuplicateContributionError(kind, contribution.id, earlier, source.name);
      seen.set(contribution.id, source.name);
      merged.push({ ...contribution, source: source.name });
    }
  }
  return merged
    .map((contribution, index) => ({ contribution, index }))
    .sort((a, b) => (a.contribution.order ?? 0) - (b.contribution.order ?? 0) || a.index - b.index)
    .map(({ contribution }) => contribution);
}

/**
 * Merges the sources into one registry; throws DuplicateContributionError naming both sources of a repeated id, and
 * UnknownAreaError for a page or panel naming an area no source declares.
 */
export function createRegistry(sources: readonly ContributionSource[]): Registry {
  const flat = sources.map((source) => ({ ...source, contributions: flattenAreas(source.contributions) }));
  const registry = Object.fromEntries(contributionKinds.map((kind) => [kind, merge(kind, flat)])) as unknown as Registry;
  const areas = new Map(registry.areas.map((area) => [area.id, area]));
  const ids = new Set(areas.keys());
  for (const page of registry.pages) checkArea(ids, "pages", page);
  for (const panel of registry.panels) checkArea(ids, "panels", panel);
  const pages = registry.pages.map((page) => {
    const area = page.areaId === undefined ? undefined : areas.get(page.areaId);
    if (!area) return page;
    const segments = [areaPath(area), pagePattern(page)].flatMap((path) => path.split("/").filter(Boolean));
    return { ...page, path: `/${segments.join("/")}` };
  });
  return Object.freeze({ ...registry, pages });
}

/** The contribution of `kind` with `id`, or undefined. */
export function findContribution<K extends ContributionKind>(registry: Registry, kind: K, id: string): Registry[K][number] | undefined {
  return (registry[kind] as readonly Registry[K][number][]).find((contribution) => contribution.id === id);
}
