// Media roots are readable from the dev server's origin and no other (M.COMP-T730). Run only when the owner asks
// (golden rule): npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { mediaHeaders } from "../dist/mediaHeaders.js";

test("a built app's media names no other origin", () => {
  assert.equal(mediaHeaders()["Access-Control-Allow-Origin"], undefined);
});

test("in dev only the dev server's origin may read media, and the files stay sandboxed", () => {
  const headers = mediaHeaders("http://localhost:5173");
  assert.equal(headers["Access-Control-Allow-Origin"], "http://localhost:5173");
  assert.match(headers["Content-Security-Policy"] ?? "", /sandbox/);
});
