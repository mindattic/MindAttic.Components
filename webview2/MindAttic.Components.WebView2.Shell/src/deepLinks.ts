import type { DeepLink, MindatticDesktopApi } from "@mindattic/electron-bridge";
import { onEvent, request } from "./channel.js";

/** The event the host pushes, with a DeepLink, when a later launch hands over a link in the app's scheme. */
export const DEEP_LINK_EVENT = "mindattic:deep-link";

/**
 * ShellApi.deepLinks over the host's deep_link_take and deep-link event, as the Electron kit's preload gives them:
 * takeDeepLink answers the link the app was launched with once, onDeepLink hears each later one.
 */
export const deepLinks: Pick<MindatticDesktopApi, "takeDeepLink" | "onDeepLink"> = {
  takeDeepLink: async () => (await request<DeepLink | null | undefined>("deep_link_take")) ?? null,
  onDeepLink: (listener) => onEvent<DeepLink>(DEEP_LINK_EVENT, listener),
};
