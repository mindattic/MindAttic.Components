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
