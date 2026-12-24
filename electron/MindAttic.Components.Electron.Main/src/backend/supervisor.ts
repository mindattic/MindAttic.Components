import type { ChildProcess } from "node:child_process";
import { backoffDelay, BridgeClient, DEFAULT_BACKOFF, type BackoffOptions } from "@mindattic/electron-bridge";
import { loopbackEndpoint, type LoopbackTarget } from "@mindattic/electron-bridge/main";
import { addSecret } from "../log/redact.js";
import { findLiveBackend, probeBackend } from "./connectBackend.js";
import { isProcessAlive, readDiscovery, type Discovered } from "./discovery.js";
import { locateBackendExe, type LocateExeOptions } from "./locateExe.js";
import { spawnBackend, type OutputStream } from "./spawnBackend.js";

export type BackendLogLevel = "debug" | "info" | "warn" | "error";

export interface BackendOptions extends LocateExeOptions {
  readonly args?: readonly string[];
  readonly cwd?: string;
  /** Variables added to the environment a started backend inherits. */
  readonly env?: Readonly<Record<string, string>>;
  readonly port?: number;
  /** The backend keeps running after the UI quits (no host.shutdown on quit). Default false. */
  readonly outlivesUi?: boolean;
  /** Restart delays. Default: the Bridge's reconnect backoff. */
  readonly backoff?: BackoffOptions;
  /** More than `maxRestarts` unexpected exits within `windowMs` is a crash loop: restarts stop. Default 5 in 60 s. */
  readonly crashLoop?: { readonly maxRestarts: number; readonly windowMs: number };
  /** How long quit waits after host.shutdown before killing it. Default 5 s. */
  readonly shutdownGraceMs?: number;
  /** How long a started backend that is alive may take to write its discovery file. Default 3 minutes. */
  readonly discoveryTimeoutMs?: number;
  readonly discoveryFolder?: string;
  /** The role Main's own connections (the reuse probe, host.shutdown) send in hello. Default: none. */
  readonly role?: string;
}

export type BackendState = "idle" | "starting" | "running" | "restarting" | "down" | "stopped";

export type BackendLog = (level: BackendLogLevel, message: string) => void;

