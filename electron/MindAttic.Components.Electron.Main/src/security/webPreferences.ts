import type { WebPreferences } from "electron";

/**
 * The kit's webPreferences for every window: context isolation and the sandbox on, no Node in the renderer, its
 * workers or subframes, no webview tag, web security on. `preload` is the only thing the renderer gets.
 */
export function secureWebPreferences(preload: string): WebPreferences {
  return {
    preload,
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    webSecurity: true,
    allowRunningInsecureContent: false,
    experimentalFeatures: false,
    webviewTag: false,
    navigateOnDragDrop: false,
    safeDialogs: true,
  };
}
