import type { ReactNode } from "react";

export type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastAction {
  readonly label: string;
  readonly onClick: () => void;
  /** Close the toast after the click. Default true. */
  readonly dismiss?: boolean;
}

export interface ToastOptions {
  /** Showing a toast with the id of one on screen replaces it. Default a new id. */
  readonly id?: string;
  readonly title?: ReactNode;
  readonly message: ReactNode;
  /** Default "info". */
  readonly kind?: ToastKind;
  /** How long it shows in ms, paused while hovered or focused; 0 keeps it until closed. Default 5000, errors 0. */
  readonly duration?: number;
  readonly actions?: readonly ToastAction[];
  /** Shows a Copy button that puts "Title\nMessage" on the clipboard. Default true for warnings and errors. */
  readonly copyable?: boolean;
  /** Called once it is gone, by timeout, close button or dismissToast. */
  readonly onDismiss?: () => void;
}

export interface ToastEntry extends ToastOptions {
  readonly id: string;
  readonly kind: ToastKind;
  readonly duration: number;
  readonly copyable: boolean;
}

let nextId = 1;
let toasts: readonly ToastEntry[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** The toasts on screen, oldest first. */
export function toastEntries(): readonly ToastEntry[] {
  return toasts;
}

export function subscribeToasts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Sees every toast() before it shows; returning false holds that toast back (it is not shown). */
// eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- public type: listeners that return nothing are allowed.
export type ToastListener = (entry: ToastEntry) => boolean | void;

const toastListeners = new Set<ToastListener>();

/** Calls `listener` for every toast() call, before the toast shows (a notification history records them here). */
export function onToast(listener: ToastListener): () => void {
  toastListeners.add(listener);
  return () => {
    toastListeners.delete(listener);
  };
}

/** Shows a toast in the mounted ToastHost and returns its id. */
export function toast(options: ToastOptions | string): string {
  const o = typeof options === "string" ? { message: options } : options;
  const kind = o.kind ?? "info";
  const entry: ToastEntry = { ...o, id: o.id ?? `ma-toast-${String(nextId++)}`, kind, duration: o.duration ?? (kind === "error" ? 0 : 5000), copyable: o.copyable ?? (kind === "warning" || kind === "error") };
  let show = true;
  for (const listener of toastListeners) if (listener(entry) === false) show = false;
  if (!show) return entry.id;
  toasts = toasts.some((t) => t.id === entry.id) ? toasts.map((t) => (t.id === entry.id ? entry : t)) : [...toasts, entry];
  emit();
  return entry.id;
}

/** Closes a toast; with no id, closes them all. */
export function dismissToast(id?: string): void {
  const gone = toasts.filter((t) => id === undefined || t.id === id);
  if (gone.length === 0) return;
  toasts = toasts.filter((t) => !gone.includes(t));
  emit();
  for (const t of gone) t.onDismiss?.();
}
