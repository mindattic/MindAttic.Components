/**
 * Types `window.mindattic` in a renderer. Add `"types": ["@mindattic/electron-bridge/global"]` to the renderer's
 * tsconfig, or `import type {} from '@mindattic/electron-bridge/global';` once.
 */
import type { MindatticApi } from '../dist/preload/api.js';

declare global {
  interface Window {
    readonly mindattic: MindatticApi;
  }
}

export {};
