// Which permissions the app's pages get (M.COMP-T754). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { permissionRule } from "../dist/security/permissionRule.js";

const app = "app://gallery";

test("the app's own pages may write to the clipboard without asking for it", () => {
  const grants = permissionRule(app);
  assert.equal(grants("clipboard-sanitized-write", "app://gallery/"), true);
  assert.equal(grants("clipboard-sanitized-write", "app://gallery/index.html#/about"), true);
  assert.equal(permissionRule("http://localhost:5173")("clipboard-sanitized-write", "http://localhost:5173/"), true);
});

test("reading the clipboard and everything else stay denied", () => {
  const grants = permissionRule(app);
  for (const permission of ["clipboard-read", "deprecated-sync-clipboard-read", "media", "geolocation", "notifications", "unknown"]) {
    assert.equal(grants(permission, "app://gallery/"), false, permission);
  }
});

test("another origin gets nothing, even what the app listed", () => {
  const grants = permissionRule(app, ["media"]);
  for (const url of ["https://example.com/", "app://other/", "http://gallery/", "about:blank", "", undefined]) {
    assert.equal(grants("clipboard-sanitized-write", url), false, String(url));
    assert.equal(grants("media", url), false, String(url));
  }
});

test("a listed permission is added to the defaults", () => {
  const grants = permissionRule(app, ["media"]);
  assert.equal(grants("media", "app://gallery/"), true);
  assert.equal(grants("clipboard-sanitized-write", "app://gallery/"), true);
  assert.equal(grants("clipboard-read", "app://gallery/"), false);
});