const consoleLog: BackendLog = (level, message) => {
  (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(`[backend] ${message}`);
};

/**
 * Finds, starts and supervises an app's backend (ARCHITECTURE section 3): reuses a live one, else starts the exe
 * detached with a fresh token; restarts it with backoff when it dies, stops restarting on a crash loop, and on quit
 * calls host.shutdown and kills it after a grace period unless it outlives the UI.
 */
export class BackendSupervisor {
  readonly #options: BackendOptions;
  readonly #log: BackendLog;
  readonly #listeners = new Set<(state: BackendState) => void>();
  #state: BackendState = "idle";
  #current: Discovered | undefined;
  #child: ChildProcess | undefined;
  #watch: ReturnType<typeof setInterval> | undefined;
  #restartTimer: ReturnType<typeof setTimeout> | undefined;
  #crashes: number[] = [];
  #stopping = false;
  #launching = false;
  /** The launch in progress and how stop() ends it: until it settles, only spawnBackend knows its process. */
  #pending: { readonly done: Promise<void>; readonly abort: AbortController } | undefined;
  #refreshing: Promise<void> | undefined;

  constructor(options: BackendOptions, log: BackendLog = consoleLog) {
    this.#options = options;
    this.#log = log;
  }

  get state(): BackendState {
    return this.#state;
  }

  /** Where the backend listens now; pass this function to `loopbackEndpoint` so a restart's new port is used. */
  readonly target = (): LoopbackTarget => {
    if (!this.#current) throw new Error("The backend is not running.");
    return this.#current.discovery;
  };

  /** The backend's token now, for the socket relay. Never send it to a renderer or a log. */
  readonly token = (): string | undefined => this.#current?.token;

  onStateChange(listener: (state: BackendState) => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Reuses a live backend or starts one. Rejects when this first try fails, but keeps trying with backoff as it does
   * after a later exit (M.COMP-T657): a slow first start after an install is not the end, and only a crash loop puts
   * it down for good.
   */
  async start(): Promise<void> {
    this.#stopping = false;
    this.#setState("starting");
    try {
      await this.#launch();
    } catch (error) {
      this.#log(this.#isStopping() ? "info" : "error", `The backend did not start: ${(error as Error).message}`);
      this.#exited(`start failed: ${(error as Error).message}`);
      throw error;
    }
  }

  /**
   * Re-reads the discovery and token files and, when they name a live host other than the one held (another took
   * over, or none is held), switches to it once its hello answers. The relay calls it before each connect, so a
   * reconnect reaches the live host's port with its token.
   */
  refresh(): Promise<void> {
    this.#refreshing ??= this.#refresh().finally(() => (this.#refreshing = undefined));
    return this.#refreshing;
  }

  async #refresh(): Promise<void> {
    if (this.#stopping || this.#launching) return;
    const found = await readDiscovery(this.#options.appName, this.#options.discoveryFolder);
    if (!found.ok || this.#holds(found)) return;
    let hello;
    try {
      hello = await probeBackend(found, undefined, this.#options.role);
    } catch (error) {
      this.#log("info", `Not switching to pid ${String(found.discovery.pid)}: hello failed: ${(error as Error).message}.`);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- stop() or a launch can start while the hello above is awaited.
    if (this.#stopping || this.#launching || this.#holds(found)) return;
    this.#log(
      "info",
      `Switching to ${hello.host} ${hello.hostVersion} (pid ${String(found.discovery.pid)}), which the discovery file names.`,
    );
    clearTimeout(this.#restartTimer);
    // Listeners must let go of the host this leaves (Main's request connection answers only the current one).
    if (this.#state === "running") this.#setState("restarting");
    this.#adopt(found);
    this.#setState("running");
  }

  #holds(found: Discovered): boolean {
    const current = this.#current;
    return (
      current?.discovery.pid === found.discovery.pid &&
      current.discovery.epoch === found.discovery.epoch &&
      current.token === found.token
    );
  }

  #adopt(found: Discovered): void {
    addSecret(found.token);
    this.#current = { discovery: found.discovery, token: found.token };
    this.#child = undefined;
    this.#watchPid(found.discovery.pid);
  }

  /**
   * On quit: host.shutdown, then kill after the grace period; one still starting is killed at once (M.COMP-T742). With
   * outlivesUi, only lets go of it.
   */
  async stop(): Promise<void> {
    this.#stopping = true;
    clearTimeout(this.#restartTimer);
    if (!this.#options.outlivesUi && this.#pending) {
      // Quit during startup: end the process that has no discovery file yet, or let a finished find be shut down below.
      this.#pending.abort.abort(new Error("The app quit while the backend was starting."));
      await this.#pending.done;
    }
    clearInterval(this.#watch);
    const current = this.#current;
    const child = this.#child;
    if (this.#options.outlivesUi || !current) {
      child?.unref();
      this.#setState("stopped");
      return;
    }
    const pid = current.discovery.pid;
    const grace = this.#options.shutdownGraceMs ?? 5_000;
    try {
      const client = new BridgeClient({
        transport: loopbackEndpoint(current.discovery),
        token: current.token,
        client: "electron-main",
        role: this.#options.role,
      });
      await client.connect();
      await client.call("host.shutdown", { reason: "app quit" }, { timeoutMs: grace });
      client.close(1000, "app quit");
    } catch (error) {
      this.#log("warn", `host.shutdown failed: ${(error as Error).message}`);
    }
    const deadline = Date.now() + grace;
    while (isProcessAlive(pid) && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 100));
    if (isProcessAlive(pid)) {
      this.#log("warn", `The backend (pid ${String(pid)}) did not exit within ${String(grace)} ms; killing it.`);
      try {
        if (child?.pid === pid) child.kill();
        else process.kill(pid);
      } catch {
        // It exited between the check and the kill.
      }
    }
    this.#current = undefined;
    this.#setState("stopped");
  }

  async #launch(): Promise<void> {
    this.#launching = true;
    const abort = new AbortController();
    const finding = this.#find(abort.signal);
    this.#pending = { done: finding.catch(() => undefined), abort };
    try {
      await finding;
    } finally {
      this.#launching = false;
      this.#pending = undefined;
    }
    this.#setState("running");
  }

  /** stop() can run during any await, which the compiler does not see when it narrows #stopping. */
  #isStopping(): boolean {
    return this.#stopping;
  }

  async #find(signal: AbortSignal): Promise<void> {
    const live = await findLiveBackend(this.#options.appName, {
      folder: this.#options.discoveryFolder,
      role: this.#options.role,
      onStale: (reason) => { this.#log("info", `Not reusing a backend: ${reason}.`); },
    });
    if (live) {
      this.#log("info", `Reusing ${live.hello.host} ${live.hello.hostVersion} (pid ${String(live.discovery.pid)}).`);
      this.#adopt(live);
    } else {
      signal.throwIfAborted();
      const exe = locateBackendExe(this.#options);
      this.#log("info", `Starting ${exe}.`);
      const spawned = await spawnBackend({
        appName: this.#options.appName,
        exe,
        args: this.#options.args,
        cwd: this.#options.cwd,
        env: this.#options.env,
        port: this.#options.port,
        outlivesUi: this.#options.outlivesUi,
        discoveryTimeoutMs: this.#options.discoveryTimeoutMs,
        folder: this.#options.discoveryFolder,
        signal,
        onOutput: (stream: OutputStream, line: string) => { this.#log(stream === "stderr" ? "warn" : "info", line); },
      });
      addSecret(spawned.token);
      this.#current = { discovery: spawned.discovery, token: spawned.token };
      this.#child = spawned.child;
      this.#log(
        "info",
        `${spawned.discovery.host} is listening on 127.0.0.1:${String(spawned.discovery.port)} (pid ${String(spawned.discovery.pid)}).`,
      );
      const pid = spawned.discovery.pid;
      if (this.#options.outlivesUi) this.#watchPid(pid);
      else
        spawned.child.once("exit", (code, signal) => {
          if (this.#current?.discovery.pid === pid) this.#exited(signal ?? `code ${String(code ?? "?")}`);
        });
    }
  }

  /** A backend that is not this process's child (reused, or detached to outlive the UI) is watched by pid. */
  #watchPid(pid: number): void {
    clearInterval(this.#watch);
    this.#watch = setInterval(() => {
      if (!isProcessAlive(pid)) {
        clearInterval(this.#watch);
        this.#exited("its process is gone");
      }
    }, 2_000);
    this.#watch.unref();
  }

  #exited(how: string): void {
    if (this.#stopping) return;
    this.#current = undefined;
    this.#child = undefined;
    const now = Date.now();
    const loop = this.#options.crashLoop ?? { maxRestarts: 5, windowMs: 60_000 };
    this.#crashes = [...this.#crashes.filter((at) => now - at < loop.windowMs), now];
    if (this.#crashes.length > loop.maxRestarts) {
      this.#log(
        "error",
        `The backend exited (${how}) ${String(this.#crashes.length)} times in ${String(loop.windowMs / 1000)} s; not restarting it.`,
      );
      this.#setState("down");
      return;
    }
    const delay = backoffDelay(this.#crashes.length, this.#options.backoff ?? DEFAULT_BACKOFF);
    this.#log("warn", `The backend exited (${how}); restarting in ${String(delay)} ms.`);
    this.#setState("restarting");
    this.#restartTimer = setTimeout(() => {
      this.#launch().catch((error: unknown) => { this.#exited(`restart failed: ${(error as Error).message}`); });
    }, delay);
  }

  #setState(state: BackendState): void {
    if (state === this.#state) return;
    this.#state = state;
    for (const listener of this.#listeners) listener(state);
  }
}
