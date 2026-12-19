import { useId, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { useControllableState } from "../../useControllableState.js";
import { Listbox, listNavigation, optionId, useTypeahead, type ListOption } from "../../primitives/Listbox.js";
import { Popover } from "../../primitives/Popover.js";
import { useFormField } from "../FormRow/FormRow.js";

/** Segoe Fluent Icons chevron. */
const CHEVRON = "";

export interface SelectProps<V = string>
  extends Omit<ComponentPropsWithRef<"button">, "value" | "defaultValue" | "onChange" | "children"> {
  readonly options: readonly ListOption<V>[];
  readonly value?: V | null;
  readonly defaultValue?: V | null;
  readonly onValueChange?: (value: V) => void;
  /** Shown while nothing is chosen. */
  readonly placeholder?: ReactNode;
  /** Shows the invalid state; a FormRow with an error sets it too. */
  readonly invalid?: boolean;
  /** Shown in an empty list. */
  readonly emptyText?: ReactNode;
}

/**
 * A select-only combobox (WAI-ARIA APG): a button showing the chosen option that opens a listbox. Arrows, Home, End,
 * PageUp and PageDown move; typing jumps to the option that starts with the typed text, open or closed; Enter or
 * Space chooses; Escape closes. Disabled options are skipped and groups show under headings.
 */
export function Select<V = string>({
  options,
  value,
  defaultValue = null,
  onValueChange,
  placeholder = "Select…",
  invalid,
  emptyText,
  className,
  onKeyDown,
  onClick,
  ref,
  ...rest
}: SelectProps<V>) {
  const field = useFormField({ ...rest, invalid });
  const [chosen, setChosen] = useControllableState<V | null>(value, defaultValue, (next) => {
    if (next !== null) onValueChange?.(next);
  });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const listboxId = `${useId()}-listbox`;
  const typeahead = useTypeahead(options);
  const selectedIndex = options.findIndex((option) => Object.is(option.value, chosen));
  const selected = options[selectedIndex];

  const show = (index = selectedIndex) => {
    setActive(index >= 0 ? index : (listNavigation(options, -1, "Home") ?? -1));
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };
  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    if (!Object.is(option.value, chosen)) setChosen(option.value);
    close();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || field.disabled) return;
    if (event.altKey && event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const key = event.key;
    if (!open) {
      if (key === "ArrowDown" || key === "ArrowUp" || key === "Enter" || key === " ") {
        event.preventDefault();
        show();
      } else if (key === "Home" || key === "End") {
        event.preventDefault();
        show(listNavigation(options, -1, key));
      } else if (!event.ctrlKey && !event.metaKey) {
        const match = typeahead(key, selectedIndex);
        if (match !== undefined) {
          event.preventDefault();
          const option = options[match];
          if (option && !Object.is(option.value, chosen)) setChosen(option.value);
        }
      }
      return;
    }
    if (event.altKey && key === "ArrowUp") {
      event.preventDefault();
      choose(active);
      return;
    }
    const moved = listNavigation(options, active, key);
    if (moved !== undefined) {
      event.preventDefault();
      setActive(moved);
    } else if (key === "Enter" || key === " ") {
      event.preventDefault();
      choose(active);
    } else if (key === "Tab") {
      setOpen(false);
    } else if (!event.ctrlKey && !event.metaKey) {
      const match = typeahead(key, active);
      if (match !== undefined) {
        event.preventDefault();
        setActive(match);
      }
    }
  };

  return (
    <>
      <button
        {...rest}
        {...field.inputProps}
        ref={mergeRefs(trigger, ref)}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-activedescendant={open && active >= 0 ? optionId(listboxId, active, options[active]?.id) : undefined}
        className={cx(
          "ma-field",
          "ma-select",
          field.invalid && "ma-field--invalid",
          field.disabled && "ma-field--disabled",
          open && "ma-select--open",
          className,
        )}
        onClick={(event) => {
          onClick?.(event);
          if (event.defaultPrevented) return;
          if (open) setOpen(false);
          else show();
        }}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          rest.onBlur?.(event);
          setOpen(false);
        }}
      >
        <span className={cx("ma-select__value", !selected && "ma-select__value--placeholder")}>
          {selected?.icon !== undefined && selected.icon !== null && (
            <span className="ma-listbox__icon ma-icon" aria-hidden="true">
              {selected.icon}
            </span>
          )}
          {selected ? selected.label : placeholder}
        </span>
        <span className="ma-select__chevron ma-icon" aria-hidden="true">
          {CHEVRON}
        </span>
      </button>
      <Popover anchor={trigger} open={open} onClose={() => { setOpen(false); }} className="ma-select__popover">
        <Listbox
          id={listboxId}
          options={options}
          activeIndex={active}
          isSelected={(option) => Object.is(option.value, chosen)}
          onSelect={(_option, index) => { choose(index); }}
          onActiveIndexChange={setActive}
          emptyText={emptyText}
          aria-labelledby={field.labelId}
        />
      </Popover>
    </>
  );
}
