export interface ByteRange {
  /** The first byte sent. */
  readonly start: number;
  /** The last byte sent. */
  readonly end: number;
}

/**
 * The bytes of a `size`-byte file that a Range header asks for: undefined to send the whole file (no header, several
 * ranges or a header that doesn't parse), or `"unsatisfiable"` (416) when the range starts past the end.
 */
export function parseRange(header: string | null, size: number): ByteRange | "unsatisfiable" | undefined {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header?.trim() ?? "");
  if (!match) return undefined;
  const [, first = "", last = ""] = match;
  if (first === "") {
    if (last === "") return undefined;
    const length = Math.min(Number(last), size);
    return length === 0 ? "unsatisfiable" : { start: size - length, end: size - 1 };
  }
  const start = Number(first);
  if (last !== "" && Number(last) < start) return undefined;
  if (start >= size) return "unsatisfiable";
  return { start, end: last === "" ? size - 1 : Math.min(Number(last), size - 1) };
}
