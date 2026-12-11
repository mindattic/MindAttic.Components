import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { listNavigation, optionId, type ListOption } from "../../primitives/Listbox.js";
import { formatAccelerator } from "../Menu/Menu.js";
import { Modal } from "../Modal/Modal.js";
import { fuzzyMatch, type FuzzyMatch } from "./fuzzyMatch.js";

/** One entry of the palette. */
export interface CommandPaletteItem {
  readonly id: string;
  readonly title: string;
  /** Groups items under a heading while nothing is typed, and prefixes the title while filtering. */
  readonly group?: string;
  /** Shown on the right, e.g. "CmdOrCtrl+Shift+P" (shown as Ctrl+Shift+P). */
  readonly accelerator?: string;
  readonly icon?: ReactNode;
  readonly disabled?: boolean;
  readonly run: () => void | Promise<void>;
}

export interface CommandPaletteProps {
  readonly open: boolean;
  /** Called on Esc, a backdrop click and after an item runs; the owner sets open to false. */
  readonly onClose: () => void;
  readonly items: readonly CommandPaletteItem[];
  /** Item ids, most recent first: listed first under "Recent" while nothing is typed, and ranked first on ties. */
  readonly recent?: readonly string[];
  /** Called with the chosen item before it runs, e.g. to record it as recent. */
  readonly onRun?: (item: CommandPaletteItem) => void;
  /** Default "Type a command". */
  readonly placeholder?: string;
  /** Default "No matching commands". */
  readonly emptyText?: ReactNode;
  /** Names the dialog. Default "Command palette". */
  readonly label?: string;
  /** Heading of the recent items. Default "Recent". */
  readonly recentLabel?: string;
}

/** A row of the palette: the item, its group heading (undefined while filtering) and its matched title spans. */
export interface CommandPaletteEntry {
  readonly item: CommandPaletteItem;
  readonly heading?: string;
  readonly ranges: readonly (readonly [number, number])[];
}

function highlight(text: string, ranges: readonly (readonly [number, number])[]): ReactNode {
  if (!ranges.length) return text;
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [start, end] of ranges) {
    if (start > at) parts.push(text.slice(at, start));
    parts.push(
      <mark key={start} className="ma-command-palette__match">
        {text.slice(start, end)}
      </mark>,
    );
    at = end;
  }
  if (at < text.length) parts.push(text.slice(at));
  return parts;
}

/** The entries to show for `query`: grouped with recent ones first when empty, else ranked by match then recency. */
export function paletteEntries(items: readonly CommandPaletteItem[], query: string, recent: readonly string[] = [], recentLabel = "Recent"): CommandPaletteEntry[] {
  const rank = (item: CommandPaletteItem) => {
    const index = recent.indexOf(item.id);
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };
  if (query.trim() === "") {
    const recentItems = items.filter((item) => rank(item) !== Number.MAX_SAFE_INTEGER).sort((a, b) => rank(a) - rank(b));
    const groups = new Map<string | undefined, CommandPaletteItem[]>();
    for (const item of items) {
      if (recentItems.includes(item)) continue;
      const list = groups.get(item.group) ?? [];
      list.push(item);
      groups.set(item.group, list);
    }
    return [
      ...recentItems.map((item) => ({ item, heading: recentLabel, ranges: [] })),
      ...[...groups].flatMap(([group, list]) => list.map((item) => ({ item, heading: group, ranges: [] }))),
    ];
  }
  return items
    .map((item, index) => ({ item, index, match: fuzzyMatch(query, item.title) }))
    .filter((entry): entry is typeof entry & { match: FuzzyMatch } => entry.match !== undefined)
    .sort((a, b) => b.match.score - a.match.score || rank(a.item) - rank(b.item) || a.index - b.index)
    .map(({ item, match }) => ({ item, ranges: match.ranges }));
}

/**
 * A command palette: a modal combobox over plain items. Typing narrows the list by fuzzy match with the matched
 * letters highlighted; ArrowUp/ArrowDown, PageUp/PageDown and Ctrl+Home/Ctrl+End move, Enter runs the active item and
 * closes, Esc closes. Focus stays in the input, which points at the active option with aria-activedescendant.
 */
