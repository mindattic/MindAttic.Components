import { useEffect, useRef, useState, useSyncExternalStore, type ComponentPropsWithRef, type KeyboardEvent } from "react";
import { Button } from "../Button/Button.js";
import { cx } from "../../cx.js";
import { copyText } from "../../services/copyText.js";
import { dismissToast, subscribeToasts, toastEntries, type ToastEntry, type ToastKind } from "./toastStore.js";

/** Segoe Fluent Icons Info, Completed, Warning, ErrorBadge and Cancel. */
const ICONS: Record<ToastKind, string> = { info: "", success: "", warning: "", error: "" };
const CLOSE = "";
/** Segoe Fluent Icons Copy and CheckMark. */
const COPY = "\uE8C8";
const COPIED = "\uE73E";

function ToastItem({ entry }: { entry: ToastEntry }) {
  const [paused, setPaused] = useState(false);
  const [copied, setCopied] = useState(false);
  const remaining = useRef(entry.duration);
  const titleRef = useRef<HTMLDivElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    remaining.current = entry.duration;
  }, [entry]);

  useEffect(() => {
    if (entry.duration <= 0 || paused) return;
    const started = Date.now();
    const timer = setTimeout(() => { dismissToast(entry.id); }, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [entry, paused]);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => { setCopied(false); }, 1500);
    return () => { clearTimeout(timer); };
  }, [copied]);

  const copy = () => {
    const text = [titleRef.current?.innerText, messageRef.current?.innerText].filter((part) => part !== undefined && part !== "").join("\n");
    void copyText(text).then(setCopied);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    dismissToast(entry.id);
  };

  const urgent = entry.kind === "error" || entry.kind === "warning";
  return (
    <div
      className={cx("ma-toast", `ma-toast--${entry.kind}`)}
      role={urgent ? "alert" : "status"}
      aria-atomic="true"
      onPointerEnter={() => { setPaused(true); }}
      onPointerLeave={() => { setPaused(false); }}
      onFocus={() => { setPaused(true); }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPaused(false);
      }}
      onKeyDown={onKeyDown}
    >
      <span className="ma-toast__icon ma-icon" aria-hidden="true">
        {ICONS[entry.kind]}
      </span>
      <div className="ma-toast__text">
        {entry.title !== undefined && entry.title !== null && <div ref={titleRef} className="ma-toast__title">{entry.title}</div>}
        <div ref={messageRef} className="ma-toast__message">{entry.message}</div>
        {entry.actions && entry.actions.length > 0 && (
          <div className="ma-toast__actions">
            {entry.actions.map((action) => (
              <Button
                key={action.label}
                variant="text"
                size="sm"
                onClick={() => {
                  action.onClick();
                  if (action.dismiss !== false) dismissToast(entry.id);
                }}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </div>
      {entry.copyable && (
        <button
          type="button"
          className={cx("ma-toast__copy", copied && "ma-toast__copy--copied")}
          aria-label={copied ? "Copied" : "Copy"}
          title={copied ? "Copied" : "Copy"}
          onClick={copy}
        >
          <span className="ma-icon" aria-hidden="true">
            {copied ? COPIED : COPY}
          </span>
          {copied && <span className="ma-toast__copy-label">Copied</span>}
        </button>
      )}
      <button type="button" className="ma-toast__close ma-icon" aria-label="Dismiss" title="Dismiss" onClick={() => { dismissToast(entry.id); }}>
        {CLOSE}
      </button>
    </div>
  );
}

export interface ToastHostProps extends ComponentPropsWithRef<"section"> {
  /** The corner toasts stack in. Default "bottom-end". */
  readonly placement?: "top-end" | "bottom-end" | "top-center" | "bottom-center";
  /** The most shown at once; older ones wait. Default 5. */
  readonly max?: number;
  /** The region's accessible name. Default "Notifications". */
  readonly label?: string;
}

/**
 * Shows what toast() posts, as WPF's MaToast: timed or sticky messages with an icon per kind, actions and a close
 * button, announced to screen readers; a timer pauses while the toast is hovered or focused and Esc closes it. Mount
 * it once near the app's root (the Shell does).
 */
export function ToastHost({ placement = "bottom-end", max = 5, label = "Notifications", className, ...rest }: ToastHostProps) {
  const entries = useSyncExternalStore(subscribeToasts, toastEntries, toastEntries);
  const shown = entries.slice(0, max);
  return (
    <section {...rest} aria-label={label} className={cx("ma-toast-host", `ma-toast-host--${placement}`, className)}>
      {shown.map((entry) => (
        <ToastItem key={entry.id} entry={entry} />
      ))}
    </section>
  );
}
