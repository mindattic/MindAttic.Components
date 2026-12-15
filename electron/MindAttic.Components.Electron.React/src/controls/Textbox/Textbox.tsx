import { useEffect, useRef, useState, type ChangeEvent, type ComponentPropsWithRef, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { useControllableState } from "../../useControllableState.js";
import { useFormField } from "../FormRow/FormRow.js";

/** Segoe Fluent Icons glyphs the text inputs use. */
const GLYPH = { clear: "\uE711", reveal: "\uE7B3", hide: "\uED1A" } as const;

export interface TextboxProps extends Omit<ComponentPropsWithRef<"input">, "value" | "defaultValue" | "type" | "prefix"> {
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (value: string) => void;
  /** "text" by default; "email", "url", "search" and "tel" keep their keyboards and validation. */
  readonly type?: "text" | "email" | "url" | "search" | "tel";
  /** Show a clear button while there is text; Escape clears too. */
  readonly clearable?: boolean;
  /** A secret (as WPF MaSecretBox): masked until revealed by its eye button, hidden again after `revealMs` or blur. */
  readonly secret?: boolean;
  /** How long a revealed secret stays shown. Default 30000 (30 s). */
  readonly revealMs?: number;
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
  /** Content before the text, e.g. an icon glyph. */
  readonly prefix?: ReactNode;
  /** Content after the text, e.g. a unit. */
  readonly suffix?: ReactNode;
  /** Classes for the field's frame; className goes on the <input>. */
  readonly fieldClassName?: string;
}

/** A single-line text input with placeholder, clear and secret mode; labelled through FormRow. */
export function Textbox({
  value,
  defaultValue = "",
  onValueChange,
  type = "text",
  clearable = false,
  secret = false,
  revealMs = 30_000,
  invalid,
  prefix,
  suffix,
  fieldClassName,
  className,
  onChange,
  onKeyDown,
  readOnly,
  ref,
  ...rest
}: TextboxProps) {
  const field = useFormField({ ...rest, invalid });
  const [text, setText] = useControllableState(value, defaultValue, onValueChange);
  const [revealed, setRevealed] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!revealed) return;
    const timer = setTimeout(() => { setRevealed(false); }, revealMs);
    return () => { clearTimeout(timer); };
  }, [revealed, revealMs]);

  const clear = () => {
    setText("");
    inputRef.current?.focus();
  };

  const canClear = clearable && text !== "" && !field.disabled && !readOnly;

  return (
    <div
      className={cx(
        "ma-field",
        "ma-textbox",
        field.invalid && "ma-field--invalid",
        field.disabled && "ma-field--disabled",
        fieldClassName,
      )}
      onBlur={(event: FocusEvent<HTMLDivElement>) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setRevealed(false);
      }}
    >
      {prefix !== undefined && prefix !== null && <span className="ma-field__affix">{prefix}</span>}
      <input
        {...rest}
        {...field.inputProps}
        ref={mergeRefs(inputRef, ref)}
        type={secret && !revealed ? "password" : type}
        autoComplete={rest.autoComplete ?? (secret ? "off" : undefined)}
        spellCheck={secret ? false : rest.spellCheck}
        readOnly={readOnly}
        value={text}
        className={cx("ma-field__input", className)}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          onChange?.(event);
          setText(event.target.value);
        }}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          onKeyDown?.(event);
          if (!event.defaultPrevented && event.key === "Escape" && canClear) {
            event.preventDefault();
            clear();
          }
        }}
      />
      {canClear && (
        <button type="button" className="ma-field__action ma-icon" tabIndex={-1} aria-label="Clear" title="Clear" onClick={clear}>
          {GLYPH.clear}
        </button>
      )}
      {secret && (
        <button
          type="button"
          className="ma-field__action ma-icon"
          aria-label={revealed ? "Hide" : "Show"}
          aria-pressed={revealed}
          aria-controls={field.id}
          title={revealed ? "Hide" : "Show"}
          disabled={field.disabled}
          onClick={() => { setRevealed((shown) => !shown); }}
        >
          {revealed ? GLYPH.hide : GLYPH.reveal}
        </button>
      )}
      {suffix !== undefined && suffix !== null && <span className="ma-field__affix">{suffix}</span>}
    </div>
  );
}
