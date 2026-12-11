import type { ComponentPropsWithRef } from "react";
import { cx } from "../../cx.js";

export interface ProgressBarProps extends ComponentPropsWithRef<"div"> {
  /** Done so far, 0 to max; leave it out for an indeterminate bar. */
  readonly value?: number;
  /** Default 100. */
  readonly max?: number;
  /** The accessible name, also shown above the bar when showLabel is set. */
  readonly label?: string;
  /** Show the label and the percentage above the bar. Default false. */
  readonly showLabel?: boolean;
  /** Default "accent". */
  readonly tone?: "accent" | "good" | "warn" | "bad";
}

/** A determinate or indeterminate progress bar (role progressbar) filled in the tone's token colour. */
export function ProgressBar({ value, max = 100, label, showLabel = false, tone = "accent", className, ...rest }: ProgressBarProps) {
  const determinate = value !== undefined && Number.isFinite(value);
  const percent = determinate ? Math.round((Math.min(max, Math.max(0, value)) / max) * 100) : undefined;
  return (
    <div className={cx("ma-progress", `ma-progress--${tone}`, !determinate && "ma-progress--indeterminate", className)}>
      {/* eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- label comes from app props; a null from untyped callers must still count as no label. */}
      {showLabel && ((label !== undefined && label !== null) || percent !== undefined) && (
        <div className="ma-progress__caption" aria-hidden="true">
          <span>{label}</span>
          {percent !== undefined && <span>{percent}%</span>}
        </div>
      )}
      <div
        {...rest}
        role="progressbar"
        aria-label={rest["aria-label"] ?? label}
        aria-valuemin={determinate ? 0 : undefined}
        aria-valuemax={determinate ? max : undefined}
        aria-valuenow={determinate ? Math.min(max, Math.max(0, value)) : undefined}
        className="ma-progress__track"
      >
        <div className="ma-progress__fill" style={percent !== undefined ? { width: `${String(percent)}%` } : undefined} />
      </div>
    </div>
  );
}
