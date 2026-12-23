import { mkdirSync } from "node:fs";
import { hostname } from "node:os";
import { dirname, join } from "node:path";
import type { DatabaseSync, StatementSync } from "node:sqlite";
import { withPageAddresses } from "./pageAddress.js";
import { redact } from "./redact.js";

export type LogLevel = "debug" | "info" | "warn" | "error" | "fatal";

/** MindAttic.Log's stored Level values (LogSeverity). */
const SEVERITY: Record<LogLevel, number> = { debug: 1, info: 2, warn: 3, error: 4, fatal: 5 };

/** The schema of MindAttic.Log/Schema/LogSchema.cs (CreateTableSqlite), so the Log Reader reads these rows as is. */
const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS MindAttic_Log (
    Id              INTEGER PRIMARY KEY AUTOINCREMENT,
    TimestampUtc    TEXT    NOT NULL,
    Level           INTEGER NOT NULL,
    Application     TEXT    NOT NULL,
    Category        TEXT    NULL,
    Message         TEXT    NOT NULL,
    MessageTemplate TEXT    NULL,
    Exception       TEXT    NULL,
    PropertiesJson  TEXT    NULL,
    CorrelationId   TEXT    NULL,
    MachineName     TEXT    NULL
);
CREATE INDEX IF NOT EXISTS IX_MindAttic_Log_TimestampUtc ON MindAttic_Log(TimestampUtc);
CREATE INDEX IF NOT EXISTS IX_MindAttic_Log_Level ON MindAttic_Log(Level);
CREATE INDEX IF NOT EXISTS IX_MindAttic_Log_Application ON MindAttic_Log(Application);
CREATE INDEX IF NOT EXISTS IX_MindAttic_Log_CorrelationId ON MindAttic_Log(CorrelationId);`;

const INSERT = `INSERT INTO MindAttic_Log
  (TimestampUtc, Level, Application, Category, Message, MessageTemplate, Exception, PropertiesJson, CorrelationId, MachineName)
  VALUES (?, ?, ?, ?, ?, NULL, ?, ?, NULL, ?)`;

/**
 * Vault's roaming root (`MINDATTIC_VAULT_ROAMING_ROOT` verbatim, else `<appData>/MindAttic`), as
 * MindAttic.Vault's `VaultPaths.RoamingRoot` resolves it. `appData` is the roaming application-data folder;
 * without one it is the `APPDATA` environment variable, and it throws when neither names a folder.
 */
export function roamingRoot(appData?: string): string {
  const override = process.env.MINDATTIC_VAULT_ROAMING_ROOT?.trim();
  if (override) return override;
  const folder = appData ?? process.env.APPDATA?.trim();
  if (!folder) throw new Error("Neither MINDATTIC_VAULT_ROAMING_ROOT nor APPDATA is set.");
  return join(folder, "MindAttic");
}

/** The app's log folder in the Logging bucket: `%APPDATA%\MindAttic\Logging\<App>`. */
export function logFolder(appId: string, appData?: string): string {
  return join(roamingRoot(appData), "Logging", appId);
}

/** `VaultPaths.LoggingDbPath(appId)`: the app's one `MindAttic.Log.db`. */
export function loggingDbPath(appId: string, appData?: string): string {
  return join(logFolder(appId, appData), "MindAttic.Log.db");
}

export interface LogOpenOptions {
  /** The database file. Default: `loggingDbPath(appId)`. */
  readonly file?: string;
  /** Also write each line to the console. Default: false. */
  readonly mirrorToConsole?: boolean;
  /** How long a write waits on another process's lock, in milliseconds. Default: 2000. */
  readonly busyTimeoutMs?: number;
  /** How many unwritten lines are kept while the database stays locked. Default: 10000. */
  readonly maxQueuedLines?: number;
}

export interface LogDetails {
  readonly error?: unknown;
  readonly properties?: Record<string, unknown>;
}

/** How long SQLite waits on another process's lock before a write gives up, in milliseconds. */
const DEFAULT_BUSY_TIMEOUT_MS = 2000;

/** How many unwritten lines are kept while the database stays locked; the oldest go first past this. */
const DEFAULT_MAX_QUEUED_LINES = 10000;

/** SQLITE_BUSY (5) or SQLITE_LOCKED (6), extended codes included: another connection holds the database. */
function isLocked(error: unknown): boolean {
  const code = (error as { errcode?: unknown } | null)?.errcode;
  return typeof code === "number" && ((code & 0xff) === 5 || (code & 0xff) === 6);
}

type Row = [string, number, string, string, string, string | null, string | null, string];

/** An error as text. A failed load names the whole address in its message, so addresses are cut. */
function describeError(error: unknown): string | null {
  if (error === undefined || error === null) return null;
  if (error instanceof Error) return withPageAddresses(error.stack ?? `${error.name}: ${error.message}`);
  // eslint-disable-next-line @typescript-eslint/no-base-to-string -- whatever was thrown or rejected, logged as JavaScript stringifies it.
  return withPageAddresses(String(error));
}

/**
 * Writes a process's log lines into the app's MindAttic.Log database (the same file and schema the .NET
 * sinks write and the Log Reader reads). Every message, exception and property is redacted first. Lines are
 * batched and written in one transaction every half second, and on flush or close. The .NET sinks write the same
 * file (WAL, as here), so a write waits out another process's lock for the busy timeout, and a batch that still
 * finds the database locked stays queued for the next flush.
 */
export class MindAtticLogger {
  readonly appId: string;
  readonly #db: DatabaseSync | undefined;
  readonly #insert: StatementSync | undefined;
  readonly #mirror: boolean;
  readonly #machine = hostname();
  readonly #maxQueued: number;
  #queue: Row[] = [];
  #timer: ReturnType<typeof setTimeout> | undefined;

  protected constructor(appId: string, db: DatabaseSync | undefined, mirror: boolean, maxQueued: number) {
    this.appId = appId;
    this.#maxQueued = maxQueued;
    this.#db = db;
    this.#insert = db?.prepare(INSERT);
    this.#mirror = mirror || !db;
  }

  /**
   * Opens (or creates) the app's log database. Falls back to the console when SQLite is unavailable. Called on a
   * subclass, it returns that subclass.
   */
  static async open(appId: string, options: LogOpenOptions = {}): Promise<MindAtticLogger> {
    let sqlite: typeof DatabaseSync | undefined;
    let failure: unknown;
    try {
      sqlite = (await import("node:sqlite")).DatabaseSync;
    } catch (error) {
      failure = error;
    }
    return this.build(appId, options, sqlite, failure);
  }

  /** `open` without a promise, for a process that logs before it can await (CommonJS has no top-level await). */
  static openSync(appId: string, options: LogOpenOptions = {}): MindAtticLogger {
    let sqlite: typeof DatabaseSync | undefined;
    let failure: unknown;
    try {
      sqlite = process.getBuiltinModule("node:sqlite").DatabaseSync;
    } catch (error) {
      failure = error;
    }
    return this.build(appId, options, sqlite, failure);
  }

  protected static build(
    appId: string,
    options: LogOpenOptions,
    sqlite: typeof DatabaseSync | undefined,
    failure: unknown,
  ): MindAtticLogger {
    const mirror = options.mirrorToConsole ?? false;
    const busyTimeout = Math.max(0, Math.trunc(options.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS));
    const maxQueued = Math.max(1, Math.trunc(options.maxQueuedLines ?? DEFAULT_MAX_QUEUED_LINES));
    let file = options.file;
    try {
      if (!sqlite) throw failure;
      file ??= loggingDbPath(appId);
      mkdirSync(dirname(file), { recursive: true });
      const db = new sqlite(file);
      db.exec(`PRAGMA busy_timeout=${String(busyTimeout)};`);
      db.exec("PRAGMA journal_mode=WAL;");
      db.exec(CREATE_TABLE);
      return new this(appId, db, mirror, maxQueued);
    } catch (error) {
      console.error(
        `[log] MindAttic.Log database ${file ?? ""} is unavailable; logging to the console. ${String(error)}`,
      );
      return new this(appId, undefined, true, maxQueued);
    }
  }

  debug(category: string, message: string, details?: LogDetails): void {
    this.write("debug", category, message, details);
  }

  info(category: string, message: string, details?: LogDetails): void {
    this.write("info", category, message, details);
  }

  warn(category: string, message: string, details?: LogDetails): void {
    this.write("warn", category, message, details);
  }

  error(category: string, message: string, details?: LogDetails): void {
    this.write("error", category, message, details);
  }

  fatal(category: string, message: string, details?: LogDetails): void {
    this.write("fatal", category, message, details);
    this.flush();
  }

  write(level: LogLevel, category: string, message: string, details: LogDetails = {}): void {
    const text = redact(message);
    const exception = describeError(details.error);
    const properties = details.properties ? JSON.stringify(details.properties) : null;
    const row: Row = [
      new Date().toISOString(),
      SEVERITY[level],
      this.appId,
      category,
      text,
      exception === null ? null : redact(exception),
      properties === null ? null : redact(properties),
      this.#machine,
    ];
    if (this.#mirror) {
      const line = `[${category}] ${text}${row[5] ? `\n${row[5]}` : ""}`;
      (level === "error" || level === "fatal" ? console.error : level === "warn" ? console.warn : console.log)(line);
    }
    if (!this.#insert) return;
    this.#queue.push(row);
    this.#timer ??= setTimeout(() => {
      this.flush();
    }, 500);
  }

  /** A `(level, message)` sink for one category, e.g. the backend supervisor's. */
  forCategory(category: string): (level: LogLevel, message: string) => void {
    return (level, message) => {
      this.write(level, category, message);
    };
  }

  /** Writes every queued line now; a batch the database is locked against stays queued and is tried again. */
  flush(): void {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (!this.#db || !this.#insert || this.#queue.length === 0) return;
    const rows = this.#queue;
    this.#queue = [];
    try {
      this.#db.exec("BEGIN");
      for (const row of rows) this.#insert.run(...row);
      this.#db.exec("COMMIT");
    } catch (error) {
      try {
        this.#db.exec("ROLLBACK");
      } catch {
        // No transaction was open.
      }
      if (!isLocked(error)) {
        console.error(`[log] ${String(rows.length)} log lines could not be written: ${String(error)}`);
        return;
      }
      const kept = rows.concat(this.#queue);
      const dropped = kept.length - this.#maxQueued;
      this.#queue = dropped > 0 ? kept.slice(dropped) : kept;
      if (dropped > 0) {
        console.error(`[log] ${String(dropped)} log lines were dropped: the log database stayed locked.`);
      }
      this.#timer ??= setTimeout(() => {
        this.flush();
      }, 500);
    }
  }

  close(): void {
    this.flush();
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#queue.length > 0) {
      console.error(`[log] ${String(this.#queue.length)} log lines were not written: the log database is locked.`);
      this.#queue = [];
    }
    this.#db?.close();
  }

  /** Logs the process's uncaught exceptions and unhandled rejections (worded for an Electron main process). */
  captureProcessErrors(): void {
    process.on("uncaughtException", (error) => {
      this.fatal("main", "Uncaught exception in the main process.", { error });
    });
    process.on("unhandledRejection", (reason) => {
      this.error("main", "Unhandled promise rejection in the main process.", { error: reason });
    });
  }
}
