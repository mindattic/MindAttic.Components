import { IpcChannel } from "@mindattic/electron-bridge/main";
import type { MenuCommand, NotificationRequest } from "@mindattic/electron-bridge/preload";
import { ipcMain, Notification, type BrowserWindow } from "electron";
import { senderWindow } from "../windows/windowControls.js";
import { parseDeepLink, type DeepLinkRouter } from "./deepLinks.js";
import { parseNotificationRequest } from "./notificationRequest.js";

export type { NotificationRequest } from "@mindattic/electron-bridge/preload";

export interface NotificationHostOptions {
  /** The renderer's origin: only its main frames may show notifications. */
  readonly origin: string;
  readonly getWindow: () => BrowserWindow | undefined;
  /** The app's deep-link router; without one, a notification may not carry a link. */
  readonly deepLinks: DeepLinkRouter | undefined;
}

/**
 * Shows native notifications for the renderer (`window.mindattic.desktop.notify`) or Main. A click focuses the main
 * window and, when the notification has a link, routes it through the deep-link path (`onDeepLink`); one with a command
 * only sends it to the main window's page (`onMenuCommand`), so a hidden window stays hidden. Create it once.
 */
export class NotificationHost {
  /** Held until clicked or closed, so a notification is not collected before its click arrives. */
  readonly #shown = new Set<Notification>();

  constructor(private readonly options: NotificationHostOptions) {
    ipcMain.handle(IpcChannel.notify, (event, raw: unknown) => {
      senderWindow(event, options.origin);
      return this.notify(parseNotificationRequest(raw));
    });
  }

  /**
   * Shows `request`; answers false where the OS has no notifications. Throws when its link is not a valid link of the
   * app's own protocol, or it has both a link and a command.
   */
  notify(request: NotificationRequest): boolean {
    const { link, command } = request;
    if (link !== undefined && command !== undefined) throw new Error("notify: give a link or a command, not both.");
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
      if (command !== undefined) this.#send({ id: command, source: "notification" });
      else if (link !== undefined && deepLinks) deepLinks.route(link);
      else this.#focus();
    });
    notification.on("close", release);
    notification.on("failed", release);
    this.#shown.add(notification);
    notification.show();
    return true;
  }

  #send(command: MenuCommand): void {
    const window = this.options.getWindow();
    if (window && !window.isDestroyed()) window.webContents.send(IpcChannel.menuCommand, command);
  }

  #focus(): void {
    const window = this.options.getWindow();
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  }
}
