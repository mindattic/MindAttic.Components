import { useId, useRef, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { ResizeHandle } from "./ResizeHandle.js";
import { useStoredState } from "./useStoredState.js";

export interface SplitterProps extends Omit<ComponentPropsWithRef<"div">, "children"> {
  /** "horizontal" lays the panes side by side; "vertical" stacks them. Default "horizontal". */
  readonly orientation?: "horizontal" | "vertical";
  /** The two panes; nest Splitters for more. */
  readonly children: readonly [ReactNode, ReactNode];
  /** The first pane's size as a percent of the splitter (0 to 100). */
  readonly size?: number;
  /** Default 50. */
  readonly defaultSize?: number;
  readonly onSizeChange?: (size: number) => void;
  /** Smallest first-pane size in percent. Default 10. */
  readonly min?: number;
  /** Largest first-pane size in percent. Default 90. */
  readonly max?: number;
  /** One arrow key press in percent. Default 2. */
  readonly step?: number;
  /** Enter on the handle collapses the first pane (or restores it). Default true. */
  readonly collapsible?: boolean;
  readonly collapsed?: boolean;
  readonly defaultCollapsed?: boolean;
  readonly onCollapsedChange?: (collapsed: boolean) => void;
  /** Saves the size and collapsed state under this key (localStorage), so they survive reloads. */
  readonly persistKey?: string;
  /** The handle's accessible name. Default "Resize". */
  readonly handleLabel?: string;
}

/**
 * Two panes with a draggable handle between them, as WPF's GridSplitter: drag or use the arrow keys to resize, Home
 * and End for the limits, Enter to collapse the first pane. Sizes are percents, so the split holds as the window
 * resizes, and `persistKey` keeps them across reloads.
 */
export function Splitter({
  orientation = "horizontal",
  children,
  size,
  defaultSize = 50,
  onSizeChange,
  min = 10,
  max = 90,
  step = 2,
  collapsible = true,
  collapsed,
  defaultCollapsed = false,
  onCollapsedChange,
  persistKey,
  handleLabel = "Resize",
  className,
  ref,
  ...rest
}: SplitterProps) {
  const own = useRef<HTMLDivElement | null>(null);
  const firstId = useId();
  const [current, setSize] = useStoredState(size, defaultSize, onSizeChange, persistKey && `${persistKey}:size`);
  const [isCollapsed, setCollapsed] = useStoredState(collapsed, defaultCollapsed, onCollapsedChange, persistKey && `${persistKey}:collapsed`);
  const shown = collapsible && isCollapsed ? 0 : Math.min(max, Math.max(min, current));
  const horizontal = orientation === "horizontal";

  return (
    <div {...rest} ref={mergeRefs(own, ref)} className={cx("ma-splitter", `ma-splitter--${orientation}`, className)}>
      <div id={firstId} className="ma-splitter__pane" style={{ flexBasis: `${String(shown)}%` }} hidden={shown === 0 || undefined}>
        {children[0]}
      </div>
      <ResizeHandle
        orientation={horizontal ? "vertical" : "horizontal"}
        value={shown}
        min={collapsible && isCollapsed ? 0 : min}
        max={max}
        step={step}
        scale={() => (own.current ? (horizontal ? own.current.clientWidth : own.current.clientHeight) / 100 : 1)}
        onResize={(next) => {
          if (isCollapsed) setCollapsed(false);
          setSize(Math.max(min, next));
        }}
        onToggle={collapsible ? () => { setCollapsed(!isCollapsed); } : undefined}
        label={handleLabel}
        controls={firstId}
      />
      <div className="ma-splitter__pane ma-splitter__pane--rest">{children[1]}</div>
    </div>
  );
}
