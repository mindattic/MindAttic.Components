import { resolve } from "node:path";
import { mergeConfig, type UserConfig } from "vite";

export interface PreloadPresetOptions {
  /** The app folder the other paths resolve against. Default: the current directory. */
  root?: string;
  /** Default: src/preload/index.ts. */
  entry?: string;
  /** Default: dist/preload. The bundle is written as index.cjs. */
  outDir?: string;
  /** Default: node22. */
  target?: string;
  /** Merged over the preset last. */
  config?: UserConfig;
}

/**
 * Vite config that bundles the preload script into one CommonJS file a sandboxed renderer can load: every dependency
 * is inlined, dynamic imports included, and only `electron` stays a require.
 */
export function preloadPreset(options: PreloadPresetOptions = {}): UserConfig {
  const root = options.root ?? process.cwd();
  const preset: UserConfig = {
    root,
    publicDir: false,
    build: {
      ssr: resolve(root, options.entry ?? "src/preload/index.ts"),
      outDir: resolve(root, options.outDir ?? "dist/preload"),
      emptyOutDir: true,
      target: options.target ?? "node22",
      sourcemap: "inline",
      minify: false,
      rolldownOptions: {
        external: ["electron"],
        output: { format: "cjs", entryFileNames: "index.cjs", codeSplitting: false },
      },
    },
    ssr: {
      target: "node",
      noExternal: true,
    },
  };
  return mergeConfig(preset, options.config ?? {}) as UserConfig;
}
