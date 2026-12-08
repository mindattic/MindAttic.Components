import { useId, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { TabStrip, tabIds, type TabItem } from "../../controls/TabStrip/TabStrip.js";
import { activePane, type DockGroupNode } from "./layoutModel.js";

/** A pane the dock can show: its id is what the layout JSON stores. */
export interface DockPane {
  readonly id: string;
  /** The tab label. */
  readonly title: ReactNode;
  readonly content: ReactNode;
  /** An icon glyph or element before the title. */
  readonly icon?: ReactNode;
  /** The tab's tooltip. */
  readonly tooltip?: string;
  /** Shows a close button (Delete and a middle click close too). Default true. */
  readonly closable?: boolean;
}

export interface DockGroupProps {
  readonly group: DockGroupNode;
  readonly panes: ReadonlyMap<string, DockPane>;
  readonly onSelect: (pane: string) => void;
  readonly onClose: (pane: string) => void;
  readonly onReorder: (order: string[]) => void;
  /** Extra content over the group's panels, e.g. drop targets. */
  readonly overlay?: ReactNode;
  readonly className?: string;
}

/**
 * One tab group of a DockLayout: a TabStrip of its panes (select, close, drag or Ctrl+Shift+arrows to reorder) over
 * their panels. Every pane in the group stays mounted and only the active one shows, so a terminal or an editor keeps
 * its state while another tab is up.
 */
export function DockGroup({ group, panes, onSelect, onClose, onReorder, overlay, className }: DockGroupProps) {
  const prefix = useId();
  const shown = group.panes.filter((id) => panes.has(id));
  const active = activePane({ ...group, panes: shown });
  const items: TabItem[] = shown.map((id) => {
    const pane = panes.get(id)!;
    return { key: id, label: pane.title, icon: pane.icon, title: pane.tooltip, closable: pane.closable ?? true };
  });

  return (
    <section className={cx("ma-dock-group", className)} data-group={group.id}>
      <TabStrip
        className="ma-dock-group__tabs"
        items={items}
        selectedKey={active}
        onSelectedKeyChange={onSelect}
        onClose={onClose}
        allowReorder
        onReorder={(keys) => onReorder(keys)}
        idPrefix={prefix}
        controlsPanels
        label="Panes"
      />
      <div className="ma-dock-group__body">
        {shown.map((id) => {
          const ids = tabIds(prefix, id);
          return (
            <div key={id} id={ids.panel} role="tabpanel" aria-labelledby={ids.tab} tabIndex={0} className="ma-dock-group__panel" hidden={id !== active}>
              {panes.get(id)!.content}
            </div>
          );
        })}
        {overlay}
      </div>
    </section>
  );
}
