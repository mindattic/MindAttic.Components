import { TabStrip } from "@mindattic/electron-react";
import { formatAccelerator } from "../commands/accelerator.js";
import { openArea } from "../routing/areas.js";
import { useRoute } from "../routing/router.js";
import { useShell } from "../ShellContext.js";

export interface AreaTabsProps {
  /** The tab list's accessible name. Default "Areas". */
  readonly label?: string;
}

/** A tab per area (TabStrip), the routed area selected; choosing one switches to where that area last was. */
export function AreaTabs({ label = "Areas" }: AreaTabsProps) {
  const { registry } = useShell();
  const { area: current } = useRoute();
  if (registry.areas.length === 0) return null;
  return (
    <TabStrip
      className="ma-shell-areas"
      label={label}
      items={registry.areas.map((area) => ({
        key: area.id,
        label: area.title,
        icon: area.icon,
        badge: area.badge,
        title: area.accelerator ? `${area.title} (${formatAccelerator(area.accelerator)})` : area.title,
      }))}
      selectedKey={current?.id}
      onSelectedKeyChange={(id) => {
        const area = registry.areas.find((candidate) => candidate.id === id);
        if (area && area.id !== current?.id) openArea(area);
      }}
    />
  );
}
