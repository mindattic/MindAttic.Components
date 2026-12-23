import { realpath, stat } from "node:fs/promises";
import { BridgeError, MEDIA_FILE_PATH } from "@mindattic/electron-bridge";

/** The request with which the app's own backend replaces its approved list (PROTOCOL.md section 4.2). */
export const SET_APPROVED_MEDIA = "main.media.set";

const WINDOWS = process.platform === "win32";

/** An absolute path taken apart. `root` is a drive (`c:`), a share (`\\server\share`) or empty (POSIX). */
interface MediaPath {
  readonly path: string;
  readonly root: string;
  /**
   * The root and each name after it, each ended by a NUL: one path lies in another exactly when its key starts with
   * the other's, so only whole names ever match.
   */
  readonly key: string;
}

/** What Windows forbids in a name. The colon would open an alternate data stream (`a.txt:hidden`). */
// eslint-disable-next-line no-control-regex -- control characters are not valid in names either.
const BAD_NAME = /[\u0000-\u001f:*?"<>|]|[. ]$/;
/** Names Windows opens as devices, whatever folder or extension they carry. */
const DEVICE_NAME = /^(?:con|prn|aux|nul|conin\$|conout\$|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3])\s*(?:\..*)?$/i;

/**
 * Takes an absolute path apart with `.` and `..` resolved, without touching the disk. Undefined for a relative path,
 * a device path (`\\?\`, `\\.\`, `\??\`) and any name Windows would read as something other than a plain file.
 */
export function parseMediaPath(path: string): MediaPath | undefined {
  if (!WINDOWS) {
    if (!path.startsWith("/") || path.includes("\0")) return undefined;
    const names = resolveDots(path.split("/"));
    return { path: `/${names.join("/")}`, root: "", key: toKey("", names) };
  }
  const drive = /^([A-Za-z]:)[\\/]/.exec(path);
  const share = /^[\\/]{2}([^\\/]+)[\\/]([^\\/]+)(?=[\\/]|$)/.exec(path);
  const [prefix, root] = drive ? [drive[0], drive[1] ?? ""] : share ? [share[0], `\\\\${share[1] ?? ""}\\${share[2] ?? ""}`] : [];
  if (prefix === undefined || root === undefined) return undefined;
  if (share && [share[1], share[2]].some((name) => name === undefined || BAD_NAME.test(name))) return undefined;
  const raw = path.slice(prefix.length).split(/[\\/]/);
  if (raw.some((name) => name !== "." && name !== ".." && (BAD_NAME.test(name) || DEVICE_NAME.test(name)))) return undefined;
  const names = resolveDots(raw);
  // Drive, server and share names never differ by case alone. Names below them can (a folder may be case sensitive),
  // and realpath gives those as the disk has them, so they are compared exactly.
  const folded = root.toLowerCase();
  return { path: `${root}\\${names.join("\\")}`, root: folded, key: toKey(folded, names) };
}

function resolveDots(names: readonly string[]): string[] {
  const resolved: string[] = [];
  for (const name of names) {
    if (name === "..") resolved.pop();
    else if (name !== "" && name !== ".") resolved.push(name);
  }
  return resolved;
}

function toKey(root: string, names: readonly string[]): string {
  return [root, ...names].map((name) => `${name}\0`).join("");
}

/** The file path a `/media-file/...` request path (`mediaUrl`) names, or undefined when it is not one. */
export function mediaFileOf(requestPath: string): string | undefined {
  if (!requestPath.startsWith(MEDIA_FILE_PATH)) return undefined;
  let names: string[];
  try {
    names = requestPath.slice(MEDIA_FILE_PATH.length).split("/").map(decodeURIComponent);
  } catch {
    return undefined;
  }
  // One URL segment is one name: an encoded separator is never one mediaUrl made.
  if (names.some((name) => name === "" || name.includes("/") || (WINDOWS && name.includes("\\")))) return undefined;
  const [root = "", ...rest] = names;
  if (!WINDOWS) return root === "root" ? `/${rest.join("/")}` : undefined;
  if (root === "unc") return `\\\\${rest.join("\\")}`;
  return /^[A-Za-z]:$/.test(root) ? `${root}\\${rest.join("\\")}` : undefined;
}

