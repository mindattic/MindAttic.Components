import type { Object3D } from "three";
import { boundsOf } from "./camera.js";

export interface PlaceOptions {
  /** The space left before it. Default: 15% of its own larger side on the floor. */
  readonly gap?: number;
}

/**
 * Stands `object` on the floor (y = 0) to the right of everything in `others`, centred on z = 0; the first goes at the
 * origin. Nothing else moves, so models can join one at a time. Move the objects a viewport shows, not their children.
 */
export function placeBeside(object: Object3D, others: readonly Object3D[], { gap }: PlaceOptions = {}): void {
  const box = boundsOf([object], { decor: true });
  if (box.isEmpty()) return;
  const placed = boundsOf(others.filter((other) => other !== object));
  const width = box.max.x - box.min.x;
  const depth = box.max.z - box.min.z;
  const left = placed.isEmpty() ? -width / 2 : placed.max.x + (gap ?? 0.15 * Math.max(width, depth));
  object.position.x += left - box.min.x;
  object.position.y -= box.min.y;
  object.position.z -= (box.min.z + box.max.z) / 2;
}

/** Stands objects side by side on the floor, left to right, in the order given. */
export function lineUp(objects: readonly Object3D[], options?: PlaceOptions): void {
  objects.forEach((object, i) => { placeBeside(object, objects.slice(0, i), options); });
}
