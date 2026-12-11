import { useLayoutEffect, useRef, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { useControllableState } from "../../useControllableState.js";
import { useFormField } from "../FormRow/FormRow.js";

/** Segoe Fluent Icons check mark and dash. */
const GLYPH = { check: "", dash: "" } as const;

export interface CheckboxProps
  extends Omit<ComponentPropsWithRef<"input">, "type" | "checked" | "defaultChecked" | "children"> {
  readonly checked?: boolean;
  readonly defaultChecked?: boolean;
  readonly onCheckedChange?: (checked: boolean) => void;
  /** The mixed state (some of a group checked); reported as aria-checked="mixed". */
  readonly indeterminate?: boolean;
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
  /** The label beside the box. */
  readonly children?: ReactNode;
}

/** A themed check box (WPF MaCheck) on a native checkbox, with an indeterminate state. */
export function Checkbox({
  checked,
  defaultChecked = false,
  onCheckedChange,
  indeterminate = false,
  invalid,
  children,
  className,
  onChange,
  ref,
  ...rest
}: CheckboxProps) {
  const field = useFormField({ ...rest, invalid });
  const [isChecked, setChecked] = useControllableState(checked, defaultChecked, onCheckedChange);
  const input = useRef<HTMLInputElement | null>(null);

  useLayoutEffect(() => {
    if (input.current) input.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <label
      className={cx(
        "ma-check",
        isChecked && "ma-check--checked",
        indeterminate && "ma-check--mixed",
        field.invalid && "ma-check--invalid",
        field.disabled && "ma-check--disabled",
        className,
      )}
    >
      <span className="ma-check__box">
        <input
          {...rest}
          {...field.inputProps}
          ref={mergeRefs(input, ref)}
          type="checkbox"
          className="ma-check__input"
          checked={isChecked}
          onChange={(event) => {
            onChange?.(event);
            setChecked(event.target.checked);
          }}
        />
        <span className="ma-check__glyph ma-icon" aria-hidden="true">
          {indeterminate ? GLYPH.dash : isChecked ? GLYPH.check : null}
        </span>
      </span>
      {children !== undefined && children !== null && <span className="ma-check__label">{children}</span>}
    </label>
  );
}
