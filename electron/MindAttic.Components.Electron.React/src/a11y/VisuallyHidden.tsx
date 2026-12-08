import type { ComponentPropsWithRef } from "react";
import { cx } from "../cx.js";

export type VisuallyHiddenProps = ComponentPropsWithRef<"span">;

/** Text a screen reader reads that is not shown, e.g. the name of an icon-only control. */
export function VisuallyHidden({ className, ...rest }: VisuallyHiddenProps) {
  return <span {...rest} className={cx("ma-visually-hidden", className)} />;
}
