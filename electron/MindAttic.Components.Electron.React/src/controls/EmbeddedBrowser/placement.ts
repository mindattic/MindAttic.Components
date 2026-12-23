import type { BrowserLayout } from "@mindattic/electron-bridge";

/** The kit's overlays, and anything an app marks itself, that a view (always drawn over the page) must make way for. */
const OVERLAYS = ".ma-modal__backdrop, .ma-popover, [data-covers-browser]";

interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

const HIDDEN: BrowserLayout = { x: 0, y: 0, width: 0, height: 0, visible: false };

export function intersect(a: Box, b: Box): Box | undefined {
  const box = {
    left: Math.max(a.left, b.left),
    top: Math.max(a.top, b.top),
    right: Math.min(a.right, b.right),
    bottom: Math.min(a.bottom, b.bottom),
  };
  return box.right > box.left && box.bottom > box.top ? box : undefined;
}

/** The ancestors that clip `element`: a view over the page can't be cut off by them, so it shrinks to what they show. */
export function clippingAncestors(element: Element): Element[] {
  const clips: Element[] = [];
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(parent);
    if (overflowX !== "visible" || overflowY !== "visible") clips.push(parent);
  }
  return clips;
}

/** Where a view over `element` goes now: its visible part, or hidden while an overlay is over it or it isn't shown. */
export function placement(element: Element, clips: readonly Element[]): BrowserLayout {
  if (!element.checkVisibility({ visibilityProperty: true })) return HIDDEN;
  let box: Box | undefined = intersect(element.getBoundingClientRect(), {
    left: 0,
    top: 0,
    right: globalThis.innerWidth,
    bottom: globalThis.innerHeight,
  });
  for (const clip of clips) box = box && intersect(box, clip.getBoundingClientRect());
  if (!box) return HIDDEN;
  for (const overlay of document.querySelectorAll(OVERLAYS)) {
    if (!overlay.contains(element) && intersect(box, overlay.getBoundingClientRect())) return HIDDEN;
  }
  return { x: box.left, y: box.top, width: box.right - box.left, height: box.bottom - box.top, visible: true };
}
