import type { Transport, TransportFactory } from '../client/transport.js';
import { BridgeError } from '../protocol/errors.js';
import type { MindatticApi, MindatticBridgeApi } from '../preload/api.js';

/**
 * The desktop renderer's transport: frames go over the preload's `window.mindattic.bridge` to Main's socket relay,
 * which adds the token to hello. Pass it to BridgeClient with no `token`.
 */
export function ipcTransport(bridge?: MindatticBridgeApi): TransportFactory {
  return async () => {
    const api = bridge ?? (globalThis as { mindattic?: MindatticApi }).mindattic?.bridge;
    if (!api) throw new BridgeError('notConnected', 'window.mindattic is missing: this page was not loaded with the Bridge preload.');
    const messageListeners = new Set<(text: string) => void>();
    const closeListeners = new Set<(code: number, reason: string) => void>();
    let id: number | undefined;
    let closed = false;
    const early: Array<() => void> = [];

    const stopMessages = api.onMessage((from, text) => {
      if (closed) return;
      if (id === undefined) early.push(() => from === id && deliver(text));
      else if (from === id) deliver(text);
    });
    const stopClose = api.onClose((from, code, reason) => {
      if (id === undefined) early.push(() => from === id && finish(code, reason));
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
        if (!closed && id !== undefined) api.close(id, code, reason);
      },
    };
    setTimeout(() => {
      for (const replay of early.splice(0)) replay();
    }, 0);
    return transport;
  };
}
