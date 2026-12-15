// Row drag's threshold and drop position (M.COMP-T688). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-react, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_DRAG_THRESHOLD, dropPositionAt, pastDragThreshold } from "../dist/primitives/dragDrop.js";

test("the default threshold is 8 px", () => {
  assert.equal(DEFAULT_DRAG_THRESHOLD, 8);
});

test("a press that moves less than the threshold stays a click", () => {
  assert.equal(pastDragThreshold(100, 100, 100, 100, 8), false);
  assert.equal(pastDragThreshold(100, 100, 104, 104, 8), false);
  assert.equal(pastDragThreshold(100, 100, 100, 107, 8), false);
});

test("a press that moves the threshold or more becomes a drag", () => {
  assert.equal(pastDragThreshold(100, 100, 100, 108, 8), true);
  assert.equal(pastDragThreshold(100, 100, 92, 100, 8), true);
  assert.equal(pastDragThreshold(100, 100, 106, 106, 8), true);
});

test("the threshold is the caller's setting", () => {
  assert.equal(pastDragThreshold(0, 0, 0, 3, 2), true);
  assert.equal(pastDragThreshold(0, 0, 0, 29, 30), false);
  assert.equal(pastDragThreshold(0, 0, 0, 30, 30), true);
});

test("drop position splits a row in halves, or quarters with inside", () => {
  const rect = { top: 0, height: 40 } as DOMRect;
  assert.equal(dropPositionAt(10, rect), "before");
  assert.equal(dropPositionAt(30, rect), "after");
  assert.equal(dropPositionAt(5, rect, true), "before");
  assert.equal(dropPositionAt(20, rect, true), "inside");
  assert.equal(dropPositionAt(35, rect, true), "after");
});
