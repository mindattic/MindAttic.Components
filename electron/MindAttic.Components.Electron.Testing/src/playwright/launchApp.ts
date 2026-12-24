import { _electron, type ElectronApplication, type Page } from '@playwright/test';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { homedir, tmpdir, userInfo } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/**
 * One launch's own folders under the OS temp folder, so a test never touches the user's real profile, discovery files
 * or logs. The launch's whole user profile is `<root>\home` (see `appEnvironment`).
 */
export interface AppFolders {
  readonly root: string;
  /** Electron's userData (`--user-data-dir`). */
  readonly userData: string;
  /**
   * `LOCALAPPDATA` (and `XDG_DATA_HOME`): Main reads discovery files from `<localAppData>\MindAttic\<App>`. Folders made
   * by hand need `<root>\home\AppData\Local` here: .NET ignores `LOCALAPPDATA` and goes by the profile, so with any other
   * folder Main and a .NET UiHost look for the discovery file in different places.
   */
  readonly localAppData: string;
  /** `MINDATTIC_VAULT_ROAMING_ROOT`: logs go to `<roaming>\Logging\<App>`. */
  readonly roaming: string;
}

export async function createAppFolders(): Promise<AppFolders> {
  const root = await mkdtemp(join(tmpdir(), 'mindattic-e2e-'));
  const folders = {
    root,
    userData: join(root, 'user-data'),
    localAppData: join(homeIn(root), 'AppData', 'Local'),
    roaming: join(root, 'roaming'),
  };
  await makeAppFolders(folders);
  return folders;
}

const homeIn = (root: string): string => join(root, 'home');
const tempIn = (root: string): string => join(homeIn(root), 'AppData', 'Local', 'Temp');

/** Makes the folders and the profile's usual ones: Windows gives no path for a known folder that does not exist. */
async function makeAppFolders(folders: AppFolders): Promise<void> {
  const home = homeIn(folders.root);
  const known = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'].map((name) => join(home, name));
  const all = [folders.userData, folders.localAppData, folders.roaming, join(home, 'AppData', 'Roaming'), tempIn(folders.root), ...known];
  await Promise.all(all.map((folder) => mkdir(folder, { recursive: true })));
}

/** Removes the folders, retrying while a just-closed Electron still holds a file. */
export async function removeAppFolders(folders: AppFolders): Promise<void> {
  await rm(folders.root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

/**
 * The isolated environment a launch runs with: the inherited one with the whole user profile moved to `<root>\home`, plus
 * `env`, which wins. The profile's variables move together because .NET's `Environment.GetFolderPath` asks Windows, which
 * goes by `USERPROFILE` and ignores `LOCALAPPDATA` and `APPDATA`.
 *
 * Throws when one of these folders is still inside the real profile, so nothing starts on the user's own data.
 *
 * Two kinds of folder no variable moves, so an app still gets the real one: .NET's `SpecialFolder.UserProfile`, which
 * Windows takes from the signed-in account, and a known folder the user moved out of the profile (Documents on another
 * drive or in OneDrive), which has a fixed path in the registry.
 */
export function appEnvironment(folders: AppFolders, env: Readonly<Record<string, string>> = {}): Record<string, string> {
  const home = homeIn(folders.root);
  const temp = tempIn(folders.root);
  const windows = process.platform === 'win32';
  const environment: Record<string, string> = {};
  const set = (variables: Readonly<Record<string, string | undefined>>) => {
    for (const [name, value] of Object.entries(variables)) {
      // Windows ignores the case of a name, so `Temp` here must replace `TEMP`, not sit beside it.
      if (value !== undefined) environment[windows ? name.toUpperCase() : name] = value;
    }
  };
  set(process.env);
  set({
    USERPROFILE: home,
    HOME: home,
    ...(windows ? { HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2) } : {}),
    APPDATA: join(home, 'AppData', 'Roaming'),
    LOCALAPPDATA: folders.localAppData,
    XDG_DATA_HOME: folders.localAppData,
    XDG_CONFIG_HOME: join(home, '.config'),
    TEMP: temp,
    TMP: temp,
    TMPDIR: temp,
    MINDATTIC_VAULT_ROAMING_ROOT: folders.roaming,
  });
  set(env);
  refuseRealProfile({
    ...Object.fromEntries(PROFILE_VARIABLES.map((name) => [name, environment[name] ?? ''])),
    ...(windows ? { 'HOMEDRIVE and HOMEPATH': `${environment.HOMEDRIVE ?? ''}${environment.HOMEPATH ?? ''}` } : {}),
    'folders.userData': folders.userData,
  });
  return environment;
}

const PROFILE_VARIABLES = [
  'USERPROFILE',
  'HOME',
  'APPDATA',
  'LOCALAPPDATA',
  'XDG_DATA_HOME',
  'XDG_CONFIG_HOME',
  'TEMP',
  'TMP',
  'TMPDIR',
  'MINDATTIC_VAULT_ROAMING_ROOT',
];

/** Throws, naming each one, when a folder is empty or in the real profile. Folders below the OS temp folder are fine. */
function refuseRealProfile(launchFolders: Readonly<Record<string, string>>): void {
  const temp = realPath(tmpdir());
  const real = [homedir(), accountHome(), process.env.LOCALAPPDATA, process.env.APPDATA]
    .filter((path): path is string => path !== undefined && path !== '')
    .map(realPath);
  const exposed = Object.entries(launchFolders).filter(([, folder]) => {
    if (!folder) return true;
    const path = realPath(folder);
    if (isInside(temp, path)) return relative(temp, path) === '';
    return real.some((profile) => isInside(profile, path));
  });
  if (exposed.length === 0) return;
  const list = exposed.map(([name, folder]) => `${name} (${folder || 'empty'})`).join(', ');
  throw new Error(
    `The app was not launched, because it could use the real user profile or temp folder through ${list}. Use folders from createAppFolders().`,
  );
}

/** The account's own home, also when this process runs with a moved profile. */
function accountHome(): string | undefined {
  try {
    return userInfo().homedir;
  } catch {
    return undefined; // The account has no entry, as in some containers.
  }
}

/** The path with links and Windows short names resolved, as far as it exists. */
function realPath(path: string): string {
  const full = resolve(path);
  try {
    return realpathSync.native(full);
  } catch {
    const parent = dirname(full);
    return parent === full ? full : join(realPath(parent), basename(full));
  }
}

function isInside(parent: string, path: string): boolean {
  const rest = relative(parent, path);
  return rest !== '..' && !rest.startsWith(`..${sep}`) && !isAbsolute(rest);
}

export interface LaunchAppOptions {
  /** The built app's folder: its package.json `main` is `mindattic-electron build`'s `dist/main/index.js`. */
  readonly appPath: string;
  /** More command-line arguments for the app. */
  readonly args?: readonly string[];
  /** More environment variables; they win over the isolation variables, but may not point into the real profile. */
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
    const env = appEnvironment(folders, options.env);
    await makeAppFolders(folders);
    app = await _electron.launch({
      args: [resolve(options.appPath), `--user-data-dir=${folders.userData}`, ...(options.args ?? [])],
      env,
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
