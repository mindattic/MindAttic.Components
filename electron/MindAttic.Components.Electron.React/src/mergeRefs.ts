import type { Ref, RefCallback } from "react";

/** One ref callback that sets every given ref, so a control can keep its own ref and still forward the caller's. */
export function mergeRefs<T>(...refs: readonly (Ref<T> | undefined)[]): RefCallback<T> {
  return (element) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(element);
      else if (ref) ref.current = element;
    }
  };
}
