import { useId, useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { cx } from "../../cx.js";
import { useControllableState } from "../../useControllableState.js";
import { TabStrip, tabIds, type TabItem, type TabStripProps } from "../TabStrip/TabStrip.js";

export interface TabsItem extends TabItem {
  /** The tab's panel. */
  readonly content: ReactNode;
}

export interface TabsProps
  extends Omit<ComponentPropsWithRef<"div">, "onChange" | "children">,
    Pick<TabStripProps, "selectedKey" | "defaultSelectedKey" | "onSelectedKeyChange" | "onClose" | "allowReorder" | "onReorder" | "placement" | "trailing" | "label"> {
  readonly items: readonly TabsItem[];
  /** Keep every visited panel mounted (hidden) so its state survives switching. Default false: only the selected one renders. */
  readonly keepMounted?: boolean;
  /** Class names for the strip. */
  readonly stripClassName?: string;
}

/**
 * A TabStrip with the selected tab's panel (MaTabControl): role=tabpanel labelled by its tab. Placement "left"
 * stacks the tabs down a sidebar column with the panel to the right. Use TabStrip alone when the content lives
 * elsewhere.
 */
export function Tabs({
  items,
  selectedKey,
  defaultSelectedKey,
  onSelectedKeyChange,
  onClose,
  allowReorder,
  onReorder,
  placement = "top",
  trailing,
  label,
  keepMounted = false,
  stripClassName,
  className,
  ...rest
}: TabsProps) {
  const prefix = useId();
  const firstEnabled = items.find((item) => !item.disabled)?.key ?? "";
  const [selected, setSelected] = useControllableState(selectedKey, defaultSelectedKey ?? firstEnabled, onSelectedKeyChange);
  const [visited, setVisited] = useState<ReadonlySet<string>>(() => new Set([selected]));
  if (keepMounted && !visited.has(selected)) setVisited(new Set([...visited, selected]));

  return (
    <div {...rest} className={cx("ma-tabs", placement === "left" && "ma-tabs--left", className)}>
      <TabStrip
        items={items}
        selectedKey={selected}
        onSelectedKeyChange={setSelected}
        onClose={onClose}
        allowReorder={allowReorder}
        onReorder={onReorder}
        placement={placement}
        trailing={trailing}
        label={label}
        idPrefix={prefix}
        controlsPanels
        className={stripClassName}
      />
      {items.map((item) => {
        const isSelected = item.key === selected;
        if (!isSelected && !(keepMounted && visited.has(item.key))) return null;
        const ids = tabIds(prefix, item.key, item.id);
        return (
          <div key={item.key} id={ids.panel} role="tabpanel" aria-labelledby={ids.tab} tabIndex={0} hidden={!isSelected} className="ma-tabs__panel">
            {item.content}
          </div>
        );
      })}
    </div>
  );
}
