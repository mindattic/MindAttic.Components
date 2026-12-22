// The bytes a Range header asks for (M.COMP-T735). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseRange } from "../dist/mediaRange.js";

test("a range is cut to the file", () => {
  assert.deepEqual(parseRange("bytes=0-", 100), { start: 0, end: 99 });
  assert.deepEqual(parseRange("bytes=10-19", 100), { start: 10, end: 19 });
  assert.deepEqual(parseRange("bytes=90-500", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=-10", 100), { start: 90, end: 99 });
  assert.deepEqual(parseRange("bytes=-500", 100), { start: 0, end: 99 });
});

test("a range outside the file can't be answered", () => {
  assert.equal(parseRange("bytes=100-", 100), "unsatisfiable");
  assert.equal(parseRange("bytes=-0", 100), "unsatisfiable");
  assert.equal(parseRange("bytes=0-", 0), "unsatisfiable");
});

test("no range, several ranges or a bad one send the whole file", () => {
  for (const header of [null, "", "bytes=-", "bytes=5-2", "bytes=0-1,4-5", "items=0-1"]) {
    assert.equal(parseRange(header, 100), undefined);
  }
});
