import { spawn, type ChildProcess } from "node:child_process";
import { createRequire } from "node:module";
import { join } from "node:path";
import { build, createServer, type InlineConfig } from "vite";
import { mainPreset } from "../vite/main.js";
import { preloadPreset } from "../vite/preload.js";
import { rendererPreset } from "../vite/renderer.js";
import { loadAppOptions } from "./build.js";

/** The environment variable that carries the renderer dev server URL to createApp in the main process. */
export const DEV_SERVER_URL_ENV = "MINDATTIC_DEV_SERVER_URL";

function log(message: string): void {
  console.log(`[mindattic-electron] ${message}`);
}

function resolveElectron(root: string): string {
  try {
    return createRequire(join(root, "package.json"))("electron") as string;
  } catch {
    throw new Error(`Electron was not found from ${root}; add electron to the app's devDependencies.`);
  }
}

/** Starts a watch build and calls onBuilt after every successful rebuild. */
async function watch(config: InlineConfig, name: string, onBuilt: () => void): Promise<() => Promise<void>> {
  const result = await build({ ...config, configFile: false, mode: "development", build: { ...config.build, watch: {} } });
  if (!("on" in result)) {
    throw new Error(`The ${name} build did not start in watch mode.`);
  }
  let failed = false;
  result.on("event", (event) => {
    if (event.code === "BUNDLE_END") {
      void event.result.close();
    } else if (event.code === "ERROR") {
      failed = true;
      log(`${name} build failed: ${event.error.message}`);
      void event.result.close();
    } else if (event.code === "START") {
      failed = false;
    } else if (event.code === "END" && !failed) {
      onBuilt();
    }
  });
  return () => result.close();
}

/**
 * `mindattic-electron dev`: serves the renderer with hot reload, rebuilds preload and main on change, and runs
 * Electron with the dev server URL in MINDATTIC_DEV_SERVER_URL. A main rebuild restarts Electron, a preload rebuild
 * reloads the window, closing Electron ends the session, and ending the session kills Electron. appArgs are the app's
 * own arguments, given to every Electron it starts.
 */
export async function runDev(root: string, appArgs: readonly string[] = []): Promise<void> {
  const options = await loadAppOptions(root);
  const electronPath = resolveElectron(root);

  const server = await createServer({ ...rendererPreset({ ...options.renderer, root }), configFile: false });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (url === undefined) {
    await server.close();
    throw new Error("The renderer dev server did not report a URL.");
  }
  log(`renderer at ${url}`);

  let electron: ChildProcess | undefined;
  let restarting = false;
  let stopping = false;
  const closers: (() => Promise<void>)[] = [() => server.close()];

  const stop = async (code: number): Promise<void> => {
    if (stopping) return;
    stopping = true;
    electron?.kill();
    await Promise.allSettled(closers.map((close) => close()));
    process.exit(code);
  };

  const startElectron = (): void => {
    const child = spawn(electronPath, [".", ...appArgs], {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, [DEV_SERVER_URL_ENV]: url, NODE_ENV: "development" },
    });
    electron = child;
    child.on("exit", (code) => {
      if (electron !== child) return;
      electron = undefined;
      if (restarting) {
        restarting = false;
        startElectron();
      } else {
        log(`Electron exited (${String(code)})`);
        void stop(0);
      }
    });
  };

  const restartElectron = (): void => {
    if (stopping) return;
    if (electron === undefined) {
      startElectron();
      return;
    }
    log("main changed, restarting Electron");
    restarting = true;
    electron.kill();
  };

  let preloadReady = false;
  let mainReady = false;
  closers.push(
    await watch(preloadPreset({ ...options.preload, root }), "preload", () => {
      if (preloadReady) {
        log("preload changed, reloading the window");
        server.ws.send({ type: "full-reload" });
        return;
      }
      preloadReady = true;
      if (mainReady) restartElectron();
    }),
  );
  closers.push(
    await watch(mainPreset({ ...options.main, root }), "main", () => {
      mainReady = true;
      if (preloadReady) restartElectron();
    }),
  );

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => void stop(0));
  }
  process.on("exit", () => electron?.kill());
}
