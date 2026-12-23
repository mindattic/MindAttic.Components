// The ListView grid's columns and arrow keys (M.COMP-T711). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-react, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { gridColumns, gridNavigation } from "../dist/controls/ListView/listGrid.js";

/** `count` options, those at `disabled` disabled. */
const cells = (count: number, ...disabled: number[]) =>
  Array.from({ length: count }, (_, i) => ({ value: String(i), label: String(i), disabled: disabled.includes(i) }));

test("as many whole cells as fit make a row, and never none", () => {
  assert.equal(gridColumns(449, 150), 2);
  assert.equal(gridColumns(450, 150), 3);
  assert.equal(gridColumns(100, 150), 1);
  assert.equal(gridColumns(0, 150), 1);
});

test("left and right move by cell, across row ends, and skip disabled cells", () => {
  assert.equal(gridNavigation(cells(10), 3, "ArrowRight", 4, 2), 4);
  assert.equal(gridNavigation(cells(10), 4, "ArrowLeft", 4, 2), 3);
  assert.equal(gridNavigation(cells(10, 4), 3, "ArrowRight", 4, 2), 5);
  assert.equal(gridNavigation(cells(10), 9, "ArrowRight", 4, 2), 9);
});

test("up and down keep the column and skip disabled cells", () => {
  assert.equal(gridNavigation(cells(12), 1, "ArrowDown", 4, 2), 5);
  assert.equal(gridNavigation(cells(12), 5, "ArrowUp", 4, 2), 1);
  assert.equal(gridNavigation(cells(12, 5), 1, "ArrowDown", 4, 2), 9);
  assert.equal(gridNavigation(cells(12), 1, "ArrowUp", 4, 2), 1);
});

test("down into a short last row lands on its last cell, then stays", () => {
  assert.equal(gridNavigation(cells(10), 7, "ArrowDown", 4, 2), 9);
  assert.equal(gridNavigation(cells(10), 9, "ArrowDown", 4, 2), 9);
});

test("page keys move by rows; Home and End reach the ends; no active cell starts at the first", () => {
  assert.equal(gridNavigation(cells(40), 1, "PageDown", 4, 3), 13);
  assert.equal(gridNavigation(cells(40), 13, "PageUp", 4, 3), 1);
  assert.equal(gridNavigation(cells(40), 13, "Home", 4, 3), 0);
  assert.equal(gridNavigation(cells(40), 13, "End", 4, 3), 39);
  assert.equal(gridNavigation(cells(40), -1, "ArrowDown", 4, 3), 0);
  assert.equal(gridNavigation(cells(40), 0, "x", 4, 3), undefined);
});
