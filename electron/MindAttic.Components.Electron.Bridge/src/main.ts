/**
 * `@mindattic/electron-bridge/main`: the main-process side of the desktop transport.
 *
 * Main creates one relay per window after creating it:
 *
 *   attachSocketRelay({ ipcMain, webContents: win.webContents, endpoint: loopbackEndpoint(discovery), token });
 *
 * An app with several backends attaches one relay per backend, each with its `backend` name and its own token; the
 * renderer reaches it with `ipcTransport(name)`.
 *
 * For an app with no .NET backend, pass `endpoint: nodeHost.endpoint()` from `@mindattic/electron-bridge/node`.
 * Main also serves the window, dialog and app channels in `IpcChannel` with `ipcMain.handle`.
 */
export * from './main/index.js';
export { DEFAULT_MAX_FRAME_BYTES } from './protocol/frames.js';
