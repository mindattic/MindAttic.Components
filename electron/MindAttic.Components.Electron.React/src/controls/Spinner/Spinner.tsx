import type { ComponentPropsWithRef } from "react";
import { VisuallyHidden } from "../../a11y/VisuallyHidden.js";
import { cx } from "../../cx.js";

export interface SpinnerProps extends ComponentPropsWithRef<"span"> {
  /** 12, 16, 24 or 32 px. Default "md" (24). */
  readonly size?: "xs" | "sm" | "md" | "lg";
  /** Read to screen readers. Default "Loading". */
  readonly label?: string;
}

/** A busy ring in the current text colour (accent by default), announced as a status with its label. */
export function Spinner({ size = "md", label = "Loading", className, ...rest }: SpinnerProps) {
  return (
    <span {...rest} role="status" className={cx("ma-spinner", `ma-spinner--${size}`, className)}>
      <span className="ma-spinner__ring" aria-hidden="true" />
      <VisuallyHidden>{label}</VisuallyHidden>
    </span>
  );
}
