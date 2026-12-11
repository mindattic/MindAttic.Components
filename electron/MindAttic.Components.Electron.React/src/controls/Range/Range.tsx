import type { ComponentPropsWithRef, CSSProperties, ReactNode } from "react";
import { cx } from "../../cx.js";
import { useControllableState } from "../../useControllableState.js";
import { useFormField } from "../FormRow/FormRow.js";

export interface RangeProps
  extends Omit<ComponentPropsWithRef<"input">, "type" | "value" | "defaultValue" | "min" | "max" | "step" | "children"> {
  readonly value?: number;
  readonly defaultValue?: number;
  readonly onValueChange?: (value: number) => void;
  /** Default 0. */
  readonly min?: number;
  /** Default 100. */
  readonly max?: number;
  /** Default 1. */
  readonly step?: number;
  /** As WPF MaSlider: "horizontal" (default) or "vertical", which runs bottom (min) to top (max). */
  readonly orientation?: "horizontal" | "vertical";
  /** Show the value beside the slider (the web form row's live readout). */
  readonly showValue?: boolean;
  /** Text for the value, shown and read as aria-valuetext, e.g. (v) => `${v}%`. */
  readonly formatValue?: (value: number) => string;
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
}

/**
 * A slider (WPF MaSlider) on a native range input, so arrows, PageUp, PageDown, Home and End work natively: an
 * MaSurface rail filled with MaAccent up to the thumb, horizontal or vertical.
 */
export function Range({
  value,
  defaultValue,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  orientation = "horizontal",
  showValue = false,
  formatValue,
  invalid,
  className,
  style,
  onChange,
  ...rest
}: RangeProps) {
  const field = useFormField({ ...rest, invalid });
  const [number, setNumber] = useControllableState(value, defaultValue ?? min, onValueChange);
  const fill = max > min ? ((Math.min(Math.max(number, min), max) - min) / (max - min)) * 100 : 0;
  const text: ReactNode = formatValue ? formatValue(number) : number;

  return (
    <span
      className={cx(
        "ma-range",
        `ma-range--${orientation}`,
        field.invalid && "ma-range--invalid",
        field.disabled && "ma-range--disabled",
        className,
      )}
      style={{ ...style, "--ma-range-fill": `${String(fill)}%` } as CSSProperties}
    >
      <input
        {...rest}
        {...field.inputProps}
        type="range"
        className="ma-range__input"
        min={min}
        max={max}
        step={step}
        value={number}
        aria-orientation={orientation}
        aria-valuetext={formatValue ? formatValue(number) : undefined}
        onChange={(event) => {
          onChange?.(event);
          setNumber(Number(event.target.value));
        }}
      />
      {showValue && (
        <output className="ma-range__value" htmlFor={field.id}>
          {text}
        </output>
      )}
    </span>
  );
}
