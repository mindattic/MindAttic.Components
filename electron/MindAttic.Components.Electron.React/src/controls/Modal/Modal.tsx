import { useId, useRef, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { useFocusTrap } from "../../a11y/useFocusTrap.js";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { Portal } from "../../Portal.js";

/** Segoe Fluent Icons Cancel. */
const CLOSE = "";

export type ModalCloseReason = "escape" | "backdrop" | "button";

export interface ModalProps extends Omit<ComponentPropsWithRef<"div">, "title"> {
  readonly open: boolean;
  /** Called when the user asks to close it (Esc, backdrop click or the close button); the owner sets open to false. */
  readonly onClose?: (reason: ModalCloseReason) => void;
  /** The heading; it names the dialog. Without one, pass aria-label. */
  readonly title?: ReactNode;
  /** Buttons along the bottom. */
  readonly footer?: ReactNode;
  /** Default "md" (480 px); "sm" is 360 px and "lg" 720 px. */
  readonly size?: "sm" | "md" | "lg";
  /** Esc closes it. Default true. */
  readonly closeOnEscape?: boolean;
  /** A click on the backdrop closes it. Default true. */
  readonly closeOnBackdrop?: boolean;
  /** Show the close button in the header. Default true when onClose is given. */
  readonly showClose?: boolean;
  /** Focused on open; default the first tabbable element. */
  readonly initialFocus?: RefObject<HTMLElement | null>;
  /** "alertdialog" for a message that needs an answer. Default "dialog". */
  readonly role?: "dialog" | "alertdialog";
}

/**
 * A modal window over a dimmed backdrop, as WPF's MaModal: focus is trapped inside and given back on close, Esc and a
 * backdrop click ask to close when allowed, and the title names it.
 */
export function Modal({
  open,
  onClose,
  title,
  footer,
  size = "md",
  closeOnEscape = true,
  closeOnBackdrop = true,
  showClose,
  initialFocus,
  role = "dialog",
  className,
  ref,
  onKeyDown,
  children,
  ...rest
}: ModalProps) {
  const own = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const pressedBackdrop = useRef(false);
  useFocusTrap(own, open, { initialFocus });

  if (!open) return null;

  const onDialogKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.key !== "Escape" || event.defaultPrevented || !closeOnEscape || !onClose) return;
    event.preventDefault();
    event.stopPropagation();
    onClose("escape");
  };

  return (
    <Portal>
      <div
        className="ma-modal__backdrop"
        onPointerDown={(event) => {
          pressedBackdrop.current = event.target === event.currentTarget;
        }}
        onClick={(event) => {
          if (pressedBackdrop.current && event.target === event.currentTarget && closeOnBackdrop) onClose?.("backdrop");
          pressedBackdrop.current = false;
        }}
      >
        <div
          {...rest}
          ref={mergeRefs(own, ref)}
          role={role}
          aria-modal="true"
          aria-labelledby={title !== undefined && title !== null ? titleId : undefined}
          className={cx("ma-modal", `ma-modal--${size}`, className)}
          onKeyDown={onDialogKeyDown}
        >
          {((title !== undefined && title !== null) || (showClose ?? onClose !== undefined)) && (
            <div className="ma-modal__header">
              {title !== undefined && title !== null && (
                <h2 id={titleId} className="ma-modal__title">
                  {title}
                </h2>
              )}
              {(showClose ?? onClose !== undefined) && (
                <button type="button" className="ma-modal__close ma-icon" aria-label="Close" title="Close" onClick={() => onClose?.("button")}>
                  {CLOSE}
                </button>
              )}
            </div>
          )}
          <div className="ma-modal__body">{children}</div>
          {footer !== undefined && footer !== null && <div className="ma-modal__footer">{footer}</div>}
        </div>
      </div>
    </Portal>
  );
}
