import type { ComponentPropsWithRef, CSSProperties, MouseEvent, ReactNode } from "react";
import { VisuallyHidden } from "../../a11y/VisuallyHidden.js";
import { cx } from "../../cx.js";
import { useControllableState } from "../../useControllableState.js";
import { buttonPreset, type ButtonPreset, type ButtonSize } from "./presets.js";
import { buttonVariant, type ButtonVariant } from "./variants.js";

export interface ButtonProps extends Omit<ComponentPropsWithRef<"button">, "aria-pressed"> {
  /** A WPF preset by name (MaToolButton, MaPrimaryButton, MaPillToggle...); explicit props win over it. */
  readonly preset?: ButtonPreset;
  /** The look; default "default" (the bordered MaButton). Apps add more with registerButtonVariant. */
  readonly variant?: ButtonVariant;
  /** Default "md". */
  readonly size?: ButtonSize;
  /** A glyph from the icon font (e.g. "") or any element. */
  readonly icon?: ReactNode;
  /** Default "start". */
  readonly iconPosition?: "start" | "end";
  /** Show only the icon; `label` (or the children) becomes the accessible name and the tooltip. */
  readonly iconOnly?: boolean;
  /** The accessible name and tooltip of an icon-only button. */
  readonly label?: string;
  /** A toggle button: exposes aria-pressed and flips on click. */
  readonly toggle?: boolean;
  /** Controlled pressed state of a toggle. */
  readonly pressed?: boolean;
  readonly defaultPressed?: boolean;
  readonly onPressedChange?: (pressed: boolean) => void;
  /** Working: shows a spinner, sets aria-busy and ignores clicks while keeping focus. */
  readonly busy?: boolean;
  /** Outlined as chosen (a tile that filters the page), as WPF MaTile.IsSelected. */
  readonly selected?: boolean;
  /** The accent bar colour of an accent tile, as a CSS value such as "var(--ma-good)". */
  readonly accent?: string;
}

/**
 * The one button, as MaButton is in WPF: every button look is a variant, size, icon, toggle or busy state on it, and
 * the WPF styles are presets by name. IconButton and ToolButton are presets of it.
 */
export function Button({
  preset,
  variant,
  size,
  icon,
  iconPosition = "start",
  iconOnly,
  label,
  toggle,
  pressed,
  defaultPressed = false,
  onPressedChange,
  busy = false,
  selected = false,
  accent,
  className,
  style,
  type = "button",
  disabled,
  onClick,
  children,
  title,
  "aria-label": ariaLabel,
  ...rest
}: ButtonProps) {
  const fromPreset = preset ? buttonPreset(preset) : undefined;
  const look = variant ?? fromPreset?.variant ?? "default";
  const isToggle = toggle ?? fromPreset?.toggle ?? false;
  const onlyIcon = (iconOnly ?? fromPreset?.iconOnly ?? false) && icon !== undefined && icon !== null;
  const [isPressed, setPressed] = useControllableState(pressed, defaultPressed, onPressedChange);
  const name = label ?? (typeof children === "string" ? children : undefined);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (busy) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
    if (isToggle && !event.defaultPrevented) setPressed(!isPressed);
  };

  const iconNode = icon === undefined || icon === null ? null : (
    <span className="ma-btn__icon ma-icon" aria-hidden="true">
      {icon}
    </span>
  );

  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      title={title ?? (onlyIcon ? name : undefined)}
      aria-label={ariaLabel ?? (onlyIcon && typeof children !== "string" ? label : undefined)}
      aria-pressed={isToggle ? isPressed : undefined}
      aria-busy={busy || undefined}
      aria-disabled={busy || undefined}
      data-variant={look}
      className={cx(
        "ma-btn",
        buttonVariant(look)?.className ?? "ma-btn--default",
        `ma-btn--${size ?? fromPreset?.size ?? "md"}`,
        onlyIcon && "ma-btn--icon-only",
        isToggle && isPressed && "ma-btn--pressed",
        busy && "ma-btn--busy",
        selected && "ma-btn--selected",
        className,
      )}
      style={accent ? ({ ...style, "--ma-btn-accent": accent } as CSSProperties) : style}
      onClick={handleClick}
    >
      {iconPosition === "start" && iconNode}
      {onlyIcon ? (
        typeof children === "string" && <VisuallyHidden>{children}</VisuallyHidden>
      ) : (
        children !== undefined && children !== null && <span className="ma-btn__label">{children}</span>
      )}
      {iconPosition === "end" && iconNode}
      {busy && <span className="ma-btn__spinner" aria-hidden="true" />}
    </button>
  );
}
