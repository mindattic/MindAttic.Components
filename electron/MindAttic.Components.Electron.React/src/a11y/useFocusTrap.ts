import { useEffect, type RefObject } from "react";

const TABBABLE = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "iframe",
  "[contenteditable]:not([contenteditable='false'])",
  "[tabindex]",
].join(",");

/** The elements inside `container` that Tab reaches, in document order. */
export function tabbableElements(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(TABBABLE)].filter(
    (el) => el.tabIndex >= 0 && !el.closest("[inert]") && el.getClientRects().length > 0,
  );
}

export interface FocusTrapOptions {
  /** The element focused when the trap turns on; default the first tabbable element, else the container. */
  readonly initialFocus?: RefObject<HTMLElement | null>;
  /** Give focus back to the element that had it when the trap turns off. Default true. */
  readonly restoreFocus?: boolean;
}

/**
 * Keeps keyboard focus inside `ref` while `active`: Tab and Shift+Tab wrap at the ends and focus that leaves (a
 * click elsewhere) is pulled back. Modals, dialogs and open popovers use it.
 */
export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active = true,
  { initialFocus, restoreFocus = true }: FocusTrapOptions = {},
): void {
  useEffect(() => {
    const container = ref.current;
    if (!active || !container) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (!container.contains(document.activeElement)) {
      const target = initialFocus?.current ?? tabbableElements(container)[0] ?? container;
      if (target === container && container.tabIndex < 0) container.tabIndex = -1;
      target.focus();
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const items = tabbableElements(container);
      if (items.length === 0) {
        event.preventDefault();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const current = document.activeElement;
      if (event.shiftKey && (current === first || current === container)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && current === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (event: FocusEvent) => {
      if (event.target instanceof Node && !container.contains(event.target)) {
        (tabbableElements(container)[0] ?? container).focus();
      }
    };

    container.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      container.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      if (restoreFocus && previous?.isConnected) previous.focus();
    };
  }, [ref, active, initialFocus, restoreFocus]);
}
