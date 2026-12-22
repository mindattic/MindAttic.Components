import type { ViewportCore } from "./ViewportCore.js";

export interface InputSettings {
  /** Zoom toward what is under the pointer instead of the orbit's centre. */
  readonly zoomToPointer: boolean;
}

const LINE_PX = 40;

/** The factor one wheel event zooms by, whether it reports px, lines or pages. */
export function wheelFactor(event: { readonly deltaY: number; readonly deltaMode: number }): number {
  const px = event.deltaMode === 1 ? event.deltaY * LINE_PX : event.deltaMode === 2 ? event.deltaY * LINE_PX * 10 : event.deltaY;
  return Math.exp(Math.max(-300, Math.min(300, px)) * 0.0015);
}

/**
 * The mouse on a viewport: left-drag orbits, right- or middle-drag (or Shift with left) pans, the wheel zooms.
 * Returns the function that takes the listeners off again.
 */
export function attachInput(core: ViewportCore, host: HTMLElement, settings: () => InputSettings): () => void {
  const { canvas } = core;
  let drag: { id: number; x: number; y: number; pan: boolean } | undefined;

  const down = (event: PointerEvent) => {
    if (drag || event.button > 2) return;
    // Focus by hand: preventDefault below, which stops middle-click autoscroll, would also stop the click's own focus.
    host.focus({ preventScroll: true });
    event.preventDefault();
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, pan: event.button !== 0 || event.shiftKey };
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    if (drag.pan) core.pan(dx, dy);
    else core.orbit(dx, dy);
  };
  const end = (event: PointerEvent) => {
    if (drag?.id === event.pointerId) drag = undefined;
  };
  const wheel = (event: WheelEvent) => {
    event.preventDefault();
    core.zoom(wheelFactor(event), settings().zoomToPointer ? core.pointAt(event) : undefined);
  };
  const menu = (event: Event) => { event.preventDefault(); };

  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("lostpointercapture", end);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("contextmenu", menu);
  return () => {
    canvas.removeEventListener("pointerdown", down);
    canvas.removeEventListener("pointermove", move);
    canvas.removeEventListener("pointerup", end);
    canvas.removeEventListener("lostpointercapture", end);
    canvas.removeEventListener("wheel", wheel);
    canvas.removeEventListener("contextmenu", menu);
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
