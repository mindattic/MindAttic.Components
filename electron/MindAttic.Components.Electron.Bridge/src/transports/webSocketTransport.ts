import type { Transport, TransportFactory } from '../client/transport.js';
import { CloseCode } from '../protocol/codes.js';
import { BridgeError } from '../protocol/errors.js';
import { DEFAULT_MAX_FRAME_BYTES, utf8ByteLength } from '../protocol/frames.js';
import { BRIDGE_PATH, SESSION_TOKEN_PATH, type SessionTokenResponse } from '../protocol/messages.js';

export interface WebSocketTransportOptions {
  /**
   * A frame over this size, either way, closes the connection and is reported as close 1009 (PROTOCOL.md section 1),
   * so the client reconnects instead of sending what the host would refuse. Default 4 MiB.
   */
  readonly maxFrameBytes?: number;
}

/**
 * A transport over the global `WebSocket` (browsers, Node 22+, Electron main). Keepalive pings are answered by the
 * WebSocket stack itself (PROTOCOL.md section 1); a host that stops hearing pongs closes with 1011 and the client
 * reconnects.
 */
export function webSocketTransport(url: string | (() => string), options: WebSocketTransportOptions = {}): TransportFactory {
  const maxFrameBytes = options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES;
  return () =>
    new Promise<Transport>((resolve, reject) => {
      const socket = new WebSocket(typeof url === 'function' ? url() : url);
      const messageListeners = new Set<(text: string) => void>();
      const closeListeners = new Set<(code: number, reason: string) => void>();
      let opened = false;
      let tooBig = false;

      const refuseOversize = () => {
        tooBig = true;
        socket.close(CloseCode.normal, 'frame too big');
      };

      socket.addEventListener('message', (event: MessageEvent) => {
        if (typeof event.data !== 'string' || tooBig) return;
        if (event.data.length > maxFrameBytes / 3 && utf8ByteLength(event.data) > maxFrameBytes) {
          refuseOversize();
          return;
        }
        for (const listener of [...messageListeners]) listener(event.data);
      });
      socket.addEventListener('close', (event: CloseEvent) => {
        if (!opened) {
          reject(new BridgeError('connectionClosed', 'The connection could not be opened.', { data: { code: event.code, reason: event.reason } }));
          return;
        }
        const [code, reason] = tooBig ? [CloseCode.tooBig, 'frame too big'] : [event.code, event.reason];
        for (const listener of [...closeListeners]) listener(code, reason);
        closeListeners.clear();
        messageListeners.clear();
      });
      socket.addEventListener('open', () => {
        opened = true;
        resolve({
          send: (text) => {
            if (tooBig || socket.readyState !== WebSocket.OPEN) return;
            if (text.length > maxFrameBytes / 3 && utf8ByteLength(text) > maxFrameBytes) refuseOversize();
            else socket.send(text);
          },
          onMessage: (listener) => {
            messageListeners.add(listener);
            return () => messageListeners.delete(listener);
          },
          onClose: (listener) => {
            closeListeners.add(listener);
            return () => closeListeners.delete(listener);
          },
          close: (code, reason) => { socket.close(code, reason); },
        });
      });
    });
}

/** `wss://<page host>/bridge` (or `ws://` on an http page): the browser transport's socket on the page's own origin. */
export function browserBridgeUrl(location: Pick<Location, 'protocol' | 'host'> = globalThis.location): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${BRIDGE_PATH}`;
}

export interface BrowserSessionTokenOptions {
  /** Default `/bridge/session` on the page's origin. */
  readonly url?: string;
  readonly fetch?: typeof fetch;
}

/**
 * The browser transport's token source (PROTOCOL.md section 2.5): each call POSTs `/bridge/session` with the page's
 * own sign-in cookie and returns a fresh single-use token. Pass it as BridgeClient's `token`, so every connect asks
 * for a new one, and set `retryUnauthorizedOnce` on the BridgeConnection.
 */
export function browserSessionToken(options: BrowserSessionTokenOptions = {}): () => Promise<string> {
  return async () => {
    const doFetch = options.fetch ?? globalThis.fetch;
    let response: Response;
    try {
      response = await doFetch(options.url ?? SESSION_TOKEN_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
    } catch (error) {
      throw new BridgeError('hostUnavailable', 'The session token could not be fetched.', { cause: error });
    }
    if (response.status === 401 || response.status === 403) {
      throw new BridgeError('unauthorized', 'The page is not signed in to its host.', { data: { status: response.status } });
    }
    if (!response.ok) throw new BridgeError('hostUnavailable', `The session token request failed with ${String(response.status)}.`, { data: { status: response.status } });
    const body = (await response.json()) as Partial<SessionTokenResponse>;
    if (typeof body.token !== 'string' || body.token === '') throw new BridgeError('hostUnavailable', 'The session token answer had no token.');
    return body.token;
  };
}
