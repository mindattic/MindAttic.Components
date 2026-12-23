import { readFileSync, writeFileSync } from "node:fs";

/** What the single-instance lock's holder says about itself, in `instance.json` in the app's user data folder. */
interface InstanceFile {
  readonly pid: number;
  readonly quitting: boolean;
}

/** Records this process as the lock's holder, or as one on its way out. A failed write only costs a relaunch its wait. */
export function writeInstance(file: string, pid: number, quitting: boolean): void {
  try {
    writeFileSync(file, JSON.stringify({ pid, quitting } satisfies InstanceFile));
  } catch {
    // The lock itself still works.
  }
}

/** True when the lock's holder has quit or was killed, so the lock comes free once Windows has removed its process. */
export function holderIsLeaving(file: string, isAlive: (pid: number) => boolean): boolean {
  let holder: Partial<InstanceFile>;
  try {
    holder = JSON.parse(readFileSync(file, "utf8")) as Partial<InstanceFile>;
  } catch {
    return false;
  }
  return typeof holder.pid === "number" && (holder.quitting === true || !isAlive(holder.pid));
}

export interface LockAttempt {
  readonly request: () => boolean;
  readonly isHolderLeaving: () => boolean;
  readonly sleep: (ms: number) => void;
  readonly now: () => number;
  readonly timeoutMs: number;
  readonly onWait?: () => void;
}

/**
 * Takes the lock: "held" when it did, "running" when a live instance has it (and got this command line), "stuck" when a
 * leaving one still had it after `timeoutMs`.
 */
export function takeLock(attempt: LockAttempt): "held" | "running" | "stuck" {
  const deadline = attempt.now() + attempt.timeoutMs;
  if (attempt.request()) return "held";
  if (!attempt.isHolderLeaving()) return "running";
  attempt.onWait?.();
  while (attempt.now() < deadline) {
    attempt.sleep(500);
    if (attempt.request()) return "held";
    if (!attempt.isHolderLeaving()) return "running";
  }
  return "stuck";
}
