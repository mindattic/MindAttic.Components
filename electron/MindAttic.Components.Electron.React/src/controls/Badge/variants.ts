import type { ReactNode } from "react";

/**
 * The kit's Badge kinds by name. An app adds one without wrapping Badge:
 * `registerBadgeVariant("goal", { className: "app-badge--goal", icon: "" })`, with that class's CSS on --ma-*
 * tokens in the app (setting --ma-badge-tone is enough), then `<Badge kind="goal">`.
 */
export interface BadgeVariants {
  /** Working: accent, pulsing dot. */
  busy: true;
  /** Waiting on the user: warn, dot. */
  asking: true;
  /** Doing nothing: muted, dot. */
  idle: true;
  neutral: true;
  info: true;
  good: true;
  warn: true;
  bad: true;
}

/** A kit kind, or any name an app registered. */
export type BadgeKind = keyof BadgeVariants | (string & {});

export interface BadgeVariantSpec {
  /** The class Badge adds for this kind; its CSS sets --ma-badge-tone (and more) from the --ma-* tokens. */
  readonly className?: string;
  /** A glyph or element leading the badge in place of the dot. */
  readonly icon?: ReactNode;
  /** A small spinner leads the badge in place of the dot. */
  readonly spinner?: boolean;
  /** Lead with the status dot. Default false. */
  readonly dot?: boolean;
  /** The accessible name of a badge of this kind with no text. Default the kind. */
  readonly label?: string;
}

const ACTIVITY = new Set<BadgeKind>(["busy", "asking", "idle"]);

const registry = new Map<string, BadgeVariantSpec>(
  (["busy", "asking", "idle", "neutral", "info", "good", "warn", "bad"] as const satisfies readonly BadgeKind[]).map((name) => [
    name,
    { className: `ma-badge--${name}`, dot: ACTIVITY.has(name) },
  ]),
);

/** Adds or replaces a kind; Badge (and TabStrip statuses) pick it up by name on their next render. */
export function registerBadgeVariant(name: BadgeKind, spec: BadgeVariantSpec): void {
  registry.set(name, spec);
}

/** The kind's spec, or undefined when nothing is registered under that name. */
export function badgeVariant(name: string): BadgeVariantSpec | undefined {
  return registry.get(name);
}

/** Every registered kind name. */
export function badgeVariantNames(): string[] {
  return [...registry.keys()];
}
