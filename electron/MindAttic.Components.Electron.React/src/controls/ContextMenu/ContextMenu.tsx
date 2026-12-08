import { useEffect, useRef, useState, type ComponentPropsWithRef, type KeyboardEvent, type MouseEvent } from "react";
import type { MindatticApi } from "@mindattic/electron-bridge";
import { cx } from "../../cx.js";
import { Menu, findMenuItem, toMenuItemModel, type MenuCommandHandler, type MenuItem } from "../Menu/Menu.js";

export interface ContextMenuProps extends ComponentPropsWithRef<"div"> {
  /** The menu; a function builds it for the press (e.g. from the row under the pointer). */
  readonly items: readonly MenuItem[] | ((event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>) => readonly MenuItem[]);
  readonly onCommand?: MenuCommandHandler;
  /**
   * Show Electron's native menu through window.mindattic.desktop.popupContextMenu when the preload has it (a
   * browser falls back to the kit's menu). Native menus have no icons. Default false.
   */
  readonly native?: boolean;
  /** The menu's accessible name. */
  readonly label?: string;
  readonly disabled?: boolean;
}

function desktopApi() {
  return (globalThis as { mindattic?: MindatticApi }).mindattic?.desktop;
}

/**
 * A right-click menu over its children: a right click, the Menu key or Shift+F10 opens it at the pointer (or under
 * the focused element). The kit's Menu by default, or the OS menu with `native`.
 */
export function ContextMenu({ items, onCommand, native = false, label, disabled = false, className, onContextMenu, onKeyDown, children, ...rest }: ContextMenuProps) {
  const anchor = useRef<HTMLSpanElement | null>(null);
  const [shown, setShown] = useState<{ readonly items: readonly MenuItem[]; readonly x: number; readonly y: number } | undefined>(undefined);
  const nativeItems = useRef<readonly MenuItem[] | undefined>(undefined);
  const returnFocus = useRef<HTMLElement | null>(null);
  const onCommandRef = useRef(onCommand);
  useEffect(() => {
    onCommandRef.current = onCommand;
  });

  useEffect(() => {
    const desktop = native ? desktopApi() : undefined;
    if (!desktop) return;
    return desktop.onMenuCommand((command) => {
      const menu = nativeItems.current;
      if (command.source !== "context" || !menu) return;
      const item = findMenuItem(menu, command.id);
      if (!item) return;
      nativeItems.current = undefined;
      item.onSelect?.(command.checked);
      onCommandRef.current?.(item, command.checked);
    });
  }, [native]);

  const openAt = (event: MouseEvent<HTMLDivElement> | KeyboardEvent<HTMLDivElement>, x: number, y: number) => {
    const menu = typeof items === "function" ? items(event) : items;
    const desktop = native ? desktopApi() : undefined;
    if (desktop) {
      nativeItems.current = menu;
      void desktop.popupContextMenu({ menu: toMenuItemModel(menu), x: Math.round(x), y: Math.round(y) }).finally(() => {
        setTimeout(() => {
          if (nativeItems.current === menu) nativeItems.current = undefined;
        }, 250);
      });
      return;
    }
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setShown({ items: menu, x, y });
  };

  return (
    <div
      {...rest}
      className={cx("ma-context-menu-target", className)}
      onContextMenu={(event) => {
        onContextMenu?.(event);
        if (disabled || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
        event.preventDefault();
        openAt(event, event.clientX, event.clientY);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (disabled || event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
        if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return;
        event.preventDefault();
        const box = (event.target as HTMLElement).getBoundingClientRect();
        openAt(event, box.left, box.bottom);
      }}
    >
      {children}
      <span ref={anchor} aria-hidden="true" className="ma-context-menu-anchor" style={shown ? { left: shown.x, top: shown.y } : undefined} />
      {shown && (
        <Menu
          items={shown.items}
          anchor={anchor}
          open
          onClose={() => {
            setShown(undefined);
            requestAnimationFrame(() => {
              if (document.activeElement === document.body) returnFocus.current?.focus();
            });
          }}
          onCommand={onCommand}
          label={label}
          restoreFocus={false}
        />
      )}
    </div>
  );
}

