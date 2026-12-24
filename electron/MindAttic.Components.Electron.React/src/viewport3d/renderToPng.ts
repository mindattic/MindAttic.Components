import { Color, PerspectiveCamera, Scene, WebGLRenderer, type Box3, type ColorRepresentation, type Object3D } from "three";
import { boundsOf, clipPlanes, frameBox, verticalFov, type FovAxis, type FrameOptions } from "./camera.js";
import { createLights, DEFAULT_LIGHTS, type LightRig } from "./lights.js";
import { WpfLook, type MaterialMode } from "./wpfLook.js";

export interface RenderToPngOptions extends FrameOptions {
  /** In px. */
  readonly width: number;
  readonly height: number;
  /** Default: transparent. */
  readonly background?: ColorRepresentation;
  readonly lights?: LightRig;
  /** Default "standard"; see `Viewport3D`. */
  readonly materialMode?: MaterialMode;
  /** The camera's angle of view in degrees. Default 40. */
  readonly fov?: number;
  /** Which way `fov` is measured. Default "vertical". */
  readonly fovAxis?: FovAxis;
  /** What to frame. Default: every object drawn. */
  readonly box?: Box3;
}

/** How long the shared WebGL context outlives the last picture. */
const IDLE_MS = 5000;

let shared: WebGLRenderer | undefined;
let idle: ReturnType<typeof setTimeout> | undefined;

/** One context for every call: a window has only 16, and the viewports need theirs. */
function borrowRenderer(): WebGLRenderer {
  clearTimeout(idle);
  idle = setTimeout(() => {
    shared?.dispose();
    shared?.forceContextLoss();
    shared = undefined;
  }, IDLE_MS);
  shared ??= new WebGLRenderer({ antialias: true, alpha: true });
  return shared;
}

/**
 * Draws objects off screen, framed as `Viewport3D`'s `frame` does, and answers the PNG. The objects may be on screen in
 * a viewport too; they are back in place before anything else runs. The app keeps them, and disposes them when done.
 */
export async function renderToPng(objects: readonly Object3D[], options: RenderToPngOptions): Promise<Blob> {
  const { width, height, background, lights = DEFAULT_LIGHTS, fov = 40, fovAxis = "vertical", box = boundsOf(objects) } = options;
  const aspect = width / height;
  const camera = new PerspectiveCamera(verticalFov(fov, fovAxis, aspect), aspect);
  const view = frameBox(box, camera.fov, aspect, options);
  if (!view) throw new Error("renderToPng: there is nothing to draw.");
  camera.position.copy(view.position);
  camera.lookAt(view.target);
  const { near, far } = clipPlanes(view.position, boundsOf(objects, { decor: true }).union(box));
  camera.near = near;
  camera.far = far;
  camera.updateProjectionMatrix();

  const renderer = borrowRenderer();
  renderer.setSize(width, height, false);
  renderer.setClearColor(new Color(background ?? "#000000"), background === undefined ? 0 : 1);
  const scene = new Scene().add(createLights(lights));
  // An object has one parent, so each is lent to this scene for the length of the draw.
  const parents = objects.map((object) => object.parent);
  const look = options.materialMode === "wpf" ? new WpfLook(lights) : undefined;
  const draw = () => { renderer.render(scene, camera); };
  try {
    for (const object of objects) scene.add(object);
    if (look) look.draw(renderer, [scene], draw);
    else draw();
  } finally {
    look?.dispose();
    objects.forEach((object, i) => {
      scene.remove(object);
      parents[i]?.add(object);
    });
  }
  const canvas = renderer.domElement;
  // toBlob copies the picture before it returns, so the next call can draw over it while this one encodes.
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("renderToPng: the picture could not be encoded."));
    }, "image/png");
  });
}
