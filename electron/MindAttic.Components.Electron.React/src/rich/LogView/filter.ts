export type LogLevel = "trace" | "debug" | "info" | "warn" | "error" | "fatal";

/** Every level, least severe first. */
export const logLevels: readonly LogLevel[] = ["trace", "debug", "info", "warn", "error", "fatal"];

export interface LogRow {
  /** Unique within the list; the selection is kept by it. */
  readonly id: string | number;
  /** A Date, epoch milliseconds or an ISO string. */
  readonly time: Date | number | string;
  readonly level: LogLevel;
  /** Where the row came from, e.g. a component or logger name. */
  readonly source?: string;
  readonly message: string;
  /** Anything else the app keeps with the row; LogView only hands it back. */
  readonly data?: unknown;
}

export interface LogFilter {
  /** The levels shown. Default all. */
  readonly levels?: Iterable<LogLevel>;
  /** Shown rows contain this in their message or source, ignoring case. */
  readonly text?: string;
  /** The sources shown (exact names). Default all. */
  readonly sources?: Iterable<string>;
}

interface CompiledFilter {
  readonly levels: ReadonlySet<LogLevel> | undefined;
  readonly text: string;
  readonly sources: ReadonlySet<string> | undefined;
}

function compile(filter: LogFilter | undefined): CompiledFilter | undefined {
  if (!filter) return undefined;
  const levels = filter.levels ? new Set(filter.levels) : undefined;
  const sources = filter.sources ? new Set(filter.sources) : undefined;
  const text = (filter.text ?? "").trim().toLowerCase();
  if (!levels && !sources && !text) return undefined;
  return { levels, text, sources };
}

function matches(row: LogRow, f: CompiledFilter): boolean {
  if (f.levels && !f.levels.has(row.level)) return false;
  if (f.sources && !f.sources.has(row.source ?? "")) return false;
  if (f.text && !row.message.toLowerCase().includes(f.text) && !(row.source ?? "").toLowerCase().includes(f.text)) return false;
  return true;
}

/** Whether `row` passes `filter`; an empty or missing filter passes everything. */
export function matchesLogFilter(row: LogRow, filter: LogFilter | undefined): boolean {
  const f = compile(filter);
  return !f || matches(row, f);
}

/** The rows that pass `filter`, in order; `rows` itself when nothing is filtered. */
export function filterLogRows<R extends LogRow>(rows: readonly R[], filter: LogFilter | undefined): readonly R[] {
  const f = compile(filter);
  return f ? rows.filter((row) => matches(row, f)) : rows;
}

/** The distinct sources in `rows`, sorted, for a source filter's choices. */
export function logSources(rows: readonly LogRow[]): string[] {
  const out = new Set<string>();
  for (const row of rows) if (row.source) out.add(row.source);
  return [...out].sort((a, b) => a.localeCompare(b));
}

/** The default time column: local hh:mm:ss.mmm, or the raw value when it is not a date. */
export function formatLogTime(time: LogRow["time"]): string {
  const date = time instanceof Date ? time : new Date(time);
  if (Number.isNaN(date.getTime())) return String(time);
  const pad = (n: number, width = 2) => String(n).padStart(width, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`;
}

/** A row as one line of text, for copying. */
export function formatLogRow(row: LogRow, formatTime: (time: LogRow["time"]) => string = formatLogTime): string {
  return [formatTime(row.time), row.level.toUpperCase(), row.source, row.message].filter((part) => part).join("  ");
}
