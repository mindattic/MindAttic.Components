import type { TitleBarWindowApi } from "@mindattic/electron-react";
import { onEvent, request } from "./channel.js";

/** The event the host pushes, with whether its window is maximized, each time that changes. */
export const MAXIMIZED_CHANGED_EVENT = "mindattic:maximized-changed";

/**
 * ShellApi.window for the host's frameless window: its window verbs, its maximized-changed event, and startDrag, which
 * the TitleBar calls since a WebView2 page has no drag region of its own.
 */
export const window: TitleBarWindowApi = {
  minimize: () => request<void>("window_minimize"),
  toggleMaximize: () => request<boolean>("window_toggle_maximize"),
  close: () => request<void>("window_close"),
  isMaximized: () => request<boolean>("window_is_maximized"),
  onMaximizedChange: (listener) => onEvent<boolean>(MAXIMIZED_CHANGED_EVENT, (maximized) => listener(maximized === true)),
  startDrag: () => request<void>("window_start_drag"),
};
