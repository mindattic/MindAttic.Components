import type { MindatticApi, MindatticDesktopApi } from "@mindattic/electron-bridge";
import type { ShellApi, ShellVersions } from "./ShellApi.js";

const baseName = (path: string): string => path.split(/[\\/]/).pop() ?? path;

/**
 * The desktop ShellApi over the preload's window.mindattic. Each part the preload lacks is off, so a page loaded with
 * a partial preload hides what it cannot reach.
 */
export function electronShell(api: Partial<MindatticApi> & { readonly versions?: ShellVersions }): ShellApi {
  const { window, dialog, desktop, app, browser } = api;
  // An older preload's desktop API lacks the later calls.
  const calls: Partial<MindatticDesktopApi> = desktop ?? {};
  const notify = calls.notify?.bind(calls);
  const openWindow = calls.openWindow?.bind(calls);
  const getZoom = calls.getZoom?.bind(calls);
  const setZoom = calls.setZoom?.bind(calls);
  const pathForFile = calls.pathForFile?.bind(calls);
  return {
    kind: "electron",
    capabilities: {
      windowControls: !!window && !window.nativeFrame,
      nativeFrame: !!window?.nativeFrame,
      nativeMenus: !!desktop,
      fileDialogs: !!dialog,
      deepLinks: !!desktop,
      globalShortcuts: !!desktop,
      notifications: !!notify,
      zoom: !!getZoom && !!setZoom,
      secondaryWindows: !!openWindow,
      droppedFilePaths: !!pathForFile,
      embeddedBrowser: !!browser,
    },
    window,
    dialog,
    menus: desktop,
    deepLinks: desktop,
    shortcuts: desktop,
    ...(getZoom && setZoom
      ? {
          zoom: {
            get: () => getZoom(),
            async set(factor) {
              await setZoom(factor);
            },
          },
        }
      : {}),
    ...(browser ? { browser } : {}),
    versions: api.versions,
    ...(notify ? { notify: ({ title, body }) => notify({ title, body: body ?? "" }) } : {}),
    ...(openWindow
      ? {
          async openWindow(route) {
            await openWindow({ route });
          },
        }
      : {}),
    ...(pathForFile ? { pathForFile: (file) => pathForFile(file) ?? undefined } : {}),
    async pickFiles(options) {
      if (!dialog) return [];
      const paths = await dialog.openFile(options);
      return paths.map((path) => ({ name: baseName(path), path }));
    },
    openExternal(url) {
      globalThis.open(url, "_blank", "noopener,noreferrer");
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
