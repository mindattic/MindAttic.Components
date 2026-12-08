import { IpcChannel } from "@mindattic/electron-bridge/main";
import type { NotificationRequest } from "@mindattic/electron-bridge/preload";
import { ipcMain, Notification, type BrowserWindow } from "electron";
import { senderWindow } from "../windows/windowControls.js";
import { parseDeepLink, type DeepLinkRouter } from "./deepLinks.js";

export type { NotificationRequest } from "@mindattic/electron-bridge/preload";

const MAX_TITLE_LENGTH = 256;
const MAX_BODY_LENGTH = 4096;

export interface NotificationHostOptions {
  /** The renderer's origin: only its main frames may show notifications. */
  readonly origin: string;
  readonly getWindow: () => BrowserWindow | undefined;
  /** The app's deep-link router; without one, a notification may not carry a link. */
  readonly deepLinks: DeepLinkRouter | undefined;
}

/**
 * Shows native notifications for the renderer (`window.mindattic.desktop.notify`) or Main. A click focuses the main
 * window and, when the notification has a link, routes it through the deep-link path (`onDeepLink`). Create it once.
 */
export class NotificationHost {
  /** Held until clicked or closed, so a notification is not collected before its click arrives. */
  readonly #shown = new Set<Notification>();

  constructor(private readonly options: NotificationHostOptions) {
    ipcMain.handle(IpcChannel.notify, (event, raw: unknown) => {
      senderWindow(event, options.origin);
      const request = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
      if (typeof request.title !== "string" || request.title.length === 0) throw new Error("notify: title must be text.");
      if (request.body !== undefined && typeof request.body !== "string") throw new Error("notify: body must be text.");
      if (request.link !== undefined && typeof request.link !== "string") throw new Error("notify: link must be text.");
      return this.notify({
        title: request.title.slice(0, MAX_TITLE_LENGTH),
        body: (request.body ?? "").slice(0, MAX_BODY_LENGTH),
        ...(request.link !== undefined ? { link: request.link } : {}),
      });
    });
  }

  /**
   * Shows `request`; answers false where the OS has no notifications. Throws when its link is not a valid link of the
   * app's own protocol.
   */
  notify(request: NotificationRequest): boolean {
    const { link } = request;
    const deepLinks = this.options.deepLinks;
    if (link !== undefined && (!deepLinks || !parseDeepLink(deepLinks.scheme, link))) {
      throw new Error("notify: link must be a link of the app's own protocol (createApp({ protocol })).");
    }
    if (!Notification.isSupported()) return false;
    const notification = new Notification({ title: request.title, body: request.body });
    const release = (): void => {
      this.#shown.delete(notification);
    };
    notification.on("click", () => {
      release();
      if (link !== undefined && deepLinks) deepLinks.route(link);
      else this.#focus();
    });
    notification.on("close", release);
    notification.on("failed", release);
    this.#shown.add(notification);
    notification.show();
    return true;
  }

  #focus(): void {
    const window = this.options.getWindow();
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
}
