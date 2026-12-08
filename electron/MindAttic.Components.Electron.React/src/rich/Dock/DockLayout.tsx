import { useEffect, useMemo, useRef, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { Splitter } from "../../controls/Splitter/Splitter.js";
import { useStoredState } from "../../controls/Splitter/useStoredState.js";
import { DockGroup, paneName, type DockPane } from "./DockGroup.js";
import { dockPositionsFor, useDockDrag } from "./dragDock.js";
import { DropTargets } from "./DropTargets.js";
import {
  activePane,
  closePane,
  dockGroups,
  movePane,
  reopenPane,
  reorderPanes,
  restoreLayout,
  setActivePane,
  setSplitSize,
  type ClosedPane,
  type DockLayoutState,
  type DockNode,
  type DockPosition,
} from "./layoutModel.js";

export interface DockLayoutOptions {
  /** The panes the app has; their ids are what the layout stores. */
  readonly panes: readonly DockPane[];
  /** The layout a first launch and a reset show. */
  readonly defaultLayout: DockLayoutState;
  /** Saves the layout under this key (localStorage) as plain JSON, so it restores on relaunch. */
  readonly persistKey?: string;
}

export interface DockLayoutController {
  readonly layout: DockLayoutState;
  readonly setLayout: (layout: DockLayoutState) => void;
  /** Closes a pane; `reopen` brings it back where it was. */
  readonly close: (pane: string) => void;
  /** Shows a closed pane again (in `group` when given), or makes an open one active. */
  readonly reopen: (pane: string, group?: string) => void;
  /** Docks a pane against a group: beside it on a side, or into it as a tab. */
  readonly move: (pane: string, group: string, position: DockPosition, index?: number) => void;
  /** Back to the default layout. */
  readonly reset: () => void;
  /** The closed panes, most recently closed last, e.g. for a "reopen" menu. */
  readonly closed: readonly ClosedPane[];
}

/**
 * The state behind a DockLayout, for apps that offer reopen and reset commands: the layout (saved under `persistKey`
 * and fitted to the current panes on restore) and the actions that change it.
 */
export function useDockLayout({ panes, defaultLayout, persistKey }: DockLayoutOptions): DockLayoutController {
  const [stored, setStored] = useStoredState<unknown>(undefined, defaultLayout, undefined, persistKey);
  const ids = panes.map((pane) => pane.id).join("\n");
  const layout = useMemo(() => restoreLayout(stored, defaultLayout, ids.split("\n")), [stored, defaultLayout, ids]);
  const setLayout = (next: DockLayoutState) => setStored(next);
  return {
    layout,
    setLayout,
    close: (pane) => setLayout(closePane(layout, pane)),
    reopen: (pane, group) => setLayout(reopenPane(layout, pane, group)),
    move: (pane, group, position, index) => setLayout(movePane(layout, pane, group, position, index)),
    reset: () => setLayout(defaultLayout),
    closed: layout.closed,
  };
}

export interface DockLayoutProps extends Omit<ComponentPropsWithRef<"div">, "children">, DockLayoutOptions {
  /** The layout from useDockLayout (or the app's own state); leave it out and DockLayout keeps its own. */
  readonly layout?: DockLayoutState;
  readonly onLayoutChange?: (layout: DockLayoutState) => void;
  /** Shown when every pane is closed. */
  readonly empty?: ReactNode;
  /** The layout's accessible name. Default "Panes". */
  readonly label?: string;
}

/**
 * Dockable panes, as in Visual Studio: a JSON layout tree of row and column splits (each a Splitter, resized by mouse
 * or keyboard) and tab groups (each a TabStrip over its panels). Dragging a pane's tab shows drop targets over every
 * group to dock it left, right, top, bottom or as a tab; Alt+Shift+M on a focused tab offers the same targets as
 * buttons from the keyboard. Panes close from their tab and reopen by id, and
 * with `persistKey` the layout survives relaunches as plain JSON. Use `useDockLayout` to drive reopen and reset from
 * the app's menus.
 */
export function DockLayout({ panes, defaultLayout, persistKey, layout, onLayoutChange, empty, label = "Panes", className, ref, ...rest }: DockLayoutProps) {
  const own = useDockLayout({ panes, defaultLayout, persistKey });
  const current = layout ?? own.layout;
  const byId = useMemo(() => new Map(panes.map((pane) => [pane.id, pane])), [panes]);
  const set = (next: DockLayoutState) => {
    if (layout === undefined) own.setLayout(next);
    onLayoutChange?.(next);
  };

  const drag = useDockDrag();
  const root = useRef<HTMLDivElement | null>(null);
  const focusPane = useRef<string | undefined>(undefined);
  useEffect(() => {
    const pane = focusPane.current;
    if (pane === undefined) return;
    focusPane.current = undefined;
    root.current?.querySelector<HTMLElement>(`[role="tab"][data-key="${CSS.escape(pane)}"]`)?.focus();
  });

  const move = drag.move;
  const firstTargetGroup = move?.mode === "keyboard" ? dockGroups(current.root).find((g) => dockPositionsFor(g, move.pane).length > 0)?.id : undefined;
  const finish = (pane: string) => {
    if (move?.mode === "keyboard") focusPane.current = pane;
    drag.end();
  };

  const render = (node: DockNode): ReactNode => {
    if (node.type === "group") {
      const shown = activePane(node);
      return (
        <DockGroup
          key={node.id}
          group={node}
          panes={byId}
          onSelect={(pane) => set(setActivePane(current, node.id, pane))}
          onClose={(pane) => set(closePane(current, pane))}
          onReorder={(order) => set(reorderPanes(current, node.id, order))}
          onPaneDragStart={(pane) => drag.start(pane, "drag")}
          onPaneDragEnd={drag.end}
          onPaneMoveKey={(pane) => drag.start(pane, "keyboard")}
          overlay={
            move && (
              <DropTargets
                paneName={paneName(byId.get(move.pane), move.pane)}
                groupName={shown === undefined ? node.id : paneName(byId.get(shown), shown)}
                positions={dockPositionsFor(node, move.pane)}
                over={move.over?.group === node.id ? move.over.position : undefined}
                onHover={(position) => drag.hover(node.id, position)}
                onDock={(position) => {
                  set(movePane(current, move.pane, node.id, position));
                  finish(move.pane);
                }}
                onCancel={() => finish(move.pane)}
                autoFocus={node.id === firstTargetGroup}
              />
            )
          }
        />
      );
    }
    return (
      <Splitter
        key={node.id}
        orientation={node.direction === "row" ? "horizontal" : "vertical"}
        size={node.size}
        onSizeChange={(size) => set(setSplitSize(current, node.id, size))}
        collapsible={false}
        handleLabel="Resize panes"
      >
        {[render(node.children[0]), render(node.children[1])]}
      </Splitter>
    );
  };

  return (
    <div {...rest} ref={mergeRefs(root, ref)} role="group" aria-label={label} className={cx("ma-dock", move && `ma-dock--moving-${move.mode}`, className)}>
      {current.root ? render(current.root) : empty}
    </div>
  );
}
