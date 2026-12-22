import { Vector3, type Intersection, type Object3D, type Ray } from "three";
import type { HitRank } from "./pick.js";
import type { ViewportCore, ViewportPoint } from "./ViewportCore.js";

export interface PickOptions {
  /** Orders the hits, or leaves one out; see `HitRank`. Default: nearest first. */
  readonly rank?: HitRank;
  /** Look only in these. Default: everything shown, the overlay included. */
  readonly objects?: readonly Object3D[];
}

/** The pointer on a viewport at one moment. */
export interface ViewportPointer extends ViewportPoint {
  /** From the camera through the pointer, in world space. */
  readonly ray: Ray;
  /** The way the camera looks (unit length): the normal of a drag across the view. */
  readonly look: Vector3;
  readonly shiftKey: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  /** Everything under the pointer, however deep, best first. */
  pick(options?: PickOptions): Intersection[];
}

/**
 * What an app does with a press it takes from the orbit. Each part is optional: `{}` only keeps the view still, e.g.
 * for a click that selects something which can't be moved.
 */
export interface ViewportDrag {
  /** The pointer moved, once it has gone 2 px from the press. */
  readonly onMove?: (pointer: ViewportPointer) => void;
  /** The button came up; `moved` is false when `onMove` was never called. */
  readonly onEnd?: (pointer: ViewportPointer, moved: boolean) => void;
  /** Escape, or the pointer was lost: put back what `onMove` changed. */
  readonly onCancel?: () => void;
}

export interface PointerHandlers {
  /** The main button went down. Return a drag to take the press; undefined leaves it to the camera. */
  readonly onPress?: ((pointer: ViewportPointer) => ViewportDrag | undefined) | undefined;
  /** A press the app didn't take came up where it went down. */
  readonly onTap?: ((pointer: ViewportPointer) => void) | undefined;
  readonly onDoubleTap?: ((pointer: ViewportPointer) => void) | undefined;
  /** The pointer moved with no button down; undefined when it left. */
  readonly onHover?: ((pointer: ViewportPointer | undefined) => void) | undefined;
}

export function pointerFrom(core: ViewportCore, event: MouseEvent): ViewportPointer {
  const point = core.pointAt(event);
  return {
    ...point,
    ray: core.rayAt(point),
    look: core.camera.getWorldDirection(new Vector3()),
    shiftKey: event.shiftKey,
    ctrlKey: event.ctrlKey,
    altKey: event.altKey,
    pick: (options) => core.pick(point, options),
  };
}
