import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import type { MenuItemModel } from "@mindattic/electron-bridge";
import { cx } from "../../cx.js";
import { useRovingFocus } from "../../a11y/useRovingFocus.js";
import { useTypeahead, type ListOption } from "../../primitives/Listbox.js";
import { Popover, type PopoverAlign, type PopoverSide } from "../../primitives/Popover.js";

/** Segoe Fluent Icons check mark, radio dot and chevron right glyphs. */
const CHECK = "";
const DOT = "";
const CHEVRON = "";

/**
 * One menu entry. It has the shape of the Bridge's MenuItemModel (so one model feeds both these menus and native
 * ones) plus an icon and a select callback. `type` defaults to "submenu" when `submenu` is set, else "normal".
 */
export interface MenuItem {
  /** The command id passed to onCommand (and in a native menu's MenuCommand). */
  readonly id?: string;
  /** A stable DOM id for the item's element, e.g. a ported WPF AutomationId. Default none. */
  readonly elementId?: string;
  readonly type?: "normal" | "separator" | "submenu" | "checkbox" | "radio";
  readonly label?: string;
  /** Shown right-aligned, e.g. "CmdOrCtrl+S" (shown as Ctrl+S). Display only: bind the key with useShortcut. */
  readonly accelerator?: string;
  /** Default true. */
  readonly enabled?: boolean;
  /** Default true. */
  readonly visible?: boolean;
  /** For checkbox and radio items. */
  readonly checked?: boolean;
  readonly toolTip?: string;
  readonly submenu?: readonly MenuItem[];
  /** An icon glyph or element before the label. */
  readonly icon?: ReactNode;
  /** Called when the item is chosen, with the checked state it asks for (checkbox: toggled; radio: true). */
  readonly onSelect?: (checked?: boolean) => void;
}

/** Called when an item is chosen, with the checked state it asks for. */
export type MenuCommandHandler = (item: MenuItem, checked?: boolean) => void;

/** The item's effective type. */
export function menuItemType(item: MenuItem): NonNullable<MenuItem["type"]> {
  return item.type ?? (item.submenu ? "submenu" : "normal");
}

/** An Electron accelerator as text for this platform: CmdOrCtrl and CommandOrControl read Ctrl. */
export function formatAccelerator(accelerator: string): string {
  return accelerator.replace(/\b(CmdOrCtrl|CommandOrControl)\b/g, "Ctrl").replace(/\bControl\b/g, "Ctrl");
}

/** The items as the Bridge's MenuItemModel, for window.mindattic.desktop.popupContextMenu and the app menu. */
export function toMenuItemModel(items: readonly MenuItem[]): MenuItemModel[] {
  return items.map(({ icon: _icon, onSelect: _onSelect, submenu, ...rest }) => (submenu ? { ...rest, submenu: toMenuItemModel(submenu) } : rest));
}

/** Finds the item with `id` anywhere under `items`. */
export function findMenuItem(items: readonly MenuItem[], id: string): MenuItem | undefined {
  for (const item of items) {
    if (item.id === id) return item;
    const inner = item.submenu && findMenuItem(item.submenu, id);
    if (inner) return inner;
  }
  return undefined;
}

/** Runs a chosen item: its own onSelect and the menu's onCommand, with the checked state it asks for. */
export function runMenuItem(item: MenuItem, onCommand?: MenuCommandHandler): void {
  const type = menuItemType(item);
  const checked = type === "checkbox" ? !item.checked : type === "radio" ? true : undefined;
  item.onSelect?.(checked);
  onCommand?.(item, checked);
}

export type MenuFocus = "first" | "last" | "none";

export interface MenuPanelProps {
  readonly items: readonly MenuItem[];
  readonly onCommand?: MenuCommandHandler;
  /** Closes every level (after a command, or Tab). */
  readonly onDismiss: () => void;
  /** Closes this level only (Left or Escape in a submenu). */
  readonly onCloseLevel?: () => void;
  /** Left or Right that a menu bar takes to move to the next menu. */
  readonly onNavigateBar?: (step: 1 | -1) => void;
  /** Which item takes focus when the panel opens. Default "first". */
  readonly autoFocus?: MenuFocus;
  readonly label?: string;
  readonly level?: number;
}

const MARGIN = 8;

