import type { ShellZoomApi } from "@mindattic/electron-react";
import { invokeKit } from "./invoke.js";

/** ShellApi.zoom: the page's window's zoom factor (1 is 100%), clamped to 0.25-5 and kept with its window state. */
export const zoom: ShellZoomApi = {
  get: () => invokeKit<number>("zoom_get"),
  set: async (factor) => {
    await invokeKit<number>("zoom_set", { factor });
  },
};
