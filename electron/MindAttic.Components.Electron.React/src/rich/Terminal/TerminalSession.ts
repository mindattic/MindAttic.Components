import type { TerminalSize } from "./Terminal.js";

export interface TerminalSessionSink {
  /** Draws output on the terminal. */
  write(data: string): void;
  /** Sends input to the backend; a rejection puts it back at the head of the queue. */
  sendInput(data: string): Promise<unknown>;
  /** Sends the terminal's size to the backend. */
  sendResize(size: TerminalSize): Promise<unknown>;
}

/**
 * The plumbing between a Terminal and a backend PTY, free of React: output is gathered and written once per
 * animation frame (so a megabyte burst is a few large writes, not thousands of small ones), input is sent in order
 * and held while the connection is away, and the latest size is sent once the connection is back.
 */
export class TerminalSession {
  #sink: TerminalSessionSink;
  #output: string[] = [];
  #frame = 0;
  #input: string[] = [];
  #sending = false;
  #online = false;
  #size: TerminalSize | undefined;
  #sentSize: TerminalSize | undefined;

  constructor(sink: TerminalSessionSink) {
    this.#sink = sink;
  }

  /** Output from the backend; drawn on the next frame. */
  output(data: string): void {
    if (!data) return;
    this.#output.push(data);
    this.#frame ||= requestAnimationFrame(() => this.#flushOutput());
  }

  /** Keystrokes or paste from the terminal; queued while offline. */
  input(data: string): void {
    if (!data) return;
    this.#input.push(data);
    void this.#pump();
  }

  /** The terminal's size; sent now when online, else once the connection is back. */
  resize(size: TerminalSize): void {
    if (size.cols <= 0 || size.rows <= 0) return;
    this.#size = size;
    this.#sendSize();
  }

  /** Whether the backend is reachable; going online sends the held input and the latest size. */
  setOnline(online: boolean): void {
    if (this.#online === online) return;
    this.#online = online;
    if (!online) {
      this.#sentSize = undefined;
      return;
    }
    this.#sendSize();
    void this.#pump();
  }

  /** Keystrokes waiting for the connection. */
  get pendingInput(): number {
    return this.#input.length;
  }

  /** Drops pending output and held input (on unmount); the session stays usable. */
  dispose(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#output = [];
    this.#input = [];
  }

  #flushOutput(): void {
    this.#frame = 0;
    if (this.#output.length === 0) return;
    const data = this.#output.join("");
    this.#output = [];
    this.#sink.write(data);
  }

  #sendSize(): void {
    const size = this.#size;
    if (!this.#online || !size) return;
    if (this.#sentSize && this.#sentSize.cols === size.cols && this.#sentSize.rows === size.rows) return;
    this.#sentSize = size;
    this.#sink.sendResize(size).catch(() => {
      if (this.#sentSize === size) this.#sentSize = undefined;
    });
  }

  async #pump(): Promise<void> {
    if (this.#sending) return;
    this.#sending = true;
    try {
      while (this.#online && this.#input.length > 0) {
        const data = this.#input.splice(0).join("");
        try {
          await this.#sink.sendInput(data);
        } catch {
          this.#input.unshift(data);
          break;
        }
      }
    } finally {
      this.#sending = false;
    }
  }
}
