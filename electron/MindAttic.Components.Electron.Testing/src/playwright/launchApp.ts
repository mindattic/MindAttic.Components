import { _electron, type ElectronApplication, type Page } from '@playwright/test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/**
 * One launch's own folders under the OS temp folder, so a test never touches the user's real profile, discovery files
 * or logs.
 */
export interface AppFolders {
  readonly root: string;
  /** Electron's userData (`--user-data-dir`). */
  readonly userData: string;
  /** `LOCALAPPDATA` (and `XDG_DATA_HOME`): Main reads discovery files from `<localAppData>\MindAttic\<App>`. */
  readonly localAppData: string;
  /** `MINDATTIC_VAULT_ROAMING_ROOT`: logs go to `<roaming>\Logging\<App>`. */
  readonly roaming: string;
}

export async function createAppFolders(): Promise<AppFolders> {
  const root = await mkdtemp(join(tmpdir(), 'mindattic-e2e-'));
  const folders = {
    root,
    userData: join(root, 'user-data'),
    localAppData: join(root, 'local-app-data'),
    roaming: join(root, 'roaming'),
  };
  await Promise.all([folders.userData, folders.localAppData, folders.roaming].map((folder) => mkdir(folder)));
  return folders;
}

/** Removes the folders, retrying while a just-closed Electron still holds a file. */
export async function removeAppFolders(folders: AppFolders): Promise<void> {
  await rm(folders.root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

/** The isolated environment a launch runs with: the inherited one plus the folders' variables. */
export function appEnvironment(folders: AppFolders, env: Readonly<Record<string, string>> = {}): Record<string, string> {
  const inherited = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  return {
    ...inherited,
    LOCALAPPDATA: folders.localAppData,
    XDG_DATA_HOME: folders.localAppData,
    MINDATTIC_VAULT_ROAMING_ROOT: folders.roaming,
    ...env,
  };
}

export interface LaunchAppOptions {
  /** The built app's folder: its package.json `main` is `mindattic-electron build`'s `dist/main/index.js`. */
  readonly appPath: string;
  /** More command-line arguments for the app. */
  readonly args?: readonly string[];
  /** More environment variables; they win over the isolation variables. */
  readonly env?: Readonly<Record<string, string>>;
  readonly cwd?: string;
  /** The Electron binary. Default: Playwright's, the `electron` package resolved from the working folder. */
  readonly executablePath?: string;
  /** How long the launch and the first window may take. Default 30 s. */
  readonly timeoutMs?: number;
  /** Folders made beforehand (a fixture that writes discovery files first). Default: new ones, removed on close. */
  readonly folders?: AppFolders;
}

/** A launched app, its first window and everything it printed. */
export interface LaunchedApp {
  readonly app: ElectronApplication;
  readonly window: Page;
  readonly folders: AppFolders;
  /** The main process's stdout and stderr lines. */
  readonly mainConsole: readonly string[];
  /** Every window's console messages and uncaught errors, as `[window <n>] <type>: <text>`. */
  readonly rendererConsole: readonly string[];
  /** Closes the app unless it already closed; removes the folders when the launch made them. */
  close(): Promise<void>;
}

/** Launches a built kit app through Playwright's `_electron` with isolated folders and waits for its first window. */
export async function launchApp(options: LaunchAppOptions): Promise<LaunchedApp> {
  const ownFolders = !options.folders;
  const folders = options.folders ?? (await createAppFolders());
  const timeout = options.timeoutMs ?? 30_000;
  const mainConsole: string[] = [];
  const rendererConsole: string[] = [];
  let app: ElectronApplication;
  try {
    app = await _electron.launch({
      args: [resolve(options.appPath), `--user-data-dir=${folders.userData}`, ...(options.args ?? [])],
      env: appEnvironment(folders, options.env),
      timeout,
      ...(options.cwd ? { cwd: options.cwd } : {}),
      ...(options.executablePath ? { executablePath: options.executablePath } : {}),
    });
  } catch (error) {
    if (ownFolders) await removeAppFolders(folders);
    throw error;
  }

  const child = app.process();
  for (const [name, stream] of [['stdout', child.stdout], ['stderr', child.stderr]] as const) {
    stream?.setEncoding('utf8');
    stream?.on('data', (text: string) => {
      for (const line of text.split(/\r?\n/)) if (line) mainConsole.push(`${name}: ${line}`);
    });
  }
  let windows = 0;
  const watch = (page: Page) => {
    const index = ++windows;
    page.on('console', (message) => rendererConsole.push(`[window ${String(index)}] ${message.type()}: ${message.text()}`));
    page.on('pageerror', (error) => rendererConsole.push(`[window ${String(index)}] pageerror: ${error.stack ?? error.message}`));
  };
  app.windows().forEach(watch);
  app.on('window', watch);

  let appClosed = false;
  app.once('close', () => (appClosed = true));
  let closed = false;
  const close = async () => {
    if (closed) return;
    closed = true;
    try {
      if (!appClosed) await app.close();
    } finally {
      if (ownFolders) await removeAppFolders(folders);
    }
  };

  let window: Page;
  try {
    window = await app.firstWindow({ timeout });
    await window.waitForLoadState('domcontentloaded', { timeout });
  } catch (error) {
    await close().catch(() => undefined);
    throw error;
  }
  return { app, window, folders, mainConsole, rendererConsole, close };
}
