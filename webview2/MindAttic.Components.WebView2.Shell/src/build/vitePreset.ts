import { rendererPreset, type RendererPresetOptions } from "@mindattic/electron-build/vite";
import { cspMetaTag, webview2Csp, type WebView2CspAdditions } from "./csp.js";

export type WebView2RendererPresetOptions = Omit<RendererPresetOptions, "target"> & {
  /** Default: chrome130, the Electron kit's target; WebView2 is the evergreen Chromium of Edge. */
  target?: string;
  /** Sources added to the kit's CSP, as webview2Csp takes them. */
  csp?: WebView2CspAdditions;
};

type PluginOption = NonNullable<NonNullable<RendererPresetOptions["config"]>["plugins"]>[number];

/** The kit's packages, deduped so a page whose kit comes from a folder still runs one copy of each. */
export const WEBVIEW2_KIT_DEDUPE: readonly string[] = [
  "react",
  "react-dom",
  "@mindattic/electron-bridge",
  "@mindattic/electron-react",
  "@mindattic/electron-shell",
  "@mindattic/electron-tokens",
  "@mindattic/webview2-shell",
];

/** Writes the kit's CSP as the first tag of the built page's head; the dev server's page goes without, as in Electron. */
function cspMetaPlugin(policy: string): PluginOption {
  return {
    name: "mindattic-webview2-csp",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler: (html: string) =>
        html.includes('http-equiv="Content-Security-Policy"')
          ? html
          : html.replace(/<head[^>]*>/i, (head: string) => `${head}\n    ${cspMetaTag(policy)}`),
    },
  };
}

/**
 * Vite config for a page a .NET host serves from a WebView2 virtual host (https://app.mindattic.example/ by default):
 * the Electron kit's renderer preset (relative URLs, no inline script, no data: URLs) built for Chromium, with the
 * kit's packages deduped and the kit's CSP written into the built index.html, since a mapped folder sends no headers.
 */
export function webview2RendererPreset(options: WebView2RendererPresetOptions = {}): ReturnType<typeof rendererPreset> {
  const { config, csp, ...rest } = options;
  return rendererPreset({
    ...rest,
    target: options.target ?? "chrome130",
    config: {
      ...config,
      plugins: [cspMetaPlugin(webview2Csp(csp)), ...(config?.plugins ?? [])],
      resolve: { ...config?.resolve, dedupe: [...WEBVIEW2_KIT_DEDUPE, ...(config?.resolve?.dedupe ?? [])] },
    },
  });
}
