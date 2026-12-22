import { Box3, MathUtils, Spherical, Vector3, type Object3D, type Vector3Like } from "three";

/** Where a camera stands and the point it looks at and orbits about. The scene is Y up. */
export interface CameraView {
  readonly position: Vector3;
  readonly target: Vector3;
}

/** Which way `fov` is measured: three.js cameras are vertical, WPF's PerspectiveCamera is horizontal. */
export type FovAxis = "vertical" | "horizontal";

export interface FrameOptions {
  /** From the box's centre toward the camera. Default: a three-quarter view from the front, a little above. */
  readonly direction?: Vector3Like;
  /** Room left around the box: 1 touches the view's edges. Default 1.05. */
  readonly margin?: number;
  /**
   * `"box"` (default) backs off until the box's eight corners are in view; `"sphere"` until its bounding sphere is, so
   * the distance is the same from every direction.
   */
  readonly fit?: "box" | "sphere";
}

/** The default direction a box is framed from. */
export const THREE_QUARTER: Vector3Like = { x: 0.95, y: 0.62, z: 1.05 };

const UP = new Vector3(0, 1, 0);
const MIN_POLAR = 0.01;

/** The vertical angle, in degrees, of a view `fovDegrees` wide along `axis` at `aspect` (width / height). */
export function verticalFov(fovDegrees: number, axis: FovAxis, aspect: number): number {
  if (axis === "vertical" || !(aspect > 0)) return fovDegrees;
  return MathUtils.radToDeg(2 * Math.atan(Math.tan(MathUtils.degToRad(fovDegrees) / 2) / aspect));
}

/** The camera's right and up for a look direction (unit length); right falls back to +X looking straight up or down. */
function basis(look: Vector3): { right: Vector3; up: Vector3 } {
  const right = new Vector3().crossVectors(look, UP);
  if (right.lengthSq() < 1e-12) right.set(1, 0, 0);
  right.normalize();
  return { right, up: new Vector3().crossVectors(right, look) };
}

/** The view that shows the whole of `box`, or undefined when the box is empty. `fov` is vertical, in degrees. */
export function frameBox(box: Box3, fov: number, aspect: number, options: FrameOptions = {}): CameraView | undefined {
  if (box.isEmpty()) return undefined;
  const { direction = THREE_QUARTER, margin = 1.05, fit = "box" } = options;
  const target = box.getCenter(new Vector3());
  const back = new Vector3(direction.x, direction.y, direction.z);
  if (back.lengthSq() < 1e-12) back.set(0, 0, 1);
  back.normalize();
  const tanV = Math.tan(MathUtils.degToRad(fov) / 2);
  const tanH = tanV * aspect;
  const radius = box.getSize(new Vector3()).length() / 2;
  let distance: number;
  if (fit === "sphere") {
    distance = (radius / Math.sin(Math.atan(Math.min(tanV, tanH)))) * margin;
  } else {
    const { right, up } = basis(back.clone().negate());
    distance = 0;
    const corner = new Vector3();
    for (let i = 0; i < 8; i++) {
      corner
        .set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)
        .sub(target);
      const toward = corner.dot(back);
      distance = Math.max(
        distance,
        toward + (Math.abs(corner.dot(up)) * margin) / tanV,
        toward + (Math.abs(corner.dot(right)) * margin) / tanH,
      );
    }
  }
  return { position: target.clone().addScaledVector(back, Math.max(distance, radius * 0.01, 1e-3)), target };
}

/** Turntable orbit about the target, in radians: `yaw` about Y, `pitch` over the top, stopping short of the poles. */
export function orbitView(view: CameraView, yaw: number, pitch: number): CameraView {
  const at = new Spherical().setFromVector3(view.position.clone().sub(view.target));
  at.theta += yaw;
  at.phi = MathUtils.clamp(at.phi + pitch, MIN_POLAR, Math.PI - MIN_POLAR);
  return { position: new Vector3().setFromSpherical(at).add(view.target), target: view.target.clone() };
}

/** Slides the camera and its target across the view so what is at the target's depth follows the pointer by `dx`, `dy` px. */
export function panView(view: CameraView, dx: number, dy: number, fov: number, height: number): CameraView {
  const look = view.target.clone().sub(view.position);
  const perPixel = (2 * look.length() * Math.tan(MathUtils.degToRad(fov) / 2)) / Math.max(height, 1);
  const { right, up } = basis(look.normalize());
  const by = right.multiplyScalar(-dx * perPixel).addScaledVector(up, dy * perPixel);
  return { position: view.position.clone().add(by), target: view.target.clone().add(by) };
}

/** Scales the distance to the target by `factor` (below 1 is closer), about the target or about `centre`. */
export function zoomView(view: CameraView, factor: number, centre: Vector3 = view.target): CameraView {
  const about = (point: Vector3) => point.clone().sub(centre).multiplyScalar(factor).add(centre);
  const next = { position: about(view.position), target: about(view.target) };
  return next.position.distanceTo(next.target) < 1e-6 ? view : next;
}

/** Near and far planes that hold all of `scene` from `position`, near tight enough for depth to stay precise. */
export function clipPlanes(position: Vector3, scene: Box3): { near: number; far: number } {
  if (scene.isEmpty()) return { near: 0.01, far: 1000 };
  const size = scene.getSize(new Vector3()).length();
  const far = (position.distanceTo(scene.getCenter(new Vector3())) + size) * 2 + 1e-3;
  const near = 0.25 * Math.max(scene.distanceToPoint(position), 0.01 * size);
  return { near: MathUtils.clamp(near, far * 1e-6, far * 0.01), far };
}

/**
 * True for an object marked with `markDecor`: grids, bases and selection boxes, which are drawn but neither framed nor
 * picked.
 */
export function isDecor(object: Object3D): boolean {
  return object.userData.decor === true;
}

/** Marks `object` as decoration (see `isDecor`) and returns it. */
export function markDecor<T extends Object3D>(object: T): T {
  object.userData.decor = true;
  return object;
}

/** The world box around `objects`, leaving out decoration unless `decor` is set. */
export function boundsOf(objects: Iterable<Object3D>, options: { readonly decor?: boolean } = {}): Box3 {
  const box = new Box3();
  for (const object of objects) if (options.decor || !isDecor(object)) box.expandByObject(object);
  return box;
}
