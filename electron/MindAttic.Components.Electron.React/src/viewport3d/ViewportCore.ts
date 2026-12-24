import {
  Box3,
  Group,
  MathUtils,
  Object3D,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Intersection,
  type Ray,
} from "three";
import {
  boundsOf,
  clipPlanes,
  frameBox,
  orbitView,
  panView,
  verticalFov,
  zoomView,
  type CameraView,
  type FovAxis,
  type FrameOptions,
} from "./camera.js";
import { FlyMotion, flyInput, flySpeed, isFlyKey, lookView, MAX_FLY_SPEED, MIN_FLY_SPEED } from "./fly.js";
import { createLights, DEFAULT_LIGHTS, type LightRig } from "./lights.js";
import { pickHits } from "./pick.js";
import type { PickOptions } from "./pointer.js";
import { WpfLook, type MaterialMode } from "./wpfLook.js";

/** A point in the viewport, in CSS px from its top left corner. */
export interface ViewportPoint {
  readonly x: number;
  readonly y: number;
}

/** A point of the scene as it shows on screen; `visible` is false behind the camera or outside the view. */
export interface ProjectedPoint extends ViewportPoint {
  readonly visible: boolean;
}

export type InsetCorner = "top-left" | "top-right" | "bottom-left" | "bottom-right";

/** A small second view in a corner whose camera turns with the main one, e.g. the model's axes. */
export interface InsetSpec {
  /** Drawn about the origin at about unit size. */
  readonly objects: readonly Object3D[];
  /** Its side in px. Default 120. */
  readonly size?: number;
  /** Default "bottom-left". */
  readonly corner?: InsetCorner;
  /** Px between the inset and the viewport's edges. Default 6. */
  readonly offset?: number;
  /** How far its camera stands from the origin. Default 4.2. */
  readonly distance?: number;
}

export interface MoveOptions {
  /** Eases there over this many ms. Default 0; always 0 when the system asks for reduced motion. */
  readonly ms?: number;
}

/**
 * How the camera moves: `"orbit"` turns about the model; `"fly"` moves freely with W A S D and Q / E and looks round with
 * the right button.
 */
export type ViewportControls = "orbit" | "fly";

const ORBIT_PER_PIXEL = MathUtils.degToRad(0.4);
const INSET_FOV = 40;
/** How near a pointer must come to a line or point to hit it. */
const LINE_HIT_PX = 5;

/** Puts exactly `next` in `group`, leaving the objects already there attached. */
function syncChildren(group: Group, next: readonly Object3D[]): void {
  const wanted = new Set(next);
  for (const child of [...group.children]) if (!wanted.has(child)) group.remove(child);
  for (const object of next) if (object.parent !== group) group.add(object);
}

function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The three.js side of a Viewport3D: one canvas and WebGL context, the app's objects, the overlay drawn on top of them,
 * the inset and the camera. It draws when something changed, and every frame only while something moves.
 */
export class ViewportCore {
  readonly camera = new PerspectiveCamera(40, 1);
  readonly canvas: HTMLCanvasElement;
  /** Called after every draw, e.g. to place labels. */
  onDrawn: (() => void) | undefined;

  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly overlayScene = new Scene();
  private readonly insetScene = new Scene();
  private readonly insetCamera = new PerspectiveCamera(INSET_FOV, 1, 0.01, 100);
  private readonly content = new Group();
  private readonly overlay = new Group();
  private readonly insetContent = new Group();
  private readonly raycaster = new Raycaster();
  private readonly resizeObserver: ResizeObserver;
  private lights: Group[] = [];
  private rig: LightRig = DEFAULT_LIGHTS;
  private wpf: WpfLook | undefined;
  private inset: InsetSpec | undefined;
  private target = new Vector3();
  private fov = 40;
  private fovAxis: FovAxis = "vertical";
  private width = 0;
  private height = 0;
  private frameHandle = 0;
  private lastTick = 0;
  private everyFrame: ((seconds: number) => void) | undefined;
  private move: { from: CameraView; to: CameraView; start: number; ms: number } | undefined;
  private whenSized: (() => void) | undefined;
  private controls: ViewportControls = "orbit";
  private readonly flight = new FlyMotion();
  private readonly heldKeys = new Set<string>();
  private boost = false;
  private fine = false;
  private flyPace = 1;
  private flyFloor = -Infinity;

