import { Mesh, MeshStandardMaterial, SphereGeometry, Vector3, type ColorRepresentation, type Object3D, type Vector3Like } from "three";
import { arrowGeometry } from "./shapes.js";

/** One axis of an `axisTriad`: where it points in the scene and its colour. */
export interface AxisSpec {
  readonly direction: Vector3Like;
  readonly color: ColorRepresentation;
}

const DEFAULT_AXES: readonly AxisSpec[] = [
  { direction: { x: 1, y: 0, z: 0 }, color: "#ff4d4d" },
  { direction: { x: 0, y: 1, z: 0 }, color: "#5ce05c" },
  { direction: { x: 0, y: 0, z: 1 }, color: "#4d8aff" },
];

/**
 * Unit arrows for an inset: X red, Y green, Z blue. Pass `axes` when the model's own axes differ from the scene's, e.g.
 * a left-handed game's X pointing along -X.
 */
export function axisTriad(axes: readonly AxisSpec[] = DEFAULT_AXES): Object3D[] {
  const arrows = axes.map(({ direction, color }) => {
    const material = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6, roughness: 1 });
    return new Mesh(arrowGeometry(new Vector3(), direction, 1, 0.05), material);
  });
  return [...arrows, new Mesh(new SphereGeometry(0.09, 16, 10), new MeshStandardMaterial({ color: "#dddddd", roughness: 1 }))];
}
