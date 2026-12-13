import type { ComponentPropsWithRef, ReactNode } from "react";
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
  /**
   * Text before the bar on the same line ("C:", "RAM"). With before or after set the bar is one row: the text, a slim
   * rounded track stretching between, then the after text, both muted and small (the old WPF dashboard's Resources rows).
   * In a list, set --ma-progress-before and --ma-progress-after (column widths) on the container so every bar starts and
   * ends at the same x.
   */
  readonly before?: ReactNode;
  /** Text after the bar on the same line ("122.57 GB (13%) free"). */
  readonly after?: ReactNode;
}

/** A determinate or indeterminate progress bar (role progressbar) filled in the tone's token colour. */
export function ProgressBar({ value, max = 100, label, showLabel = false, tone = "accent", before, after, className, ...rest }: ProgressBarProps) {
  const determinate = value !== undefined && Number.isFinite(value);
  const inline = (before !== undefined && before !== null) || (after !== undefined && after !== null);
  const percent = determinate ? Math.round((Math.min(max, Math.max(0, value)) / max) * 100) : undefined;
  return (
    <div className={cx("ma-progress", `ma-progress--${tone}`, !determinate && "ma-progress--indeterminate", inline && "ma-progress--inline", className)}>
      {inline && <span className="ma-progress__before">{before}</span>}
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
      {inline && <span className="ma-progress__after">{after}</span>}
    </div>
  );
}
