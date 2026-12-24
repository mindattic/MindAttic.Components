import {
  BRIDGE_PATH,
  DISCOVERY_FILE_NAME,
  MIN_PROTOCOL_VERSION,
  PROTOCOL_VERSION,
  TOKEN_FILE_NAME,
  type DiscoveryFile,
} from '@mindattic/electron-bridge';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { FakeHost, type FakeHostOptions } from '../fakeHost/FakeHost.js';
import { test } from './fixtures.js';
import type { AppFolders } from './launchApp.js';

/**
 * The discovery folder Main reads inside the isolated folders: `<LOCALAPPDATA>\MindAttic\<App>` on Windows,
 * `$XDG_DATA_HOME/MindAttic/<App>` on Linux. (On macOS Main reads `~/Library/Application Support` in the moved home instead.)
 */
export function discoveryFolderIn(folders: AppFolders, appName: string): string {
  return join(folders.localAppData, 'MindAttic', appName);
}

async function writeAtomically(path: string, text: string): Promise<void> {
  await writeFile(`${path}.tmp`, text, 'utf8');
  await rename(`${path}.tmp`, path);
}

/**
 * Writes `uihost.token` then `uihost.json` for a started FakeHost (PROTOCOL.md 2.3), so a Main that finds them reuses
 * the host through its normal path: the pid (this test process) is alive, the token hashes to `tokenHash`, and hello
 * succeeds. Resolves a function that deletes both, as a host does on a clean exit.
 */
export async function writeFakeHostDiscovery(
  folder: string,
  host: FakeHost,
  options: Pick<FakeHostOptions, 'name' | 'version' | 'path'> = {},
): Promise<() => Promise<void>> {
  const token = host.token;
  if (!token) throw new Error('writeFakeHostDiscovery: the FakeHost needs a token; Main sends the discovered one in hello.');
  await mkdir(folder, { recursive: true });
  const discovery: DiscoveryFile = {
    protocolVersion: PROTOCOL_VERSION,
    minProtocolVersion: MIN_PROTOCOL_VERSION,
    host: options.name ?? 'Fake.UiHost',
    hostVersion: options.version ?? '1.0.0',
    pid: process.pid,
    startedAt: new Date().toISOString(),
    port: host.port,
    path: options.path ?? BRIDGE_PATH,
    epoch: host.epoch,
    tokenHash: `sha256:${createHash('sha256').update(token, 'utf8').digest('hex')}`,
  };
  const tokenFile = join(folder, TOKEN_FILE_NAME);
  const discoveryFile = join(folder, DISCOVERY_FILE_NAME);
  await writeAtomically(tokenFile, token);
  await writeAtomically(discoveryFile, JSON.stringify(discovery, null, 2));
  return async () => {
    await rm(discoveryFile, { force: true });
    await rm(tokenFile, { force: true });
  };
}

/** Set with `test.use({ ... })`. */
export interface FakeHostFixtureOptions {
  /** The app's backend `appName` (createApp's `backend.appName`): names the discovery folder Main reads. */
  readonly appName: string | undefined;
  /** The FakeHost's methods, state and so on. A token is generated when none is given. */
  readonly fakeHostOptions: FakeHostOptions;
}

export interface FakeHostFixtures {
  /** A started FakeHost the app's Main reuses as its backend; started and discovered before the app launches. */
  readonly fakeHost: FakeHost;
}

/**
 * The launch fixtures plus `fakeHost`: the app talks to a scripted FakeHost found through Main's normal discovery
 * (no test-only switch in Main).
 *
 *   test.use({ appPath: '.', appName: 'Gallery', fakeHostOptions: { state: { 'gallery.items': [] } } });
 *   test('lists', async ({ window, fakeHost }) => { fakeHost.setState('gallery.items', [...]); ... });
 */
export const testWithFakeHost = test.extend<FakeHostFixtureOptions & FakeHostFixtures>({
  appName: [undefined, { option: true }],
  fakeHostOptions: [{}, { option: true }],
  fakeHost: async ({ appName, fakeHostOptions, appFolders }, use) => {
    if (!appName) {
      throw new Error("fakeHost needs test.use({ appName }): the backend's appName, whose discovery folder Main reads.");
    }
    const token = fakeHostOptions.token ?? randomBytes(32).toString('base64url');
    const host = await new FakeHost({ ...fakeHostOptions, token }).start();
    try {
      const remove = await writeFakeHostDiscovery(discoveryFolderIn(appFolders, appName), host, fakeHostOptions);
      try {
        await use(host);
      } finally {
        await remove();
      }
    } finally {
      await host.stop();
    }
  },
  // Naming fakeHost makes Playwright set the host up before the app's environment is used.
  appEnv: async ({ fakeHost: _fakeHost, appEnv }, use) => {
    await use(appEnv);
  },
});
