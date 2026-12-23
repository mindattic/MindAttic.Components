// What `mindattic-electron dev` hands the app (M.COMP-T745). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-build, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDevArgs } from "../dist/cli/devArgs.js";

test("no arguments: the current folder and nothing for the app", () => {
  assert.deepEqual(parseDevArgs([]), { folder: undefined, appArgs: [] });
});

test("options go to the app as typed, with or without --", () => {
  const appArgs = ["--tour", "--game-repo=C:\\My Games\\copy", "--screenshot", "out.png"];
  assert.deepEqual(parseDevArgs(appArgs), { folder: undefined, appArgs });
  assert.deepEqual(parseDevArgs(["--", ...appArgs]), { folder: undefined, appArgs });
});

test("a leading folder is the app folder, not an app argument", () => {
  assert.deepEqual(parseDevArgs(["apps/one"]), { folder: "apps/one", appArgs: [] });
  assert.deepEqual(parseDevArgs(["apps/one", "--tour"]), { folder: "apps/one", appArgs: ["--tour"] });
  assert.deepEqual(parseDevArgs(["apps/one", "--", "file.txt"]), { folder: "apps/one", appArgs: ["file.txt"] });
});

test("only the first -- is dropped, and the CLI's own option names still reach the app", () => {
  assert.deepEqual(parseDevArgs(["--", "file.txt", "--", "--out", "x"]), {
    folder: undefined,
    appArgs: ["file.txt", "--", "--out", "x"],
  });
});
