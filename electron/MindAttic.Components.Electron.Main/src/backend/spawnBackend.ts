import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { PORT_ENV_VAR, TOKEN_ENV_VAR, type DiscoveryFile } from "@mindattic/electron-bridge";
import { hashesEqual, readDiscovery, tokenHash } from "./discovery.js";

/** A per-launch token: 32 bytes from the CSPRNG, base64url without padding (PROTOCOL.md section 2). */
export function generateToken(): string {
  return randomBytes(32).toString("base64url");
}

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
  /** How long to wait for its discovery file. Default 20 s. */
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
 * then waits for a discovery file naming its pid and the token's hash. Kills it and rejects if it exits first, the
 * file does not appear in time, or `signal` is aborted.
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

  const deadline = Date.now() + (options.discoveryTimeoutMs ?? 20_000);
  try {
    for (;;) {
      options.signal?.throwIfAborted();
      if (child.pid !== undefined) {
        const found = await readDiscovery(options.appName, options.folder);
        if (found.ok && found.discovery.pid === child.pid && hashesEqual(found.discovery.tokenHash, hash)) {
          return { child, token, discovery: found.discovery };
        }
      }
      if (Date.now() >= deadline) throw new Error("The backend did not write its discovery file in time.");
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 200))]);
    }
  } catch (error) {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    throw error;
  }
}