/** The real path behind links, junctions, 8.3 short names and mapped drives; undefined when it cannot be known. */
async function canonical(path: string): Promise<MediaPath | undefined> {
  try {
    // node:fs/promises asks the OS for the final path, which the callback realpath does not.
    return parseMediaPath(await realpath(path));
  } catch {
    return undefined;
  }
}

type Kind = "folder" | "file";

interface Approval {
  readonly kind: Kind;
  readonly key: string;
  /** The roots it is reached by: as the backend named it and as it really is (a mapped drive's share). */
  readonly roots: readonly string[];
}

/** The answer to `main.media.set`. */
export interface ApprovedMediaAnswer {
  /** The paths not approved: missing, unreachable, of the other kind, or not a plain absolute path. */
  readonly refused: readonly string[];
}

/**
 * The folders and single files the app's own backend approved, the only ones Main serves by path. Empty until the
 * backend sends a list and again when it stops. Only `main.media.set` changes it, on Main's own connection to the
 * supervised backend; nothing a renderer sends arrives here except the path `resolve` checks.
 */
export class ApprovedMedia {
  /** By kind and the path as the backend wrote it. */
  #approved = new Map<string, Approval>();
  #revision = -1;

  /**
   * Replaces the list (`{ revision, folders, files }`). What the new list leaves out stops being served at once; each
   * new path is served as soon as its real path is known, so one unreachable share holds up no other. A list with a
   * lower revision than the last one arrived late and changes nothing.
   */
  async replace(params: Record<string, unknown>): Promise<ApprovedMediaAnswer> {
    const { revision } = params;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 0) {
      throw new BridgeError("invalidParams", "revision must be a whole number.", { data: { fields: ["revision"] } });
    }
    const wanted = [
      ...paths(params, "folders").map((path) => ({ kind: "folder" as const, path })),
      ...paths(params, "files").map((path) => ({ kind: "file" as const, path })),
    ].map((entry) => ({ ...entry, id: `${entry.kind}\0${entry.path}` }));
    if (revision < this.#revision) return { refused: [] };
    this.#revision = revision;
    const ids = new Set(wanted.map(({ id }) => id));
    const approved = new Map([...this.#approved].filter(([id]) => ids.has(id)));
    this.#approved = approved;
    const refused: string[] = [];
    await Promise.all(
      wanted.map(async ({ id, kind, path }) => {
        const approval = await approve(kind, path);
        // After a newer list or clear(), `approved` is no longer the list in use, so a late answer grants nothing.
        if (approval) approved.set(id, approval);
        else {
          approved.delete(id);
          refused.push(path);
        }
      }),
    );
    return { refused };
  }

  /** Approves nothing any more: the backend stopped. */
  clear(): void {
    this.#approved = new Map();
    this.#revision = -1;
  }

  /** The real path of `file` when it is, or lies in, something approved; undefined otherwise. */
  async resolve(file: string): Promise<string | undefined> {
    const asked = parseMediaPath(file);
    if (!asked) return undefined;
    // Even looking at a share signs in to its server, so a page must not make Main reach one nobody approved.
    if (asked.root.startsWith("\\\\") && ![...this.#approved.values()].some(({ roots }) => roots.includes(asked.root))) return undefined;
    const real = await canonical(asked.path);
    if (!real) return undefined;
    // Read after the wait, so a folder dropped meanwhile no longer counts.
    for (const { kind, key } of this.#approved.values()) {
      if (kind === "file" ? real.key === key : real.key.startsWith(key)) return real.path;
    }
    return undefined;
  }
}

function paths(params: Record<string, unknown>, field: string): readonly string[] {
  const value = params[field];
  if (!Array.isArray(value) || !value.every((path) => typeof path === "string")) {
    throw new BridgeError("invalidParams", `${field} must be a list of paths.`, { data: { fields: [field] } });
  }
  return value;
}

async function approve(kind: Kind, path: string): Promise<Approval | undefined> {
  const named = parseMediaPath(path);
  const real = named && (await canonical(named.path));
  if (!real) return undefined;
  try {
    const stats = await stat(real.path);
    if (kind === "folder" ? !stats.isDirectory() : !stats.isFile()) return undefined;
  } catch {
    return undefined;
  }
  return { kind, key: real.key, roots: [named.root, real.root] };
}
