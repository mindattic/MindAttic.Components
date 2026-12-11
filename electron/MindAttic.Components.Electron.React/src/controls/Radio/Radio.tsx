import { createContext, useContext, useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { useControllableState } from "../../useControllableState.js";
import { useFormField } from "../FormRow/FormRow.js";

interface RadioGroupContextValue {
  readonly name: string;
  readonly value: string | null;
  readonly setValue: (value: string) => void;
  readonly disabled: boolean;
  readonly required: boolean;
  readonly invalid: boolean;
}

const RadioGroupContext = createContext<RadioGroupContextValue | undefined>(undefined);

export interface RadioGroupProps extends Omit<ComponentPropsWithRef<"div">, "defaultValue" | "onChange"> {
  readonly value?: string | null;
  readonly defaultValue?: string | null;
  readonly onValueChange?: (value: string) => void;
  /** The native radio name; generated when left out. */
  readonly name?: string;
  /** Default "vertical". */
  readonly orientation?: "vertical" | "horizontal";
  readonly disabled?: boolean;
  readonly required?: boolean;
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
  readonly children?: ReactNode;
}

/**
 * A set of Radios where one is chosen (role radiogroup). The radios are native, so the group is one tab stop and
 * the arrow keys move and choose; a FormRow's label names the group.
 */
export function RadioGroup({
  value,
  defaultValue = null,
  onValueChange,
  name,
  orientation = "vertical",
  disabled,
  required,
  invalid,
  className,
  children,
  ...rest
}: RadioGroupProps) {
  const field = useFormField({ id: rest.id, disabled, required, invalid, "aria-describedby": rest["aria-describedby"] });
  const ownName = useId();
  const [chosen, setChosen] = useControllableState<string | null>(value, defaultValue, (next) => {
    if (next !== null) onValueChange?.(next);
  });
  const context: RadioGroupContextValue = {
    name: name ?? ownName,
    value: chosen,
    setValue: setChosen,
    disabled: field.disabled,
    required: field.inputProps.required,
    invalid: field.invalid,
  };

  return (
    <div
      {...rest}
      id={field.id}
      role="radiogroup"
      aria-labelledby={rest["aria-labelledby"] ?? (rest["aria-label"] ? undefined : field.labelId)}
      aria-describedby={field.inputProps["aria-describedby"]}
      aria-invalid={field.inputProps["aria-invalid"]}
      aria-required={field.inputProps.required || undefined}
      aria-disabled={field.disabled || undefined}
      aria-orientation={orientation}
      className={cx("ma-radio-group", `ma-radio-group--${orientation}`, className)}
    >
      <RadioGroupContext value={context}>{children}</RadioGroupContext>
    </div>
  );
}

export interface RadioProps extends Omit<ComponentPropsWithRef<"input">, "type" | "value" | "children"> {
  /** The value this radio stands for in its RadioGroup. */
  readonly value: string;
  /** The label beside the circle. */
  readonly children?: ReactNode;
}

/** A themed radio button; inside a RadioGroup its name, checked state and change come from the group. */
export function Radio({ value, children, className, disabled, onChange, checked, name, ...rest }: RadioProps) {
  const group = useContext(RadioGroupContext);
  const isDisabled = disabled ?? group?.disabled ?? false;
  const isChecked = group ? group.value === value : checked;

  return (
    <label
      className={cx(
        "ma-radio",
        isChecked && "ma-radio--checked",
        group?.invalid && "ma-radio--invalid",
        isDisabled && "ma-radio--disabled",
        className,
      )}
    >
      <input
        {...rest}
        type="radio"
        className="ma-radio__input"
        name={group?.name ?? name}
        value={value}
        checked={isChecked}
        disabled={isDisabled}
        required={group?.required ?? rest.required}
        onChange={(event) => {
          onChange?.(event);
          if (event.target.checked) group?.setValue(value);
        }}
      />
      {children !== undefined && children !== null && <span className="ma-radio__label">{children}</span>}
    </label>
  );
}
