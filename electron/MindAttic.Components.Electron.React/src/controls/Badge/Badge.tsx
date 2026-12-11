import type { ComponentPropsWithRef } from "react";
import { cx } from "../../cx.js";
import { Spinner } from "../Spinner/Spinner.js";
import { badgeVariant, type BadgeKind } from "./variants.js";

export type { BadgeKind } from "./variants.js";

export interface BadgeProps extends ComponentPropsWithRef<"span"> {
  /** Default "neutral". Apps add kinds with registerBadgeVariant. */
  readonly kind?: BadgeKind;
  /** Lead with a status dot; busy pulses it. Default the kind's (true for busy, asking and idle). */
  readonly dot?: boolean;
  /** The accessible name of a badge with no text (a bare dot). Default the kind's label, else the kind. */
  readonly label?: string;
}

/**
 * A small pill, as WPF's MaBadge: a count, a tag or a state. busy (accent, pulsing dot), asking (warn) and idle
 * (muted) show what something is doing; info, good, warn and bad colour a status. With no text it is a bare dot. A
 * registered kind adds its class and may lead with an icon or a spinner instead of the dot.
 */
export function Badge({ kind = "neutral", dot, label, className, children, ...rest }: BadgeProps) {
  const spec = badgeVariant(kind);
  const bare = children === undefined || children === null || children === "";
  const lead = spec?.spinner ? (
    <Spinner size="xs" className="ma-badge__spinner" aria-hidden="true" />
  ) : spec?.icon !== undefined && spec.icon !== null ? (
    <span className="ma-badge__icon ma-icon" aria-hidden="true">
      {spec.icon}
    </span>
  ) : (dot ?? spec?.dot ?? false) || bare ? (
    <span className="ma-badge__dot" aria-hidden="true" />
  ) : undefined;
  return (
    <span
      role={bare ? "img" : undefined}
      aria-label={bare ? (label ?? spec?.label ?? kind) : undefined}
      {...rest}
      className={cx("ma-badge", spec ? spec.className : `ma-badge--${kind}`, bare && "ma-badge--bare", className)}
    >
      {lead}
      {!bare && <span className="ma-badge__text">{children}</span>}
    </span>
  );
}
