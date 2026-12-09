import type { ShellNotification } from "@mindattic/electron-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { invokeKit } from "./invoke.js";

/** The event the plugin emits to a window, with a NotificationClosed, when a notification given an id goes away. */
export const NOTIFICATION_CLOSED_EVENT = "mindattic:notification-closed";

/** How a notification given an id went away: `clicked` is true when the person clicked it. */
export interface NotificationClosed {
  readonly id: string;
  readonly clicked: boolean;
}

/** The onClick of each notification on screen, by the id it was shown with. */
const clicks = new Map<string, () => void>();
let listening: Promise<unknown> | undefined;
let nextId = 0;

function listen(): Promise<unknown> {
  listening ??= getCurrentWindow().listen<NotificationClosed>(NOTIFICATION_CLOSED_EVENT, ({ payload }) => {
    const onClick = clicks.get(payload.id);
    clicks.delete(payload.id);
    if (payload.clicked) onClick?.();
  });
  return listening;
}

/**
 * ShellApi.notify: a system notification through the plugin's notify; a click shows and focuses the window, then runs
 * onClick, which the plugin's notification-closed event names by the id it was shown with.
 */
export async function notify({ title, body, onClick }: ShellNotification): Promise<boolean> {
  if (!onClick) return invokeKit<boolean>("notify", { title, body: body ?? "" });
  await listen();
  const id = String(++nextId);
  clicks.set(id, onClick);
  try {
    const shown = await invokeKit<boolean>("notify", { title, body: body ?? "", id });
    if (!shown) clicks.delete(id);
    return shown;
  } catch (error) {
    clicks.delete(id);
    throw error;
  }
}
