import { createHash, timingSafeEqual } from "node:crypto";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  BRIDGE_PATH,
  DISCOVERY_FILE_NAME,
  isVersionInRange,
  PROTOCOL_VERSION,
  TOKEN_FILE_NAME,
  type DiscoveryFile,
} from "@mindattic/electron-bridge";

/** The folder holding an app's discovery and token files: `%LOCALAPPDATA%\MindAttic\<App>` (PROTOCOL.md 2.3). */
export function discoveryFolder(appName: string): string {
  const home = homedir();
  const localAppData =
    process.platform === "win32"
      ? (process.env.LOCALAPPDATA ?? join(home, "AppData", "Local"))
      : process.platform === "darwin"
        ? join(home, "Library", "Application Support")
        : (process.env.XDG_DATA_HOME ?? join(home, ".local", "share"));
  return join(localAppData, "MindAttic", appName);
}

/** `sha256:<lowercase hex>` of the token's UTF-8 bytes. */
export function tokenHash(token: string): string {
  return `sha256:${createHash("sha256").update(token, "utf8").digest("hex")}`;
}

/** Constant-time comparison of two token hashes. */
export function hashesEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

/** True when a process with this id is running (a permission error still means it exists). */
export function isProcessAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** A `uihost.json` as read; `path` may be absent in a file from an older host. */
export type DiscoveryFileOnDisk = Omit<DiscoveryFile, "path"> & { readonly path?: string };

export function isDiscoveryFile(value: unknown): value is DiscoveryFileOnDisk {
  if (!value || typeof value !== "object") return false;
  const file = value as Record<string, unknown>;
  const ints = ["protocolVersion", "minProtocolVersion", "pid", "port"];
  const strings = ["host", "hostVersion", "startedAt", "epoch", "tokenHash"];
  const path = file.path;
  return (
    ints.every((key) => Number.isInteger(file[key])) &&
    strings.every((key) => typeof file[key] === "string") &&
    (file.port as number) > 0 &&
    (file.port as number) < 65536 &&
    (path === undefined || (typeof path === "string" && path.startsWith("/")))
  );
}

/** A discovery file whose host looks usable, with its token. The token stays in the main process. */
export interface Discovered {
  readonly discovery: DiscoveryFile;
  readonly token: string;
}

export type DiscoveryResult = ({ readonly ok: true } & Discovered) | { readonly ok: false; readonly reason: string };

/**
 * Reads `uihost.json` and `uihost.token` (PROTOCOL.md 2.2 steps 1 and 2). Stale when either is missing or unparsable,
 * the host's protocol range excludes this client's, its pid is not alive, or the token does not hash to `tokenHash`.
 * The socket path is the file's `path` (a host mapped at `/ui`), or `/bridge` when an older host left it out.
 * Reasons never include the token.
 */
export async function readDiscovery(
  appName: string,
  folder: string = discoveryFolder(appName),
): Promise<DiscoveryResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readFile(join(folder, DISCOVERY_FILE_NAME), "utf8"));
  } catch {
    return { ok: false, reason: `no readable ${DISCOVERY_FILE_NAME}` };
  }
  if (!isDiscoveryFile(parsed)) return { ok: false, reason: `${DISCOVERY_FILE_NAME} is malformed` };
  if (!isVersionInRange(PROTOCOL_VERSION, parsed.minProtocolVersion, parsed.protocolVersion)) {
    return {
      ok: false,
      reason: `the host speaks protocol ${String(parsed.minProtocolVersion)}-${String(parsed.protocolVersion)}, not ${String(PROTOCOL_VERSION)}`,
    };
  }
  if (!isProcessAlive(parsed.pid)) return { ok: false, reason: `host pid ${String(parsed.pid)} is not running` };
  let token: string;
  try {
    token = await readFile(join(folder, TOKEN_FILE_NAME), "utf8");
  } catch {
    return { ok: false, reason: `no readable ${TOKEN_FILE_NAME}` };
  }
  if (!hashesEqual(tokenHash(token), parsed.tokenHash)) {
    return { ok: false, reason: `${TOKEN_FILE_NAME} does not match tokenHash` };
  }
  return { ok: true, discovery: { ...parsed, path: parsed.path ?? BRIDGE_PATH }, token };
}
