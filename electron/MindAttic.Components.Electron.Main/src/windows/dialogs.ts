import { IpcChannel } from "@mindattic/electron-bridge/main";
import type {
  FileFilter,
  MessageBoxOptions,
  OpenFileOptions,
  SaveFileOptions,
} from "@mindattic/electron-bridge/preload";
import { dialog, ipcMain, type FileFilter as ElectronFileFilter, type OpenDialogOptions } from "electron";
import { senderWindow } from "./windowControls.js";

function text(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function filters(value: unknown): ElectronFileFilter[] | undefined {
  if (!Array.isArray(value)) return undefined;
  return value
    .filter(
      (entry: unknown): entry is FileFilter =>
        !!entry &&
        typeof entry === "object" &&
        typeof (entry as Record<string, unknown>).name === "string" &&
        Array.isArray((entry as Record<string, unknown>).extensions),
    )
    .map((entry) => ({ name: entry.name, extensions: entry.extensions.filter((ext) => typeof ext === "string") }));
}

function options<T>(value: unknown): Partial<T> {
  return value && typeof value === "object" ? value : {};
}

/** Serves the preload's dialog channels (openFile, saveFile, message) as dialogs modal to the calling window. Call once. */
export function registerDialogs(origin: string): void {
  ipcMain.handle(IpcChannel.dialogOpenFile, async (event, raw: unknown): Promise<string[]> => {
    const window = senderWindow(event, origin);
    const request = options<OpenFileOptions>(raw);
    const properties: OpenDialogOptions["properties"] = [request.directory ? "openDirectory" : "openFile"];
    if (request.multiple) properties.push("multiSelections");
    const result = await dialog.showOpenDialog(window, {
      title: text(request.title),
      defaultPath: text(request.defaultPath),
      filters: filters(request.filters),
      properties,
    });
    return result.canceled ? [] : result.filePaths;
  });
  ipcMain.handle(IpcChannel.dialogSaveFile, async (event, raw: unknown): Promise<string | null> => {
    const window = senderWindow(event, origin);
    const request = options<SaveFileOptions>(raw);
    const result = await dialog.showSaveDialog(window, {
      title: text(request.title),
      defaultPath: text(request.defaultPath),
      filters: filters(request.filters),
    });
    return result.canceled || !result.filePath ? null : result.filePath;
  });
  ipcMain.handle(IpcChannel.dialogMessage, async (event, raw: unknown): Promise<number> => {
    const window = senderWindow(event, origin);
    const request = options<MessageBoxOptions>(raw);
    const types = ["none", "info", "error", "question", "warning"] as const;
    const buttons = Array.isArray(request.buttons) ? request.buttons.filter((b) => typeof b === "string") : undefined;
    const result = await dialog.showMessageBox(window, {
      message: text(request.message) ?? "",
      type: types.find((t) => t === request.type) ?? "none",
      title: text(request.title),
      detail: text(request.detail),
      buttons,
      defaultId: typeof request.defaultId === "number" ? request.defaultId : undefined,
      cancelId: typeof request.cancelId === "number" ? request.cancelId : undefined,
    });
    return result.response;
  });
}
