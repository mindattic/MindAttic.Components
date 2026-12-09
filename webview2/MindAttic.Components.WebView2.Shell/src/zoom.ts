import type { ShellZoomApi } from "@mindattic/electron-react";
import { request } from "./channel.js";

/** ShellApi.zoom: the host's zoom factor for the page (1 is 100%), clamped to 0.25-5. */
export const zoom: ShellZoomApi = {
  get: () => request<number>("zoom_get"),
  set: async (factor) => {
    await request<number>("zoom_set", { factor });
  },
};
