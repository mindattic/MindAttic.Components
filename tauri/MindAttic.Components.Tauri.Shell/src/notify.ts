import type { ShellNotification } from "@mindattic/electron-react";
import { invokeKit } from "./invoke.js";

/** ShellApi.notify: a system notification through the plugin's notify; a click shows and focuses the window. */
export function notify({ title, body }: ShellNotification): Promise<boolean> {
  return invokeKit<boolean>("notify", { title, body: body ?? "" });
}
