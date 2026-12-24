/**
 * @mindattic/electron-react/viewport3d: the 3D view, kept in its own entry so three.js enters only the apps that show
 * models. Build objects with this entry's `THREE`, never a second install of three. The CSS is in
 * "@mindattic/electron-react/styles.css".
 */
export * as THREE from "three";
export { Viewport3D, type Viewport3DProps, type Viewport3DHandle, type ViewportLabel } from "./Viewport3D.js";
export type { InsetCorner, InsetSpec, MoveOptions, ProjectedPoint, ViewportControls, ViewportPoint } from "./ViewportCore.js";
export {
  THREE_QUARTER,
  boundsOf,
  frameBox,
  isDecor,
  markDecor,
  verticalFov,
  type CameraView,
  type FovAxis,
  type FrameOptions,
} from "./camera.js";
export type { PickOptions, PointerHandlers, ViewportDrag, ViewportPointer } from "./pointer.js";
export type { HitRank } from "./pick.js";
export { axisDrag, axisParameter, planeDrag, planeHit, type DragPath } from "./drag.js";
export { DEFAULT_LIGHTS, createLights, type DirectionalLightSpec, type LightRig } from "./lights.js";
export { setWpfSurface, wpfSurface, type MaterialMode, type WpfSurface } from "./wpfLook.js";
export { axisTriad, type AxisSpec } from "./axes.js";
export { arrowGeometry, fireConeGeometry, grid, type GridOptions } from "./shapes.js";
export { geometryFromBuffers, wireframe, type MeshBuffers } from "./geometry.js";
export { loadModel, modelKind, type LoadedModel, type LoadModelOptions, type ModelKind } from "./loadModel.js";
export { lineUp, placeBeside, type PlaceOptions } from "./lineUp.js";
export { disposeObject } from "./dispose.js";
export { renderToPng, type RenderToPngOptions } from "./renderToPng.js";
