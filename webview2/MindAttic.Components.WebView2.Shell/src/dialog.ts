import type { MindatticDialogApi, OpenFileOptions } from "@mindattic/electron-bridge";
import type { PickedFile } from "@mindattic/electron-react";
import { request } from "./channel.js";

/** ShellApi.dialog: the host's native open, save and message dialogs, modal to its window; `directory` picks folders. */
export const dialog: MindatticDialogApi = {
  openFile: async (options) => (await request<string[] | null>("dialog_open_file", { options: options ?? {} })) ?? [],
  saveFile: (options) => request<string | null>("dialog_save_file", { options: options ?? {} }),
  message: (options) => request<number>("dialog_message", { options }),
};

function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** ShellApi.pickFiles through the native open dialog: local paths, nothing when cancelled. */
export async function pickFiles(options?: OpenFileOptions): Promise<PickedFile[]> {
  const paths = await dialog.openFile(options);
  return paths.map((path) => ({ name: baseName(path), path }));
}
