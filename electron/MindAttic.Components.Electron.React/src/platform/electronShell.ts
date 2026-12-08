import type { MindatticApi } from "@mindattic/electron-bridge";
import type { ShellApi, ShellVersions } from "./ShellApi.js";

const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/**
 * The desktop ShellApi over the preload's window.mindattic. Each part the preload lacks is off, so a page loaded with
 * a partial preload hides what it cannot reach.
 */
export function electronShell(api: Partial<MindatticApi> & { readonly versions?: ShellVersions }): ShellApi {
  const { window, dialog, desktop, app } = api;
  return {
    kind: "electron",
    capabilities: {
      windowControls: !!window,
      nativeMenus: !!desktop,
      fileDialogs: !!dialog,
      deepLinks: !!desktop,
      globalShortcuts: !!desktop,
      notifications: false,
      zoom: false,
      secondaryWindows: false,
      droppedFilePaths: false,
    },
    window,
    dialog,
    menus: desktop,
    deepLinks: desktop,
    shortcuts: desktop,
    versions: api.versions,
    async pickFiles(options) {
      if (!dialog) return [];
      const paths = await dialog.openFile(options);
      return paths.map((path) => ({ name: baseName(path), path }));
    },
    openExternal(url) {
      globalThis.open?.(url, "_blank", "noopener,noreferrer");
    },
    async appInfo() {
      try {
        return await app?.info();
      } catch {
        return undefined;
      }
    },
  };
}
