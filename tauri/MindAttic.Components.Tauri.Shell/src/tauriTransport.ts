import { BridgeError, type MindatticBridgeApi, type Transport, type TransportFactory } from "@mindattic/electron-bridge";
import { Channel } from "@tauri-apps/api/core";
import { invokeKit } from "./invoke.js";

type RelayEvent = { readonly text: string } | { readonly closed: readonly [number, string] };

/** The page tells the shell how far it has read after this many frames (the crate's relay stops reading the host past its limit). */
const ACK_EVERY = 64;

/**
 * Opens a relay to `backend` (the app's first backend when undefined) through the plugin's bridge_open; `deliver`
 * gets its events once the returned id is known, in order.
 */
async function openRelay(backend: string | undefined, deliver: (id: number, event: RelayEvent) => void): Promise<number> {
  const early: RelayEvent[] = [];
  let id: number | undefined;
  const channel = new Channel<RelayEvent>();
  channel.onmessage = (event) => {
    if (id === undefined) early.push(event);
    else deliver(id, event);
  };
  const opened = await invokeKit<number>("bridge_open", { backend, onEvent: channel });
  // The caller adds its listeners once this resolves; what arrived before then follows them.
  setTimeout(() => {
    id = opened;
    for (const event of early.splice(0)) deliver(opened, event);
  }, 0);
  return opened;
}

/** Reads one relay's events: its frames, acknowledged every ACK_EVERY, then its close, after which nothing. */
function relayReader(onText: (id: number, text: string) => void, onClosed: (id: number, code: number, reason: string) => void) {
  let closed = false;
  let received = 0;
  return (id: number, event: RelayEvent): void => {
    if (closed) return;
    if ("text" in event) {
      received++;
      if (received % ACK_EVERY === 0) void invokeKit("bridge_ack", { id, count: received }).catch(() => undefined);
      onText(id, event.text);
      return;
    }
    closed = true;
    onClosed(id, event.closed[0], event.closed[1]);
  };
}

/**
 * The transport of a page in a Tauri window: frames go through the plugin's bridge_* commands to the crate's relay,
 * which holds the socket of `backend` (a backend or endpoint the app names; its first backend when undefined) and puts
 * the token on session.hello. Pass it to createBridge with no token.
 */
export function tauriTransport(backend?: string): TransportFactory {
  return async () => {
    const messageListeners = new Set<(text: string) => void>();
    const closeListeners = new Set<(code: number, reason: string) => void>();
    let closed = false;
    const read = relayReader(
      (_id, text) => {
        for (const listener of [...messageListeners]) listener(text);
      },
      (_id, code, reason) => {
        closed = true;
        for (const listener of [...closeListeners]) listener(code, reason);
        closeListeners.clear();
        messageListeners.clear();
      },
    );
    let id: number;
    try {
      id = await openRelay(backend, read);
    } catch (error) {
      throw new BridgeError("connectionClosed", "The connection could not be opened.", { cause: error });
    }
    const transport: Transport = {
      send: (text) => {
        if (!closed) void invokeKit("bridge_send", { id, text }).catch(() => undefined);
      },
      onMessage: (listener) => {
        messageListeners.add(listener);
        return () => messageListeners.delete(listener);
      },
      onClose: (listener) => {
        closeListeners.add(listener);
        return () => closeListeners.delete(listener);
      },
      close: (code, reason) => {
        if (!closed) void invokeKit("bridge_close", { id, code, reason }).catch(() => undefined);
      },
    };
    return transport;
  };
}

const bridges = new Map<string, MindatticBridgeApi>();

/**
 * The relay API ipcTransport expects (Electron's `window.mindattic.bridgeFor`), over the same bridge_* commands, for
 * the backend or endpoint the app names `backend`; its token stays in the shell.
 */
export function tauriBridgeFor(backend: string): MindatticBridgeApi {
  const known = bridges.get(backend);
  if (known) return known;
  const messageListeners = new Set<(id: number, text: string) => void>();
  const closeListeners = new Set<(id: number, code: number, reason: string) => void>();
  const bridge: MindatticBridgeApi = {
    backend,
    open: () =>
      openRelay(
        backend,
        relayReader(
          (id, text) => {
            for (const listener of [...messageListeners]) listener(id, text);
          },
          (id, code, reason) => {
            for (const listener of [...closeListeners]) listener(id, code, reason);
          },
        ),
      ),
    send: (id, text) => void invokeKit("bridge_send", { id, text }).catch(() => undefined),
    close: (id, code, reason) => void invokeKit("bridge_close", { id, code, reason }).catch(() => undefined),
    onMessage: (listener) => {
      messageListeners.add(listener);
      return () => messageListeners.delete(listener);
    },
    onClose: (listener) => {
      closeListeners.add(listener);
      return () => closeListeners.delete(listener);
    },
  };
  bridges.set(backend, bridge);
  return bridge;
}
