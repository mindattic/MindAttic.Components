import { blockTokens } from "./parse.js";

/** One top-level block of the document; a closed block's text never changes, so its render is kept. */
export interface MarkdownBlock {
  readonly id: number;
  readonly text: string;
}

/**
 * A growing markdown document split into top-level blocks. append() re-parses only the open tail (the last block,
 * which more text may still extend): blocks the tail's parse finds before its last one are closed and never parsed
 * again. An unclosed code fence stays the tail and renders as code until its closing fence arrives.
 */
export class MarkdownStream {
  #text = "";
  #tailStart = 0;
  #nextId = 0;
  #closed: MarkdownBlock[] = [];
  #tail: MarkdownBlock | undefined;
  /** Link reference definitions, shared by every block's parse. */
  readonly env: object = {};

  get text(): string {
    return this.#text;
  }

  /** The closed blocks then the open tail. A new array after every change; closed entries keep their identity. */
  blocks: readonly MarkdownBlock[] = [];

  append(chunk: string): void {
    if (!chunk) return;
    this.#text += chunk;
    this.#split();
  }

  reset(text = ""): void {
    this.#text = "";
    this.#tailStart = 0;
    this.#closed = [];
    this.#tail = undefined;
    Object.keys(this.env).forEach((key) => delete (this.env as Record<string, unknown>)[key]);
    this.append(text);
    if (!text) this.blocks = [];
  }

  #split(): void {
    const tail = this.#text.slice(this.#tailStart);
    const starts = blockStarts(tail, this.env);
    for (let i = 0; i < starts.length - 1; i++) {
      const id = i === 0 && this.#tail ? this.#tail.id : this.#nextId++;
      this.#closed.push({ id, text: tail.slice(starts[i]!, starts[i + 1]!) });
    }
    const last = starts.length > 0 ? starts[starts.length - 1]! : 0;
    this.#tailStart += last;
    const text = tail.slice(last);
    if (starts.length > 1 || this.#tail === undefined) this.#tail = { id: this.#nextId++, text };
    else this.#tail = { id: this.#tail.id, text };
    this.blocks = [...this.#closed, this.#tail];
  }
}

/** Character offsets where each top-level block of `source` begins; the first block starts at 0. */
function blockStarts(source: string, env: object): number[] {
  const lineOffsets = [0];
  for (let i = source.indexOf("\n"); i !== -1; i = source.indexOf("\n", i + 1)) lineOffsets.push(i + 1);
  const starts: number[] = [];
  for (const token of blockTokens(source, env)) {
    if (token.level !== 0 || token.nesting === -1 || !token.map) continue;
    starts.push(starts.length === 0 ? 0 : (lineOffsets[token.map[0]] ?? source.length));
  }
  return starts;
}
