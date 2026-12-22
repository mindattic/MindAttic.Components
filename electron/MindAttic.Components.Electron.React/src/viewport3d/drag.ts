import { Plane, Vector3, type Ray } from "three";

/** Where a ray meets the plane through `through` facing `normal`; undefined when it runs along it or away from it. */
export function planeHit(ray: Ray, through: Vector3, normal: Vector3): Vector3 | undefined {
  const plane = new Plane().setFromNormalAndCoplanarPoint(normal.clone().normalize(), through);
  if (Math.abs(plane.normal.dot(ray.direction)) < 1e-9) return undefined;
  return ray.intersectPlane(plane, new Vector3()) ?? undefined;
}

/**
 * How far along the line from `origin` in direction `axis` (in the scene's units) the point nearest a ray lies;
 * undefined when the two run parallel.
 */
export function axisParameter(ray: Ray, origin: Vector3, axis: Vector3): number | undefined {
  const unit = axis.clone().normalize();
  const w = origin.clone().sub(ray.origin);
  const b = unit.dot(ray.direction);
  const c = ray.direction.lengthSq();
  const denominator = c - b * b;
  if (unit.lengthSq() === 0 || Math.abs(denominator) < 1e-9) return undefined;
  return (b * ray.direction.dot(w) - c * unit.dot(w)) / denominator;
}

/** Turns the pointer's ray into where the thing dragged goes; undefined while the ray gives no answer. */
export type DragPath = (ray: Ray) => Vector3 | undefined;

/**
 * Moves a point on the plane through it that faces `normal` (the camera's look direction for a drag across the view),
 * keeping the offset between it and where `start` grabbed it.
 */
export function planeDrag(start: Ray, point: Vector3, normal: Vector3): DragPath {
  const from = point.clone();
  const facing = normal.clone();
  const grabbed = planeHit(start, from, facing) ?? from;
  return (ray) => planeHit(ray, from, facing)?.sub(grabbed).add(from);
}

/** Moves a point along `axis` only, from where `start` grabbed it. */
export function axisDrag(start: Ray, point: Vector3, axis: Vector3): DragPath {
  const from = point.clone();
  const unit = axis.clone().normalize();
  const grabbed = axisParameter(start, from, unit) ?? 0;
  return (ray) => {
    const at = axisParameter(ray, from, unit);
    return at === undefined ? undefined : from.clone().addScaledVector(unit, at - grabbed);
  };
}
