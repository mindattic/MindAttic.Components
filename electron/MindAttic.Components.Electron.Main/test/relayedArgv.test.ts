// A second launch's command line keeps its order (M.COMP-T715). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { relayedArgv } from "../dist/relayedArgv.js";

const reordered = ["app.exe", "--ticket", "--list", "T1"];

test("the command line sent with the lock request is used as typed", () => {
  const typed = ["app.exe", "--ticket", "T1", "--list"];
  assert.deepEqual(relayedArgv({ argv: typed }, reordered), typed);
});

test("without a usable one the event's own argv is used", () => {
  for (const data of [undefined, null, "x", {}, { argv: "x" }, { argv: ["app.exe", 1] }]) {
    assert.deepEqual(relayedArgv(data, reordered), reordered);
  }
});
