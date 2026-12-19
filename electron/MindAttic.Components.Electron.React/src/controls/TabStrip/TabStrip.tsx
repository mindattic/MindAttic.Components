import { useId, useState, type ComponentPropsWithRef, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { useControllableState } from "../../useControllableState.js";
import { useRovingFocus } from "../../a11y/useRovingFocus.js";
import { Badge } from "../Badge/Badge.js";
import type { BadgeKind } from "../Badge/variants.js";

/** Segoe Fluent Icons cancel glyph. */
const CLOSE = "";

/** The drag data type a dragged tab carries; its value is the tab's key. */
export const TAB_DRAG_TYPE = "application/x-mindattic-tab";

/** The status lights, as WPF MaStatus: good (MaGood), warning (MaWarn), bad (MaBad), other (MaOther). */
const LIGHTS = ["good", "warning", "bad", "other"] as const;

/** A status light (good, warning, bad, other) or any Badge kind, kit or registered with registerBadgeVariant. */
export type TabStatus = (typeof LIGHTS)[number] | BadgeKind;

/** Tabs run along the top (the default) or stack down a left sidebar column, as WPF TabStripPlacement="Left". */
export type TabPlacement = "top" | "left";

export interface TabItem {
  readonly key: string;
  /** A stable DOM id for the tab, e.g. a ported WPF AutomationId. Default `${idPrefix}-tab-${key}`. */
  readonly id?: string;
  readonly label: ReactNode;
  /** An icon glyph or element before the label. */
  readonly icon?: ReactNode;
  /** A status light before the label; a Badge kind other than the four lights shows as that bare Badge. */
  readonly status?: TabStatus;
  /** Content before the label in place of the status, e.g. a <Badge kind="busy">2</Badge>. */
  readonly badge?: ReactNode;
  /** The status light's accessible name and tooltip. Default the status word. */
  readonly statusLabel?: string;
  /** Muted text or content after the label, e.g. "23% left". */
  readonly trailing?: ReactNode;
  /** The selected underline's colour, a CSS colour such as "var(--ma-good)". Default --ma-accent. */
  readonly accent?: string;
  /** Shows a close button; Delete and a middle click close the tab too. */
  readonly closable?: boolean;
  /** The tab keeps its place: it can't be dragged and reorders flow around it (MaTabItem.IsLocked). */
  readonly locked?: boolean;
  readonly disabled?: boolean;
  /** The tab's tooltip. */
  readonly title?: string;
}

export interface TabStripProps extends Omit<ComponentPropsWithRef<"div">, "onChange" | "children"> {
  readonly items: readonly TabItem[];
  readonly selectedKey?: string;
  readonly defaultSelectedKey?: string;
  readonly onSelectedKeyChange?: (key: string) => void;
  /** Called by the close button, Delete and a middle click on a closable tab. */
  readonly onClose?: (key: string) => void;
  /** Lets the user drag tabs (and press Ctrl+Shift+arrows) into a new order (MaTabControl.AllowReorder). */
  readonly allowReorder?: boolean;
  /** Called with every key in the new order, the moved key and its new index. */
  readonly onReorder?: (keys: string[], movedKey: string, newIndex: number) => void;
  /** Default "top". */
  readonly placement?: TabPlacement;
  /** Content after the last tab, e.g. a new-tab button. */
  readonly trailing?: ReactNode;
  /** The tab list's accessible name. */
  readonly label?: string;
  /** The prefix of each tab's id (`${idPrefix}-tab-${key}`) and of the panel ids it controls. Default a useId. */
  readonly idPrefix?: string;
  /** Tabs say they control panels `${idPrefix}-panel-${key}`; Tabs sets this. Default false. */
  readonly controlsPanels?: boolean;
}

/** The DOM id of tab `key` (its own `id` when it has one) and of its panel for the given id prefix. */
export function tabIds(idPrefix: string, key: string, id?: string): { readonly tab: string; readonly panel: string } {
  return { tab: id ?? `${idPrefix}-tab-${key}`, panel: `${idPrefix}-panel-${key}` };
}

/**
 * The keys after moving `movedKey` to `to` (an index into the current order), with locked keys held at their
 * indices and the unlocked ones flowing around them.
 */
export function reorderKeys(items: readonly TabItem[], movedKey: string, to: number): string[] {
  const free = items.filter((item) => !item.locked).map((item) => item.key);
  const from = free.indexOf(movedKey);
  if (from < 0) return items.map((item) => item.key);
  const freeTo = items.slice(0, Math.max(0, Math.min(to, items.length))).filter((item) => !item.locked && item.key !== movedKey).length;
  free.splice(from, 1);
  free.splice(freeTo, 0, movedKey);
  let next = 0;
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion -- free holds one key per unlocked item, so it never runs out.
  return items.map((item) => (item.locked ? item.key : free[next++]!));
}

const STATUS_WORDS: Record<(typeof LIGHTS)[number], string> = { good: "Good", warning: "Warning", bad: "Bad", other: "Other" };

function isLight(status: TabStatus): status is (typeof LIGHTS)[number] {
  return (LIGHTS as readonly string[]).includes(status);
}

interface DropTarget {
  readonly key: string;
  readonly after: boolean;
}

/**
 * A tab list on its own (MaTabControl with ShowContent false): the selection drives content shown elsewhere. One
 * tab stop; arrows (Up/Down when placed left), Home and End move the selection, Delete or a middle click closes a
 * closable tab, and with allowReorder tabs drag into a new order with a drop indicator (Ctrl+Shift+arrows from the
 * keyboard). Each tab can lead with a status light and end with trailing text.
 */
export function TabStrip({
  items,
  selectedKey,
  defaultSelectedKey,
  onSelectedKeyChange,
  onClose,
  allowReorder = false,
  onReorder,
  placement = "top",
  trailing,
  label,
  idPrefix,
  controlsPanels = false,
  className,
  ...rest
}: TabStripProps) {
  const ownId = useId();
  const prefix = idPrefix ?? ownId;
  const firstEnabled = items.find((item) => !item.disabled)?.key ?? "";
  const [selected, setSelected] = useControllableState(selectedKey, defaultSelectedKey ?? firstEnabled, onSelectedKeyChange);
  const [dragged, setDragged] = useState<string | undefined>(undefined);
  const [drop, setDrop] = useState<DropTarget | undefined>(undefined);
  const vertical = placement === "left";
  const selectedIndex = items.findIndex((item) => item.key === selected);

  const roving = useRovingFocus({
    count: items.length,
    orientation: vertical ? "vertical" : "horizontal",
    activeIndex: selectedIndex < 0 ? 0 : selectedIndex,
    onActiveIndexChange: (index) => {
      const item = items[index];
      if (item && item.key !== selected) setSelected(item.key);
    },
    isDisabled: (index) => items[index]?.disabled === true,
  });

  const close = (item: TabItem) => {
    if (item.closable && !item.disabled) onClose?.(item.key);
  };

  const move = (item: TabItem, to: number) => {
    const keys = reorderKeys(items, item.key, to);
    const newIndex = keys.indexOf(item.key);
    if (newIndex === items.findIndex((i) => i.key === item.key)) return;
    onReorder?.(keys, item.key, newIndex);
  };

  const canReorder = (item: TabItem) => allowReorder && !item.locked && !item.disabled;

  const onTabKeyDown = (event: KeyboardEvent<HTMLElement>, item: TabItem, index: number) => {
    if (event.key === "Delete" && item.closable) {
      event.preventDefault();
      close(item);
      return;
    }
    const back = vertical ? "ArrowUp" : "ArrowLeft";
    const forward = vertical ? "ArrowDown" : "ArrowRight";
    if (event.ctrlKey && event.shiftKey && (event.key === back || event.key === forward)) {
      event.preventDefault();
      if (canReorder(item)) move(item, event.key === back ? index - 1 : index + 2);
      return;
    }
    roving.getItemProps(index).onKeyDown(event);
  };

  const onDragOver = (event: DragEvent<HTMLElement>, item: TabItem) => {
    if (!allowReorder || dragged === undefined || item.locked) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const box = event.currentTarget.getBoundingClientRect();
    const after = vertical ? event.clientY > box.top + box.height / 2 : event.clientX > box.left + box.width / 2;
    if (drop?.key !== item.key || drop.after !== after) setDrop({ key: item.key, after });
  };

  const onDrop = (event: DragEvent<HTMLElement>, item: TabItem, index: number) => {
    const moved = items.find((i) => i.key === dragged);
    if (!moved || !drop || item.locked) return;
    event.preventDefault();
    move(moved, drop.after ? index + 1 : index);
    setDragged(undefined);
    setDrop(undefined);
  };

  return (
    <div
      {...rest}
      className={cx("ma-tabstrip", vertical && "ma-tabstrip--left", className)}
    >
      <div role="tablist" aria-label={label} aria-orientation={vertical ? "vertical" : "horizontal"} className="ma-tabstrip__list">
        {items.map((item, index) => {
          const ids = tabIds(prefix, item.key, item.id);
          const isSelected = item.key === selected;
          const statusName = item.status ? (item.statusLabel ?? (isLight(item.status) ? STATUS_WORDS[item.status] : undefined)) : undefined;
          return (
            <div
              key={item.key}
              {...roving.getItemProps(index)}
              id={ids.tab}
              role="tab"
              aria-selected={isSelected}
              aria-controls={controlsPanels ? ids.panel : undefined}
              // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- false must drop the attribute, not render aria-disabled="false".
              aria-disabled={item.disabled || undefined}
              title={item.title}
              draggable={canReorder(item)}
              data-key={item.key}
              className={cx(
                "ma-tab",
                isSelected && "ma-tab--selected",
                item.disabled && "ma-tab--disabled",
                item.closable && "ma-tab--closable",
                dragged === item.key && "ma-tab--dragging",
                drop?.key === item.key && (drop.after ? "ma-tab--drop-after" : "ma-tab--drop-before"),
              )}
              style={item.accent ? { ["--ma-tab-accent" as string]: item.accent } : undefined}
              onKeyDown={(event) => { onTabKeyDown(event, item, index); }}
              onClick={() => {
                if (!item.disabled) setSelected(item.key);
              }}
              onMouseDown={(event) => {
                if (event.button === 1 && item.closable) event.preventDefault();
              }}
              onAuxClick={(event) => {
                if (event.button !== 1) return;
                event.preventDefault();
                close(item);
              }}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData(TAB_DRAG_TYPE, item.key);
                setDragged(item.key);
              }}
              onDragOver={(event) => { onDragOver(event, item); }}
              onDragLeave={() => {
                if (drop?.key === item.key) setDrop(undefined);
              }}
              onDrop={(event) => { onDrop(event, item, index); }}
              onDragEnd={() => {
                setDragged(undefined);
                setDrop(undefined);
              }}
            >
              {item.badge !== undefined && item.badge !== null ? (
                <span className="ma-tab__badge">{item.badge}</span>
              ) : item.status && isLight(item.status) ? (
                <span className={`ma-tab__status ma-tab__status--${item.status}`} role="img" aria-label={statusName} title={statusName} />
              ) : (
                item.status && <Badge kind={item.status} label={statusName} title={statusName} className="ma-tab__badge" />
              )}
              {item.icon !== undefined && item.icon !== null && (
                <span className="ma-tab__icon ma-icon" aria-hidden="true">
                  {item.icon}
                </span>
              )}
              <span className="ma-tab__label">{item.label}</span>
              {item.trailing !== undefined && item.trailing !== null && <span className="ma-tab__trailing">{item.trailing}</span>}
              {item.closable && (
                <button
                  type="button"
                  tabIndex={-1}
                  className="ma-tab__close ma-icon"
                  aria-label="Close tab"
                  title="Close"
                  disabled={item.disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    close(item);
                  }}
                >
                  {CLOSE}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {trailing !== undefined && trailing !== null && <div className="ma-tabstrip__trailing">{trailing}</div>}
    </div>
  );
}
