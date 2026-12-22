import type { Intersection, Object3D, Raycaster } from "three";
import { isDecor } from "./camera.js";

/** Orders hits: the lowest number first, the nearest first among equals; undefined leaves the hit out. */
export type HitRank = (hit: Intersection) => number | undefined;

/**
 * Everything a raycaster meets in `roots` and below them, however deep behind other objects, best first. Hidden objects
 * and decoration (`markDecor`) are passed through.
 */
export function pickHits(raycaster: Raycaster, roots: readonly Object3D[], rank: HitRank = () => 0): Intersection[] {
  const hits: Intersection[] = [];
  const visit = (object: Object3D) => {
    if (!object.visible || isDecor(object)) return;
    raycaster.intersectObject(object, false, hits);
    object.children.forEach(visit);
  };
  roots.forEach(visit);
  return hits
    .flatMap((hit) => {
      const order = rank(hit);
      return order === undefined ? [] : [{ hit, order }];
    })
    .sort((a, b) => a.order - b.order || a.hit.distance - b.hit.distance)
    .map(({ hit }) => hit);
}
