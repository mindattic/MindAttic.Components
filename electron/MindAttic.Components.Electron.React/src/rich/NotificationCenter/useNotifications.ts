import { useEffect, useSyncExternalStore } from "react";
import { usePersistedState } from "../../hooks/usePersistedState.js";
import {
  clearNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationSnapshot,
  restoreNotifications,
  setDoNotDisturb,
  setNotificationLimit,
  storedNotifications,
  subscribeNotifications,
  type NotificationSnapshot,
  type StoredNotification,
} from "./notificationStore.js";

export interface NotificationsOptions {
  /** Where the history and Do Not Disturb are saved. Default "ma.notifications". */
  readonly storageKey?: string;
  /** The most entries kept and restored. Default 200. */
  readonly max?: number;
}

export interface Notifications extends NotificationSnapshot {
  readonly setDoNotDisturb: (on: boolean) => void;
  readonly markRead: (id: string, read?: boolean) => void;
  readonly markAllRead: () => void;
  /** Removes one entry, or with no id the whole history. */
  readonly clear: (id?: string) => void;
}

interface Saved {
  readonly entries: readonly StoredNotification[];
  readonly doNotDisturb: boolean;
}

const restored = new Set<string>();

/**
 * The notification history (newest first), its unread count and Do Not Disturb, saved under `storageKey` through
 * usePersistedState so the last `max` entries come back after a relaunch.
 */
export function useNotifications({ storageKey = "ma.notifications", max = 200 }: NotificationsOptions = {}): Notifications {
  const snapshot = useSyncExternalStore(subscribeNotifications, notificationSnapshot, notificationSnapshot);
  const [saved, setSaved] = usePersistedState<Saved>(storageKey, { entries: [], doNotDisturb: false });

  useEffect(() => {
    setNotificationLimit(max);
  }, [max]);

  useEffect(() => {
    if (!restored.has(storageKey)) {
      restored.add(storageKey);
      restoreNotifications(Array.isArray(saved?.entries) ? saved.entries : [], saved?.doNotDisturb === true);
      return;
    }
    setSaved({ entries: storedNotifications(snapshot.entries.slice(0, max)), doNotDisturb: snapshot.doNotDisturb });
    // Saves on every history change; `saved` is read only for the one restore.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot, storageKey, max, setSaved]);

  return {
    ...snapshot,
    setDoNotDisturb,
    markRead: markNotificationRead,
    markAllRead: markAllNotificationsRead,
    clear: clearNotifications,
  };
}
