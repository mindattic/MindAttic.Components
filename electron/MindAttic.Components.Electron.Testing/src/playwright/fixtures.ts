import { test as base, type ElectronApplication, type Page } from '@playwright/test';
import { closeWithArtifacts } from './artifacts.js';
import { createAppFolders, launchApp, removeAppFolders, type AppFolders, type LaunchAppOptions, type LaunchedApp } from './launchApp.js';

/** Set with `test.use({ ... })`. */
export interface ElectronAppOptions {
  /** The built app's folder (its package.json `main` is `dist/main/index.js`). Default: the working folder. */
  readonly appPath: string;
  /** Arguments, environment, Electron binary and timeout for the launch. */
  readonly electronLaunchOptions: Omit<LaunchAppOptions, 'appPath' | 'folders'>;
}

export interface ElectronAppFixtures {
  /** This test's isolated user-data, LOCALAPPDATA and roaming folders; removed after the test. */
  readonly appFolders: AppFolders;
  /** Environment added to the launch. Override it to compute variables, or to set something up before launch. */
  readonly appEnv: Readonly<Record<string, string>>;
  /** The launched app with its consoles; on failure its screenshot, consoles and logs are attached to the report. */
  readonly launchedApp: LaunchedApp;
  readonly electronApp: ElectronApplication;
  /** The app's first window, loaded. */
  readonly window: Page;
}

/**
 * Playwright test with `electronApp` and `window`:
 *
 *   test.use({ appPath: 'path/to/app' });
 *   test('opens', async ({ window }) => { await expect(window.getByRole('heading')).toBeVisible(); });
 */
export const test = base.extend<ElectronAppOptions & ElectronAppFixtures>({
  appPath: ['.', { option: true }],
  electronLaunchOptions: [{}, { option: true }],
  // eslint-disable-next-line no-empty-pattern
  appFolders: async ({}, use) => {
    const folders = await createAppFolders();
    try {
      await use(folders);
    } finally {
      await removeAppFolders(folders);
    }
  },
  // eslint-disable-next-line no-empty-pattern
  appEnv: async ({}, use) => {
    await use({});
  },
  launchedApp: async ({ appPath, electronLaunchOptions, appFolders, appEnv }, use, testInfo) => {
    const launched = await launchApp({
      ...electronLaunchOptions,
      appPath,
      folders: appFolders,
      env: { ...appEnv, ...electronLaunchOptions.env },
    });
    try {
      await use(launched);
    } finally {
      await closeWithArtifacts(testInfo, launched);
    }
  },
  electronApp: async ({ launchedApp }, use) => {
    await use(launchedApp.app);
  },
  window: async ({ launchedApp }, use) => {
    await use(launchedApp.window);
  },
});

export { expect } from '@playwright/test';
