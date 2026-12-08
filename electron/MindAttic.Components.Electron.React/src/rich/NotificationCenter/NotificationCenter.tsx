import { useId, useState, type ComponentPropsWithRef } from "react";
import { Button } from "../../controls/Button/Button.js";
import { EmptyState } from "../../controls/EmptyState/EmptyState.js";
import { Toggle } from "../../controls/Toggle/Toggle.js";
import { cx } from "../../cx.js";
import type { NotificationEntry, NotificationLevel } from "./notificationStore.js";
import { useNotifications, type Notifications, type NotificationsOptions } from "./useNotifications.js";

/** Segoe Fluent Icons Info, Completed, Warning, ErrorBadge, Cancel and Ringer, as the toasts use. */
const ICONS: Record<NotificationLevel, string> = { info: "", success: "", warning: "", error: "" };
const CLOSE = "";
export const RINGER = "";

const LEVELS: readonly NotificationLevel[] = ["info", "success", "warning", "error"];
const LEVEL_NAMES: Record<NotificationLevel, string> = { info: "Info", success: "Success", warning: "Warning", error: "Error" };

/** "just now", "5 min ago", "3 h ago", then the date and time. */
export function formatNotificationTime(time: number, now = Date.now()): string {
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`;
  return new Date(time).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export interface NotificationCenterProps extends ComponentPropsWithRef<"section">, NotificationsOptions {
  /** The history to show; default the app's, from useNotifications(storageKey, max). */
  readonly notifications?: Notifications;
  /** The panel's heading and accessible name. Default "Notifications". */
  readonly label?: string;
}

function Item({ entry, notifications }: { entry: NotificationEntry; notifications: Notifications }) {
  const titleId = useId();
  const time = new Date(entry.time);
  return (
    <li
      className={cx("ma-notification", `ma-notification--${entry.level}`, !entry.read && "ma-notification--unread")}
      aria-labelledby={titleId}
      onClick={() => notifications.markRead(entry.id)}
    >
      <span className="ma-notification__icon ma-icon" role="img" aria-label={LEVEL_NAMES[entry.level]}>
        {ICONS[entry.level]}
      </span>
      <div className="ma-notification__text">
        <div className="ma-notification__head" id={titleId}>
          {!entry.read && <span className="ma-notification__dot" role="img" aria-label="Unread" />}
          <span className="ma-notification__title">{entry.title ?? entry.message}</span>
        </div>
        {entry.title != null && <div className="ma-notification__message">{entry.message}</div>}
        <div className="ma-notification__meta">
          <time dateTime={time.toISOString()} title={time.toLocaleString()}>
            {formatNotificationTime(entry.time)}
          </time>
          {entry.source && <span className="ma-notification__source">{entry.source}</span>}
        </div>
        {entry.actions && entry.actions.length > 0 && (
          <div className="ma-notification__actions">
            {entry.actions.map((action) => (
              <Button
                key={action.label}
                variant="text"
                size="sm"
                onClick={(event) => {
                  event.stopPropagation();
                  notifications.markRead(entry.id);
                  action.onClick();
                }}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      <button
        type="button"
        className="ma-notification__remove ma-icon"
        aria-label="Remove notification"
        title="Remove"
        onClick={(event) => {
          event.stopPropagation();
          notifications.clear(entry.id);
        }}
      >
        {CLOSE}
      </button>
    </li>
  );
}

/**
 * The notification history: every toast() and notify() newest first, with its time, level, source and actions, a
 * level filter, mark all read, clear and the Do Not Disturb toggle. NotificationBell opens it in a popover; it can
 * also sit in a side panel.
 */
export function NotificationCenter({ notifications: given, storageKey, max, label = "Notifications", className, ...rest }: NotificationCenterProps) {
  const own = useNotifications({ storageKey, max });
  const notifications = given ?? own;
  const [level, setLevel] = useState<NotificationLevel | "all">("all");
  const headingId = useId();
  const shown = level === "all" ? notifications.entries : notifications.entries.filter((e) => e.level === level);

  return (
    <section {...rest} aria-labelledby={headingId} className={cx("ma-notification-center", className)}>
      <header className="ma-notification-center__header">
        <h2 className="ma-notification-center__heading" id={headingId}>
          {label}
          {notifications.unread > 0 && <span className="ma-notification-center__count"> ({notifications.unread} unread)</span>}
        </h2>
        <Toggle checked={notifications.doNotDisturb} onCheckedChange={notifications.setDoNotDisturb} labelPosition="start">
          Do not disturb
        </Toggle>
      </header>
      <div className="ma-notification-center__bar">
        <div className="ma-notification-center__filter" role="group" aria-label="Filter by level">
          {(["all", ...LEVELS] as const).map((l) => (
            <Button key={l} variant="text" size="sm" toggle pressed={level === l} onPressedChange={() => setLevel(l)}>
              {l === "all" ? "All" : LEVEL_NAMES[l]}
            </Button>
          ))}
        </div>
        <div className="ma-notification-center__commands">
          <Button variant="text" size="sm" disabled={notifications.unread === 0} onClick={notifications.markAllRead}>
            Mark all read
          </Button>
          <Button variant="text" size="sm" disabled={notifications.entries.length === 0} onClick={() => notifications.clear()}>
            Clear
          </Button>
        </div>
      </div>
      {shown.length === 0 ? (
        <EmptyState compact icon={RINGER} title={notifications.entries.length === 0 ? "No notifications" : "None at this level"} />
      ) : (
        <ul className="ma-notification-center__list" aria-label={label}>
          {shown.map((entry) => (
            <Item key={entry.id} entry={entry} notifications={notifications} />
          ))}
        </ul>
      )}
    </section>
  );
}
