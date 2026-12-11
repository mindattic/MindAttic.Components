import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";

export interface CardProps extends Omit<ComponentPropsWithRef<"section">, "title"> {
  /** The heading; it names the card. */
  readonly title?: ReactNode;
  readonly subtitle?: ReactNode;
  /** A glyph from the icon font or any element before the title. */
  readonly icon?: ReactNode;
  /** Buttons at the header's right end. */
  readonly actions?: ReactNode;
  /** Content along the bottom, above a divider. */
  readonly footer?: ReactNode;
  /** Outlined as chosen, as WPF MaTile.IsSelected. */
  readonly selected?: boolean;
  /** "outlined" (default) has a border; "flat" sits on the surface without one. */
  readonly appearance?: "outlined" | "flat";
}

/** A titled panel of related content on MaSurface: header with icon, title, subtitle and actions, body and footer. */
export function Card({ title, subtitle, icon, actions, footer, selected = false, appearance = "outlined", className, children, ...rest }: CardProps) {
  const titleId = useId();
  const hasHeader = (title !== undefined && title !== null) || (subtitle !== undefined && subtitle !== null) || (icon !== undefined && icon !== null) || (actions !== undefined && actions !== null);
  return (
    <section
      aria-labelledby={title !== undefined && title !== null ? titleId : undefined}
      {...rest}
      className={cx("ma-card", `ma-card--${appearance}`, selected && "ma-card--selected", className)}
    >
      {hasHeader && (
        <div className="ma-card__header">
          {icon !== undefined && icon !== null && (
            <span className="ma-card__icon ma-icon" aria-hidden="true">
              {icon}
            </span>
          )}
          <div className="ma-card__heading">
            {title !== undefined && title !== null && (
              <h3 id={titleId} className="ma-card__title">
                {title}
              </h3>
            )}
            {subtitle !== undefined && subtitle !== null && <div className="ma-card__subtitle">{subtitle}</div>}
          </div>
          {actions !== undefined && actions !== null && <div className="ma-card__actions">{actions}</div>}
        </div>
      )}
      {children !== undefined && children !== null && <div className="ma-card__body">{children}</div>}
      {footer !== undefined && footer !== null && <div className="ma-card__footer">{footer}</div>}
    </section>
  );
}
