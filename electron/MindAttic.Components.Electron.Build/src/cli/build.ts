import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import type { BuilderPresetOptions } from "../builder/config.js";
import { mainPreset, type MainPresetOptions } from "../vite/main.js";
import { preloadPreset, type PreloadPresetOptions } from "../vite/preload.js";
import { rendererPreset, type RendererPresetOptions } from "../vite/renderer.js";
import { webPreset, type WebPresetOptions } from "../vite/web.js";
import type { ReleaseOptions } from "./release.js";

/** What an app's optional mindattic-electron.config.js exports as default: options for each preset. */
export interface AppBuildOptions {
  /** `<App>`: the exe is `<App>.Electron.exe` and Main looks for `<App>.UiHost.exe`. Default: package.json productName. */
  appName?: string;
  main?: Omit<MainPresetOptions, "root">;
  preload?: Omit<PreloadPresetOptions, "root">;
  renderer?: Omit<RendererPresetOptions, "root">;
  /** The browser build (`build --web`); its rendererRoot and worker default to the renderer's. */
  web?: Omit<WebPresetOptions, "root">;
  builder?: Omit<BuilderPresetOptions, "root" | "appName">;
  release?: ReleaseOptions;
}

const configFiles = ["mindattic-electron.config.js", "mindattic-electron.config.mjs"];

export async function loadAppOptions(root: string): Promise<AppBuildOptions> {
  for (const name of configFiles) {
    const file = join(root, name);
    if (existsSync(file)) {
      const module = (await import(pathToFileURL(file).href)) as { default?: AppBuildOptions };
      return module.default ?? {};
    }
  }
  return {};
}

/** `mindattic-electron build`: bundles the app's renderer, preload and main into dist/. */
export async function runBuild(root: string): Promise<void> {
  const options = await loadAppOptions(root);
  await build({ ...rendererPreset({ ...options.renderer, root }), configFile: false, mode: "production" });
  await build({ ...preloadPreset({ ...options.preload, root }), configFile: false, mode: "production" });
  await build({ ...mainPreset({ ...options.main, root }), configFile: false, mode: "production" });
}

/** `mindattic-electron build --web`: bundles the renderer for browsers into dist/web, with its headers file. */
export async function runWebBuild(root: string): Promise<void> {
  const options = await loadAppOptions(root);
  const web: WebPresetOptions = {
    rendererRoot: options.renderer?.rendererRoot,
    worker: options.renderer?.worker,
    ...options.web,
    root,
  };
  await build({ ...webPreset(web), configFile: false, mode: "production" });
}
