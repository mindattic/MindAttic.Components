import type { ComponentPropsWithRef } from "react";
import { cx } from "../../cx.js";

/** Activity kinds (a CLI working, waiting on the user, or doing nothing) and status kinds. */
export type BadgeKind = "busy" | "asking" | "idle" | "neutral" | "info" | "good" | "warn" | "bad";

export interface BadgeProps extends ComponentPropsWithRef<"span"> {
  /** Default "neutral". */
  readonly kind?: BadgeKind;
  /** Lead with a status dot; busy pulses it. Default true for busy, asking and idle. */
  readonly dot?: boolean;
  /** The accessible name of a badge with no text (a bare dot). Default the kind. */
  readonly label?: string;
}

const ACTIVITY: readonly BadgeKind[] = ["busy", "asking", "idle"];

/**
 * A small pill, as WPF's MaBadge: a count, a tag or a state. busy (accent, pulsing dot), asking (warn) and idle
 * (muted) show what something is doing; info, good, warn and bad colour a status. With no text it is a bare dot.
 */
export function Badge({ kind = "neutral", dot, label, className, children, ...rest }: BadgeProps) {
  const showDot = dot ?? ACTIVITY.includes(kind);
  const bare = children == null || children === "";
  return (
    <span
      role={bare ? "img" : undefined}
      aria-label={bare ? (label ?? kind) : undefined}
      {...rest}
      className={cx("ma-badge", `ma-badge--${kind}`, bare && "ma-badge--bare", className)}
    >
      {(showDot || bare) && <span className="ma-badge__dot" aria-hidden="true" />}
      {!bare && <span className="ma-badge__text">{children}</span>}
    </span>
  );
}
