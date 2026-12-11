import { BridgeClient, type HelloResult } from "@mindattic/electron-bridge";
import { loopbackEndpoint } from "@mindattic/electron-bridge/main";
import { readDiscovery, type Discovered } from "./discovery.js";

/** A running backend that answered `session.hello`. */
export interface LiveBackend extends Discovered {
  readonly hello: HelloResult;
}

export interface ProbeOptions {
  /** Default 5 s. */
  readonly helloTimeoutMs?: number;
  /** The discovery folder, when it is not the app's default. */
  readonly folder?: string;
  /** Told why a discovered backend was not reused (never with the token). */
  readonly onStale?: (reason: string) => void;
  /** The role the probe sends in hello. Default: none. */
  readonly role?: string;
}

/** Opens a connection to the discovered host, sends `session.hello` with its token and closes it again. */
export async function probeBackend(found: Discovered, helloTimeoutMs = 5_000, role?: string): Promise<HelloResult> {
  const client = new BridgeClient({
    transport: loopbackEndpoint(found.discovery),
    token: found.token,
    client: "electron-main",
    role,
    helloTimeoutMs,
  });
  const hello = await client.connect();
  client.close(1000, "probe");
  return hello;
}

/**
 * PROTOCOL.md 2.2: reuses a live backend when its discovery and token files are current and a hello probe succeeds.
 * Resolves undefined when it is stale (a refused connection, a 4401 close, a hello timeout), so the caller starts one.
 */
export async function findLiveBackend(appName: string, options: ProbeOptions = {}): Promise<LiveBackend | undefined> {
  const result = await readDiscovery(appName, options.folder);
  if (!result.ok) {
    options.onStale?.(result.reason);
    return undefined;
  }
  try {
    const hello = await probeBackend(result, options.helloTimeoutMs, options.role);
    return { discovery: result.discovery, token: result.token, hello };
  } catch (error) {
    options.onStale?.(`hello to port ${String(result.discovery.port)} failed: ${(error as Error).message}`);
    return undefined;
  }
}
