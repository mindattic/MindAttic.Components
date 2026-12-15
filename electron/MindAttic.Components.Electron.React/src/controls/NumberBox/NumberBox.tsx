import { useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { useControllableState } from "../../useControllableState.js";
import { useFormField } from "../FormRow/FormRow.js";

/** Segoe Fluent Icons chevrons for the stepper. */
const GLYPH = { up: "\uE70E", down: "\uE70D" } as const;

export interface NumberBoxProps
  extends Omit<ComponentPropsWithRef<"input">, "value" | "defaultValue" | "type" | "min" | "max" | "step" | "prefix"> {
  /** The number, or null when empty. */
  readonly value?: number | null;
  readonly defaultValue?: number | null;
  readonly onValueChange?: (value: number | null) => void;
  readonly min?: number;
  readonly max?: number;
  /** Arrow keys and the stepper move by this; PageUp and PageDown by ten times it. Default 1. */
  readonly step?: number;
  /** Decimal places kept; default the step's own. */
  readonly precision?: number;
  /** Show the up and down stepper buttons. Default true. */
  readonly stepper?: boolean;
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
  /** Content after the number, e.g. a unit. */
  readonly suffix?: ReactNode;
}

function decimals(n: number): number {
  const text = String(n);
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

/**
 * A number input (role spinbutton): typed text commits on Enter or blur, clamped to min and max and rounded to the
 * precision; ArrowUp and ArrowDown step, PageUp and PageDown step by ten, Home and End go to min and max.
 */
export function NumberBox({
  value,
  defaultValue = null,
  onValueChange,
  min,
  max,
  step = 1,
  precision,
  stepper = true,
  invalid,
  suffix,
  className,
  onKeyDown,
  onBlur,
  readOnly,
  ref,
  ...rest
}: NumberBoxProps) {
  const field = useFormField({ ...rest, invalid });
  const [number, setNumber] = useControllableState<number | null>(value, defaultValue, onValueChange);
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const own = useRef<HTMLInputElement | null>(null);
  const places = precision ?? decimals(step);
  const format = (n: number | null) => (n === null ? "" : n.toFixed(places));

  const normalize = (n: number): number => {
    let next = Number(n.toFixed(places));
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    return next;
  };

  const commit = (next: number | null) => {
    const normal = next === null ? null : normalize(next);
    setDraft(undefined);
    if (normal !== number) setNumber(normal);
  };

  const commitDraft = () => {
    if (draft === undefined) return;
    const text = draft.trim();
    if (text === "") commit(null);
    else {
      const parsed = Number(text.replace(",", "."));
      if (Number.isFinite(parsed)) commit(parsed);
      else setDraft(undefined);
    }
  };

  const stepBy = (times: number) => {
    if (readOnly || field.disabled) return;
    const parsed = draft === undefined ? number : Number(draft.replace(",", "."));
    const base = parsed === null || !Number.isFinite(parsed) ? (min ?? 0) : parsed;
    commit(base + times * step);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const moves: Record<string, () => void> = {
      ArrowUp: () => { stepBy(1); },
      ArrowDown: () => { stepBy(-1); },
      PageUp: () => { stepBy(10); },
      PageDown: () => { stepBy(-10); },
      Home: () => {
        if (min !== undefined) commit(min);
      },
      End: () => {
        if (max !== undefined) commit(max);
      },
      Enter: commitDraft,
      Escape: () => { setDraft(undefined); },
    };
    const move = moves[event.key];
    if (!move) return;
    if (event.key === "Enter" && draft === undefined) return;
    event.preventDefault();
    move();
  };

  return (
    <div
      className={cx(
        "ma-field",
        "ma-numberbox",
        field.invalid && "ma-field--invalid",
        field.disabled && "ma-field--disabled",
      )}
    >
      <input
        {...rest}
        {...field.inputProps}
        ref={mergeRefs(own, ref)}
        type="text"
        inputMode={places > 0 || (min !== undefined && min < 0) ? "decimal" : "numeric"}
        role="spinbutton"
        aria-valuenow={number ?? undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        autoComplete="off"
        readOnly={readOnly}
        value={draft ?? format(number)}
        className={cx("ma-field__input", "ma-numberbox__input", className)}
        onChange={(event) => { setDraft(event.target.value); }}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          commitDraft();
          onBlur?.(event);
        }}
      />
      {suffix !== undefined && suffix !== null && <span className="ma-field__affix">{suffix}</span>}
      {stepper && (
        <span className="ma-numberbox__stepper">
          <button
            type="button"
            tabIndex={-1}
            className="ma-numberbox__step ma-icon"
            aria-label="Increase"
            // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- false must fall through to the next condition.
            disabled={field.disabled || readOnly || (max !== undefined && number !== null && number >= max)}
            onMouseDown={(event) => { event.preventDefault(); }}
            onClick={() => { stepBy(1); }}
          >
            {GLYPH.up}
          </button>
          <button
            type="button"
            tabIndex={-1}
            className="ma-numberbox__step ma-icon"
            aria-label="Decrease"
            // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- false must fall through to the next condition.
            disabled={field.disabled || readOnly || (min !== undefined && number !== null && number <= min)}
            onMouseDown={(event) => { event.preventDefault(); }}
            onClick={() => { stepBy(-1); }}
          >
            {GLYPH.down}
          </button>
        </span>
      )}
    </div>
  );
}
