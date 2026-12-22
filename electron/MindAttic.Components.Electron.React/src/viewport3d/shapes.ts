import {
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Quaternion,
  SphereGeometry,
  Vector3,
  type ColorRepresentation,
  type Vector3Like,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { markDecor } from "./camera.js";

const Y = new Vector3(0, 1, 0);

/** Turns a geometry built up the Y axis to run from `from` along `direction` (unit length). */
function along(geometry: BufferGeometry, from: Vector3Like, direction: Vector3): BufferGeometry {
  return geometry.applyQuaternion(new Quaternion().setFromUnitVectors(Y, direction)).translate(from.x, from.y, from.z);
}

/**
 * A solid arrow from `from` along `direction`, `length` long over all, its shaft `shaft` in radius. Empty when the
 * direction or length is zero.
 */
export function arrowGeometry(from: Vector3Like, direction: Vector3Like, length: number, shaft: number): BufferGeometry {
  const unit = new Vector3(direction.x, direction.y, direction.z);
  if (unit.lengthSq() < 1e-18 || !(length > 0)) return new BufferGeometry();
  unit.normalize();
  const head = Math.min(length * 0.35, shaft * 5);
  const neck = length - head;
  const parts = [
    new CylinderGeometry(shaft, shaft, neck, 12).translate(0, neck / 2, 0),
    new ConeGeometry(shaft * 2.6, head, 16).translate(0, neck + head / 2, 0),
  ];
  const merged = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return along(merged, from, unit);
}

/**
 * The surface a cone of fire covers: open, its apex at `apex`, opening along `direction` to `halfAngle` degrees either
 * side, `length` from the apex to the rim. From a hemisphere up it is the part of a sphere the cone covers. Draw it with
 * a double-sided material.
 */
export function fireConeGeometry(apex: Vector3Like, direction: Vector3Like, halfAngle: number, length: number): BufferGeometry {
  const unit = new Vector3(direction.x, direction.y, direction.z);
  if (unit.lengthSq() < 1e-18 || !(length > 0)) return new BufferGeometry();
  const half = MathUtils.degToRad(MathUtils.clamp(halfAngle, 1, 179));
  if (half > Math.PI / 2 - 0.02) {
    return along(new SphereGeometry(length, 32, 12, 0, 2 * Math.PI, 0, half), apex, unit.normalize());
  }
  const height = length * Math.cos(half);
  const cone = new ConeGeometry(length * Math.sin(half), height, 32, 1, true).rotateX(Math.PI).translate(0, height / 2, 0);
  return along(cone, apex, unit.normalize());
}

export interface GridOptions {
  /** The middle of the grid; it lies flat at this height. */
  readonly center: Vector3Like;
  /** Its side. */
  readonly extent: number;
  /** The distance between thin lines. */
  readonly minor: number;
  /** Every how many thin lines a strong one comes. Default 5. */
  readonly majorEvery?: number;
  /** Default: a grey that shows on dark and light backgrounds. */
  readonly color?: ColorRepresentation;
}

const MAX_GRID_LINES = 1000;

/** A flat grid. It is decoration: neither framed nor picked. */
export function grid({ center, extent, minor, majorEvery = 5, color = "#808a99" }: GridOptions): Group {
  const half = extent / 2;
  const steps = Math.min(Math.floor(half / minor + 1e-6), MAX_GRID_LINES / 2);
  const thin: number[] = [];
  const strong: number[] = [];
  for (let i = -steps; i <= steps; i++) {
    const at = i * minor;
    (i % majorEvery === 0 ? strong : thin).push(at, 0, -half, at, 0, half, -half, 0, at, half, 0, at);
  }
  const lines = (points: number[], opacity: number) =>
    new LineSegments(
      new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3)),
      new LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
  const group = markDecor(new Group().add(lines(thin, 0.2), lines(strong, 0.45)));
  group.position.set(center.x, center.y, center.z);
  return group;
}
