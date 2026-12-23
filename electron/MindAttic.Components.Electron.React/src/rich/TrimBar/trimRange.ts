/** A trim's marks in seconds. An unset mark is null: the kept range then runs to the file's own start or end. */
export interface TrimRange {
  readonly in: number | null;
  readonly out: number | null;
}

export type TrimHandle = "in" | "out";

/** No marks: the whole file is kept. */
export const NO_TRIM: TrimRange = { in: null, out: null };

// Marks are whole milliseconds, as in the WPF trim bar, so the arithmetic is done in integers.
const toMs = (seconds: number) => Math.round(seconds * 1000);
const lengthMs = (duration: number) => (Number.isFinite(duration) && duration > 0 ? Math.floor(duration * 1000 + 1e-6) : 0);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** The kept range: the marks, or the file's own ends where a mark isn't set. */
export function keptRange(range: TrimRange, duration: number): { readonly from: number; readonly to: number } {
  return { from: range.in ?? 0, to: range.out ?? lengthMs(duration) / 1000 };
}

/**
 * Moves one mark, as a drag or an arrow key does: to the nearest millisecond, inside the file, stopping at the other
 * mark (or `minLength` seconds short of it).
 */
export function moveTrimHandle(range: TrimRange, handle: TrimHandle, at: number, duration: number, minLength = 0): TrimRange {
  const end = lengthMs(duration);
  const gap = toMs(minLength);
  if (handle === "in") {
    const limit = (range.out === null ? end : toMs(range.out)) - gap;
    return { ...range, in: clamp(toMs(at), 0, Math.max(0, limit)) / 1000 };
  }
  const limit = (range.in === null ? 0 : toMs(range.in)) + gap;
  return { ...range, out: clamp(toMs(at), Math.min(end, limit), end) / 1000 };
}

/**
 * Sets one mark at a time, as I and O do at the playhead. A mark set past the other one, or closer to it than
 * `minLength`, clears the other instead of stopping there.
 */
export function markTrim(range: TrimRange, handle: TrimHandle, at: number, duration: number, minLength = 0): TrimRange {
  const other = handle === "in" ? "out" : "in";
  const alone: TrimRange = { ...range, [other]: null };
  const marked = moveTrimHandle(alone, handle, at, duration, minLength);
  const kept = range[other];
  const here = marked[handle];
  if (kept === null || here === null) return marked;
  const length = handle === "in" ? toMs(kept) - toMs(here) : toMs(here) - toMs(kept);
  return length < Math.max(1, toMs(minLength)) ? marked : { ...marked, [other]: kept };
}

/** mm:ss.fff, or h:mm:ss.fff from an hour up. */
export function formatTrimTime(seconds: number): string {
  const total = Math.max(0, toMs(seconds));
  const pad = (value: number, width = 2) => String(value).padStart(width, "0");
  const hours = Math.floor(total / 3_600_000);
  const minutes = pad(Math.floor(total / 60_000) % 60);
  const rest = `${minutes}:${pad(Math.floor(total / 1000) % 60)}.${pad(total % 1000, 3)}`;
  return hours > 0 ? `${String(hours)}:${rest}` : rest;
}

/** What the marks keep, in words: "Keeping all 01:00.000" or "Keeping 00:05.000 to 00:20.000 · 00:15.000". */
export function describeTrim(range: TrimRange, duration: number, formatTime: (seconds: number) => string = formatTrimTime): string {
  if (lengthMs(duration) === 0) return "";
  const { from, to } = keptRange(range, duration);
  if (range.in === null && range.out === null) return `Keeping all ${formatTime(to)}`;
  return `Keeping ${formatTime(from)} to ${formatTime(to)} · ${formatTime(Math.max(0, to - from))}`;
}
