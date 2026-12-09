import type { TitleBarWindowApi } from "@mindattic/electron-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invokeKit } from "./invoke.js";

/** The event the plugin emits to a window, with whether it is maximized, each time that changes. */
export const MAXIMIZED_CHANGED_EVENT = "mindattic:maximized-changed";

/**
 * ShellApi.window for a frameless Tauri window: the plugin's window commands, its maximized-changed event, and
 * startDrag, which the TitleBar calls since a Tauri page has no drag region of its own.
 */
export const window: TitleBarWindowApi = {
  minimize: () => invokeKit<void>("window_minimize"),
  toggleMaximize: () => invokeKit<boolean>("window_toggle_maximize"),
  close: () => invokeKit<void>("window_close"),
  isMaximized: () => invokeKit<boolean>("window_is_maximized"),
  onMaximizedChange: (listener) => {
    let off: (() => void) | undefined;
    let stopped = false;
    void getCurrentWindow()
      .listen<boolean>(MAXIMIZED_CHANGED_EVENT, (event) => listener(event.payload))
      .then((unlisten) => {
        if (stopped) unlisten();
        else off = unlisten;
      });
    return () => {
      stopped = true;
      off?.();
    };
  },
  startDrag: () => invokeKit<void>("window_start_drag"),
};
