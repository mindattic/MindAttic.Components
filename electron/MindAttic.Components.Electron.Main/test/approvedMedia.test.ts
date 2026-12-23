// Approved media folders (M.COMP-T757): what Main serves by path, and what it must refuse. Run only when the owner asks
// (golden rule): npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { mediaFilePath, mediaUrl } from "@mindattic/electron-bridge";
import { ApprovedMedia, mediaFileOf, parseMediaPath } from "../dist/approvedMedia.js";

const windows = process.platform === "win32";
const windowsOnly = { skip: !windows };

const base = realpathSync.native(mkdtempSync(join(tmpdir(), "approved-media-")));
after(() => { rmSync(base, { recursive: true, force: true }); });
const file = (...names: string[]): string => {
  const path = join(base, ...names);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, "x");
  return path;
};
const picture = file("Pictures of mine", "sub", "a.png");
const sibling = file("Pictures of mine2", "b.png");
const secret = file("secret", "s.txt");
const pics = join(base, "Pictures of mine");

async function approving(folders: string[], files: string[] = []): Promise<ApprovedMedia> {
  const media = new ApprovedMedia();
  assert.deepEqual(await media.replace({ revision: 1, folders, files }), { refused: [] });
  return media;
}

test("nothing is served until a folder is approved, then only what lies in it", async () => {
  assert.equal(await new ApprovedMedia().resolve(picture), undefined);
  const media = await approving([pics]);
  assert.equal(await media.resolve(picture), picture);
  assert.equal(await media.resolve(secret), undefined);
});

test("whole names are compared: a folder does not cover its longer-named sibling", async () => {
  const media = await approving([pics]);
  assert.equal(await media.resolve(sibling), undefined);
  assert.equal(await (await approving([`${pics}/`])).resolve(sibling), undefined);
});

test("a single file approves itself and nothing beside or below it", async () => {
  const other = file("Pictures of mine", "sub", "a.png2");
  const media = await approving([], [picture]);
  assert.equal(await media.resolve(picture), picture);
  assert.equal(await media.resolve(other), undefined);
});

test(".. is resolved before the comparison", async () => {
  const media = await approving([pics]);
  assert.equal(await media.resolve(`${pics}/../secret/s.txt`), undefined);
  assert.equal(await media.resolve(`${pics}/sub/../../secret/s.txt`), undefined);
  assert.equal(await media.resolve(`${pics}/sub/../sub/a.png`), picture);
  assert.equal(await media.resolve("secret/s.txt"), undefined);
});

test("a link or junction out of an approved folder is refused, and one into it is served", async () => {
  symlinkSync(join(base, "secret"), join(pics, "out"), "junction");
  symlinkSync(pics, join(base, "in"), "junction");
  const media = await approving([pics]);
  assert.equal(await media.resolve(join(pics, "out", "s.txt")), undefined);
  assert.equal(await media.resolve(join(base, "in", "sub", "a.png")), picture);
  // Approving through a junction approves the folder it leads to.
  assert.equal(await (await approving([join(base, "in")])).resolve(picture), picture);
});

test("a symbolic link to a file outside is refused", async (t) => {
  const link = join(pics, "link.txt");
  try {
    symlinkSync(secret, link, "file");
  } catch {
    t.skip("this account may not make symbolic links");
    return;
  }
  assert.equal(await (await approving([pics])).resolve(link), undefined);
});

test("8.3 short names are resolved", windowsOnly, async (t) => {
  const short = (path: string): string =>
    spawnSync("cmd.exe", ["/d", "/s", "/c", `"for %I in ("${path}") do @echo %~sI"`], { encoding: "utf8", windowsVerbatimArguments: true }).stdout.trim();
  const shortSibling = short(join(base, "Pictures of mine2"));
  const shortPics = short(pics);
  if (!shortPics.includes("~") || !shortSibling.includes("~")) {
    t.skip("this volume keeps no short names");
    return;
  }
  const media = await approving([pics]);
  assert.equal(await media.resolve(`${shortPics}\\sub\\a.png`), picture);
  assert.equal(await media.resolve(`${shortSibling}\\b.png`), undefined);
  assert.equal(await (await approving([shortPics])).resolve(picture), picture);
});

test("letter case does not matter for a name the disk holds", windowsOnly, async () => {
  const media = await approving([pics.toUpperCase()]);
  assert.equal(await media.resolve(picture.toLowerCase()), picture);
  assert.equal(await media.resolve(secret.toUpperCase()), undefined);
});

test("alternate data streams are refused", windowsOnly, async () => {
  writeFileSync(`${picture}:hidden`, "y");
  const media = await approving([pics]);
  for (const stream of [":hidden", ":hidden:$DATA", "::$DATA"]) assert.equal(await media.resolve(picture + stream), undefined);
  assert.equal(await media.resolve(`${pics}:$I30:$INDEX_ALLOCATION\\sub\\a.png`), undefined);
  assert.deepEqual(await media.replace({ revision: 2, folders: [], files: [`${picture}:hidden`] }), { refused: [`${picture}:hidden`] });
});

