import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { mergeConfig, type UserConfig } from "vite";

export type WorkerOptions = NonNullable<UserConfig["worker"]>;

export interface RendererPresetOptions {
  /** The app folder the other paths resolve against. Default: the current directory. */
  root?: string;
  /** The folder holding index.html. Default: src/renderer. */
  rendererRoot?: string;
  /** Default: dist/renderer. */
  outDir?: string;
  /** Default: chrome130. */
  target?: string;
  /** Dev server port on 127.0.0.1. Default: 5173. */
  port?: number;
  /**
   * Shapes how web workers are bundled. Receives the preset's worker options (ES module format) and returns the
   * ones to use, e.g. to add plugins for an editor's language workers.
   */
  worker?: (defaults: WorkerOptions) => WorkerOptions;
  /** Merged over the preset last. */
  config?: UserConfig;
}

/**
 * Vite config for the React renderer. The build loads from file:// with relative URLs and stays inside a strict CSP:
 * no inline scripts (no module-preload polyfill) and no data: URLs (assets are never inlined).
 */
export function rendererPreset(options: RendererPresetOptions = {}): UserConfig {
  const root = options.root ?? process.cwd();
  const workerDefaults: WorkerOptions = { format: "es" };
  const preset: UserConfig = {
    root: resolve(root, options.rendererRoot ?? "src/renderer"),
    base: "./",
    plugins: [react()],
    server: {
      host: "127.0.0.1",
      port: options.port ?? 5173,
      strictPort: true,
    },
    build: {
      outDir: resolve(root, options.outDir ?? "dist/renderer"),
      emptyOutDir: true,
      target: options.target ?? "chrome130",
      sourcemap: true,
      assetsInlineLimit: 0,
      modulePreload: { polyfill: false },
    },
    worker: options.worker ? options.worker(workerDefaults) : workerDefaults,
  };
  return mergeConfig(preset, options.config ?? {}) as UserConfig;
}
