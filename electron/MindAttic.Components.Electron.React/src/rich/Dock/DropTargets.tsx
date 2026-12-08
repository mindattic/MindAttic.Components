import { useRef, type DragEvent, type KeyboardEvent } from "react";
import { cx } from "../../cx.js";
import { dockZoneAt, isPaneDrag } from "./dragDock.js";
import type { DockPosition } from "./layoutModel.js";

/** Segoe Fluent Icons glyphs for each target: arrows to the sides, a tab for the centre. */
const GLYPHS: Record<DockPosition, string> = {
  left: "",
  right: "",
  top: "",
  bottom: "",
  center: "",
};

const WORDS: Record<DockPosition, string> = {
  left: "to the left of",
  right: "to the right of",
  top: "above",
  bottom: "below",
  center: "as a tab in",
};

/** The accessible name of a drop target, e.g. "Dock Terminal to the left of Explorer". */
export function dockTargetLabel(pane: string, position: DockPosition, group: string): string {
  return `Dock ${pane} ${WORDS[position]} ${group}`;
}

export interface DropTargetsProps {
  /** The moving pane's name, for the targets' accessible names. */
  readonly paneName: string;
  /** The group's name (its active pane's title), for the targets' accessible names. */
  readonly groupName: string;
  /** The positions offered here. */
  readonly positions: readonly DockPosition[];
  /** The target under the pointer or focus, previewed as the area the pane will take. */
  readonly over?: DockPosition;
  readonly onHover: (position: DockPosition | undefined) => void;
  readonly onDock: (position: DockPosition) => void;
  readonly onCancel: () => void;
  /** Focus the first target on mount (a keyboard move). */
  readonly autoFocus?: boolean;
}

/**
 * The drop targets over one tab group while a pane moves: a preview of the area the pane will take and a compass of
 * buttons (left, top, tab, bottom, right). A drag drops on a button or anywhere over the group, docking by the
 * nearest edge band; from the keyboard, Tab walks the buttons across every group, Enter docks and Escape cancels.
 */
export function DropTargets({ paneName, groupName, positions, over, onHover, onDock, onCancel, autoFocus = false }: DropTargetsProps) {
  const own = useRef<HTMLDivElement | null>(null);
  if (positions.length === 0) return null;

  const zone = (event: DragEvent<HTMLElement>): DockPosition | undefined => {
    const button = (event.target as HTMLElement).closest<HTMLElement>("[data-position]");
    const fromButton = button?.dataset.position as DockPosition | undefined;
    if (fromButton) return fromButton;
    const rect = own.current?.getBoundingClientRect();
    const position = rect ? dockZoneAt(event.clientX, event.clientY, rect) : undefined;
    return position && positions.includes(position) ? position : undefined;
  };

  const onDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!isPaneDrag(event)) return;
    const position = zone(event);
    if (!position) {
      onHover(undefined);
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    onHover(position);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    const position = zone(event);
    if (!position) return;
    event.preventDefault();
    onDock(position);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    onCancel();
  };

  return (
    <div
      ref={own}
      className="ma-dock-drop"
      role="group"
      aria-label={`Dock targets in ${groupName}`}
      onDragOver={onDragOver}
      onDragLeave={(event) => {
        if (!own.current?.contains(event.relatedTarget as Node | null)) onHover(undefined);
      }}
      onDrop={onDrop}
      onKeyDown={onKeyDown}
    >
      {over && <div className={cx("ma-dock-drop__preview", `ma-dock-drop__preview--${over}`)} aria-hidden="true" />}
      <div className="ma-dock-drop__compass">
        {positions.map((position, index) => (
          <button
            key={position}
            type="button"
            data-position={position}
            className={cx("ma-dock-drop__target", `ma-dock-drop__target--${position}`, over === position && "ma-dock-drop__target--over", "ma-icon")}
            aria-label={dockTargetLabel(paneName, position, groupName)}
            title={dockTargetLabel(paneName, position, groupName)}
            autoFocus={autoFocus && index === 0}
            onFocus={() => onHover(position)}
            onMouseEnter={() => onHover(position)}
            onClick={() => onDock(position)}
          >
            {GLYPHS[position]}
          </button>
        ))}
      </div>
    </div>
  );
}
