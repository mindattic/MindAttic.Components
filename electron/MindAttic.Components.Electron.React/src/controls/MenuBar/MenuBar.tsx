import { useRef, useState, type ComponentPropsWithRef, type KeyboardEvent } from "react";
import { cx } from "../../cx.js";
import { nextEnabledIndex, useRovingFocus } from "../../a11y/useRovingFocus.js";
import { Menu, runMenuItem, type MenuCommandHandler, type MenuFocus, type MenuItem } from "../Menu/Menu.js";

export interface MenuBarProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /** The top-level menus ("File", "Edit", ...): items with a submenu; one without runs as a command. */
  readonly items: readonly MenuItem[];
  readonly onCommand?: MenuCommandHandler;
  /** The menu bar's accessible name. */
  readonly label?: string;
}

/**
 * An application menu bar (role=menubar): Left/Right move between menus, Enter, Space or Down open one (Up opens
 * it at its last item), and while one is open Left/Right and hovering switch menus. Put it in TitleBar's menu slot.
 */
export function MenuBar({ items, onCommand, label, className, ...rest }: MenuBarProps) {
  const shown = items.filter((item) => item.visible !== false);
  const disabled = (index: number) => shown[index]?.enabled === false;
  const roving = useRovingFocus({ count: shown.length, orientation: "horizontal", isDisabled: disabled });
  const elements = useRef<(HTMLElement | null)[]>([]);
  const anchor = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState<{ readonly index: number; readonly focus: MenuFocus } | undefined>(undefined);

  const openMenu = (index: number, focus: MenuFocus) => {
    const item = shown[index];
    if (!item || item.enabled === false) return;
    anchor.current = elements.current[index] ?? null;
    roving.focusItem(index);
    if (item.submenu) setOpen({ index, focus });
    else setOpen(undefined);
  };

  const navigate = (step: 1 | -1) => {
    if (!open) return;
    const next = nextEnabledIndex(open.index, step, shown.length, true, disabled);
    openMenu(next, "first");
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>, item: MenuItem, index: number) => {
    if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (item.submenu) openMenu(index, event.key === "ArrowUp" ? "last" : "first");
      else if (event.key === "Enter" || event.key === " ") runMenuItem(item, onCommand);
      return;
    }
    roving.getItemProps(index).onKeyDown(event);
  };

  const openItem = open ? shown[open.index] : undefined;

  return (
    <div {...rest} className={cx("ma-menubar", className)}>
      <div role="menubar" aria-label={label} aria-orientation="horizontal" className="ma-menubar__list">
        {shown.map((item, index) => {
          const itemProps = roving.getItemProps(index);
          const expanded = open?.index === index;
          return (
            <div
              key={item.id ?? index}
              ref={(element) => {
                itemProps.ref(element);
                elements.current[index] = element;
              }}
              id={item.elementId}
              role="menuitem"
              tabIndex={itemProps.tabIndex}
              aria-haspopup={item.submenu ? "menu" : undefined}
              aria-expanded={item.submenu ? expanded : undefined}
              aria-disabled={item.enabled === false || undefined}
              title={item.toolTip}
              className={cx("ma-menubar__item", expanded && "ma-menubar__item--open", item.enabled === false && "ma-menubar__item--disabled")}
              onFocus={itemProps.onFocus}
              onKeyDown={(event) => { onKeyDown(event, item, index); }}
              onClick={() => {
                if (item.enabled === false) return;
                if (!item.submenu) runMenuItem(item, onCommand);
                else if (expanded) setOpen(undefined);
                else openMenu(index, "none");
              }}
              onPointerEnter={() => {
                if (open && !expanded && item.submenu) openMenu(index, "none");
              }}
            >
              {item.label}
            </div>
          );
        })}
      </div>
      {open && openItem?.submenu && (
        <Menu
          key={open.index}
          items={openItem.submenu}
          anchor={anchor}
          open
          onClose={() => { setOpen(undefined); }}
          onCommand={onCommand}
          autoFocus={open.focus}
          onNavigateBar={navigate}
          label={openItem.label}
        />
      )}
    </div>
  );
}