test("device paths and device names are refused", windowsOnly, async () => {
  const media = await approving([pics]);
  for (const prefix of ["\\\\?\\", "\\\\.\\", "\\??\\", "//?/", "//./", "\\\\?\\GLOBALROOT\\??\\"]) {
    assert.equal(parseMediaPath(prefix + picture), undefined, prefix);
    assert.equal(await media.resolve(prefix + picture), undefined, prefix);
    assert.deepEqual(await new ApprovedMedia().replace({ revision: 1, folders: [prefix + pics], files: [] }), { refused: [prefix + pics] });
  }
  for (const name of ["NUL", "con", "COM1.txt", "aux.png", "a.png.", "a.png ", "a?.png", "a\0.png"]) {
    assert.equal(parseMediaPath(`${pics}\\${name}`), undefined, name);
  }
  for (const path of ["C:a.png", "\\Pics\\a.png", "Pics\\a.png", "", "\\\\server"]) assert.equal(parseMediaPath(path), undefined, path);
});

test("network paths compare by share, with names that need encoding", windowsOnly, async () => {
  const share = parseMediaPath("\\\\Server\\Share\\Pics");
  const key = (path: string): string => parseMediaPath(path)?.key ?? "";
  assert.ok(share);
  assert.ok(key("\\\\server\\share\\Pics\\été #1 100%.png").startsWith(share.key));
  assert.ok(!key("\\\\server\\share\\Pics2\\a.png").startsWith(share.key));
  assert.ok(!key("\\\\server\\share2\\Pics\\a.png").startsWith(share.key));
  // `..` never climbs out of the share, and a share nobody approved is refused before its server is asked.
  assert.equal(parseMediaPath("\\\\server\\share\\..\\..\\other\\x")?.path, "\\\\server\\share\\other\\x");
  assert.equal(await (await approving([pics])).resolve("\\\\server.invalid\\share\\a.png"), undefined);
});

test("a new list drops what it leaves out, a late one changes nothing, and clear() empties it", async () => {
  const media = await approving([pics]);
  const replacing = media.replace({ revision: 3, folders: [join(base, "secret")], files: [] });
  assert.equal(await media.resolve(picture), undefined);
  await replacing;
  assert.equal(await media.resolve(secret), secret);
  assert.deepEqual(await media.replace({ revision: 2, folders: [pics], files: [] }), { refused: [] });
  assert.equal(await media.resolve(picture), undefined);

  const late = media.replace({ revision: 4, folders: [pics], files: [] });
  media.clear();
  await late;
  assert.equal(await media.resolve(picture), undefined);
  assert.equal(await media.resolve(secret), undefined);
});

test("missing paths and paths of the other kind are refused, and a malformed request is an error", async () => {
  const gone = join(base, "gone");
  const media = new ApprovedMedia();
  const { refused } = await media.replace({ revision: 1, folders: [gone, picture], files: [pics] });
  assert.deepEqual([...refused].sort(), [gone, picture, pics].sort());
  await assert.rejects(media.replace({ revision: 2, folders: "C:\\", files: [] }), { code: "invalidParams" });
  await assert.rejects(media.replace({ folders: [], files: [] }), { code: "invalidParams" });
});

const roundTrip = (path: string): string | undefined => mediaFileOf(new URL(`app://viewer${mediaFilePath(path)}`).pathname);

test("mediaUrl's paths survive a URL", windowsOnly, () => {
  for (const path of ["C:\\Pics\\a b #1 100%.png", "\\\\server\\share\\été\\日本.mp4", "D:\\%2e%2e\\x.png"]) assert.equal(roundTrip(path), path);
  assert.equal(roundTrip("C:/Pics/../x.png"), "C:\\x.png");
  assert.equal(roundTrip("C:\\..\\..\\x.png"), "C:\\x.png");
  assert.equal(roundTrip("\\\\server\\share\\..\\..\\x.png"), "\\\\server\\share\\x.png");
});

test("mediaUrl's POSIX paths survive a URL", { skip: windows }, () => {
  assert.equal(roundTrip("/home/me/a b #1.png"), "/home/me/a b #1.png");
});

test("a request path with an encoded separator names no file", () => {
  for (const path of ["C%3A/Pics%5C..%5Csecret", "C%3A/Pics%2F..%2Fsecret", "unc/server%5Cshare/a", "C%3A/%", "C%3A//a", "", "x/a"]) {
    assert.equal(mediaFileOf(`/media-file/${path}`), undefined, path);
  }
});

test("mediaUrl needs an absolute path and an app that serves approved media", () => {
  assert.throws(() => mediaUrl("C:\\Pics\\a.png"), /approvedMedia/);
  for (const path of ["a.png", "C:a.png", "\\\\?\\C:\\a.png", "\\\\.\\C:\\a.png"]) assert.throws(() => mediaFilePath(path), path);
  const page = globalThis as { mindattic?: unknown };
  page.mindattic = { mediaOrigin: "app://viewer" };
  try {
    assert.equal(mediaUrl("C:\\Pics\\a b.png"), "app://viewer/media-file/C%3A/Pics/a%20b.png");
  } finally {
    delete page.mindattic;
  }
});
