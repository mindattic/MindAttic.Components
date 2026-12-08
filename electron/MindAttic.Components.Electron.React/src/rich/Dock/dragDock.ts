import { useState, type DragEvent, type KeyboardEvent } from "react";
import { TAB_DRAG_TYPE } from "../../controls/TabStrip/TabStrip.js";
import type { DockGroupNode, DockPosition } from "./layoutModel.js";

/** The drop targets in the order they are drawn and reached with Tab: the four sides, then the centre. */
export const DOCK_POSITIONS: readonly DockPosition[] = ["left", "top", "center", "bottom", "right"];

/** On a focused pane tab, this key chord starts moving the pane from the keyboard (Alt+Shift+M). */
export function isDockMoveKey(event: Pick<KeyboardEvent, "key" | "altKey" | "shiftKey" | "ctrlKey" | "metaKey">): boolean {
  return event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey && event.key.toLowerCase() === "m";
}

/**
 * Where a pointer at (`x`, `y`) over a group with box `rect` docks: the side whose edge band (`edge`, a fraction of the
 * box) it is in, nearest edge first, else the centre (as a tab).
 */
export function dockZoneAt(x: number, y: number, rect: Pick<DOMRect, "left" | "top" | "width" | "height">, edge = 0.25): DockPosition {
  const fx = (x - rect.left) / Math.max(rect.width, 1);
  const fy = (y - rect.top) / Math.max(rect.height, 1);
  const distances: [DockPosition, number][] = [
    ["left", fx],
    ["right", 1 - fx],
    ["top", fy],
    ["bottom", 1 - fy],
  ];
  const [side, distance] = distances.reduce((best, next) => (next[1] < best[1] ? next : best));
  return distance < edge ? side : "center";
}

/** The positions a pane may dock at against `group`: none beside its own group when it is alone there, never into it. */
export function dockPositionsFor(group: DockGroupNode, pane: string): DockPosition[] {
  if (!group.panes.includes(pane)) return [...DOCK_POSITIONS];
  return group.panes.length > 1 ? DOCK_POSITIONS.filter((p) => p !== "center") : [];
}

/** Whether a drag carries a pane tab. */
export function isPaneDrag(event: DragEvent): boolean {
  return Array.from(event.dataTransfer.types).includes(TAB_DRAG_TYPE);
}

/** A pane being moved: by a mouse drag of its tab, or from the keyboard. */
export interface DockMove {
  readonly pane: string;
  readonly mode: "drag" | "keyboard";
  /** The target under the pointer or focus. */
  readonly over?: { readonly group: string; readonly position: DockPosition };
}

export interface DockDrag {
  readonly move: DockMove | undefined;
  /** Starts a move; a drag's targets appear on the next frame so the browser's drag image is taken first. */
  readonly start: (pane: string, mode: DockMove["mode"]) => void;
  readonly hover: (group: string, position: DockPosition | undefined) => void;
  readonly end: () => void;
}

/** The state of a pane move across a DockLayout's groups. */
export function useDockDrag(): DockDrag {
  const [move, setMove] = useState<DockMove | undefined>(undefined);
  return {
    move,
    start: (pane, mode) => {
      if (mode === "drag" && typeof requestAnimationFrame === "function") requestAnimationFrame(() => setMove({ pane, mode }));
      else setMove({ pane, mode });
    },
    hover: (group, position) =>
      setMove((current) => {
        if (!current) return current;
        if (!position) return current.over?.group === group ? { pane: current.pane, mode: current.mode } : current;
        if (current.over?.group === group && current.over.position === position) return current;
        return { ...current, over: { group, position } };
      }),
    end: () => setMove(undefined),
  };
}
