// The main window's mode (M.COMP-T721). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveMainWindowMode } from "../dist/windows/windowMode.js";

test("a normal app shows its window, closes it and quits with it", () => {
  const normal = { show: true, hideOnClose: false, quitOnAllClosed: true, showOnSecondInstance: true };
  assert.deepEqual(resolveMainWindowMode(undefined), normal);
  assert.deepEqual(resolveMainWindowMode({ width: 380, alwaysOnTop: true }), normal);
});

test("a tray app starts hidden, hides on close and outlives its windows", () => {
  assert.deepEqual(resolveMainWindowMode({ show: false, hideOnClose: true }), {
    show: false,
    hideOnClose: true,
    quitOnAllClosed: false,
    showOnSecondInstance: false,
  });
});

test("either option alone keeps the app running with no visible window", () => {
  assert.equal(resolveMainWindowMode({ show: false }).quitOnAllClosed, false);
  assert.equal(resolveMainWindowMode({ hideOnClose: true }).quitOnAllClosed, false);
  assert.equal(resolveMainWindowMode({ hideOnClose: true }).show, true);
});
