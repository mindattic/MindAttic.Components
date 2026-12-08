import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/**
 * Keeps a scroll container pinned to its bottom while its content grows, until the user scrolls up; scrolling back
 * to the bottom pins it again. `change` is any value that differs whenever the content may have grown. Returns
 * scrollToBottom(), which also re-pins.
 */
export function useStickToBottom(ref: RefObject<HTMLElement | null>, change: unknown, enabled = true, threshold = 24): () => void {
  const stuck = useRef(true);

  useEffect(() => {
    const element = ref.current;
    if (!element || !enabled) return;
    const onScroll = () => {
      stuck.current = element.scrollHeight - element.scrollTop - element.clientHeight <= threshold;
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, [ref, enabled, threshold]);

  useLayoutEffect(() => {
    const element = ref.current;
    if (element && enabled && stuck.current) element.scrollTop = element.scrollHeight;
  }, [ref, change, enabled]);

  return useCallback(() => {
    stuck.current = true;
    const element = ref.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [ref]);
}
