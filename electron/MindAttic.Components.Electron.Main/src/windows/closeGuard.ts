import type { CloseReason } from "@mindattic/electron-bridge/preload";

/** How long a page gets to answer a close, unless createApp's `closeTimeoutMs` says otherwise. */
export const DEFAULT_CLOSE_TIMEOUT_MS = 10_000;

/** What a page can answer: `hold` lifts the time limit while it shows a question, `failed` means its handler threw. */
export type CloseAnswer = "close" | "stay" | "hold" | "failed";

export function isCloseAnswer(raw: unknown): raw is CloseAnswer {
  return raw === "close" || raw === "stay" || raw === "hold" || raw === "failed";
}

export interface CloseGuardOptions {
  readonly timeoutMs: number;
  /** Asks the page. The same id again asks whether it still holds. */
  readonly ask: (id: number, reason: CloseReason) => void;
  /** Brings the window to the front, for the page's question. */
  readonly show: () => void;
  /** Goes on with what was held: closes the window or quits the app. */
  readonly proceed: (reason: "close" | "quit") => void;
  readonly log: (message: string) => void;
}

interface PendingClose {
  readonly id: number;
  reason: "close" | "quit";
  held: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
}

/**
 * Holds one window's close, or the app's quit, until its page answers. A page that never answers is closed after the
 * time limit; one showing a question has no limit, but must still respond when the person tries to close again.
 */
export class CloseGuard {
  #active = false;
  #allowed = false;
  #sessionEnded = false;
  /** The page's handler threw last time. The window stayed open; if it throws again, the window closes. */
  #failed = false;
  #lastId = 0;
  #pending: PendingClose | undefined;

  constructor(private readonly options: CloseGuardOptions) {}

  /** Whether the page has a handler. A page that navigates away or crashes has none. */
  setActive(active: boolean): void {
    this.#active = active;
  }

  /** True when the close or quit must be cancelled for now; `proceed` runs once the page lets it go. */
  holds(reason: "close" | "quit"): boolean {
    if (this.#allowed || this.#sessionEnded || !this.#active) {
      this.#clear();
      return false;
    }
    const pending = this.#pending;
    if (pending) {
      if (reason === "quit") pending.reason = "quit";
      if (pending.held) {
        this.options.show();
        this.#startTimer(pending);
        this.options.ask(pending.id, pending.reason);
      }
      return true;
    }
    const asked: PendingClose = { id: ++this.#lastId, reason, held: false, timer: undefined };
    this.#pending = asked;
    this.#startTimer(asked);
    this.options.ask(asked.id, reason);
    return true;
  }

  answer(id: unknown, answer: CloseAnswer): void {
    const pending = this.#pending;
    if (pending?.id !== id || !pending) return;
    if (answer === "hold") {
      clearTimeout(pending.timer);
      if (!pending.held) this.options.show();
      pending.held = true;
      return;
    }
    const failed = answer === "failed";
    if (answer === "close" || (failed && this.#failed)) {
      this.#proceed();
      return;
    }
    this.#failed = failed;
    this.#clear();
    if (failed) this.options.log("The page's close handler failed, so the window stays open. If it fails again, the window closes.");
  }

  /** The page is gone (it crashed or navigated): nothing is left to answer, so a held close goes on. */
  pageGone(): void {
    this.#active = false;
    this.#failed = false;
    if (this.#pending) this.#proceed();
  }

  /** Windows asks whether the session may end. The page is told, so it can save, and nothing waits for it. */
  sessionEnding(): void {
    if (this.#active) this.options.ask(++this.#lastId, "sessionEnd");
  }

  /** The session is ending for certain: from here on nothing is held. */
  sessionEnded(): void {
    this.#sessionEnded = true;
    this.#clear();
  }

  /** The window closed. */
  dispose(): void {
    this.#active = false;
    this.#clear();
  }

  #startTimer(pending: PendingClose): void {
    clearTimeout(pending.timer);
    pending.timer = setTimeout(() => {
      this.options.log(`The page did not answer a ${pending.reason} within ${String(this.options.timeoutMs)} ms; going on without it.`);
      this.#proceed();
    }, this.options.timeoutMs);
  }

  #proceed(): void {
    const reason = this.#pending?.reason ?? "close";
    this.#clear();
    this.#allowed = true;
    this.options.proceed(reason);
  }

  #clear(): void {
    clearTimeout(this.#pending?.timer);
    this.#pending = undefined;
  }
}
