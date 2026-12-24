import type { Material, Object3D, Texture } from "three";
import { wpfSurface } from "./wpfLook.js";

/** Frees the GPU memory of an object and everything under it: geometry, materials and their textures. */
export function disposeObject(root: Object3D): void {
  root.traverse((node) => {
    const { geometry, material } = node as { geometry?: { dispose(): void }; material?: Material | Material[] };
    geometry?.dispose();
    for (const one of material === undefined ? [] : Array.isArray(material) ? material : [material]) {
      for (const value of Object.values(one) as unknown[]) {
        if ((value as Texture | null)?.isTexture) (value as Texture).dispose();
      }
      wpfSurface(one)?.specularMap?.dispose();
      one.dispose();
    }
  });
}
