import type { MindatticApi, MindatticStream } from "@mindattic/electron-bridge";
import { Channel } from "@tauri-apps/api/core";
import { invokeKit } from "./invoke.js";
import { tauriBridgeFor } from "./tauriTransport.js";

type StreamEvent = ArrayBuffer | { readonly text: string } | { readonly closed: readonly [number, string] };

/** The page tells the shell how far it has read after this many bytes (the crate's streams stop reading the host past their limit). */
const ACK_BYTES = 256 * 1024;

/**
 * Opens the stream the app names `name` (its crate's `Options::streams`) through the plugin's stream_* commands, as
 * Electron's `window.mindattic.openStream` does: the crate opens the host's socket and sends the first frame with the
 * token, output arrives as raw bytes on a channel and input leaves as a raw request body. Rejects for a name the app
 * does not have, or params its first frame refuses.
 */
export async function tauriOpenStream(name: string, params?: unknown): Promise<MindatticStream> {
  const messageListeners = new Set<(data: string | Uint8Array) => void>();
  const closeListeners = new Set<(code: number, reason: string) => void>();
  const early: StreamEvent[] = [];
  let ended: readonly [number, string] | undefined;
  let received = 0;
  let acked = 0;
  let ready = false;
  let id = 0;

  function handle(event: StreamEvent): void {
    if (ended) return;
    if ("closed" in event) {
      ended = event.closed;
      for (const listener of [...closeListeners]) listener(ended[0], ended[1]);
      closeListeners.clear();
      messageListeners.clear();
      return;
    }
    const data = event instanceof ArrayBuffer ? new Uint8Array(event) : event.text;
    received += data.length;
    if (received - acked >= ACK_BYTES) {
      acked = received;
      void invokeKit("stream_ack", { id, count: received }).catch(() => undefined);
    }
    for (const listener of [...messageListeners]) listener(data);
  }

  const channel = new Channel<StreamEvent>();
  channel.onmessage = (event) => {
    if (ready) handle(event);
    else early.push(event);
  };
  id = await invokeKit<number>("stream_open", { name, params: params ?? null, onEvent: channel });
  // The caller adds its listeners once this resolves; what arrived before then follows them.
  setTimeout(() => {
    ready = true;
    for (const event of early.splice(0)) handle(event);
  }, 0);
  return {
    name,
    send: (data) => {
      if (ended) return;
      if (typeof data === "string") void invokeKit("stream_send", { id, text: data }).catch(() => undefined);
      else void invokeKit("stream_input", data, { headers: { "stream-id": String(id) } }).catch(() => undefined);
    },
    close: () => {
      if (!ended) void invokeKit("stream_close", { id }).catch(() => undefined);
    },
    onMessage: (listener) => {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onClose: (listener) => {
      if (ended) {
        listener(ended[0], ended[1]);
        return () => false;
      }
      closeListeners.add(listener);
      return () => closeListeners.delete(listener);
    },
  };
}

/**
 * Sets `window.mindattic.openStream` to tauriOpenStream and `bridgeFor` to tauriBridgeFor, keeping any other member
 * already there, so a page written for Electron's preload opens its streams and backends through the Tauri shell.
 */
export function installMindattic(): void {
  const target = globalThis as { mindattic?: Partial<MindatticApi> };
  target.mindattic = { ...target.mindattic, openStream: tauriOpenStream, bridgeFor: tauriBridgeFor };
}
