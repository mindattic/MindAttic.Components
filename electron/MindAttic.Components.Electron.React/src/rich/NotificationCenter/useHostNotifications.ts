import { useHostEvent } from "../../hooks/useHostEvent.js";
import type { NotificationLevel } from "./notificationStore.js";
import { notify } from "./notify.js";

/** A host action: a label and a command the app runs through `onAction`. */
export interface HostNotificationAction {
  readonly label: string;
  readonly command?: string;
  readonly args?: unknown;
}

/** The payload of a host notification event, as in PROTOCOL.md's `event.toast {level, message}`. */
export interface HostNotification {
  readonly title?: string;
  readonly message: string;
  readonly level?: NotificationLevel;
  readonly source?: string;
  readonly actions?: readonly HostNotificationAction[];
  /** Record without showing a toast. */
  readonly silent?: boolean;
  readonly duration?: number;
}

export interface HostNotificationsOptions {
  /** Runs a host action's command when its button is clicked. Actions are dropped without it. */
  readonly onAction?: (action: HostNotificationAction, payload: HostNotification) => void;
  /** The source shown for entries whose payload names none. Default "host". */
  readonly source?: string;
}

const LEVELS: readonly NotificationLevel[] = ["info", "success", "warning", "error"];

/**
 * Feeds the host's `event.<eventName>` notifications (default "toast") into the notification history and the toast
 * host, like notify(). Must be called under a BridgeProvider.
 */
export function useHostNotifications(eventName = "toast", { onAction, source = "host" }: HostNotificationsOptions = {}): void {
  useHostEvent<HostNotification>(eventName, (payload) => {
    if (payload == null || payload.message == null) return;
    const level = LEVELS.includes(payload.level as NotificationLevel) ? payload.level : "info";
    notify({
      title: payload.title,
      message: String(payload.message),
      level,
      source: payload.source ?? source,
      duration: payload.duration,
      toast: payload.silent !== true,
      actions: onAction ? payload.actions?.map((action) => ({ label: action.label, onClick: () => onAction(action, payload) })) : undefined,
    });
  });
}
