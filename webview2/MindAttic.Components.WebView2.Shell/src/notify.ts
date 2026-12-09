import type { ShellNotification } from "@mindattic/electron-react";
import { onEvent, request } from "./channel.js";

/** The event the host pushes, with a NotificationClosed, when a notification given an id goes away. */
export const NOTIFICATION_CLOSED_EVENT = "mindattic:notification-closed";

/** How a notification given an id went away: `clicked` is true when the person clicked it. */
export interface NotificationClosed {
  readonly id: string;
  readonly clicked: boolean;
}

/** The onClick of each notification on screen, by the id it was shown with. */
const clicks = new Map<string, () => void>();
let listening = false;
let nextId = 0;

function listen(): void {
  if (listening) return;
  listening = true;
  onEvent<NotificationClosed>(NOTIFICATION_CLOSED_EVENT, (closed) => {
    const onClick = clicks.get(closed.id);
    clicks.delete(closed.id);
    if (closed.clicked) onClick?.();
  });
}

/**
 * ShellApi.notify: a system notification through the host's notify; a click shows and focuses the window, then runs
 * onClick, which the host's notification-closed event names by the id it was shown with.
 */
export async function notify({ title, body, onClick }: ShellNotification): Promise<boolean> {
  if (!onClick) return request<boolean>("notify", { title, body: body ?? "" });
  listen();
  const id = String(++nextId);
  clicks.set(id, onClick);
  try {
    const shown = await request<boolean>("notify", { title, body: body ?? "", id });
    if (!shown) clicks.delete(id);
    return shown;
  } catch (error) {
    clicks.delete(id);
    throw error;
  }
}
