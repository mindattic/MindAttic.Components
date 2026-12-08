import type { OpenFileOptions } from "@mindattic/electron-bridge";
import type { PickedFile, ShellApi, ShellNotification } from "./ShellApi.js";

const hasNotifications = (): boolean => typeof Notification !== "undefined" && Notification.permission !== "denied";

/** The `accept` attribute for the dialog filters: ".md,.txt", or empty when a filter allows everything. */
function acceptFor(options: OpenFileOptions): string {
  const extensions = (options.filters ?? []).flatMap((filter) => filter.extensions);
  if (!extensions.length || extensions.includes("*")) return "";
  return extensions.map((extension) => `.${extension.replace(/^\./, "")}`).join(",");
}

/** An `<input type="file">` the person chooses through; resolves the files' contents, empty when cancelled. */
function pickWithInput(options: OpenFileOptions = {}): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = options.multiple ?? false;
    const accept = acceptFor(options);
    if (accept) input.accept = accept;
    if (options.directory) input.setAttribute("webkitdirectory", "");
    input.style.display = "none";
    const finish = (files: PickedFile[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener("change", () => finish(Array.from(input.files ?? [], (file) => ({ name: file.name, file }))), { once: true });
    input.addEventListener("cancel", () => finish([]), { once: true });
    document.body.append(input);
    input.click();
  });
}

async function notify({ title, body, onClick }: ShellNotification): Promise<boolean> {
  if (!hasNotifications()) return false;
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") return false;
  const shown = new Notification(title, body === undefined ? undefined : { body });
  shown.onclick = () => {
    globalThis.focus?.();
    onClick?.();
  };
  return true;
}

/**
 * The ShellApi of a browser tab, over web APIs: no window controls, native menus, deep links or global shortcuts;
 * files through `<input type="file">` (contents, no path); notifications through the Notification API once the
 * person allows them; another window through `window.open` of a route.
 */
export function browserShell(): ShellApi {
  return {
    kind: "browser",
    capabilities: {
      windowControls: false,
      nativeMenus: false,
      fileDialogs: false,
      deepLinks: false,
      globalShortcuts: false,
      notifications: hasNotifications(),
      zoom: false,
      secondaryWindows: true,
      droppedFilePaths: false,
    },
    pickFiles: pickWithInput,
    openExternal(url) {
      globalThis.open?.(url, "_blank", "noopener,noreferrer");
    },
    appInfo: () => Promise.resolve(undefined),
    ...(hasNotifications() ? { notify } : {}),
    async openWindow(route) {
      const { origin, pathname, search } = globalThis.location;
      globalThis.open?.(`${origin}${pathname}${search}#${route}`, "_blank");
    },
  };
}
