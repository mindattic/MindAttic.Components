import type { IpcRenderer } from 'electron';
import { IpcChannel } from '../main/ipcChannels.js';

/**
 * One open stream (Main's `createApp({ streams })`): the socket's messages both ways, text as strings and binary as
 * Uint8Array, unchanged. Messages that arrive before the first `onMessage` listener are held for it.
 */
export interface MindatticStream {
  /** The stream's name. */
  readonly name: string;
  /** Sends a text or binary message to the socket. Ignored once the stream is closed. */
  send(data: string | Uint8Array | ArrayBuffer): void;
  /** Closes the stream's socket. */
  close(): void;
  onMessage(listener: (data: string | Uint8Array) => void): () => void;
  /** Called once when the socket closes (1013 when its backend isn't running); at once if it already has. */
  onClose(listener: (code: number, reason: string) => void): () => void;
}

/**
 * `openStream` over `ipcRenderer`. Main hands each stream's MessagePort to the preload, which keeps it: the page gets a
 * wrapper, since a port cannot cross the context bridge.
 */
export function createOpenStream(ipc: IpcRenderer): (name: string, params?: unknown) => Promise<MindatticStream> {
  const waiting = new Map<number, (port: MessagePort) => void>();
  let nextId = 1;
  let listening = false;
  return (name, params) => {
    if (!listening) {
      listening = true;
      ipc.on(IpcChannel.streamPort, (event, message: { requestId?: unknown }) => {
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition -- the message comes over IPC untyped
        const resolve = typeof message?.requestId === 'number' ? waiting.get(message.requestId) : undefined;
        const port = event.ports[0];
        if (!resolve || !port) return;
        waiting.delete(message.requestId as number);
        resolve(port);
      });
    }
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-conversion -- the page can pass anything at run time
    const streamName = String(name);
    const requestId = nextId++;
    return new Promise<MindatticStream>((resolve, reject) => {
      waiting.set(requestId, (port) => { resolve(wrapPort(streamName, port)); });
      (ipc.invoke(IpcChannel.streamOpen, streamName, requestId, params) as Promise<unknown>).catch((error: unknown) => {
        waiting.delete(requestId);
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors -- passes the IPC failure through as it came
        reject(error);
      });
    });
  };
}

function wrapPort(name: string, port: MessagePort): MindatticStream {
  const messageListeners = new Set<(data: string | Uint8Array) => void>();
  const closeListeners = new Set<(code: number, reason: string) => void>();
  const held: (string | Uint8Array)[] = [];
  let closed: { readonly code: number; readonly reason: string } | undefined;

  const finish = (code: number, reason: string) => {
    if (closed) return;
    closed = { code, reason };
    port.close();
    for (const listener of [...closeListeners]) listener(code, reason);
    closeListeners.clear();
  };
  port.onmessage = ({ data }: MessageEvent) => {
    if (closed) return;
    if (typeof data === 'object' && data !== null && (data as Record<string, unknown>).type === 'closed') {
      const { code, reason } = data as { code?: unknown; reason?: unknown };
      finish(typeof code === 'number' ? code : 1000, typeof reason === 'string' ? reason : '');
      return;
    }
    const message = typeof data === 'string' ? data : data instanceof Uint8Array ? data : undefined;
    if (message === undefined) return;
    if (messageListeners.size === 0) held.push(message);
    else for (const listener of [...messageListeners]) listener(message);
  };

  return {
    name,
    send: (data) => {
      if (closed) return;
      if (typeof data === 'string' || data instanceof Uint8Array) port.postMessage(data);
      else if (data instanceof ArrayBuffer) port.postMessage(new Uint8Array(data));
    },
    close: () => { finish(1000, 'closed'); },
    onMessage: (listener) => {
      messageListeners.add(listener);
      for (const data of held.splice(0)) listener(data);
      return () => {
        messageListeners.delete(listener);
      };
    },
    onClose: (listener) => {
      if (closed) {
        listener(closed.code, closed.reason);
        return () => undefined;
      }
      closeListeners.add(listener);
      return () => {
        closeListeners.delete(listener);
      };
    },
  };
}
