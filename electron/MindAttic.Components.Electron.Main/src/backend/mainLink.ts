import { backoffDelay, BridgeClient, isBridgeError, MAIN_REQUESTS_CAPABILITY } from "@mindattic/electron-bridge";
import { loopbackEndpoint } from "@mindattic/electron-bridge/main";
import type { BrowserWindow } from "electron";
import { withPageAddresses } from "../log/pageAddress.js";
import type { MainRequestRegistry } from "./mainRequests.js";
import type { BackendLog, BackendSupervisor } from "./supervisor.js";

export interface MainLinkOptions {
  /** The backend's name in createApp. */
  readonly backend: string;
  readonly supervisor: BackendSupervisor;
  readonly requests: MainRequestRegistry;
  readonly getWindow: () => BrowserWindow | undefined;
  readonly log: BackendLog;
  /** The hello role, as on Main's other connections. */
  readonly role?: string | undefined;
}

/**
 * Main's own connection to one supervised backend, on which that backend's requests arrive and are answered
 * (PROTOCOL.md section 4.1). It is open while the supervisor says the backend runs and reconnects with backoff. It is
 * not a renderer's relay: no renderer frame ever travels on it.
 */
export function linkMainRequests(options: MainLinkOptions): void {
  const { supervisor } = options;
  let run: AbortController | undefined;
  const follow = (): void => {
    if (supervisor.state === "running") {
      if (run) return;
      run = new AbortController();
      void keepLinked(options, run.signal);
    } else {
      run?.abort();
      run = undefined;
    }
  };
  supervisor.onStateChange(follow);
  follow();
}

async function keepLinked(options: MainLinkOptions, stopped: AbortSignal): Promise<void> {
  const { supervisor, log } = options;
  for (let failures = 0; !stopped.aborted; ) {
    try {
      // Another host may have taken over; when it has, the supervisor's state change ends this run and starts another.
      await supervisor.refresh();
      if (isAborted(stopped)) return;
      if (!(await linkOnce(options, stopped))) return;
      failures = 0;
    } catch (error) {
      if (isAborted(stopped)) return;
      if (failures === 0) log("warn", `Main's request connection failed; retrying: ${(error as Error).message}`);
    }
    failures++;
    await delay(backoffDelay(failures), stopped);
  }
}

/** One connection, from connect to close. Resolves false when this backend can never send requests. */
async function linkOnce(options: MainLinkOptions, stopped: AbortSignal): Promise<boolean> {
  const { backend, supervisor, requests, getWindow, log } = options;
  const client = new BridgeClient({
    transport: loopbackEndpoint(supervisor.target()),
    token: supervisor.token(),
    client: "electron-main",
    role: options.role,
    capabilities: ["cancel", MAIN_REQUESTS_CAPABILITY],
    onRequest: async (method, params, closed) => {
      const signal = AbortSignal.any([closed, stopped]);
      signal.throwIfAborted();
      try {
        return await requests.answer(params, { backend, method, signal, window: getWindow() });
      } catch (error) {
        // A typed error is an answer; anything else is a fault worth a line in the log.
        if (!signal.aborted && !isBridgeError(error)) log("error", `Main's handler for ${method} failed: ${withPageAddresses((error as Error).message)}`);
        throw error;
      }
    },
  });
  const closed = new Promise<void>((resolve) => { client.onClose(() => { resolve(); }); });
  const stop = (): void => { client.close(1000, "backend stopped"); };
  stopped.addEventListener("abort", stop, { once: true });
  try {
    await client.connect();
    if (stopped.aborted) {
      stop();
      return false;
    }
    if (!client.capabilities.has(MAIN_REQUESTS_CAPABILITY)) {
      log("warn", "This backend cannot send requests to Main: it needs MindAttic.Components.Electron.Host 7 or later.");
      stop();
      return false;
    }
    await closed;
    return true;
  } finally {
    stopped.removeEventListener("abort", stop);
  }
}

/** A function, so the compiler does not assume the answer is still the same after an await. */
function isAborted(signal: AbortSignal): boolean {
  return signal.aborted;
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}
