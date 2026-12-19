import { useEffect, useRef, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../cx.js";
import { mergeRefs } from "../mergeRefs.js";
import { nextEnabledIndex } from "../a11y/useRovingFocus.js";

export interface ListOption<V = string> {
  readonly value: V;
  /** A stable DOM id for the option, e.g. a ported WPF AutomationId. Default `${listboxId}-option-${index}`. */
  readonly id?: string;
  /** The text shown, matched by typeahead and filtering. */
  readonly label: string;
  readonly disabled?: boolean;
  /** Options with the same group next to each other are shown under that heading. */
  readonly group?: string;
  /** An icon glyph or element before the label. */
  readonly icon?: ReactNode;
  /** A second, muted line. */
  readonly description?: ReactNode;
}

/** The index a navigation key moves the active option to, skipping disabled ones; undefined for other keys. */
export function listNavigation<V>(options: readonly ListOption<V>[], active: number, key: string, pageSize = 10): number | undefined {
  const count = options.length;
  const disabled = (i: number) => options[i]?.disabled === true;
  switch (key) {
    case "ArrowDown":
      return active < 0 ? nextEnabledIndex(-1, 1, count, false, disabled) : nextEnabledIndex(active, 1, count, false, disabled);
    case "ArrowUp":
      return active < 0 ? nextEnabledIndex(count, -1, count, false, disabled) : nextEnabledIndex(active, -1, count, false, disabled);
    case "Home":
      return nextEnabledIndex(-1, 1, count, false, disabled);
    case "End":
      return nextEnabledIndex(count, -1, count, false, disabled);
    case "PageDown": {
      let index = active;
      for (let i = 0; i < pageSize; i++) index = nextEnabledIndex(index, 1, count, false, disabled);
      return index;
    }
    case "PageUp": {
      let index = Math.max(active, 0);
      for (let i = 0; i < pageSize; i++) index = nextEnabledIndex(index, -1, count, false, disabled);
      return index;
    }
    default:
      return undefined;
  }
}

/**
 * Typeahead for a listbox: feed it printable keys; it gathers them for half a second and returns the next enabled
 * option whose label starts with the typed text (repeating one letter cycles through options with that letter).
 */
export function useTypeahead<V>(options: readonly ListOption<V>[]): (key: string, from: number) => number | undefined {
  const buffer = useRef("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { clearTimeout(timer.current); }, []);

  return (key, from) => {
    if (key.length !== 1) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => (buffer.current = ""), 500);
    const typed = (buffer.current + key).toLowerCase();
    buffer.current = typed;
    // eslint-disable-next-line @typescript-eslint/no-misused-spread -- typed comes from single-character keys; comparing them one by one is the intent.
    const cycling = typed.length > 1 && [...typed].every((c) => c === typed[0]);
    const prefix = cycling ? typed.charAt(0) : typed;
    const count = options.length;
    const start = cycling || typed.length === 1 ? from + 1 : Math.max(from, 0);
    for (let i = 0; i < count; i++) {
      const index = (start + i + count) % count;
      const option = options[index];
      if (option && !option.disabled && option.label.toLowerCase().startsWith(prefix)) return index;
    }
    return undefined;
  };
}

export interface ListboxProps<V> extends Omit<ComponentPropsWithRef<"ul">, "onSelect" | "children"> {
  readonly id: string;
  readonly options: readonly ListOption<V>[];
  /** The highlighted option, followed by aria-activedescendant on the control that keeps focus. */
  readonly activeIndex: number;
  readonly isSelected: (option: ListOption<V>) => boolean;
  readonly onSelect: (option: ListOption<V>, index: number) => void;
  readonly onActiveIndexChange?: (index: number) => void;
  /** Shown when there are no options. */
  readonly emptyText?: ReactNode;
}

/** The DOM id of option `index` of the listbox `listboxId`: the option's own `id` when it has one. */
export function optionId(listboxId: string, index: number, id?: string): string {
  return id ?? `${listboxId}-option-${String(index)}`;
}

/**
 * A listbox that never takes focus: the owning control (a Select's button, a Combo's input) keeps focus and points
 * at the active option with aria-activedescendant. Options are grouped under role=group headings by their group.
 */
export function Listbox<V>({
  id,
  options,
  activeIndex,
  isSelected,
  onSelect,
  onActiveIndexChange,
  emptyText = "No options",
  className,
  ref,
  ...rest
}: ListboxProps<V>) {
  const list = useRef<HTMLUListElement | null>(null);

  useEffect(() => {
    if (activeIndex < 0) return;
    list.current?.querySelector(`#${CSS.escape(optionId(id, activeIndex, options[activeIndex]?.id))}`)?.scrollIntoView({ block: "nearest" });
  }, [id, activeIndex, options]);

  const renderOption = (option: ListOption<V>, index: number) => {
    const selected = isSelected(option);
    return (
      <li
        key={index}
        id={optionId(id, index, option.id)}
        role="option"
        aria-selected={selected}
        // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- false must leave aria-disabled off, not render "false".
        aria-disabled={option.disabled || undefined}
        className={cx(
          "ma-listbox__option",
          index === activeIndex && "ma-listbox__option--active",
          selected && "ma-listbox__option--selected",
          option.disabled && "ma-listbox__option--disabled",
        )}
        onPointerDown={(event) => { event.preventDefault(); }}
        onPointerMove={() => !option.disabled && index !== activeIndex && onActiveIndexChange?.(index)}
        onClick={() => {
          if (!option.disabled) onSelect(option, index);
        }}
      >
        {option.icon !== undefined && option.icon !== null && (
          <span className="ma-listbox__icon ma-icon" aria-hidden="true">
            {option.icon}
          </span>
        )}
        <span className="ma-listbox__text">
          <span className="ma-listbox__label">{option.label}</span>
          {option.description !== undefined && option.description !== null && <span className="ma-listbox__description">{option.description}</span>}
        </span>
      </li>
    );
  };

  const blocks: ReactNode[] = [];
  for (let i = 0; i < options.length; ) {
    const group = options[i]?.group;
    const start = i;
    while (i < options.length && options[i]?.group === group) i++;
    const items = options.slice(start, i).map((option, offset) => renderOption(option, start + offset));
    if (group === undefined) blocks.push(...items);
    else {
      const headingId = `${id}-group-${String(start)}`;
      blocks.push(
        <li key={headingId} role="presentation" className="ma-listbox__group">
          <div id={headingId} className="ma-listbox__group-label" aria-hidden="true">
            {group}
          </div>
          <ul role="group" aria-labelledby={headingId} className="ma-listbox__group-options">
            {items}
          </ul>
        </li>,
      );
    }
  }

  return (
    <ul {...rest} ref={mergeRefs(list, ref)} id={id} role="listbox" className={cx("ma-listbox", className)}>
      {options.length === 0 ? (
        <li role="presentation" className="ma-listbox__empty">
          {emptyText}
        </li>
      ) : (
        blocks
      )}
    </ul>
  );
}