  constructor(private readonly host: HTMLElement) {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "ma-viewport3d__canvas";
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    this.renderer.autoClear = false;
    host.prepend(this.canvas);
    this.scene.add(this.content);
    this.overlayScene.add(this.overlay);
    this.insetScene.add(this.insetContent);
    this.camera.position.set(0, 3, 10);
    this.setLights(DEFAULT_LIGHTS);
    this.canvas.addEventListener("webglcontextrestored", () => {
      // The new context clears to black until it is told otherwise.
      this.renderer.setClearColor("#000000", 0);
      this.requestRender();
    });
    this.resizeObserver = new ResizeObserver(() => { this.resize(); });
    this.resizeObserver.observe(host);
    this.resize();
  }

  /** Lets go of the app's objects (they stay usable) and frees the WebGL context. */
  dispose(): void {
    cancelAnimationFrame(this.frameHandle);
    this.resizeObserver.disconnect();
    this.content.clear();
    this.overlay.clear();
    this.insetContent.clear();
    this.wpf?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }

  // ---- What is shown ----

  setObjects(objects: readonly Object3D[]): void {
    syncChildren(this.content, objects);
    this.requestRender();
  }

  setOverlay(objects: readonly Object3D[]): void {
    syncChildren(this.overlay, objects);
    this.requestRender();
  }

  setInset(inset: InsetSpec | undefined): void {
    this.inset = inset;
    syncChildren(this.insetContent, inset?.objects ?? []);
    this.requestRender();
  }

  setLights(rig: LightRig): void {
    this.rig = rig;
    this.wpf?.setLights(rig);
    for (const lights of this.lights) lights.removeFromParent();
    this.lights = [this.scene, this.overlayScene, this.insetScene].map((scene) => {
      const lights = createLights(rig);
      scene.add(lights);
      return lights;
    });
    this.requestRender();
  }

  setMaterialMode(mode: MaterialMode): void {
    if ((mode === "wpf") === (this.wpf !== undefined)) return;
    this.wpf?.dispose();
    this.wpf = mode === "wpf" ? new WpfLook(this.rig) : undefined;
    this.requestRender();
  }

  /** Calls `step` before every frame, with the seconds since the last one; undefined stops drawing continuously. */
  setEveryFrame(step: ((seconds: number) => void) | undefined): void {
    this.everyFrame = step;
    this.requestRender();
  }

  // ---- Camera ----

  setFov(fov: number, axis: FovAxis): void {
    this.fov = fov;
    this.fovAxis = axis;
    this.applyFov();
    this.requestRender();
  }

  view(): CameraView {
    return { position: this.camera.position.clone(), target: this.target.clone() };
  }

  setView(view: CameraView, { ms = 0 }: MoveOptions = {}): void {
    this.whenSized = undefined;
    if (ms > 0 && !reducedMotion()) {
      const to = { position: view.position.clone(), target: view.target.clone() };
      this.move = { from: this.view(), to, start: performance.now(), ms };
    } else {
      this.move = undefined;
      this.applyView(view);
    }
    this.requestRender();
  }

  /** Shows all of `what` (default: every object). Asked before the viewport has a size, it happens once it has one. */
  frame(what?: Box3 | Object3D | readonly Object3D[], options: FrameOptions & MoveOptions = {}): void {
    if (this.width === 0 || this.height === 0) {
      this.whenSized = () => { this.frame(what, options); };
      return;
    }
    const box =
      what instanceof Box3 ? what : boundsOf(what === undefined ? this.content.children : what instanceof Object3D ? [what] : what);
    const view = frameBox(box, this.camera.fov, this.camera.aspect, options);
    if (view) this.setView(view, options);
  }

  setControls(controls: ViewportControls): void {
    if (controls === this.controls) return;
    this.controls = controls;
    this.releaseKeys();
    this.flight.stop();
    const models = boundsOf(this.content.children);
    if (controls !== "orbit" || models.isEmpty()) return;
    // Orbit turns about the target: put it beside the models, not wherever the flight left it.
    const { position, target } = this.view();
    const look = target.sub(position).normalize();
    const along = models.getCenter(new Vector3()).sub(position).dot(look);
    const least = models.getSize(new Vector3()).length() * 0.05;
    this.setView({ position, target: position.clone().addScaledVector(look, Math.max(along, least, 1e-3)) });
  }

