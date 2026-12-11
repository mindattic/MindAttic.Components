import type { ComponentPropsWithRef, ReactNode } from "react";
import { cx } from "../../cx.js";

export interface EmptyStateProps extends Omit<ComponentPropsWithRef<"div">, "title"> {
  /** A large glyph from the icon font or any element. */
  readonly icon?: ReactNode;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  /** The way forward: a Button or two. */
  readonly actions?: ReactNode;
  /** Smaller, for a panel or list rather than a page. Default false. */
  readonly compact?: boolean;
}

/** What a page, list or panel shows when it has nothing yet: an icon, a title, a line of help and an action. */
export function EmptyState({ icon, title, description, actions, compact = false, className, children, ...rest }: EmptyStateProps) {
  return (
    <div {...rest} className={cx("ma-empty", compact && "ma-empty--compact", className)}>
      {icon !== undefined && icon !== null && (
        <span className="ma-empty__icon ma-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <p className="ma-empty__title">{title}</p>
      {description !== undefined && description !== null && <p className="ma-empty__description">{description}</p>}
      {children}
      {actions !== undefined && actions !== null && <div className="ma-empty__actions">{actions}</div>}
    </div>
  );
}
