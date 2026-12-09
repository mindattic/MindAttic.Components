import type { MindatticDialogApi, OpenFileOptions } from "@mindattic/electron-bridge";
import type { PickedFile } from "@mindattic/electron-react";
import { invokeKit } from "./invoke.js";

/** ShellApi.dialog: the native open, save and message dialogs of the plugin, modal to the page's window. */
export const dialog: MindatticDialogApi = {
  openFile: (options) => invokeKit<string[]>("dialog_open_file", { options }),
  saveFile: (options) => invokeKit<string | null>("dialog_save_file", { options }),
  message: (options) => invokeKit<number>("dialog_message", { options }),
};

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** ShellApi.pickFiles through the native open dialog: local paths, nothing when cancelled. */
export async function pickFiles(options?: OpenFileOptions): Promise<PickedFile[]> {
  const paths = await dialog.openFile(options);
  return paths.map((path) => ({ name: baseName(path), path }));
}
