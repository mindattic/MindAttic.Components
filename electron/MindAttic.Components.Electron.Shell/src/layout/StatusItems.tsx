import { StatusBar } from "@mindattic/electron-react";
import type { ReactNode } from "react";
import type { StatusItemContribution } from "../contributions.js";
import type { Registered } from "../registry.js";
import { useShell } from "../ShellContext.js";

function render(items: readonly Registered<StatusItemContribution>[]) {
  return items.map(({ id, component: Item }) => <Item key={id} />);
}

export interface StatusItemsProps {
  /** Extra content after the contributed start items, e.g. the panel toggles. */
  readonly start?: ReactNode;
  /** Extra content after the contributed end items. */
  readonly end?: ReactNode;
}

/** The status bar with the registry's status items, start-aligned and end-aligned, in contribution order. */
export function StatusItems({ start, end }: StatusItemsProps) {
  const { registry } = useShell();
  const items = registry.statusItems;
  return (
    <StatusBar
      start={
        <>
          {render(items.filter((item) => item.align !== "end"))}
          {start}
        </>
      }
      end={
        <>
          {render(items.filter((item) => item.align === "end"))}
          {end}
        </>
      }
    />
  );
}