/** A menu's item list (role=menu): roving focus, typeahead, cascading submenus. Menu and MenuBar host it. */
export function MenuPanel({ items, onCommand, onDismiss, onCloseLevel, onNavigateBar, autoFocus = "first", label, level = 0 }: MenuPanelProps) {
  const shown = useMemo(() => items.filter((item) => item.visible !== false), [items]);
  const inert = (index: number) => {
    const item = shown[index];
    return !item || menuItemType(item) === "separator" || item.enabled === false;
  };
  const roving = useRovingFocus({ count: shown.length, orientation: "vertical", isDisabled: inert, defaultActiveIndex: -1 });
  const options = useMemo<ListOption<number>[]>(
    () => shown.map((item, i) => ({ value: i, label: item.label ?? "", disabled: menuItemType(item) === "separator" || item.enabled === false })),
    [shown],
  );
  const typeahead = useTypeahead(options);
  const elements = useRef<(HTMLElement | null)[]>([]);
  const [open, setOpen] = useState<{ readonly index: number; readonly focus: MenuFocus } | undefined>(undefined);

  useEffect(() => {
    if (autoFocus === "none") return;
    let index = -1;
    for (let i = 0; i < shown.length; i++) {
      const at = autoFocus === "first" ? i : shown.length - 1 - i;
      if (!inert(at)) {
        index = at;
        break;
      }
    }
    roving.focusItem(index);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the first focus is placed once, when the menu mounts; later prop changes must not move it.
  }, []);

  const activate = (item: MenuItem, index: number) => {
    if (item.enabled === false) return;
    const type = menuItemType(item);
    if (type === "separator") return;
    if (type === "submenu") {
      setOpen({ index, focus: "first" });
      return;
    }
    onDismiss();
    runMenuItem(item, onCommand);
  };

  const onItemKeyDown = (event: KeyboardEvent<HTMLElement>, item: MenuItem, index: number) => {
    const type = menuItemType(item);
    switch (event.key) {
      case "Enter":
      case " ":
        event.preventDefault();
        activate(item, index);
        return;
      case "ArrowRight":
        event.preventDefault();
        if (type === "submenu" && item.enabled !== false) setOpen({ index, focus: "first" });
        else onNavigateBar?.(1);
        return;
      case "ArrowLeft":
        event.preventDefault();
        if (onCloseLevel) onCloseLevel();
        else onNavigateBar?.(-1);
        return;
      case "Escape":
        if (!onCloseLevel) return;
        event.preventDefault();
        event.stopPropagation();
        onCloseLevel();
        return;
      case "Tab":
        onDismiss();
        return;
    }
    if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
      const match = typeahead(event.key, index);
      if (match !== undefined) {
        event.preventDefault();
        roving.focusItem(match);
      }
      return;
    }
    roving.getItemProps(index).onKeyDown(event);
  };

  const hasChecks = shown.some((item) => {
    const type = menuItemType(item);
    return type === "checkbox" || type === "radio" || (item.icon !== undefined && item.icon !== null);
  });

  return (
    <div role="menu" aria-label={label} aria-orientation="vertical" className={cx("ma-menu", hasChecks && "ma-menu--checks")}>
      {/* eslint-disable-next-line react-hooks/refs -- a submenu renders only once its item is open, after that item has mounted and stored its element. */}
      {shown.map((item, index) => {
        const type = menuItemType(item);
        if (type === "separator") return <div key={index} role="separator" className="ma-menu__separator" />;
        const disabled = item.enabled === false;
        const expanded = open?.index === index;
        const itemProps = roving.getItemProps(index);
        const role = type === "checkbox" ? "menuitemcheckbox" : type === "radio" ? "menuitemradio" : "menuitem";
        return (
          <div key={item.id ?? index} role="none" className="ma-menu__entry">
            <div
              ref={(element) => {
                itemProps.ref(element);
                elements.current[index] = element;
              }}
              id={item.elementId}
              role={role}
              tabIndex={itemProps.tabIndex}
              aria-disabled={disabled || undefined}
              aria-checked={type === "checkbox" || type === "radio" ? item.checked === true : undefined}
              aria-haspopup={type === "submenu" ? "menu" : undefined}
              aria-expanded={type === "submenu" ? expanded : undefined}
              aria-keyshortcuts={item.accelerator ? formatAccelerator(item.accelerator) : undefined}
              title={item.toolTip}
              className={cx("ma-menu__item", disabled && "ma-menu__item--disabled", expanded && "ma-menu__item--expanded")}
              onFocus={itemProps.onFocus}
              onKeyDown={(event) => { onItemKeyDown(event, item, index); }}
              onPointerEnter={() => {
                if (disabled) return;
                roving.focusItem(index);
                if (type === "submenu") setOpen({ index, focus: "none" });
                else if (open) setOpen(undefined);
              }}
              onClick={() => { activate(item, index); }}
            >
              <span className="ma-menu__check ma-icon" aria-hidden="true">
                {item.checked ? (type === "radio" ? DOT : CHECK) : item.icon}
              </span>
              <span className="ma-menu__label">{item.label}</span>
              {item.accelerator && <span className="ma-menu__accelerator">{formatAccelerator(item.accelerator)}</span>}
              {type === "submenu" && (
                <span className="ma-menu__chevron ma-icon" aria-hidden="true">
                  {CHEVRON}
                </span>
              )}
            </div>
            {expanded && item.submenu && (
              <Submenu anchor={elements.current[index] ?? null}>
                <MenuPanel
                  items={item.submenu}
                  onCommand={onCommand}
                  onDismiss={onDismiss}
                  onCloseLevel={() => {
                    setOpen(undefined);
                    roving.focusItem(index);
                  }}
                  autoFocus={open.focus}
                  label={item.label}
                  level={level + 1}
                />
              </Submenu>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** A cascading submenu: fixed to the right of its item (the left when the right has no room), inside the window. */
function Submenu({ anchor, children }: { readonly anchor: HTMLElement | null; readonly children: ReactNode }) {
  const own = useRef<HTMLDivElement | null>(null);
  const [style, setStyle] = useState<CSSProperties>({ top: 0, left: 0, visibility: "hidden" });

  useLayoutEffect(() => {
    if (!anchor || !own.current) return;
    const a = anchor.getBoundingClientRect();
    const width = own.current.offsetWidth;
    const height = own.current.offsetHeight;
    let left = a.right;
    if (left + width > window.innerWidth - MARGIN) left = Math.max(MARGIN, a.left - width);
    const top = Math.max(MARGIN, Math.min(a.top - MARGIN / 2, window.innerHeight - height - MARGIN));
    setStyle({ top, left, maxHeight: window.innerHeight - 2 * MARGIN });
  }, [anchor]);

  return (
    <div ref={own} className="ma-popover ma-menu-popover ma-menu-popover--sub" style={style}>
      {children}
    </div>
  );
}

export interface MenuProps {
  readonly items: readonly MenuItem[];
  /** The element the menu hangs from, e.g. the button that opens it. */
  readonly anchor: RefObject<HTMLElement | null>;
  readonly open: boolean;
  /** Called on Escape, an outside press, Tab and after a command. */
  readonly onClose: () => void;
  readonly onCommand?: MenuCommandHandler;
  /** Which item takes focus on open: "first" (Enter, Down), "last" (Up) or "none" (a pointer). Default "first". */
  readonly autoFocus?: MenuFocus;
  /** Default "bottom". */
  readonly side?: PopoverSide;
  /** Default "start". */
  readonly align?: PopoverAlign;
  readonly label?: string;
  readonly className?: string;
  /** Left and Right on items without submenus, for a menu bar. */
  readonly onNavigateBar?: (step: 1 | -1) => void;
  /** Give focus back to the anchor when a command or Escape closes the menu. Default true. */
  readonly restoreFocus?: boolean;
}

/**
 * A drop-down menu on Popover (the WPF DropdownMenu): items, separators, disabled items, checkbox and radio items,
 * icons, accelerator text and cascading submenus. Up/Down, Home/End and typeahead move; Enter or Space chooses;
 * Right opens a submenu and Left or Escape closes it; Escape closes the menu.
 */
export function Menu({
  items,
  anchor,
  open,
  onClose,
  onCommand,
  autoFocus = "first",
  side = "bottom",
  align = "start",
  label,
  className,
  onNavigateBar,
  restoreFocus = true,
}: MenuProps) {
  const dismiss = () => {
    onClose();
    if (restoreFocus) anchor.current?.focus();
  };
  return (
    <Popover
      anchor={anchor}
      open={open}
      onClose={dismiss}
      side={side}
      align={align}
      matchWidth={false}
      className={cx("ma-menu-popover", className)}
    >
      <MenuPanel items={items} onCommand={onCommand} onDismiss={dismiss} onNavigateBar={onNavigateBar} autoFocus={autoFocus} label={label} />
    </Popover>
  );
}
