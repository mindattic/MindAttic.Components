import {
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithRef,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";
import type { Box3, Intersection, Object3D, PerspectiveCamera, Ray, Vector3, Vector3Like } from "three";
import { Vector3 as Vec3 } from "three";
import { cx } from "../cx.js";
import type { CameraView, FovAxis, FrameOptions } from "./camera.js";
import { DEFAULT_LIGHTS, type LightRig } from "./lights.js";
import { attachInput, viewKey } from "./input.js";
import type { PickOptions, PointerHandlers } from "./pointer.js";
import { ViewportCore, type InsetSpec, type MoveOptions, type ProjectedPoint, type ViewportControls, type ViewportPoint } from "./ViewportCore.js";
import type { MaterialMode } from "./wpfLook.js";

/** Text or controls that stay by a point of the scene at a readable size, e.g. a model's name under it. */
export interface ViewportLabel {
  readonly id: string;
  readonly position: Vector3Like;
  readonly content: ReactNode;
}

/** What an app does to a mounted Viewport3D. Before mount and without WebGL every call does nothing. */
export interface Viewport3DHandle {
  /** The main camera, to read; move it with `setView` or `frame`. Null before mount. */
  readonly camera: PerspectiveCamera | null;
  /** Where the camera stands and what it orbits. */
  view(): CameraView | undefined;
  setView(view: CameraView, options?: MoveOptions): void;
  /** Shows all of a box, an object or several (default: every object) from a direction. */
  frame(what?: Box3 | Object3D | readonly Object3D[], options?: FrameOptions & MoveOptions): void;
  /** Draws again: call it after changing an object that is already shown. */
  requestRender(): void;
  /** The ray from the camera through a viewport point, in world space. */
  rayAt(point: ViewportPoint): Ray | undefined;
  /** Everything shown under a viewport point, however deep behind other objects, best first. */
  pick(point: ViewportPoint, options?: PickOptions): Intersection[];
  /** Where a point of the scene shows in the viewport. */
  project(point: Vector3): ProjectedPoint | undefined;
  focus(): void;
}

export interface Viewport3DProps extends Omit<ComponentPropsWithRef<"div">, "children">, PointerHandlers {
  readonly handle?: Ref<Viewport3DHandle>;
  /** The view's accessible name. */
  readonly label: string;
  /**
   * What the scene shows, compared by identity: keep an object to keep it on screen. The app owns them, so it disposes
   * their geometry and materials (`disposeObject`). An object is in one viewport at a time.
   */
  readonly objects: readonly Object3D[];
  /** Drawn after `objects` and over all of them, e.g. the selected handle inside a hull. */
  readonly overlay?: readonly Object3D[];
  /** Default: a soft ambient, a warm key and a cool fill. */
  readonly lights?: LightRig;
  /**
   * `"standard"` (default) draws three.js's own materials. `"wpf"` lights and blends as WPF's 3D views do, with the numbers
   * `setWpfSurface` gave a material or, without any, its own. Unlit materials and the app's own shaders look the same
   * in both, and only `lights` lights a model: lights inside `objects` don't.
   */
  readonly materialMode?: MaterialMode;
  /** Any CSS background, tokens included. Default: the theme's surface. */
  readonly background?: string;
  /** The camera's angle of view in degrees. Default 40. */
  readonly fov?: number;
  /** Which way `fov` is measured. Default "vertical". */
  readonly fovAxis?: FovAxis;
  /**
   * `"orbit"` (default) turns about the model. `"fly"` moves freely while the view has the keys: W A S D along and across
   * the view, E up, Q or C down, Shift faster, Ctrl slower, right-drag looks round and the wheel sets the speed, which
   * also follows the distance to the nearest object.
   */
  readonly controls?: ViewportControls;
  /** The lowest the fly camera goes, e.g. just above a floor at 0. Default: no floor. */
  readonly flyFloor?: number;
  /** The wheel changed the fly speed: its multiplier, 1 at first. */
  readonly onFlySpeedChange?: (speed: number) => void;
  /** Zoom toward what is under the pointer instead of the orbit's centre. Default false. */
  readonly zoomToPointer?: boolean;
  /** In orbit, the arrow keys orbit, + and - zoom, Home shows everything. Default true. A key `onKeyDown` prevented is left alone. */
  readonly keyboard?: boolean;
  /** A small second view that turns with the camera; see `axisTriad`. */
  readonly inset?: InsetSpec;
  readonly labels?: readonly ViewportLabel[];
  /** Called before every frame with the seconds since the last, for turntables and clips; leave it out when nothing moves. */
  readonly onFrame?: (seconds: number) => void;
}

const nothing: readonly Object3D[] = [];
const noLabels: readonly ViewportLabel[] = [];

/**
 * A 3D view on three.js: the app passes three.js objects (from `@mindattic/electron-react/viewport3d`'s `THREE`, so
 * there is one copy of the library) and the kit draws them, turns them with the mouse and frames them. Left-drag
 * orbits, right- or middle-drag pans, the wheel zooms; `onPress` can take a press over to drag something instead. Several viewports can stand side by side, up to the browser's
 * limit of 16 WebGL contexts in a window. Fills its parent's height.
 */
export function Viewport3D({
  handle,
  label,
  objects,
  overlay = nothing,
  lights = DEFAULT_LIGHTS,
  materialMode = "standard",
  background,
  fov = 40,
  fovAxis = "vertical",
  controls = "orbit",
  flyFloor,
  onFlySpeedChange,
  zoomToPointer = false,
  keyboard = true,
  inset,
  labels = noLabels,
  onFrame,
  onPress,
  onTap,
  onDoubleTap,
  onHover,
  className,
  style,
  onKeyDown,
  ref,
  ...rest
}: Viewport3DProps) {
  const host = useRef<HTMLDivElement | null>(null);
  const core = useRef<ViewportCore | null>(null);
  const labelElements = useRef(new Map<string, HTMLDivElement>());
  const [error, setError] = useState<string>();
  const now = { controls, onFlySpeedChange, zoomToPointer, labels, onFrame, onPress, onTap, onDoubleTap, onHover };
  const latest = useRef(now);
  latest.current = now;

  useLayoutEffect(() => {
    const element = host.current;
    if (!element) return;
    let created: ViewportCore;
    try {
      created = new ViewportCore(element);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    core.current = created;
    created.onDrawn = () => {
      for (const { id, position } of latest.current.labels) {
        const at = created.project(new Vec3(position.x, position.y, position.z));
        const target = labelElements.current.get(id);
        if (!target) continue;
        target.style.visibility = at.visible ? "visible" : "hidden";
        target.style.transform = `translate(${String(at.x)}px, ${String(at.y)}px) translateX(-50%)`;
      }
    };
    const detach = attachInput(created, element, () => latest.current);
    return () => {
      detach();
      created.dispose();
      core.current = null;
    };
  }, []);

  useLayoutEffect(() => core.current?.setFov(fov, fovAxis), [fov, fovAxis]);
  useLayoutEffect(() => core.current?.setControls(controls), [controls]);
  useLayoutEffect(() => core.current?.setFlyFloor(flyFloor), [flyFloor]);
  useLayoutEffect(() => core.current?.setLights(lights), [lights]);
  useLayoutEffect(() => core.current?.setMaterialMode(materialMode), [materialMode]);
  useLayoutEffect(() => core.current?.setObjects(objects), [objects]);
  useLayoutEffect(() => core.current?.setOverlay(overlay), [overlay]);
  useLayoutEffect(() => core.current?.setInset(inset), [inset]);
  useLayoutEffect(() => core.current?.requestRender(), [labels]);

  const animated = onFrame !== undefined;
  useEffect(() => {
    core.current?.setEveryFrame(animated ? (seconds) => latest.current.onFrame?.(seconds) : undefined);
  }, [animated]);

  useImperativeHandle(
    handle,
    (): Viewport3DHandle => ({
      get camera() {
        return core.current?.camera ?? null;
      },
      view: () => core.current?.view(),
      setView: (view, options) => core.current?.setView(view, options),
      frame: (what, options) => core.current?.frame(what, options),
      requestRender: () => core.current?.requestRender(),
      rayAt: (point) => core.current?.rayAt(point),
      pick: (point, options) => core.current?.pick(point, options) ?? [],
      project: (point) => core.current?.project(point),
      focus: () => host.current?.focus(),
    }),
    [],
  );

  const keyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    const view = core.current;
    if (!view || event.target !== host.current || event.defaultPrevented || event.altKey || event.metaKey) return;
    if (controls === "fly") {
      if (view.flyKey(event.code, true, event.shiftKey, event.ctrlKey)) event.preventDefault();
    } else if (keyboard && !event.ctrlKey && viewKey(view, event.key, event.shiftKey)) event.preventDefault();
  };

  return (
    <div ref={ref} className={cx("ma-viewport3d", className)} style={{ background, ...style }} {...rest}>
      <div
        ref={host}
        className="ma-viewport3d__view"
        role="application"
        aria-roledescription="3D view"
        aria-label={label}
        tabIndex={0}
        onKeyDown={keyDown}
      >
        {labels.map(({ id, content }) => (
          <div
            key={id}
            className="ma-viewport3d__label"
            ref={(element) => {
              if (element) labelElements.current.set(id, element);
              else labelElements.current.delete(id);
            }}
          >
            {content}
          </div>
        ))}
      </div>
      {error !== undefined && (
        <div className="ma-viewport3d__error" role="alert">
          The 3D view could not start: {error}
        </div>
      )}
    </div>
  );
}
