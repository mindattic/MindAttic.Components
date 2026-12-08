import { builtinModules } from "node:module";
import { resolve } from "node:path";
import { mergeConfig, type UserConfig } from "vite";

export interface MainPresetOptions {
  /** The app folder the other paths resolve against. Default: the current directory. */
  root?: string;
  /** Default: src/main/index.ts. */
  entry?: string;
  /** Default: dist/main. The bundle is written as index.js (ES module). */
  outDir?: string;
  /** Default: node22. */
  target?: string;
  /** Dependencies to bundle into main instead of loading them from node_modules at run time. */
  bundle?: (string | RegExp)[];
  /** Merged over the preset last. */
  config?: UserConfig;
}

/** What the main process loads at run time instead of bundling: Electron and Node's built-in modules. */
export const mainExternals: (string | RegExp)[] = [
  "electron",
  /^electron\/.+/,
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
];

/** Vite config that bundles the Electron main process for Node. */
export function mainPreset(options: MainPresetOptions = {}): UserConfig {
  const root = options.root ?? process.cwd();
  const preset: UserConfig = {
    root,
    publicDir: false,
    build: {
      ssr: resolve(root, options.entry ?? "src/main/index.ts"),
      outDir: resolve(root, options.outDir ?? "dist/main"),
      emptyOutDir: true,
      target: options.target ?? "node22",
      sourcemap: true,
      minify: false,
      rolldownOptions: {
        external: mainExternals,
        output: { format: "es", entryFileNames: "index.js" },
      },
    },
    ssr: {
      target: "node",
      noExternal: options.bundle ?? [],
    },
  };
  return mergeConfig(preset, options.config ?? {}) as UserConfig;
}
