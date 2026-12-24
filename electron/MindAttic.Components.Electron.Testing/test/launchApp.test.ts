// A test launch's environment keeps the app out of the real user profile. Nothing is launched here. Run only when the
// owner asks (golden rule): npm test -w @mindattic/electron-testing, after a build.
import assert from 'node:assert/strict';
import { mkdirSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { appEnvironment, createAppFolders, removeAppFolders, type AppFolders } from '../dist/playwright/launchApp.js';

let folders: AppFolders;
before(async () => {
  folders = await createAppFolders();
});
after(() => removeAppFolders(folders));

void test('the whole profile moves together, into folders that exist', () => {
  const env = appEnvironment(folders);
  const home = join(folders.root, 'home');
  assert.equal(env.USERPROFILE, home);
  assert.equal(env.HOME, home);
  assert.equal(env.APPDATA, join(home, 'AppData', 'Roaming'));
  assert.equal(env.LOCALAPPDATA, join(home, 'AppData', 'Local'));
  assert.equal(env.LOCALAPPDATA, folders.localAppData);
  assert.equal(env.TEMP, join(home, 'AppData', 'Local', 'Temp'));
  assert.equal(env.TMP, env.TEMP);
  assert.equal(env.MINDATTIC_VAULT_ROAMING_ROOT, folders.roaming);
  for (const folder of [env.APPDATA, env.LOCALAPPDATA, env.TEMP, join(home, 'Documents')]) {
    assert.ok(statSync(folder).isDirectory(), folder);
  }
});

void test('HOMEDRIVE and HOMEPATH name the moved home', { skip: process.platform !== 'win32' }, () => {
  const env = appEnvironment(folders);
  assert.equal(`${env.HOMEDRIVE ?? ''}${env.HOMEPATH ?? ''}`, env.USERPROFILE);
});

void test("a spec's own profile and temp folder win, and <root>/temp is left for it to make", () => {
  const temp = join(folders.root, 'temp');
  mkdirSync(temp); // Throws if createAppFolders made it.
  const env = appEnvironment(folders, { USERPROFILE: join(folders.root, 'home'), TEMP: temp, TMP: temp });
  assert.equal(env.TEMP, temp);
  assert.equal(env.TMP, temp);
});

void test('a variable in another case replaces the isolated one', { skip: process.platform !== 'win32' }, () => {
  const temp = join(folders.root, 'other-temp');
  const env = appEnvironment(folders, { Temp: temp });
  assert.deepEqual(
    Object.entries(env).filter(([name]) => name.toUpperCase() === 'TEMP'),
    [['TEMP', temp]],
  );
});

void test('a folder in the real profile is refused by name', () => {
  assert.throws(() => appEnvironment(folders, { USERPROFILE: homedir() }), /not launched.*USERPROFILE/);
  assert.throws(() => appEnvironment(folders, { APPDATA: join(homedir(), 'not', 'there') }), /APPDATA/);
  assert.throws(() => appEnvironment({ ...folders, localAppData: join(homedir(), 'data') }), /LOCALAPPDATA/);
  assert.throws(() => appEnvironment({ ...folders, userData: join(homedir(), 'data') }), /folders\.userData/);
});

void test('the shared temp folder itself and an empty variable are refused', () => {
  assert.throws(() => appEnvironment(folders, { TEMP: tmpdir() }), /TEMP/);
  assert.throws(() => appEnvironment(folders, { LOCALAPPDATA: '' }), /LOCALAPPDATA \(empty\)/);
});
