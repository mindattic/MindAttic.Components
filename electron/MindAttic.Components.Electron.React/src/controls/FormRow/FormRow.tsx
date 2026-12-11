import { createContext, useContext, useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";

/** What a FormRow tells the control inside it, so the label, hint and error are wired with no ids by hand. */
export interface FormFieldContextValue {
  /** The control's id; the row's <label> points at it. */
  readonly id: string;
  /** The label element's id, for controls that are labelled by reference (radio groups, listboxes). */
  readonly labelId: string;
  /** The hint and error ids, space-separated, or undefined when the row shows neither. */
  readonly describedBy: string | undefined;
  readonly invalid: boolean;
  readonly required: boolean;
  readonly disabled: boolean;
}

export const FormFieldContext = createContext<FormFieldContextValue | undefined>(undefined);

export interface FormFieldProps {
  readonly id?: string | undefined;
  readonly disabled?: boolean | undefined;
  readonly required?: boolean | undefined;
  readonly invalid?: boolean | undefined;
  readonly "aria-describedby"?: string | undefined;
  readonly "aria-labelledby"?: string | undefined;
}

export interface FormField {
  readonly id: string;
  readonly disabled: boolean;
  readonly invalid: boolean;
  /** The row's label id, when the control sits in a FormRow. */
  readonly labelId: string | undefined;
  /** Spread on the focusable element: id, disabled, required, aria-describedby, aria-invalid. */
  readonly inputProps: {
    readonly id: string;
    readonly disabled: boolean;
    readonly required: boolean;
    readonly "aria-describedby": string | undefined;
    readonly "aria-invalid": true | undefined;
  };
}

/** The control's own props merged over its FormRow's: id, disabled, required, invalid and the ARIA links. */
export function useFormField(props: FormFieldProps): FormField {
  const row = useContext(FormFieldContext);
  const ownId = useId();
  const id = props.id ?? row?.id ?? ownId;
  const disabled = props.disabled ?? row?.disabled ?? false;
  const invalid = props.invalid ?? row?.invalid ?? false;
  return {
    id,
    disabled,
    invalid,
    labelId: row?.labelId,
    inputProps: {
      id,
      disabled,
      required: props.required ?? row?.required ?? false,
      "aria-describedby": cx(row?.describedBy, props["aria-describedby"]) || undefined,
      "aria-invalid": invalid || undefined,
    },
  };
}

export interface FormRowProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /** The control's visible label. */
  readonly label: ReactNode;
  /** Help under the control. */
  readonly hint?: ReactNode;
  /** An error under the control; marks it invalid and is announced. */
  readonly error?: ReactNode;
  readonly required?: boolean;
  readonly disabled?: boolean;
  /** "horizontal" (label beside the control, as the WPF and web form rows) or "vertical". Default "horizontal". */
  readonly layout?: "horizontal" | "vertical";
  /** The control's id; generated when left out. */
  readonly controlId?: string;
  /** The control: any kit input reads its id, label, hint and error from the row. */
  readonly children: ReactNode;
}

/** A labelled row: label, control, then hint and error, linked through id, aria-describedby and aria-invalid. */
export function FormRow({
  label,
  hint,
  error,
  required = false,
  disabled = false,
  layout = "horizontal",
  controlId,
  className,
  children,
  ...rest
}: FormRowProps) {
  const base = useId();
  const id = controlId ?? `${base}-control`;
  const labelId = `${base}-label`;
  const hintId = hint !== undefined && hint !== null ? `${base}-hint` : undefined;
  const errorId = error !== undefined && error !== null && error !== false ? `${base}-error` : undefined;
  const value: FormFieldContextValue = {
    id,
    labelId,
    describedBy: cx(hintId, errorId) || undefined,
    invalid: errorId !== undefined,
    required,
    disabled,
  };

  return (
    <div
      {...rest}
      className={cx("ma-form-row", `ma-form-row--${layout}`, disabled && "ma-form-row--disabled", className)}
    >
      <label id={labelId} htmlFor={id} className="ma-form-row__label">
        {label}
        {required && (
          <span className="ma-form-row__required" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <div className="ma-form-row__control">
        <FormFieldContext value={value}>{children}</FormFieldContext>
        {hintId && (
          <div id={hintId} className="ma-form-row__hint">
            {hint}
          </div>
        )}
        {errorId && (
          <div id={errorId} className="ma-form-row__error" role="alert">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
