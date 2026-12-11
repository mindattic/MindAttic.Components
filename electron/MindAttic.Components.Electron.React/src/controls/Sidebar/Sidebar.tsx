import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { ResizeHandle } from "../Splitter/ResizeHandle.js";
import { useStoredState } from "../Splitter/useStoredState.js";

/** Segoe Fluent Icons GlobalNavButton (the hamburger). */
const TOGGLE = "";

export interface SidebarProps extends ComponentPropsWithRef<"aside"> {
  /** The window edge it sits on. Default "start". */
  readonly side?: "start" | "end";
  /** Its accessible name. Default "Sidebar". */
  readonly label?: string;
  readonly collapsed?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly onCollapsedChange?: (collapsed: boolean) => void;
  /** The expanded width in px. */
  readonly width?: number;
  /** Default 240. */
  readonly defaultWidth?: number;
  readonly onWidthChange?: (width: number) => void;
  /** Default 160. */
  readonly minWidth?: number;
  /** Default 480. */
  readonly maxWidth?: number;
  /** The collapsed rail's width in px; 0 hides it entirely. Default 48. */
  readonly collapsedWidth?: number;
  /** Show the drag handle on the inner edge. Default true. */
  readonly resizable?: boolean;
  /** Show the collapse button in the header. Default true. */
  readonly showToggle?: boolean;
  /** Content at the top, beside the collapse button. */
  readonly header?: ReactNode;
  /** Content pinned to the bottom. */
  readonly footer?: ReactNode;
  /** Saves the width and collapsed state under this key (localStorage), so they survive reloads. */
  readonly persistKey?: string;
}

/**
 * The app's side panel: collapses to a rail (button, or Enter on its resize handle), resizes by dragging or the arrow
 * keys on its inner edge, and remembers both under `persistKey`. A collapsed sidebar carries .ma-sidebar--collapsed so
 * its content can show icons only.
 */
export function Sidebar({
  side = "start",
  label = "Sidebar",
  collapsed,
  defaultCollapsed = false,
  onCollapsedChange,
  width,
  defaultWidth = 240,
  onWidthChange,
  minWidth = 160,
  maxWidth = 480,
  collapsedWidth = 48,
  resizable = true,
  showToggle = true,
  header,
  footer,
  persistKey,
  className,
  style,
  children,
  ...rest
}: SidebarProps) {
  const contentId = useId();
  const [isCollapsed, setCollapsed] = useStoredState(collapsed, defaultCollapsed, onCollapsedChange, persistKey && `${persistKey}:collapsed`);
  const [current, setWidth] = useStoredState(width, defaultWidth, onWidthChange, persistKey && `${persistKey}:width`);
  const expanded = Math.min(maxWidth, Math.max(minWidth, current));
  const shown = isCollapsed ? collapsedWidth : expanded;
  const toggleLabel = isCollapsed ? `Expand ${label}` : `Collapse ${label}`;

  return (
    <aside
      {...rest}
      aria-label={label}
      className={cx("ma-sidebar", `ma-sidebar--${side}`, isCollapsed && "ma-sidebar--collapsed", className)}
      style={{ ...style, width: shown }}
    >
      <div id={contentId} className="ma-sidebar__body" hidden={(isCollapsed && collapsedWidth === 0) || undefined}>
        {(showToggle || (header !== undefined && header !== null)) && (
          <div className="ma-sidebar__header">
            {showToggle && (
              <button
                type="button"
                className="ma-sidebar__toggle ma-icon"
                aria-label={toggleLabel}
                title={toggleLabel}
                aria-expanded={!isCollapsed}
                aria-controls={contentId}
                onClick={() => { setCollapsed(!isCollapsed); }}
              >
                {TOGGLE}
              </button>
            )}
            {header !== undefined && header !== null && <div className="ma-sidebar__header-content">{header}</div>}
          </div>
        )}
        <div className="ma-sidebar__content">{children}</div>
        {footer !== undefined && footer !== null && <div className="ma-sidebar__footer">{footer}</div>}
      </div>
      {resizable && (
        <ResizeHandle
          className="ma-sidebar__handle"
          orientation="vertical"
          value={shown}
          min={isCollapsed ? collapsedWidth : minWidth}
          max={maxWidth}
          step={16}
          scale={() => 1}
          invert={side === "end"}
          onResize={(next) => {
            if (isCollapsed) setCollapsed(false);
            setWidth(Math.max(minWidth, next));
          }}
          onToggle={() => { setCollapsed(!isCollapsed); }}
          label={`Resize ${label}`}
          controls={contentId}
        />
      )}
    </aside>
  );
}
