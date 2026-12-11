import type { ComponentPropsWithRef, MouseEvent, ReactNode } from "react";
import { cx } from "../../cx.js";

export interface StatusBarProps extends ComponentPropsWithRef<"footer"> {
  /** Items on the left (start) end. */
  readonly start?: ReactNode;
  /** Items on the right (end) end. */
  readonly end?: ReactNode;
  /** Its accessible name. Default "Status bar". */
  readonly label?: string;
}

/** The window's bottom bar: `start` items lay out from the left, `end` items from the right, children in between. */
export function StatusBar({ start, end, label = "Status bar", className, children, ...rest }: StatusBarProps) {
  return (
    <footer {...rest} aria-label={label} className={cx("ma-statusbar", className)}>
      <div className="ma-statusbar__start">{start}</div>
      <div className="ma-statusbar__middle">{children}</div>
      <div className="ma-statusbar__end">{end}</div>
    </footer>
  );
}

export interface StatusBarItemProps extends Omit<ComponentPropsWithRef<"span">, "onClick"> {
  /** A glyph from the icon font or any element before the text. */
  readonly icon?: ReactNode;
  /** Makes the item a button. */
  readonly onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Colours the item: "good", "warn" or "bad" for state, "muted" for secondary text. */
  readonly tone?: "default" | "muted" | "good" | "warn" | "bad";
}

/** One status bar entry: text with an optional icon, a button when it has onClick; `title` is its tooltip. */
export function StatusBarItem({ icon, onClick, tone = "default", className, children, title, ...rest }: StatusBarItemProps) {
  const classes = cx("ma-statusbar__item", tone !== "default" && `ma-statusbar__item--${tone}`, className);
  const content = (
    <>
      {icon !== undefined && icon !== null && (
        <span className="ma-statusbar__icon ma-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </>
  );
  if (onClick) {
    return (
      <button
        {...(rest as Omit<ComponentPropsWithRef<"button">, "onClick">)}
        type="button"
        className={cx(classes, "ma-statusbar__item--button")}
        title={title}
        onClick={onClick}
      >
        {content}
      </button>
    );
  }
  return (
    <span {...rest} className={classes} title={title}>
      {content}
    </span>
  );
}