  /** The lowest the fly camera goes; undefined for no floor. */
  setFlyFloor(height: number | undefined): void {
    this.flyFloor = height ?? -Infinity;
  }

  /** Multiplies the fly speed, within its limits, and answers the new multiplier. */
  scaleFlySpeed(factor: number): number {
    this.flyPace = MathUtils.clamp(this.flyPace * factor, MIN_FLY_SPEED, MAX_FLY_SPEED);
    return this.flyPace;
  }

  /** A key went down or came up while the view has the keys; false when flying doesn't use it. */
  flyKey(code: string, down: boolean, boost: boolean, fine: boolean): boolean {
    if (this.controls !== "fly") return false;
    this.boost = boost;
    this.fine = fine;
    if (!isFlyKey(code)) return false;
    if (down) this.heldKeys.add(code);
    else this.heldKeys.delete(code);
    if (down) this.move = undefined;
    this.requestRender();
    return true;
  }

  /** The view lost the keys: nothing stays held. */
  releaseKeys(): void {
    this.heldKeys.clear();
  }

  /** Looks round from where the camera stands. */
  look(dx: number, dy: number): void {
    this.setView(lookView(this.view(), dx, dy));
  }

  /** Turns the model with a pointer that moved `dx`, `dy` px. */
  orbit(dx: number, dy: number): void {
    this.setView(orbitView(this.view(), -dx * ORBIT_PER_PIXEL, -dy * ORBIT_PER_PIXEL));
  }

  pan(dx: number, dy: number): void {
    this.setView(panView(this.view(), dx, dy, this.camera.fov, this.height));
  }

  /** Zooms by `factor` (below 1 is closer), about the target or about what is under `at` at the target's depth. */
  zoom(factor: number, at?: ViewportPoint): void {
    const view = this.view();
    if (!at) {
      this.setView(zoomView(view, factor));
      return;
    }
    const ray = this.rayAt(at);
    const look = view.target.clone().sub(view.position);
    const along = look.lengthSq() / Math.max(ray.direction.dot(look), 1e-9);
    this.setView(zoomView(view, factor, ray.at(along, new Vector3())));
  }

  // ---- Between the screen and the scene ----

