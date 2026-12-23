// The user's own arguments out of a command line (M.COMP-T756). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { userArgv } from "../dist/userArgv.js";

const none = new Set<string>();

test("a packaged start keeps paths and the app's switches in the order typed", () => {
  const typed = ["D:\\Pics", "--slideshow", "3s", "D:\\More"];
  assert.deepEqual(userArgv(["Viewer.exe", ...typed], false, none), typed);
});

test("an unpacked start leaves out everything up to the app path", () => {
  const argv = ["electron.exe", "-r", "loader.js", "--inspect=0", ".", "--user-data-dir=C:\\t", "D:\\Pics"];
  assert.deepEqual(userArgv(argv, true, none), ["D:\\Pics"]);
});

test("the tour and runtime switches are left out", () => {
  const argv = ["Viewer.exe", "--tour", "--remote-debugging-port=9222", "--no-sandbox", "--lang=de", "a.png"];
  assert.deepEqual(userArgv(argv, false, none), ["a.png"]);
});

test("a mapped switch, a spaced value and everything after -- stay", () => {
  const typed = ["--lang=de", "--log-file", "a.log", "--", "--tour"];
  assert.deepEqual(userArgv(["Viewer.exe", ...typed], false, new Set(["--lang"])), typed);
});
