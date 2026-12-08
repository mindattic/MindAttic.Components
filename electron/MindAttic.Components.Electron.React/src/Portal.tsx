import type { ReactNode } from "react";
import { createPortal } from "react-dom";

export interface PortalProps {
  /** Where the children render; default document.body. */
  readonly container?: Element | DocumentFragment | null;
  readonly children?: ReactNode;
}

/** Renders its children outside the parent's DOM (popovers, menus, modals), keeping React context. */
export function Portal({ container, children }: PortalProps) {
  const target = container ?? (typeof document === "undefined" ? null : document.body);
  return target ? createPortal(children, target) : null;
}
