import { pointerFrom, type PointerHandlers, type ViewportDrag } from "./pointer.js";
import type { ViewportCore } from "./ViewportCore.js";

export interface InputSettings extends PointerHandlers {
  /** Zoom toward what is under the pointer instead of the orbit's centre. */
  readonly zoomToPointer: boolean;
}

const LINE_PX = 40;
/** How far a press may wander and still be a tap. */
const TAP_PX = 4;
/** How far a press the app took goes before it counts as a move. */
const DRAG_PX = 2;

/** The factor one wheel event zooms by, whether it reports px, lines or pages. */
export function wheelFactor(event: { readonly deltaY: number; readonly deltaMode: number }): number {
  const px = event.deltaMode === 1 ? event.deltaY * LINE_PX : event.deltaMode === 2 ? event.deltaY * LINE_PX * 10 : event.deltaY;
  return Math.exp(Math.max(-300, Math.min(300, px)) * 0.0015);
}

interface Press {
  readonly id: number;
  readonly button: number;
  readonly pan: boolean;
  /** The app's, when it took the press; otherwise the camera's. */
  readonly drag: ViewportDrag | undefined;
  x: number;
  y: number;
  moved: boolean;
}

/**
 * The mouse on a viewport. The app is offered each main-button press first (`onPress`); one it leaves turns the camera:
 * left-drag orbits, right- or middle-drag (or Shift with left) pans, the wheel zooms. Escape cancels the app's drag.
 * Returns the function that takes the listeners off again.
 */
export function attachInput(core: ViewportCore, host: HTMLElement, settings: () => InputSettings): () => void {
  const { canvas } = core;
  const listeners = new AbortController();
  const { signal } = listeners;
  let press: Press | undefined;

  const release = (): Press | undefined => {
    const was = press;
    press = undefined;
    if (was && canvas.hasPointerCapture(was.id)) canvas.releasePointerCapture(was.id);
    return was;
  };
  const cancel = () => release()?.drag?.onCancel?.();

  const down = (event: PointerEvent) => {
    // Middle-click would start autoscroll.
    if (event.button === 1) event.preventDefault();
    if (press || event.button > 2) return;
    host.focus({ preventScroll: true });
    const { pointerId: id, button, clientX: x, clientY: y } = event;
    const drag = button === 0 ? settings().onPress?.(pointerFrom(core, event)) : undefined;
    press = { id, button, pan: button !== 0 || event.shiftKey, drag, x, y, moved: false };
    canvas.setPointerCapture(id);
  };
  const move = (event: PointerEvent) => {
    if (!press) {
      if (event.buttons === 0) settings().onHover?.(pointerFrom(core, event));
      return;
    }
    if (press.id !== event.pointerId) return;
    const dx = event.clientX - press.x;
    const dy = event.clientY - press.y;
    if (!press.moved && Math.hypot(dx, dy) < (press.drag ? DRAG_PX : TAP_PX)) return;
    press.moved = true;
    press.x = event.clientX;
    press.y = event.clientY;
    if (press.drag) press.drag.onMove?.(pointerFrom(core, event));
    else if (press.pan) core.pan(dx, dy);
    else core.orbit(dx, dy);
  };
  const up = (event: PointerEvent) => {
    if (press?.id !== event.pointerId || press.button !== event.button) return;
    const was = release();
    if (was?.drag) was.drag.onEnd?.(pointerFrom(core, event), was.moved);
    else if (was?.button === 0 && !was.moved) settings().onTap?.(pointerFrom(core, event));
  };
  const lost = (event: PointerEvent) => {
    if (press?.id === event.pointerId) cancel();
  };
  const escape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !press?.drag) return;
    // The key was for the drag: nothing else (a dialog, the app's own Escape) should act on it too.
    event.preventDefault();
    event.stopImmediatePropagation();
    cancel();
  };

  canvas.addEventListener("pointerdown", down, { signal });
  canvas.addEventListener("pointermove", move, { signal });
  canvas.addEventListener("pointerup", up, { signal });
  canvas.addEventListener("lostpointercapture", lost, { signal });
  canvas.addEventListener("pointerleave", () => { if (!press) settings().onHover?.(undefined); }, { signal });
  canvas.addEventListener("dblclick", (event) => { settings().onDoubleTap?.(pointerFrom(core, event)); }, { signal });
  canvas.addEventListener("contextmenu", (event) => { event.preventDefault(); }, { signal });
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      core.zoom(wheelFactor(event), settings().zoomToPointer ? core.pointAt(event) : undefined);
    },
    { signal, passive: false },
  );
  window.addEventListener("keydown", escape, { signal, capture: true });
  return () => {
    cancel();
    listeners.abort();
  };
}

const KEY_STEP_PX = 24;

/** The arrow keys orbit (with Shift they pan), + and - zoom, Home shows everything. False when the key isn't one of them. */
export function viewKey(core: ViewportCore, key: string, shift: boolean): boolean {
  const arrow = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  if (arrow) {
    const [dx, dy] = arrow.map((step) => step * KEY_STEP_PX) as [number, number];
    if (shift) core.pan(dx, dy);
    else core.orbit(dx, dy);
  } else if (key === "+" || key === "=") core.zoom(1 / 1.15);
  else if (key === "-" || key === "_") core.zoom(1.15);
  else if (key === "Home") core.frame(undefined, { ms: 250 });
  else return false;
  return true;
}
