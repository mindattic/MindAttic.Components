import {
  contributionKinds,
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

/** Merges the sources into one registry; throws DuplicateContributionError naming both sources of a repeated id. */
export function createRegistry(sources: readonly ContributionSource[]): Registry {
  const registry = Object.fromEntries(contributionKinds.map((kind) => [kind, merge(kind, sources)]));
  return Object.freeze(registry) as unknown as Registry;
}

/** The contribution of `kind` with `id`, or undefined. */
export function findContribution<K extends ContributionKind>(registry: Registry, kind: K, id: string): Registry[K][number] | undefined {
  return (registry[kind] as readonly Registry[K][number][]).find((contribution) => contribution.id === id);
}
