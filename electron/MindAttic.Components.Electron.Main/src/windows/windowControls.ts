import { IpcChannel } from "@mindattic/electron-bridge/main";
import type { AppInfo } from "@mindattic/electron-bridge/preload";
import { app, BrowserWindow, ipcMain, type IpcMainInvokeEvent } from "electron";
import { urlOrigin } from "../appProtocol.js";

/** True when an IPC call comes from a window's main frame showing the app's own origin. */
export function isTrustedSender(event: IpcMainInvokeEvent, origin: string): boolean {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) return false;
  return urlOrigin(frame.url) === origin;
}

/** The window behind a trusted IPC call; throws for any other sender. */
export function senderWindow(event: IpcMainInvokeEvent, origin: string): BrowserWindow {
  const window = isTrustedSender(event, origin) ? BrowserWindow.fromWebContents(event.sender) : null;
  if (!window) throw new Error("This IPC call is not allowed from this frame.");
  // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Electron returns the native BrowserWindow behind the sender.
  return window;
}

/**
 * Serves the preload's window channels (minimize, maximize or restore, close, show, hide, isMaximized) and app channels (info,
 * quit) for every window of the app. Call once.
 */
export function registerWindowControls(origin: string): void {
  ipcMain.handle(IpcChannel.windowMinimize, (event) => {
    senderWindow(event, origin).minimize();
  });
  ipcMain.handle(IpcChannel.windowToggleMaximize, (event) => {
    const window = senderWindow(event, origin);
    if (window.isMaximized()) window.unmaximize();
    else window.maximize();
    return window.isMaximized();
  });
  ipcMain.handle(IpcChannel.windowClose, (event) => {
    senderWindow(event, origin).close();
  });
  ipcMain.handle(IpcChannel.windowShow, (event, raw: unknown) => {
    const window = senderWindow(event, origin);
    if (raw && typeof raw === "object" && (raw as Record<string, unknown>).center === true) window.center();
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  });
  ipcMain.handle(IpcChannel.windowHide, (event) => {
    senderWindow(event, origin).hide();
  });
  ipcMain.handle(IpcChannel.windowIsMaximized, (event) => senderWindow(event, origin).isMaximized());
  ipcMain.handle(IpcChannel.appInfo, (event): AppInfo => {
    senderWindow(event, origin);
    return { name: app.getName(), version: app.getVersion(), platform: process.platform };
  });
  ipcMain.handle(IpcChannel.appQuit, (event) => {
    senderWindow(event, origin);
    app.quit();
  });
}

/** Sends the window's maximized state to its renderer whenever it changes (the TitleBar's maximize button). */
export function forwardMaximizedChanges(window: BrowserWindow): void {
  const send = (): void => {
    if (!window.isDestroyed()) window.webContents.send(IpcChannel.windowMaximizedChanged, window.isMaximized());
  };
  window.on("maximize", send);
  window.on("unmaximize", send);
}
