import { AmbientLight, Color, DirectionalLight, Group, Vector3, type ColorRepresentation, type Vector3Like } from "three";

export interface DirectionalLightSpec {
  readonly color: ColorRepresentation;
  /** The way the light travels, not where it comes from. */
  readonly direction: Vector3Like;
  /** 1 (default) shows a surface that faces the light in its own colour. */
  readonly intensity?: number;
}

export interface LightRig {
  readonly ambient?: ColorRepresentation;
  readonly directional?: readonly DirectionalLightSpec[];
}

/** A soft ambient, a warm key light from above and a cool fill from below and behind. */
export const DEFAULT_LIGHTS: LightRig = {
  ambient: "#464c58",
  directional: [
    { color: "#f0ece4", direction: { x: 0.5, y: -0.8, z: -0.6 } },
    { color: "#506080", direction: { x: -0.6, y: 0.3, z: 0.7 } },
  ],
};

/** three.js lights for a rig. */
export function createLights(rig: LightRig): Group {
  const group = new Group();
  // three.js divides diffuse light by pi, so pi is the intensity that shows a surface at full colour.
  if (rig.ambient !== undefined) group.add(new AmbientLight(new Color(rig.ambient), Math.PI));
  for (const { color, direction, intensity = 1 } of rig.directional ?? []) {
    const light = new DirectionalLight(new Color(color), intensity * Math.PI);
    // A directional light shines from its position toward its target, which sits at the origin.
    light.position.copy(new Vector3(direction.x, direction.y, direction.z).normalize().negate());
    group.add(light);
  }
  return group;
}
