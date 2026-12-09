import { request } from "./channel.js";

/** The host's clipboard as text, which a WebView2 page cannot always reach through navigator.clipboard. */
export const clipboard = {
  readText: async (): Promise<string> => (await request<string | null>("clipboard_read_text")) ?? "",
  writeText: async (text: string): Promise<void> => {
    await request<void>("clipboard_write_text", { text });
  },
};
