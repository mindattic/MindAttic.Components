import { useLayoutEffect, useRef, type ChangeEvent, type ComponentPropsWithRef } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { useControllableState } from "../../useControllableState.js";
import { useFormField } from "../FormRow/FormRow.js";

export interface TextAreaProps extends Omit<ComponentPropsWithRef<"textarea">, "value" | "defaultValue"> {
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  /** Grow with the text, from `rows` up to `maxRows`. */
  readonly autoGrow?: boolean;
  readonly maxRows?: number;
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
  /** Default "vertical"; autoGrow turns it off. */
  readonly resize?: "vertical" | "none";
}

/** A multi-line text input; labelled through FormRow. */
export function TextArea({
  value,
  defaultValue = "",
  onValueChange,
  autoGrow = false,
  maxRows,
  invalid,
  resize = "vertical",
  rows = 3,
  className,
  onChange,
  ref,
  ...rest
}: TextAreaProps) {
  const field = useFormField({ ...rest, invalid });
  const [text, setText] = useControllableState(value, defaultValue, onValueChange);
  const own = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => {
    const element = own.current;
    if (!autoGrow || !element) return;
    const style = getComputedStyle(element);
    const line = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    const chrome = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    element.style.height = "auto";
    const max = maxRows ? maxRows * line + chrome : Infinity;
    element.style.height = `${String(Math.min(element.scrollHeight, max))}px`;
    element.style.overflowY = element.scrollHeight > max ? "auto" : "hidden";
  }, [autoGrow, maxRows, text]);

  return (
    <div
      className={cx(
        "ma-field",
        "ma-textarea",
        field.invalid && "ma-field--invalid",
        field.disabled && "ma-field--disabled",
      )}
    >
      <textarea
        {...rest}
        {...field.inputProps}
        ref={mergeRefs(own, ref)}
        rows={rows}
        value={text}
        className={cx("ma-field__input", `ma-textarea__input--resize-${autoGrow ? "none" : resize}`, className)}
        onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
          onChange?.(event);
          setText(event.target.value);
        }}
      />
    </div>
  );
}
