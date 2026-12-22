import type { CloseRequestHandler } from "@mindattic/electron-bridge";
import { useEffect, useRef } from "react";
import { usePlatform } from "../platform/usePlatform.js";

/**
 * Asks `handler` before the main window closes or the app quits: answer `"close"` or `"stay"`, after saving or asking
 * the person. Call `request.hold()` before showing a question, or the time limit closes the window under it. When
 * `request.reason` is `"sessionEnd"`, Windows is logging off: save without asking, since nothing waits. Does nothing in
 * a shell that can't hold its close.
 */
export function useCloseGuard(handler: CloseRequestHandler, enabled = true): void {
  const shell = usePlatform();
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });
  useEffect(() => {
    if (!enabled) return;
    return shell.window?.onCloseRequest?.((request) => handlerRef.current(request));
  }, [shell, enabled]);
}
