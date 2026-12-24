import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { PORT_ENV_VAR, TOKEN_ENV_VAR, type DiscoveryFile } from "@mindattic/electron-bridge";
import { hashesEqual, readDiscovery, tokenHash } from "./discovery.js";

/** A per-launch token: 32 bytes from the CSPRNG, base64url without padding (PROTOCOL.md section 2). */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * How long a backend that is alive may take to write its discovery file. Long, because a busy disk can hold up a cold
 * start for a minute or more, and killing it only makes the next one start over; one that exits fails at once.
 */
export const DEFAULT_DISCOVERY_TIMEOUT_MS = 180_000;

export type OutputStream = "stdout" | "stderr";

export interface SpawnBackendOptions {
  readonly appName: string;
  readonly exe: string;
  readonly args?: readonly string[];
  readonly cwd?: string;
  /** Variables added to the environment it inherits. */
  readonly env?: Readonly<Record<string, string>>;
  /** The loopback port to ask for; absent or 0 lets the host pick. */
  readonly port?: number;
  /** The backend keeps running after the UI quits: no pipes tie it to this process, and it is unref'd. */
  readonly outlivesUi?: boolean;
  /** Each line the backend writes (not called when it outlives the UI). */
  readonly onOutput?: (stream: OutputStream, line: string) => void;
  /** How long to wait for its discovery file while it runs. Default 3 minutes. */
  readonly discoveryTimeoutMs?: number;
  /** The discovery folder, when it is not the app's default. */
  readonly folder?: string;
  /** Aborting it while the backend is starting kills the backend and rejects with the signal's reason. */
  readonly signal?: AbortSignal;
}

export interface SpawnedBackend {
  readonly child: ChildProcess;
  readonly token: string;
  readonly discovery: DiscoveryFile;
}

/**
 * PROTOCOL.md 2.1: starts the backend detached with a fresh token in `MINDATTIC_UIHOST_TOKEN` (never an argument),
 * then waits for a discovery file naming its pid and the token's hash. Rejects at once if it exits first. Kills it and
 * rejects if `signal` is aborted or the file does not appear in time; after a miss it rejects only once the process is
 * gone, so the caller's next try never runs beside it.
 */
export async function spawnBackend(options: SpawnBackendOptions): Promise<SpawnedBackend> {
  const token = generateToken();
  const hash = tokenHash(token);
  const env: NodeJS.ProcessEnv = { ...process.env, ...options.env, [TOKEN_ENV_VAR]: token };
  if (options.port) env[PORT_ENV_VAR] = String(options.port);
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete -- PORT_ENV_VAR is a constant name; the child must not inherit a port from this process's environment.
  else delete env[PORT_ENV_VAR];

  const child = spawn(options.exe, [...(options.args ?? [])], {
    cwd: options.cwd,
    env,
    detached: true,
    windowsHide: true,
    stdio: options.outlivesUi ? "ignore" : ["ignore", "pipe", "pipe"],
  });
  if (options.outlivesUi) child.unref();
  for (const stream of ["stdout", "stderr"] as const) {
    const source = child[stream];
    if (source && options.onOutput) {
      createInterface({ input: source }).on("line", (line) => options.onOutput?.(stream, line));
    }
  }

  const exited = new Promise<never>((_, reject) => {
    child.once("error", (error) => {
      reject(new Error(`The backend could not start: ${error.message}`));
    });
    child.once("exit", (code, signal) => {
      reject(new Error(`The backend exited before it was ready (${signal ?? `code ${String(code ?? "?")}`}).`));
    });
  });
  exited.catch(() => undefined);

  const timeoutMs = options.discoveryTimeoutMs ?? DEFAULT_DISCOVERY_TIMEOUT_MS;
  const deadline = Date.now() + timeoutMs;
  try {
    for (;;) {
      options.signal?.throwIfAborted();
      // Taken before the read, so a file written just as the limit passes is still found.
      const late = Date.now() >= deadline;
      if (child.pid !== undefined) {
        const found = await readDiscovery(options.appName, options.folder);
        if (found.ok && found.discovery.pid === child.pid && hashesEqual(found.discovery.tokenHash, hash)) {
          return { child, token, discovery: found.discovery };
        }
      }
      if (late) {
        if (hasExited(child)) await exited;
        await killAndWait(child, options.signal);
        throw new Error(`The backend did not write its discovery file within ${String(timeoutMs / 1000)} s.`);
      }
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 200))]);
    }
  } catch (error) {
    if (!hasExited(child)) child.kill();
    throw error;
  }
}

function hasExited(child: ChildProcess): boolean {
  return child.exitCode !== null || child.signalCode !== null;
}

/** Kills a stuck backend and resolves once it is gone, or as soon as `signal` is aborted: quitting does not wait. */
async function killAndWait(child: ChildProcess, signal: AbortSignal | undefined): Promise<void> {
  if (child.pid === undefined || hasExited(child)) return;
  await new Promise<void>((resolve) => {
    const done = (): void => {
      child.removeListener("exit", done);
      signal?.removeEventListener("abort", done);
      resolve();
    };
    child.once("exit", done);
    signal?.addEventListener("abort", done, { once: true });
    child.kill("SIGKILL");
    if (signal?.aborted) done();
  });
}
