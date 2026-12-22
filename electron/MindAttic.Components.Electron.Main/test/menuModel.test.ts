// The tray's double-click command id (M.COMP-T722). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { commandId } from "../dist/menus/menuModel.js";

test("text is a command id", () => {
  assert.equal(commandId("run-unstuck-now"), "run-unstuck-now");
});

test("null, empty, too long and other types are none", () => {
  for (const raw of [null, undefined, "", "x".repeat(513), 7, { id: "run" }]) assert.equal(commandId(raw), undefined);
});
