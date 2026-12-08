import type { ReactNode } from "react";
import { toast } from "../../controls/Toast/toastStore.js";
import {
  notificationIdForToast,
  recordNotification,
  withNotificationSource,
  type NotificationAction,
  type NotificationLevel,
} from "./notificationStore.js";

export interface NotifyOptions {
  readonly title?: ReactNode;
  readonly message: ReactNode;
  /** Default "info". */
  readonly level?: NotificationLevel;
  /** Who sent it, shown in the history. */
  readonly source?: string;
  readonly actions?: readonly NotificationAction[];
  /** Also show it as a toast (unless Do Not Disturb is on). Default true. */
  readonly toast?: boolean;
  /** The toast's duration in ms (see toast()). */
  readonly duration?: number;
}

/**
 * Posts a notification: it lands in the history with its time, level, source and actions, and shows as a toast
 * (held back while Do Not Disturb is on). Returns the history entry's id.
 */
export function notify(options: NotifyOptions | string): string {
  const o = typeof options === "string" ? { message: options } : options;
  const level = o.level ?? "info";
  if (o.toast === false) return recordNotification({ level, title: o.title, message: o.message, source: o.source, actions: o.actions });
  const toastId = withNotificationSource(o.source, () =>
    toast({ title: o.title, message: o.message, kind: level, duration: o.duration, actions: o.actions }),
  );
  return notificationIdForToast(toastId) ?? "";
}
