import type { AreaContribution, CommandContribution, PageContribution, PanelContribution } from "../contributions.js";
import { areaPath } from "../registry.js";
import { navigateTo, type RouteLocation } from "./navigate.js";

/** The last location shown in each area of this window, so switching back returns to it. */
const visited = new Map<string, RouteLocation>();

/** The id of the area a page or panel belongs to: its areaId, else the first area; undefined in an app without areas. */
export function areaIdOf(
  areas: readonly Pick<AreaContribution, "id">[],
  contribution: Pick<PageContribution | PanelContribution, "areaId">,
): string | undefined {
  return contribution.areaId ?? areas[0]?.id;
}

/** Remembers the location the window showed in the area. The Router calls it on every route. */
export function rememberAreaLocation(areaId: string, location: RouteLocation): void {
  visited.set(areaId, location);
}

/** Where switching to the area goes: the last location shown in it in this window, else the area's path. */
export function areaLocation(area: Pick<AreaContribution, "id" | "path">): RouteLocation {
  return visited.get(area.id) ?? { path: areaPath(area), query: {} };
}

/** Switches the window to the area, where it last was. */
export function openArea(area: Pick<AreaContribution, "id" | "path">): void {
  navigateTo(areaLocation(area));
}

/** A "Go to <title>" command per area (id "shell.area.<id>", category "View") carrying the area's accelerator. */
export function areaCommands(areas: readonly AreaContribution[]): CommandContribution[] {
  return areas.map((area) => ({
    id: `shell.area.${area.id}`,
    title: `Go to ${area.title}`,
    category: "View",
    icon: area.icon,
    accelerator: area.accelerator,
    order: area.order,
    run: () => {
      openArea(area);
    },
  }));
}
