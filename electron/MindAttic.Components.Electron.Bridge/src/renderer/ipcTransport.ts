import type { Transport, TransportFactory } from '../client/transport.js';
import { BridgeError } from '../protocol/errors.js';
import { DEFAULT_BACKEND } from '../main/ipcChannels.js';
import type { MindatticApi, MindatticBridgeApi } from '../preload/api.js';

/**
 * The desktop renderer's transport: frames go over the preload's relay API to Main's socket relay for one backend,
 * which adds the token to hello. Pass it to BridgeClient with no `token`. Give a backend's name (Main's
 * `createApp({ backends })`) or its relay API; with neither it reaches the `"default"` backend (`window.mindattic.bridge`).
 */
export function ipcTransport(bridge?: MindatticBridgeApi | string): TransportFactory {
  return async () => {
    const mindattic = (globalThis as { mindattic?: MindatticApi }).mindattic;
    const api =
      typeof bridge === 'object'
        ? bridge
        : bridge === undefined || bridge === DEFAULT_BACKEND
          ? mindattic?.bridge
          : mindattic?.bridgeFor(bridge);
    if (!api) throw new BridgeError('notConnected', 'window.mindattic is missing: this page was not loaded with the Bridge preload.');
    const messageListeners = new Set<(text: string) => void>();
    const closeListeners = new Set<(code: number, reason: string) => void>();
    let id: number | undefined;
    let closed = false;
    const early: (() => void)[] = [];

    const stopMessages = api.onMessage((from, text) => {
      if (closed) return;
      if (id === undefined) early.push(() => {
        if (from === id) deliver(text);
      });
      else if (from === id) deliver(text);
    });
    const stopClose = api.onClose((from, code, reason) => {
      if (id === undefined) early.push(() => {
        if (from === id) finish(code, reason);
      });
      else if (from === id) finish(code, reason);
    });
    function deliver(text: string): void {
      for (const listener of [...messageListeners]) listener(text);
    }
    function finish(code: number, reason: string): void {
      if (closed) return;
      closed = true;
      stopMessages();
      stopClose();
      for (const listener of [...closeListeners]) listener(code, reason);
      closeListeners.clear();
      messageListeners.clear();
    }

    try {
      id = await api.open();
    } catch (error) {
      stopMessages();
      stopClose();
      throw new BridgeError('connectionClosed', 'The connection could not be opened.', { cause: error });
    }
    const transport: Transport = {
      send: (text) => {
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the id comes over IPC untyped
        if (!closed && id !== undefined) api.send(id, text);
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
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the id comes over IPC untyped
        if (!closed && id !== undefined) api.close(id, code, reason);
      },
    };
    setTimeout(() => {
      for (const replay of early.splice(0)) replay();
    }, 0);
    return transport;
  };
}