  /** The viewport point under a pointer event's `clientX`, `clientY`. */
  pointAt(event: { readonly clientX: number; readonly clientY: number }): ViewportPoint {
    const rect = this.canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  /** The ray from the camera through a viewport point, in world space. */
  rayAt(point: ViewportPoint): Ray {
    this.camera.updateMatrixWorld();
    const ndc = new Vector2((2 * point.x) / Math.max(this.width, 1) - 1, 1 - (2 * point.y) / Math.max(this.height, 1));
    this.raycaster.setFromCamera(ndc, this.camera);
    return this.raycaster.ray.clone();
  }

  /** Everything shown under a viewport point, however deep behind other objects, best first. */
  pick(point: ViewportPoint, { rank, objects }: PickOptions = {}): Intersection[] {
    this.rayAt(point);
    // Matrices are otherwise brought up to date only by a draw, and an app may have moved something since the last.
    this.content.updateMatrixWorld();
    this.overlay.updateMatrixWorld();
    const distance = this.camera.position.distanceTo(this.target);
    const perPixel = (2 * distance * Math.tan(MathUtils.degToRad(this.camera.fov) / 2)) / Math.max(this.height, 1);
    this.raycaster.params.Line.threshold = perPixel * LINE_HIT_PX;
    this.raycaster.params.Points.threshold = perPixel * LINE_HIT_PX;
    return pickHits(this.raycaster, objects ?? [...this.content.children, ...this.overlay.children], rank);
  }

  project(point: Vector3): ProjectedPoint {
    this.camera.updateMatrixWorld();
    const ndc = point.clone().project(this.camera);
    // Behind the camera the projection mirrors, so depth is checked in the camera's own space.
    const inFront = point.clone().applyMatrix4(this.camera.matrixWorldInverse).z < 0;
    return {
      x: ((ndc.x + 1) / 2) * this.width,
      y: ((1 - ndc.y) / 2) * this.height,
      visible: inFront && Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1,
    };
  }

  // ---- Drawing ----

  /** Draws on the next frame. Call it after changing an object already shown. */
  requestRender(): void {
    if (this.frameHandle === 0) this.frameHandle = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number): void => {
    this.frameHandle = 0;
    // A tab that was hidden comes back with a long gap; nothing should jump by it.
    const seconds = this.lastTick === 0 ? 0 : Math.min((now - this.lastTick) / 1000, 0.1);
    this.everyFrame?.(seconds);
    this.stepMove(now);
    this.stepFlight(seconds);
    this.draw();
    const moving = this.everyFrame !== undefined || this.move !== undefined || this.heldKeys.size > 0 || this.flight.moving;
    this.lastTick = moving ? now : 0;
    if (moving) this.requestRender();
  };

  private stepMove(now: number): void {
    const move = this.move;
    if (!move) return;
    const t = MathUtils.clamp((now - move.start) / move.ms, 0, 1);
    const eased = 1 - (1 - t) ** 3;
    this.applyView({
      position: move.from.position.clone().lerp(move.to.position, eased),
      target: move.from.target.clone().lerp(move.to.target, eased),
    });
    if (t === 1) this.move = undefined;
  }

  private stepFlight(seconds: number): void {
    if (seconds === 0 || (this.heldKeys.size === 0 && !this.flight.moving)) return;
    const { position } = this.camera;
    let speed = flySpeed(3, 0);
    let nearest = Infinity;
    for (const object of this.content.children) {
      const box = boundsOf([object]);
      if (box.isEmpty()) continue;
      const distance = box.distanceToPoint(position);
      if (distance >= nearest) continue;
      nearest = distance;
      const { x, y, z } = box.getSize(new Vector3());
      speed = flySpeed(distance, Math.max(x, y, z));
    }
    const input = flyInput(this.heldKeys, this.boost, this.fine);
    this.applyView(this.flight.step(this.view(), input, speed * this.flyPace, seconds, this.flyFloor));
  }

  private applyView(view: CameraView): void {
    this.camera.position.copy(view.position);
    this.target.copy(view.target);
    this.camera.lookAt(this.target);
  }

  private applyFov(): void {
    this.camera.aspect = this.height > 0 ? this.width / this.height : 1;
    this.camera.fov = verticalFov(this.fov, this.fovAxis, this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  private resize(): void {
    const { clientWidth, clientHeight } = this.host;
    this.width = clientWidth;
    this.height = clientHeight;
    if (clientWidth === 0 || clientHeight === 0) return;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(clientWidth, clientHeight, false);
    this.applyFov();
    const waiting = this.whenSized;
    this.whenSized = undefined;
    waiting?.();
    // Resizing clears the canvas; drawing in the same frame keeps it from flashing.
    this.draw();
  }

  private draw(): void {
    if (this.width === 0 || this.height === 0) return;
    const everything = boundsOf([...this.content.children, ...this.overlay.children], { decor: true });
    const { near, far } = clipPlanes(this.camera.position, everything);
    this.camera.near = near;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();

    if (this.wpf) this.wpf.draw(this.renderer, [this.scene, this.overlayScene, this.insetScene], () => { this.render(); });
    else this.render();
    this.onDrawn?.();
  }

  private render(): void {
    const { renderer } = this;
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, this.width, this.height);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    if (this.overlay.children.length > 0) {
      renderer.clearDepth();
      renderer.render(this.overlayScene, this.camera);
    }
    if (this.inset) this.drawInset(this.inset);
  }

  private drawInset({ size = 120, corner = "bottom-left", offset = 6, distance = 4.2 }: InsetSpec): void {
    const { renderer, insetCamera } = this;
    const x = corner.endsWith("left") ? offset : this.width - size - offset;
    // WebGL counts y from the bottom.
    const y = corner.startsWith("bottom") ? offset : this.height - size - offset;
    const look = this.camera.getWorldDirection(new Vector3());
    insetCamera.position.copy(look).multiplyScalar(-distance);
    insetCamera.quaternion.copy(this.camera.quaternion);
    renderer.setViewport(x, y, size, size);
    renderer.setScissor(x, y, size, size);
    renderer.setScissorTest(true);
    renderer.clearDepth();
    renderer.render(this.insetScene, insetCamera);
    renderer.setScissorTest(false);
  }
}
