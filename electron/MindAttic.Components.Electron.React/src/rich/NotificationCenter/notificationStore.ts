import type { ReactNode } from "react";
import { onToast, type ToastEntry, type ToastKind } from "../../controls/Toast/toastStore.js";

export type NotificationLevel = ToastKind;

export interface NotificationAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface NotificationEntry {
  readonly id: string;
  /** When it arrived, in ms since the epoch. */
  readonly time: number;
  readonly level: NotificationLevel;
  readonly title?: ReactNode;
  readonly message: ReactNode;
  /** Who sent it: an app area, a job or "host". */
  readonly source?: string;
  /** Restored entries have none (a click handler does not survive a relaunch). */
  readonly actions?: readonly NotificationAction[];
  readonly read: boolean;
}

/** What is saved across relaunches: text only, without actions. */
export interface StoredNotification {
  readonly id: string;
  readonly time: number;
  readonly level: NotificationLevel;
  readonly title?: string;
  readonly message: string;
  readonly source?: string;
  readonly read: boolean;
}

export interface NotificationSnapshot {
  /** Newest first. */
  readonly entries: readonly NotificationEntry[];
  readonly unread: number;
  readonly doNotDisturb: boolean;
}

let seq = 1;
let entries: readonly NotificationEntry[] = [];
let doNotDisturb = false;
let limit = 200;
let snapshot: NotificationSnapshot = { entries, unread: 0, doNotDisturb };
const byToastId = new Map<string, string>();
const listeners = new Set<() => void>();
let pendingSource: string | undefined;

function emit(): void {
  snapshot = { entries, unread: entries.filter((e) => !e.read).length, doNotDisturb };
  for (const listener of listeners) listener();
}

function textOf(node: ReactNode): string | undefined {
  return typeof node === "string" || typeof node === "number" ? String(node) : undefined;
}

export function subscribeNotifications(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function notificationSnapshot(): NotificationSnapshot {
  return snapshot;
}

/**
 * Adds an entry to the history and returns its id. With `toastId` set, a later record with the same toast id
 * (a toast() that replaces one on screen) updates that entry and marks it unread again.
 */
export function recordNotification(entry: Omit<NotificationEntry, "id" | "time" | "read"> & { readonly toastId?: string; readonly time?: number }): string {
  const { toastId, time = Date.now(), ...rest } = entry;
  const existing = toastId === undefined ? undefined : byToastId.get(toastId);
  if (existing !== undefined && entries.some((e) => e.id === existing)) {
    entries = [{ ...rest, id: existing, time, read: false }, ...entries.filter((e) => e.id !== existing)];
    emit();
    return existing;
  }
  const id = `ma-note-${time.toString(36)}-${seq++}`;
  if (toastId !== undefined) byToastId.set(toastId, id);
  entries = [{ ...rest, id, time, read: false }, ...entries].slice(0, limit);
  emit();
  return id;
}

export function markNotificationRead(id: string, read = true): void {
  if (!entries.some((e) => e.id === id && e.read !== read)) return;
  entries = entries.map((e) => (e.id === id ? { ...e, read } : e));
  emit();
}

export function markAllNotificationsRead(): void {
  if (!entries.some((e) => !e.read)) return;
  entries = entries.map((e) => (e.read ? e : { ...e, read: true }));
  emit();
}

/** Removes one entry, or with no id the whole history. */
export function clearNotifications(id?: string): void {
  const next = id === undefined ? [] : entries.filter((e) => e.id !== id);
  if (next.length === entries.length) return;
  entries = next;
  emit();
}

/** While on, toasts are held back (not shown) but every one still lands in the history. */
export function setDoNotDisturb(on: boolean): void {
  if (doNotDisturb === on) return;
  doNotDisturb = on;
  emit();
}

/** The most entries kept (oldest dropped). Default 200. */
export function setNotificationLimit(max: number): void {
  limit = Math.max(1, Math.floor(max));
  if (entries.length <= limit) return;
  entries = entries.slice(0, limit);
  emit();
}

export function storedNotifications(list: readonly NotificationEntry[] = entries): StoredNotification[] {
  return list.map((e) => ({ id: e.id, time: e.time, level: e.level, title: textOf(e.title), message: textOf(e.message) ?? "", source: e.source, read: e.read }));
}

/** Puts saved entries back behind any recorded this session (used once at startup by useNotifications). */
export function restoreNotifications(saved: readonly StoredNotification[], dnd?: boolean): void {
  const known = new Set(entries.map((e) => e.id));
  const restored = saved.filter((e) => e && typeof e.id === "string" && !known.has(e.id));
  entries = [...entries, ...restored].sort((a, b) => b.time - a.time).slice(0, limit);
  if (dnd !== undefined) doNotDisturb = dnd;
  emit();
}

/** The history entry a toast() of this id recorded. */
export function notificationIdForToast(toastId: string): string | undefined {
  return byToastId.get(toastId);
}

/** Runs `show` with `source` attached to the toast it posts (notify() uses this). */
export function withNotificationSource<T>(source: string | undefined, show: () => T): T {
  const outer = pendingSource;
  pendingSource = source;
  try {
    return show();
  } finally {
    pendingSource = outer;
  }
}

onToast((toast: ToastEntry) => {
  recordNotification({
    toastId: toast.id,
    level: toast.kind,
    title: toast.title,
    message: toast.message,
    source: pendingSource,
    actions: toast.actions?.map((a) => ({ label: a.label, onClick: a.onClick })),
  });
  return !doNotDisturb;
});
