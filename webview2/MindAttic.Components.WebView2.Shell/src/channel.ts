/** The protocol version every message carries as `mindattic`; a message without it is the app's own and is ignored. */
const PROTOCOL = 1;

/** `window.chrome.webview`: the page's side of WebView2's web messaging. */
interface WebViewMessaging {
  postMessage(message: unknown): void;
  addEventListener(type: "message", listener: (event: { readonly data: unknown }) => void): void;
}

type HostMessage =
  | { readonly type: "reply"; readonly id: number; readonly value?: unknown; readonly refusal?: string }
  | { readonly type: "event"; readonly name: string; readonly payload?: unknown }
  | {
      readonly type: "stream";
      readonly stream: number;
      readonly seq: number;
      readonly data?: unknown;
      readonly end?: boolean;
      readonly refusal?: string;
    };

/** What the host refused: `message` is its refusal. */
export class ShellRefusal extends Error {
  override readonly name = "ShellRefusal";
}

interface Stream {
  readonly onData: (data: unknown) => void;
  readonly onEnd?: (refusal?: string) => void;
}

const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: unknown) => void }>();
const listeners = new Map<string, Set<(payload: unknown) => void>>();
const streams = new Map<number, Stream>();
let nextId = 0;
let attached: WebViewMessaging | undefined;

/** `window.chrome.webview`, or undefined outside WebView2. */
export function webview(): WebViewMessaging | undefined {
  const chrome = (globalThis as { chrome?: { webview?: WebViewMessaging } }).chrome;
  return chrome?.webview;
}

function isHostMessage(data: unknown): data is HostMessage {
  return typeof data === "object" && data !== null && (data as { mindattic?: unknown }).mindattic === PROTOCOL;
}

function post(message: Record<string, unknown>): void {
  const host = connect();
  if (!host) throw new ShellRefusal("The page is not in WebView2.");
  host.postMessage({ mindattic: PROTOCOL, ...message });
}

function receive(message: HostMessage): void {
  switch (message.type) {
    case "reply": {
      const waiting = pending.get(message.id);
      if (!waiting) return;
      pending.delete(message.id);
      if (typeof message.refusal === "string") waiting.reject(new ShellRefusal(message.refusal));
      else waiting.resolve(message.value ?? null);
      return;
    }
    case "event":
      for (const listener of listeners.get(message.name) ?? []) listener(message.payload);
      return;
    case "stream": {
      const stream = streams.get(message.stream);
      if (!stream) return;
      if ("data" in message) stream.onData(message.data);
      if (message.end) {
        streams.delete(message.stream);
        stream.onEnd?.(message.refusal);
        return;
      }
      post({ type: "ack", stream: message.stream, seq: message.seq });
      return;
    }
  }
}

/** Listens to the host once; undefined outside WebView2. */
function connect(): WebViewMessaging | undefined {
  if (attached) return attached;
  const host = webview();
  if (!host) return undefined;
  host.addEventListener("message", ({ data }) => {
    if (isHostMessage(data)) receive(data);
  });
  attached = host;
  return host;
}

/** Sends `verb` to the host; resolves its value (null for nothing) or rejects with a ShellRefusal. */
export function request<T>(verb: string, args?: Record<string, unknown>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
    try {
      post(args === undefined ? { type: "request", id, verb } : { type: "request", id, verb, args });
    } catch (error) {
      pending.delete(id);
      reject(error);
    }
  });
}

/** Runs `listener` with the payload of each `name` event the host pushes; returns the unsubscribe. */
export function onEvent<T>(name: string, listener: (payload: T) => void): () => void {
  connect();
  let named = listeners.get(name);
  if (!named) listeners.set(name, (named = new Set()));
  const entry = listener as (payload: unknown) => void;
  named.add(entry);
  return () => {
    named.delete(entry);
    if (!named.size) listeners.delete(name);
  };
}

/** Calls the app's own verb `name` on the host (sent as `app:<name>`). */
export function invokeApp<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  return request<T>(`app:${name}`, args);
}

/** An open stream: `closed` settles when it ends (rejecting with the host's refusal), `cancel` stops it. */
export interface StreamHandle {
  readonly closed: Promise<void>;
  cancel(): void;
}

/**
 * Opens the host's stream `name`: `onData` runs with each frame's data, each acknowledged after it runs. The stream's id
 * is the stream_open request's, so frames arriving before the reply are not lost.
 */
export function openStream<T>(name: string, args: Record<string, unknown> | undefined, onData: (data: T) => void): StreamHandle {
  const id = nextId + 1;
  let settle: { resolve: () => void; reject: (error: unknown) => void } | undefined;
  const closed = new Promise<void>((resolve, reject) => (settle = { resolve, reject }));
  streams.set(id, {
    onData: onData as (data: unknown) => void,
    onEnd: (refusal) => (refusal === undefined ? settle?.resolve() : settle?.reject(new ShellRefusal(refusal))),
  });
  request<void>("stream_open", args === undefined ? { name } : { name, args }).catch((error: unknown) => {
    if (!streams.delete(id)) return;
    settle?.reject(error);
  });
  return {
    closed,
    cancel() {
      if (!streams.delete(id)) return;
      post({ type: "cancel", stream: id });
      settle?.resolve();
    },
  };
}
