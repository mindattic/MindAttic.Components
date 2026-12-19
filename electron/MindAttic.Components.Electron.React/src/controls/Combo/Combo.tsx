import { useId, useMemo, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { useControllableState } from "../../useControllableState.js";
import { Listbox, listNavigation, optionId, type ListOption } from "../../primitives/Listbox.js";
import { Popover } from "../../primitives/Popover.js";
import { useFormField } from "../FormRow/FormRow.js";

/** Segoe Fluent Icons chevron. */
const CHEVRON = "";

export interface ComboProps<V = string>
  extends Omit<ComponentPropsWithRef<"input">, "value" | "defaultValue" | "type" | "onSelect" | "prefix"> {
  readonly options: readonly ListOption<V>[];
  /** The text in the box. */
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (text: string) => void;
  /** Called when an option is chosen from the list (its label also becomes the text). */
  readonly onSelectOption?: (option: ListOption<V>) => void;
  /** Narrow the list to options whose label contains the text. Default true. */
  readonly filter?: boolean | ((option: ListOption<V>, text: string) => boolean);
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
  /** Shown when no option matches. */
  readonly emptyText?: ReactNode;
}

function contains<V>(option: ListOption<V>, text: string): boolean {
  return option.label.toLowerCase().includes(text.trim().toLowerCase());
}

/**
 * An editable combobox (WAI-ARIA APG, list autocomplete): free text with a list of suggestions that narrows as you
 * type. ArrowDown opens and moves, ArrowUp moves, PageUp and PageDown jump, Enter chooses the active option, Escape
 * closes the list (or clears the text when it is closed); Home and End stay with the text caret.
 */
export function Combo<V = string>({
  options,
  value,
  defaultValue = "",
  onValueChange,
  onSelectOption,
  filter = true,
  invalid,
  emptyText = "No matches",
  className,
  onKeyDown,
  onChange,
  onBlur,
  readOnly,
  ref,
  ...rest
}: ComboProps<V>) {
  const field = useFormField({ ...rest, invalid });
  const [text, setText] = useControllableState(value, defaultValue, onValueChange);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [typed, setTyped] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const frame = useRef<HTMLDivElement | null>(null);
  const listboxId = `${useId()}-listbox`;

  const shown = useMemo(() => {
    if (!filter || !typed || text === "") return options;
    const match = typeof filter === "function" ? filter : contains;
    return options.filter((option) => match(option, text));
  }, [options, filter, typed, text]);

  const show = () => {
    if (readOnly || field.disabled) return;
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setActive(-1);
    setTyped(false);
  };
  const choose = (index: number) => {
    const option = shown[index];
    if (!option || option.disabled) return;
    setText(option.label);
    onSelectOption?.(option);
    close();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;
    const key = event.key;
    if (key === "ArrowDown" || key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        show();
        if (event.altKey) return;
      }
      setActive((current) => listNavigation(shown, current, key) ?? current);
    } else if (open && (key === "PageDown" || key === "PageUp")) {
      event.preventDefault();
      setActive((current) => listNavigation(shown, current, key) ?? current);
    } else if (key === "Enter" && open && active >= 0) {
      event.preventDefault();
      choose(active);
    } else if (key === "Escape") {
      if (open) {
        event.preventDefault();
        close();
      } else if (text !== "" && !readOnly) {
        event.preventDefault();
        setText("");
      }
    } else if (key === "Tab" && open) {
      close();
    }
  };

  return (
    <div
      ref={frame}
      className={cx(
        "ma-field",
        "ma-combo",
        field.invalid && "ma-field--invalid",
        field.disabled && "ma-field--disabled",
      )}
    >
      <input
        {...rest}
        {...field.inputProps}
        ref={mergeRefs(input, ref)}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open && active >= 0 ? optionId(listboxId, active, options[active]?.id) : undefined}
        autoComplete="off"
        readOnly={readOnly}
        value={text}
        className={cx("ma-field__input", className)}
        onChange={(event) => {
          onChange?.(event);
          setText(event.target.value);
          setTyped(true);
          setActive(-1);
          show();
        }}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          onBlur?.(event);
          close();
        }}
      />
      <button
        type="button"
        tabIndex={-1}
        className="ma-field__action ma-icon"
        aria-label="Show options"
        aria-expanded={open}
        aria-controls={listboxId}
        disabled={field.disabled || readOnly}
        onPointerDown={(event) => { event.preventDefault(); }}
        onClick={() => {
          if (open) close();
          else {
            show();
            input.current?.focus();
          }
        }}
      >
        {CHEVRON}
      </button>
      <Popover anchor={frame} open={open} onClose={close} className="ma-combo__popover">
        <Listbox
          id={listboxId}
          options={shown}
          activeIndex={active}
          isSelected={(option) => option.label === text}
          onSelect={(_option, index) => { choose(index); }}
          onActiveIndexChange={setActive}
          emptyText={emptyText}
          aria-labelledby={field.labelId}
        />
      </Popover>
    </div>
  );
}
