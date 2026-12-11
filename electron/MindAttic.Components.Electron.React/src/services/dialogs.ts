import type { MindatticDialogApi, OpenFileOptions, SaveFileOptions } from "@mindattic/electron-bridge";
import type { ReactNode } from "react";
import type { PickedFile } from "../platform/ShellApi.js";
import { platform } from "../platform/usePlatform.js";

export interface AlertOptions {
  readonly title?: ReactNode;
  readonly message: ReactNode;
  /** Default "OK". */
  readonly okLabel?: string;
}

export interface ConfirmOptions {
  readonly title?: ReactNode;
  readonly message: ReactNode;
  /** Default "OK". */
  readonly confirmLabel?: string;
  /** Default "Cancel". */
  readonly cancelLabel?: string;
}

export interface PromptOptions {
  readonly title?: ReactNode;
  readonly message?: ReactNode;
  /** The field's label. Default "Value". */
  readonly label?: string;
  readonly defaultValue?: string;
  readonly placeholder?: string;
  /** Default "OK". */
  readonly confirmLabel?: string;
  /** Default "Cancel". */
  readonly cancelLabel?: string;
  /** An error message for a value that cannot be accepted, or undefined. */
  readonly validate?: (value: string) => string | undefined;
}

export type DialogRequest =
  // eslint-disable-next-line @typescript-eslint/no-invalid-void-type -- the resolve of a Promise<void>, as the host component calls it.
  | { readonly id: number; readonly kind: "alert"; readonly options: AlertOptions; readonly resolve: (value: void) => void }
  | { readonly id: number; readonly kind: "confirm"; readonly options: ConfirmOptions; readonly resolve: (value: boolean) => void }
  | { readonly id: number; readonly kind: "prompt"; readonly options: PromptOptions; readonly resolve: (value: string | null) => void };

type Request<K extends DialogRequest["kind"]> = Extract<DialogRequest, { kind: K }>;

let nextId = 1;
let hosts = 0;
let queue: readonly DialogRequest[] = [];
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

function enqueue<K extends DialogRequest["kind"]>(kind: K, options: Request<K>["options"]): Promise<Parameters<Request<K>["resolve"]>[0]> {
  return new Promise((resolve) => {
    const id = nextId++;
    const request = {
      id,
      kind,
      options,
      resolve: (value: unknown) => {
        queue = queue.filter((r) => r.id !== id);
        emit();
        resolve(value as Parameters<Request<K>["resolve"]>[0]);
      },
    } as DialogRequest;
    queue = [...queue, request];
    emit();
  });
}

const text = (node: ReactNode): string => (typeof node === "string" || typeof node === "number" ? String(node) : "");

/** The open requests, oldest first; DialogHost shows the first. */
export function dialogRequests(): readonly DialogRequest[] {
  return queue;
}

export function subscribeDialogs(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** DialogHost calls this while mounted; with no host, the promise API falls back to the browser's own dialogs. */
export function registerDialogHost(): () => void {
  hosts++;
  return () => {
    hosts--;
  };
}

const asOptions = <T extends { message?: ReactNode }>(options: T | string): T =>
  (typeof options === "string" ? { message: options } : options) as T;

/** Shows a message with one button; resolves when it is dismissed. */
export function alert(options: AlertOptions | string): Promise<void> {
  const o = asOptions<AlertOptions>(options);
  if (hosts === 0) {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- globalThis is not always a window (a worker has no alert).
    globalThis.alert?.(text(o.message));
    return Promise.resolve();
  }
  return enqueue("alert", o);
}

/** Asks a yes/no question; resolves true for the confirm button, false for cancel, Esc or the backdrop. */
export function confirm(options: ConfirmOptions | string): Promise<boolean> {
  const o = asOptions<ConfirmOptions>(options);
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- globalThis is not always a window (a worker has no confirm).
  if (hosts === 0) return Promise.resolve(globalThis.confirm?.(text(o.message)) ?? false);
  return enqueue("confirm", o);
}

/** Asks for a line of text; resolves the text, or null when cancelled. */
export function prompt(options: PromptOptions | string): Promise<string | null> {
  const o = asOptions<PromptOptions>(options);
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- globalThis is not always a window (a worker has no prompt).
  if (hosts === 0) return Promise.resolve(globalThis.prompt?.(text(o.message ?? o.label), o.defaultValue) ?? null);
  return enqueue("prompt", o);
}

function desktopDialog(): MindatticDialogApi {
  const shell = platform();
  if (!shell.capabilities.fileDialogs || !shell.dialog) {
    throw new Error("Native file dialogs need a shell with the fileDialogs capability; use pickFiles, which also works in a browser.");
  }
  return shell.dialog;
}

/**
 * Lets the person choose files: the native dialog on desktop (each with its path), an `<input type="file">` in a
 * browser (each with its contents). Empty when cancelled.
 */
export function pickFiles(options?: OpenFileOptions): Promise<PickedFile[]> {
  return platform().pickFiles(options);
}

/** The native open dialog, through Main. Resolves the chosen paths; empty when cancelled. */
export function openFile(options?: OpenFileOptions): Promise<string[]> {
  try {
    return desktopDialog().openFile(options);
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- rejects with what desktopDialog threw, unchanged.
    return Promise.reject(error);
  }
}

/** The native save dialog, through Main. Resolves the chosen path; null when cancelled. */
export function saveFile(options?: SaveFileOptions): Promise<string | null> {
  try {
    return desktopDialog().saveFile(options);
  } catch (error) {
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- rejects with what desktopDialog threw, unchanged.
    return Promise.reject(error);
  }
}
