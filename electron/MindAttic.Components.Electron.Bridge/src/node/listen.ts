import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { WebSocketServer, type RawData, type WebSocket } from 'ws';
import type { Transport } from '../client/transport.js';
import { CloseCode } from '../protocol/codes.js';
import { DEFAULT_MAX_FRAME_BYTES } from '../protocol/frames.js';
import { BRIDGE_PATH, DISCOVERY_FILE_NAME, type DiscoveryFile } from '../protocol/messages.js';
import { MIN_PROTOCOL_VERSION, PROTOCOL_VERSION } from '../protocol/version.js';
import type { NodeHost } from './NodeHost.js';

export interface NodeHostListenOptions {
  /** The folder the discovery and token files go in, e.g. `%LOCALAPPDATA%\MindAttic\<App>`; created when missing. */
  readonly folder: string;
  /** The discovery file's name, default `uihost.json`; the token file is the same name ending in `.token`. */
  readonly fileName?: string;
  /** The loopback port; absent or 0 picks a free one. */
  readonly port?: number;
  /** The WebSocket path, default `/bridge`. */
  readonly path?: string;
  /** The per-launch token `session.hello` must carry; default a new one (PROTOCOL.md section 2). */
  readonly token?: string;
  readonly maxFrameBytes?: number;
}

export interface NodeHostListener {
  readonly port: number;
  readonly path: string;
  readonly discoveryFile: string;
  readonly tokenFile: string;
  /** Removes the two files (when they are still this process's), closes every connection with 1001 and stops listening. */
  stop(): Promise<void>;
}

/**
 * Serves a Node host on `ws://127.0.0.1:<port><path>` for a standalone backend process: every connection must say
 * hello with the per-launch token, and the discovery file and token file are written once it is listening
 * (PROTOCOL.md 2.3). The token is never logged and never in the discovery file, which holds its hash.
 */
export async function listenNodeHost(host: NodeHost, options: NodeHostListenOptions): Promise<NodeHostListener> {
  const path = options.path ?? BRIDGE_PATH;
  const token = options.token ?? randomBytes(32).toString('base64url');
  const fileName = options.fileName ?? DISCOVERY_FILE_NAME;
  const discoveryFile = join(options.folder, fileName);
  const tokenFile = join(options.folder, `${fileName.replace(/\.json$/i, '')}.token`);
  const server = new WebSocketServer({
    host: '127.0.0.1',
    port: options.port ?? 0,
    path,
    maxPayload: options.maxFrameBytes ?? DEFAULT_MAX_FRAME_BYTES,
    verifyClient: ({ origin, req }, callback) => { callback(!origin || origin === `http://${req.headers.host ?? ''}`, 403); },
  });
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const port = (server.address() as AddressInfo).port;
  const open = new Set<Transport>();
  server.on('connection', (socket) => {
    const transport = socketTransport(socket);
    open.add(transport);
    transport.onClose(() => open.delete(transport));
    host.accept(transport, token);
  });

  const closeServer = () => new Promise<void>((resolve) => { server.close(() => { resolve(); }); });
  const discovery: DiscoveryFile = {
    protocolVersion: PROTOCOL_VERSION,
    minProtocolVersion: MIN_PROTOCOL_VERSION,
    host: host.name,
    hostVersion: host.version,
    pid: process.pid,
    startedAt: new Date().toISOString(),
    port,
    path,
    epoch: host.epoch,
    tokenHash: `sha256:${createHash('sha256').update(token, 'utf8').digest('hex')}`,
  };
  try {
    mkdirSync(options.folder, { recursive: true });
    writeAtomic(tokenFile, token);
    writeAtomic(discoveryFile, `${JSON.stringify(discovery, null, 2)}\n`);
  } catch (error) {
    rmSync(tokenFile, { force: true });
    await closeServer();
    throw error;
  }

  let stopped: Promise<void> | undefined;
  return {
    port,
    path,
    discoveryFile,
    tokenFile,
    stop: () =>
      (stopped ??= (() => {
        if (ownsDiscovery(discoveryFile)) {
          rmSync(discoveryFile, { force: true });
          rmSync(tokenFile, { force: true });
        }
        for (const transport of [...open]) transport.close(CloseCode.goingAway, 'shutdown');
        return closeServer();
      })()),
  };
}

/** Writes `*.tmp` and renames it over, readable by the current user only where the platform has file modes. */
function writeAtomic(file: string, text: string): void {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, file);
}

/** True when the discovery file is still the one this process wrote (another start may have replaced it). */
function ownsDiscovery(discoveryFile: string): boolean {
  try {
    return (JSON.parse(readFileSync(discoveryFile, 'utf8')) as { pid?: unknown }).pid === process.pid;
  } catch {
    return false;
  }
}

/** The host's end of one accepted WebSocket. Text frames only: a binary frame closes with 1003. */
function socketTransport(socket: WebSocket): Transport {
  const messages = new Set<(text: string) => void>();
  const closes = new Set<(code: number, reason: string) => void>();
  const early: string[] = [];
  socket.on('message', (data: RawData, isBinary: boolean) => {
    if (isBinary) {
      socket.close(CloseCode.unsupportedData, 'binary frame');
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-base-to-string -- ws hands text frames over as a Buffer
    const text = data.toString();
    if (messages.size === 0) early.push(text);
    else for (const listener of [...messages]) listener(text);
  });
  socket.on('close', (code: number, reason: Buffer) => {
    for (const listener of [...closes]) listener(code, reason.toString());
    closes.clear();
    messages.clear();
  });
  socket.on('error', () => { socket.terminate(); });
  return {
    send: (text) => {
      if (socket.readyState === socket.OPEN) socket.send(text);
    },
    onMessage: (listener) => {
      messages.add(listener);
      for (const text of early.splice(0)) listener(text);
      return () => messages.delete(listener);
    },
    onClose: (listener) => {
      closes.add(listener);
      return () => closes.delete(listener);
    },
    close: (code, reason) => {
      if (socket.readyState !== socket.OPEN && socket.readyState !== socket.CONNECTING) return;
      try {
        socket.close(code, reason);
      } catch {
        socket.close(CloseCode.normal, reason);
      }
    },
  };
}
