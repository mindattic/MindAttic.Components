import type { ComponentPropsWithRef, ReactNode } from "react";
import { cx } from "../../cx.js";
import { useControllableState } from "../../useControllableState.js";
import { useFormField } from "../FormRow/FormRow.js";

export interface ToggleProps extends Omit<ComponentPropsWithRef<"input">, "type" | "checked" | "defaultChecked" | "children"> {
  readonly checked?: boolean;
  readonly defaultChecked?: boolean;
  readonly onCheckedChange?: (checked: boolean) => void;
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
  /** The label beside the switch. */
  readonly children?: ReactNode;
  /** Which side the label sits on. Default "end". */
  readonly labelPosition?: "start" | "end";
}

/** An on/off switch: a native checkbox with role="switch", drawn as a track and thumb. */
export function Toggle({
  checked,
  defaultChecked = false,
  onCheckedChange,
  invalid,
  children,
  labelPosition = "end",
  className,
  onChange,
  ...rest
}: ToggleProps) {
  const field = useFormField({ ...rest, invalid });
  const [on, setOn] = useControllableState(checked, defaultChecked, onCheckedChange);
  const label = children !== undefined && children !== null && <span className="ma-toggle__label">{children}</span>;

  return (
    <label
      className={cx(
        "ma-toggle",
        on && "ma-toggle--on",
        field.invalid && "ma-toggle--invalid",
        field.disabled && "ma-toggle--disabled",
        className,
      )}
    >
      {labelPosition === "start" && label}
      <span className="ma-toggle__track">
        <input
          {...rest}
          {...field.inputProps}
          type="checkbox"
          role="switch"
          className="ma-toggle__input"
          checked={on}
          onChange={(event) => {
            onChange?.(event);
            setOn(event.target.checked);
          }}
        />
        <span className="ma-toggle__thumb" aria-hidden="true" />
      </span>
      {labelPosition === "end" && label}
    </label>
  );
}
