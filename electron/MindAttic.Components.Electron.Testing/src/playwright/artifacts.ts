import type { ElectronApplication, TestInfo } from '@playwright/test';
import { readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { AppFolders, LaunchedApp } from './launchApp.js';

/** True when the test ended other than expected (a failure, a timeout, or an unexpected pass of test.fail). */
export function testFailed(testInfo: TestInfo): boolean {
  return testInfo.status !== testInfo.expectedStatus;
}

/** Attaches a PNG of every open window. Call it before the app closes. */
export async function attachScreenshots(testInfo: TestInfo, app: ElectronApplication): Promise<void> {
  const windows = app.windows();
  for (const [index, page] of windows.entries()) {
    try {
      const body = await page.screenshot({ timeout: 5_000 });
      const name = windows.length === 1 ? 'screenshot' : `screenshot-window-${String(index + 1)}`;
      await testInfo.attach(name, { body, contentType: 'image/png' });
    } catch {
      // The window closed or hung; the consoles and logs still say why.
    }
  }
}

/** Attaches the main process's and the renderers' console lines. */
export async function attachConsoles(testInfo: TestInfo, launched: LaunchedApp): Promise<void> {
  await testInfo.attach('main-console', { body: launched.mainConsole.join('\n'), contentType: 'text/plain' });
  await testInfo.attach('renderer-console', { body: launched.rendererConsole.join('\n'), contentType: 'text/plain' });
}

/**
 * Attaches every file under the isolated `<roaming>\Logging` folder: the app's MindAttic.Log database and crash dumps.
 * Call it after the app closed, so the database is complete.
 */
export async function attachLogFiles(testInfo: TestInfo, folders: AppFolders): Promise<void> {
  const logging = join(folders.roaming, 'Logging');
  let entries;
  try {
    entries = await readdir(logging, { recursive: true, withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    const contentType = entry.name.endsWith('.db') ? 'application/vnd.sqlite3' : 'application/octet-stream';
    await testInfo.attach(`log ${relative(logging, path)}`, { path, contentType });
  }
}

/**
 * On a failed test: the screenshot, then (after closing the app) the consoles and log files. Closes the app either
 * way.
 */
export async function closeWithArtifacts(testInfo: TestInfo, launched: LaunchedApp): Promise<void> {
  const failed = testFailed(testInfo);
  if (failed) await attachScreenshots(testInfo, launched.app);
  try {
    await launched.app.close();
  } finally {
    if (failed) {
      await attachConsoles(testInfo, launched);
      await attachLogFiles(testInfo, launched.folders);
    }
    await launched.close();
  }
}
