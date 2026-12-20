import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { createMindatticApi } from './api.js';

export type * from './api.js';

/**
 * Exposes `window.mindattic`. Importing this module does it, so an app's preload is one line:
 * `import '@mindattic/electron-bridge/preload';`, bundled to CommonJS for the sandbox (the electron-build preload
 * preset does that).
 */
contextBridge.exposeInMainWorld('mindattic', createMindatticApi(ipcRenderer, webUtils, process.argv));
