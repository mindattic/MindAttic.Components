import { useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { useRovingFocus } from "../../a11y/useRovingFocus.js";
import { ToolButton } from "../Button/ToolButton.js";
import { Menu, type MenuItem } from "../Menu/Menu.js";

/** Segoe Fluent Icons "More" glyph. */
const MORE = "";

export interface ToolbarItem {
  readonly id: string;
  /** "button" (default), "toggle" (aria-pressed) or "separator". */
  readonly type?: "button" | "toggle" | "separator";
  /** The button's text, or its accessible name and tooltip when it shows only its icon. */
  readonly label?: string;
  readonly icon?: ReactNode;
  /** Show only the icon. Default true when there is an icon. */
  readonly iconOnly?: boolean;
  /** For toggles. */
  readonly pressed?: boolean;
  readonly disabled?: boolean;
  /** Clicked, or chosen from the overflow menu. A toggle gets the pressed state it asks for. */
  readonly onClick?: (pressed?: boolean) => void;
  /** The tooltip; default the label. */
  readonly title?: string;
}

export type ToolbarOrientation = "horizontal" | "vertical";

export interface ToolbarProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  readonly items: readonly ToolbarItem[];
  /** Default "horizontal". */
  readonly orientation?: ToolbarOrientation;
  /** Items that don't fit move into a "More" menu at the end. Default true. */
  readonly overflow?: boolean;
  /** The overflow button's accessible name. Default "More". */
  readonly overflowLabel?: string;
  /** The toolbar's accessible name. */
  readonly label?: string;
}

/** The overflow menu for `items`: toggles become checkbox items, separators stay (none at either end). */
function overflowMenu(items: readonly ToolbarItem[]): MenuItem[] {
  const menu: MenuItem[] = items.map((item) =>
    item.type === "separator"
      ? { id: item.id, type: "separator" }
      : {
          id: item.id,
          type: item.type === "toggle" ? "checkbox" : "normal",
          label: item.label ?? item.title ?? item.id,
          icon: item.type === "toggle" ? undefined : item.icon,
          checked: item.type === "toggle" ? item.pressed === true : undefined,
          enabled: !item.disabled,
          toolTip: item.title,
          onSelect: (checked) => item.onClick?.(checked),
        },
  );
  while (menu[0]?.type === "separator") menu.shift();
  while (menu.at(-1)?.type === "separator") menu.pop();
  return menu;
}

/**
 * A toolbar (role=toolbar): one tab stop, arrows (Up/Down when vertical), Home and End move between its buttons.
 * Buttons are ToolButtons; toggles expose aria-pressed. Items that don't fit hide behind a "More" button whose menu
 * holds them, measured again whenever the toolbar resizes.
 */
export function Toolbar({ items, orientation = "horizontal", overflow = true, overflowLabel = "More", label, className, ...rest }: ToolbarProps) {
  const vertical = orientation === "vertical";
  const bar = useRef<HTMLDivElement | null>(null);
  const more = useRef<HTMLButtonElement | null>(null);
  const elements = useRef<(HTMLElement | null)[]>([]);
  const [fit, setFit] = useState(items.length);
  const [menuOpen, setMenuOpen] = useState(false);

  useLayoutEffect(() => {
    const toolbar = bar.current;
    if (!overflow || !toolbar) {
      setFit(items.length);
      return;
    }
    const measure = () => {
      const size = (element: HTMLElement) => (vertical ? element.offsetHeight : element.offsetWidth);
      const end = (element: HTMLElement) => (vertical ? element.offsetTop + element.offsetHeight : element.offsetLeft + element.offsetWidth);
      const room = vertical ? toolbar.clientHeight : toolbar.clientWidth;
      const last = elements.current[items.length - 1];
      if (!last || end(last) <= room) {
        setFit(items.length);
        return;
      }
      const available = room - (more.current ? size(more.current) : 32);
      let count = 0;
      while (count < items.length) {
        const element = elements.current[count];
        if (!element || end(element) > available) break;
        count++;
      }
      while (count > 0 && items[count - 1]?.type === "separator") count--;
      setFit(count);
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(measure);
    observer?.observe(toolbar);
    return () => observer?.disconnect();
  }, [items, overflow, vertical]);

  const shown = items.slice(0, fit);
  const hidden = items.slice(fit);
  const overflowItems = overflowMenu(hidden);
  const hasMore = overflowItems.length > 0;
  const count = shown.length + (hasMore ? 1 : 0);
  const roving = useRovingFocus({
    count,
    orientation,
    isDisabled: (index) => {
      const item = shown[index];
      return item !== undefined && (item.type === "separator" || item.disabled === true);
    },
  });

  return (
    <div
      {...rest}
      ref={bar}
      role="toolbar"
      aria-label={label}
      aria-orientation={orientation}
      className={cx("ma-toolbar", vertical && "ma-toolbar--vertical", className)}
    >
      <div className="ma-toolbar__items">
        {items.map((item, index) => {
          const overflowed = index >= fit;
          const setElement = (element: HTMLElement | null) => {
            elements.current[index] = element;
          };
          if (item.type === "separator") {
            return (
              <div
                key={item.id}
                ref={setElement}
                role="separator"
                aria-orientation={vertical ? "horizontal" : "vertical"}
                aria-hidden={overflowed || undefined}
                className={cx("ma-toolbar__separator", overflowed && "ma-toolbar__item--overflowed")}
              />
            );
          }
          const itemProps = overflowed ? undefined : roving.getItemProps(index);
          return (
            <ToolButton
              key={item.id}
              ref={(element) => {
                setElement(element);
                itemProps?.ref(element);
              }}
              tabIndex={itemProps?.tabIndex ?? -1}
              onFocus={itemProps?.onFocus}
              onKeyDown={itemProps?.onKeyDown}
              aria-hidden={overflowed || undefined}
              className={cx(overflowed && "ma-toolbar__item--overflowed")}
              icon={item.icon}
              iconOnly={item.iconOnly ?? (item.icon !== undefined && item.icon !== null)}
              label={item.label}
              title={item.title}
              disabled={item.disabled}
              toggle={item.type === "toggle"}
              pressed={item.type === "toggle" ? item.pressed === true : undefined}
              onPressedChange={item.type === "toggle" ? (pressed) => item.onClick?.(pressed) : undefined}
              onClick={item.type === "toggle" ? undefined : () => item.onClick?.()}
            >
              {item.label}
            </ToolButton>
          );
        })}
      </div>
      {hasMore && (
        <>
          <ToolButton
            ref={(element) => {
              more.current = element;
              roving.getItemProps(shown.length).ref(element);
            }}
            tabIndex={roving.getItemProps(shown.length).tabIndex}
            onFocus={roving.getItemProps(shown.length).onFocus}
            onKeyDown={(event) => {
              if (event.key === (vertical ? "ArrowRight" : "ArrowDown")) {
                event.preventDefault();
                setMenuOpen(true);
                return;
              }
              roving.getItemProps(shown.length).onKeyDown(event);
            }}
            className="ma-toolbar__more"
            icon={MORE}
            iconOnly
            label={overflowLabel}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => { setMenuOpen((open) => !open); }}
          >
            {overflowLabel}
          </ToolButton>
          <Menu
            items={overflowItems}
            anchor={more}
            open={menuOpen}
            onClose={() => { setMenuOpen(false); }}
            align={vertical ? "start" : "end"}
            label={overflowLabel}
          />
        </>
      )}
    </div>
  );
}
