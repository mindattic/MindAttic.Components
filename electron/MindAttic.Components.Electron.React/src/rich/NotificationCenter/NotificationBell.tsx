import { useId, useRef, useState, type ComponentPropsWithRef } from "react";
import { Badge, type BadgeKind } from "../../controls/Badge/Badge.js";
import { cx } from "../../cx.js";
import { mergeRefs } from "../../mergeRefs.js";
import { Popover } from "../../primitives/Popover.js";
import { NotificationCenter, RINGER } from "./NotificationCenter.js";
import { useNotifications, type NotificationsOptions } from "./useNotifications.js";

export interface NotificationBellProps extends Omit<ComponentPropsWithRef<"button">, "children">, NotificationsOptions {
  /** The accessible name before the unread count. Default "Notifications". */
  readonly label?: string;
  /** The unread badge's colour. Default "bad". */
  readonly badgeKind?: BadgeKind;
  /** Counts above this show as "max+". Default 99. */
  readonly maxCount?: number;
}

/**
 * A bell button with the unread count in a Badge; clicking it opens the NotificationCenter in a popover under it
 * (Esc or a press outside closes it). It reads the same history as notify() and toast() fill.
 */
export function NotificationBell({
  storageKey,
  max,
  label = "Notifications",
  badgeKind = "bad",
  maxCount = 99,
  className,
  ref,
  onClick,
  ...rest
}: NotificationBellProps) {
  const notifications = useNotifications({ storageKey, max });
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement | null>(null);
  const panelId = useId();
  const unread = notifications.unread;
  const count = unread > maxCount ? `${maxCount}+` : String(unread);

  return (
    <>
      <button
        {...rest}
        ref={mergeRefs(anchor, ref)}
        type="button"
        className={cx("ma-notification-bell", open && "ma-notification-bell--open", className)}
        aria-label={unread > 0 ? `${label}, ${unread} unread` : label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={(event) => {
          onClick?.(event);
          if (!event.defaultPrevented) setOpen((o) => !o);
        }}
      >
        <span className="ma-notification-bell__icon ma-icon" aria-hidden="true">
          {RINGER}
        </span>
        {unread > 0 && (
          <Badge kind={badgeKind} className="ma-notification-bell__badge" aria-hidden="true">
            {count}
          </Badge>
        )}
      </button>
      <Popover
        anchor={anchor}
        open={open}
        onClose={() => setOpen(false)}
        align="end"
        matchWidth={false}
        id={panelId}
        role="dialog"
        aria-label={label}
        className="ma-notification-bell__popover"
      >
        <NotificationCenter notifications={notifications} label={label} />
      </Popover>
    </>
  );
}
