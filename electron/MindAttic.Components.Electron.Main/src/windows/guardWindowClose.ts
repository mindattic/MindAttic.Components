import { IpcChannel } from "@mindattic/electron-bridge/main";
import { app, ipcMain, type BrowserWindow } from "electron";
import { CloseGuard, isCloseAnswer } from "./closeGuard.js";
import { senderWindow } from "./windowControls.js";

export interface WindowCloseGuardOptions {
  readonly timeoutMs: number;
  readonly log: (message: string) => void;
}

const guards = new WeakMap<BrowserWindow, CloseGuard>();

/** Serves the preload's `window.onCloseRequest`. Only a window given to `guardWindowClose` can hold its close. Call once. */
export function registerCloseGuard(origin: string): void {
  ipcMain.handle(IpcChannel.windowCloseGuard, (event, active: unknown) => {
    const guard = guards.get(senderWindow(event, origin));
    if (!guard) throw new Error("onCloseRequest: only the main window can hold its close.");
    guard.setActive(active === true);
  });
  ipcMain.handle(IpcChannel.windowCloseAnswer, (event, id: unknown, answer: unknown) => {
    if (isCloseAnswer(answer)) guards.get(senderWindow(event, origin))?.answer(id, answer);
  });
}

/** Lets `window`'s page hold the window's close and the app's quit. The caller cancels a close or quit it holds. */
export function guardWindowClose(window: BrowserWindow, options: WindowCloseGuardOptions): CloseGuard {
  const guard = new CloseGuard({
    timeoutMs: options.timeoutMs,
    ask: (id, reason) => {
      window.webContents.send(IpcChannel.windowCloseRequested, id, reason);
    },
    show: () => {
      if (window.isMinimized()) window.restore();
      window.show();
      window.focus();
    },
    proceed: (reason) => {
      if (reason === "quit") app.quit();
      else if (!window.isDestroyed()) window.close();
    },
    log: options.log,
  });
  guards.set(window, guard);
  window.webContents.on("render-process-gone", () => { guard.pageGone(); });
  window.webContents.on("did-navigate", () => { guard.pageGone(); });
  window.on("query-session-end", () => { guard.sessionEnding(); });
  window.on("session-end", () => { guard.sessionEnded(); });
  window.on("closed", () => { guard.dispose(); });
  return guard;
}
