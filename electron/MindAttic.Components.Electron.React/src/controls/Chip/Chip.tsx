import type { ComponentPropsWithRef, KeyboardEvent, MouseEvent, ReactNode } from "react";
import { cx } from "../../cx.js";
import { useControllableState } from "../../useControllableState.js";

/** Segoe Fluent Icons cancel glyph. */
const REMOVE = "";

export interface ChipProps extends Omit<ComponentPropsWithRef<"span">, "children" | "onClick"> {
  /** The chip's text. */
  readonly children: ReactNode;
  /** An icon glyph or element before the text. */
  readonly icon?: ReactNode;
  /** Click to select: the chip becomes a toggle button with aria-pressed. */
  readonly selectable?: boolean;
  readonly selected?: boolean;
  readonly defaultSelected?: boolean;
  readonly onSelectedChange?: (selected: boolean) => void;
  /** Called on click of a selectable or clickable chip. */
  readonly onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  /** Shows a remove button; Delete or Backspace on the chip removes it too. */
  readonly onRemove?: () => void;
  /** The remove button's accessible name. Default "Remove" plus the chip's text. */
  readonly removeLabel?: string;
  readonly disabled?: boolean;
}

/** A compact pill (the MaPill look): plain, clickable, selectable (aria-pressed) and/or removable. */
export function Chip({
  children,
  icon,
  selectable = false,
  selected,
  defaultSelected = false,
  onSelectedChange,
  onClick,
  onRemove,
  removeLabel,
  disabled = false,
  className,
  ...rest
}: ChipProps) {
  const [isSelected, setSelected] = useControllableState(selected, defaultSelected, onSelectedChange);
  const interactive = selectable || onClick !== undefined;
  const removeName = removeLabel ?? (typeof children === "string" ? `Remove ${children}` : "Remove");

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!onRemove || disabled || (event.key !== "Delete" && event.key !== "Backspace")) return;
    event.preventDefault();
    onRemove();
  };

  const content = (
    <>
      {icon !== undefined && icon !== null && (
        <span className="ma-chip__icon ma-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <span className="ma-chip__label">{children}</span>
    </>
  );

  return (
    <span
      {...rest}
      className={cx(
        "ma-chip",
        interactive && "ma-chip--interactive",
        selectable && isSelected && "ma-chip--selected",
        onRemove && "ma-chip--removable",
        disabled && "ma-chip--disabled",
        className,
      )}
    >
      {interactive ? (
        <button
          type="button"
          className="ma-chip__main"
          aria-pressed={selectable ? isSelected : undefined}
          disabled={disabled}
          onKeyDown={onKeyDown}
          onClick={(event) => {
            onClick?.(event);
            if (selectable && !event.defaultPrevented) setSelected(!isSelected);
          }}
        >
          {content}
        </button>
      ) : (
        <span className="ma-chip__main">{content}</span>
      )}
      {onRemove && (
        <button
          type="button"
          className="ma-chip__remove ma-icon"
          aria-label={removeName}
          title={removeName}
          disabled={disabled}
          onKeyDown={onKeyDown}
          onClick={onRemove}
        >
          {REMOVE}
        </button>
      )}
    </span>
  );
}