export function CommandPalette({
  open,
  onClose,
  items,
  recent = [],
  onRun,
  placeholder = "Type a command",
  emptyText = "No matching commands",
  label = "Command palette",
  recentLabel = "Recent",
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement | null>(null);
  const listboxId = `${useId()}-listbox`;

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- each opening starts from an empty query and the first row; open is a prop, so this follows its change.
    setQuery("");
    setActive(0);
  }, [open]);

  const entries = useMemo(() => paletteEntries(items, query, recent, recentLabel), [items, query, recent, recentLabel]);
  const options = useMemo<ListOption[]>(
    () => entries.map(({ item }) => ({ value: item.id, label: item.title, disabled: item.disabled })),
    [entries],
  );
  const firstEnabled = options.findIndex((option) => !option.disabled);
  const current = active >= 0 && active < entries.length && !options[active]?.disabled ? active : firstEnabled;

  const choose = (index: number) => {
    const entry = entries[index];
    if (!entry || entry.item.disabled) return;
    onRun?.(entry.item);
    onClose();
    void Promise.resolve()
      .then(() => entry.item.run())
      .catch((error: unknown) => { console.error(`Command "${entry.item.id}" failed.`, error); });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      choose(current);
      return;
    }
    if ((event.key === "Home" || event.key === "End") && !event.ctrlKey) return;
    const next = listNavigation(options, current, event.key);
    if (next === undefined) return;
    event.preventDefault();
    setActive(next);
  };

  useEffect(() => {
    if (!open || current < 0) return;
    document.getElementById(optionId(listboxId, current))?.scrollIntoView({ block: "nearest" });
  }, [open, listboxId, current]);

  const renderOption = ({ item, heading, ranges }: CommandPaletteEntry, index: number) => (
    <li
      key={`${heading ?? ""}:${item.id}`}
      id={optionId(listboxId, index)}
      role="option"
      aria-selected={index === current}
      // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- false must drop the attribute, not render aria-disabled="false".
      aria-disabled={item.disabled || undefined}
      className={cx(
        "ma-listbox__option",
        "ma-command-palette__option",
        index === current && "ma-listbox__option--active",
        item.disabled && "ma-listbox__option--disabled",
      )}
      onPointerDown={(event) => { event.preventDefault(); }}
      onPointerMove={() => {
        if (!item.disabled && index !== current) setActive(index);
      }}
      onClick={() => { choose(index); }}
    >
      <span className="ma-listbox__icon ma-icon" aria-hidden="true">
        {item.icon}
      </span>
      <span className="ma-command-palette__title">
        {query.trim() !== "" && item.group && <span className="ma-command-palette__group">{item.group}: </span>}
        {highlight(item.title, ranges)}
      </span>
      {item.accelerator && (
        <kbd className="ma-command-palette__accelerator" aria-hidden="true">
          {formatAccelerator(item.accelerator)}
        </kbd>
      )}
    </li>
  );

  const blocks: ReactNode[] = [];
  for (let i = 0; i < entries.length; ) {
    const heading = entries[i]?.heading;
    const start = i;
    while (i < entries.length && entries[i]?.heading === heading) i++;
    const rows = entries.slice(start, i).map((entry, offset) => renderOption(entry, start + offset));
    if (heading === undefined) blocks.push(...rows);
    else {
      const headingId = `${listboxId}-group-${String(start)}`;
      blocks.push(
        <li key={headingId} role="presentation" className="ma-listbox__group">
          <div id={headingId} className="ma-listbox__group-label" aria-hidden="true">
            {heading}
          </div>
          <ul role="group" aria-labelledby={headingId} className="ma-listbox__group-options">
            {rows}
          </ul>
        </li>,
      );
    }
  }

  return (
    <Modal open={open} onClose={onClose} aria-label={label} showClose={false} size="lg" initialFocus={input} className="ma-command-palette">
      <div className="ma-field ma-command-palette__field">
        <input
          ref={input}
          className="ma-field__input"
          role="combobox"
          aria-label={label}
          aria-expanded="true"
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={current >= 0 ? optionId(listboxId, current) : undefined}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <ul id={listboxId} role="listbox" aria-label={label} className="ma-listbox ma-command-palette__list">
        {entries.length === 0 ? (
          <li role="presentation" className="ma-listbox__empty">
            {emptyText}
          </li>
        ) : (
          blocks
        )}
      </ul>
    </Modal>
  );
}
