// Element calls a Razor component cannot make itself: focus with options, a measured box, scrolling and the clipboard.
// Loaded by MaJsModule as "dom"; each export takes the ElementReference Blazor passes as the element.

/** An element's border box in CSS px, relative to the viewport, as getBoundingClientRect gives it. */
export interface Box {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function focus(element: HTMLElement, preventScroll = false): void {
  element.focus({ preventScroll });
}

export function measure(element: Element): Box {
  const { top, left, width, height } = element.getBoundingClientRect();
  return { top, left, width, height };
}

export function scrollIntoView(element: Element, block: ScrollLogicalPosition = "nearest"): void {
  element.scrollIntoView({ block, inline: "nearest" });
}

export function scrollTo(element: Element, top: number, left?: number): void {
  element.scrollTo(left === undefined ? { top } : { top, left });
}

export function copyText(text: string): Promise<void> {
  return navigator.clipboard.writeText(text);
}

export function readText(): Promise<string> {
  return navigator.clipboard.readText();
}
