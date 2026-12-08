/**
 * `@mindattic/electron-bridge/node`: the in-process host for an app with no .NET backend (ARCHITECTURE.md section 2).
 *
 *   const host = createNodeHost({ name: 'Gallery.NodeHost' });
 *   host.mapMethod('gallery.items.rename', ({ itemId, name }, { signal }) => ...);
 *   host.setState('gallery.items', { count: 0, items: [] });
 *   attachSocketRelay({ ipcMain, webContents: win.webContents, endpoint: host.endpoint() });
 */
export * from './node/index.js';
