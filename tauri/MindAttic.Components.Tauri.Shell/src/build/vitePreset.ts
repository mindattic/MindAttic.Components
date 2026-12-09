import { rendererPreset, type RendererPresetOptions } from "@mindattic/electron-build/vite";

export type TauriRendererPresetOptions = Omit<RendererPresetOptions, "target"> & {
  /** Default: the webview Tauri 2 runs in, chrome105 for WebView2 on Windows and safari15 for WKWebView elsewhere. */
  target?: string;
};

/** The kit's packages, deduped so a page whose kit comes from a folder still runs one copy of each. */
export const TAURI_KIT_DEDUPE: readonly string[] = [
  "react",
  "react-dom",
  "@mindattic/electron-bridge",
  "@mindattic/electron-react",
  "@mindattic/electron-shell",
  "@mindattic/electron-tokens",
  "@mindattic/tauri-shell",
];

/**
 * Vite config for a Tauri page: the Electron kit's renderer preset (relative URLs, no inline script, no data: URLs)
 * built for the webview, with the kit's packages deduped and src-tauri left out of the dev server's watch.
 */
export function tauriRendererPreset(options: TauriRendererPresetOptions = {}): ReturnType<typeof rendererPreset> {
  const { config, ...rest } = options;
  const windows = process.env["TAURI_ENV_PLATFORM"] === "windows" || process.platform === "win32";
  return rendererPreset({
    ...rest,
    target: options.target ?? (windows ? "chrome105" : "safari15"),
    config: {
      ...config,
      resolve: { ...config?.resolve, dedupe: [...TAURI_KIT_DEDUPE, ...(config?.resolve?.dedupe ?? [])] },
      server: {
        ...config?.server,
        watch: {
          ...config?.server?.watch,
          ignored: ["**/src-tauri/**", ...toArray(config?.server?.watch?.ignored)],
        },
      },
    },
  });
}

function toArray<T>(value: T | readonly T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? [...(value as readonly T[])] : [value as T];
}
