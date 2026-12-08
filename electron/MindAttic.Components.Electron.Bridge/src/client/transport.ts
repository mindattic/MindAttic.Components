import { BridgeError } from '../protocol/errors.js';

/**
 * One open connection that carries text frames: a WebSocket (browser, Node main), or the preload's IPC relay
 * (desktop renderer). A transport is used once; reconnecting opens a new one through the factory.
 */
export interface Transport {
  send(text: string): void;
  /** Returns a function that removes the listener. */
  onMessage(listener: (text: string) => void): () => void;
  /** Called once, when the connection closes for any reason. Returns a function that removes the listener. */
  onClose(listener: (code: number, reason: string) => void): () => void;
  close(code?: number, reason?: string): void;
}

/** Opens a new transport; rejects when the connection cannot be opened. */
export type TransportFactory = () => Promise<Transport>;

/** A transport over the global `WebSocket` (browsers, Node 22+). */
export function webSocketTransport(url: string | (() => string)): TransportFactory {
  return () =>
    new Promise<Transport>((resolve, reject) => {
      const socket = new WebSocket(typeof url === 'function' ? url() : url);
      const messageListeners = new Set<(text: string) => void>();
      const closeListeners = new Set<(code: number, reason: string) => void>();
      let opened = false;

      socket.addEventListener('message', (event: MessageEvent) => {
        if (typeof event.data !== 'string') return;
        for (const listener of messageListeners) listener(event.data);
      });
      socket.addEventListener('close', (event: CloseEvent) => {
        if (!opened) {
          reject(new BridgeError('connectionClosed', 'The connection could not be opened.', { data: { code: event.code, reason: event.reason } }));
          return;
        }
        for (const listener of closeListeners) listener(event.code, event.reason);
        closeListeners.clear();
        messageListeners.clear();
      });
      socket.addEventListener('open', () => {
        opened = true;
        resolve({
          send: (text) => socket.send(text),
          onMessage: (listener) => {
            messageListeners.add(listener);
            return () => messageListeners.delete(listener);
          },
          onClose: (listener) => {
            closeListeners.add(listener);
            return () => closeListeners.delete(listener);
          },
          close: (code, reason) => socket.close(code, reason),
        });
      });
    });
}
