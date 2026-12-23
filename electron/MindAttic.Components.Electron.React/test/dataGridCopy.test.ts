// The DataGrid's copied text (M.COMP-T750). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-react, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { rowsToText, spanToText } from "../dist/rich/DataGrid/copyText.js";

const columns = [
  { key: "name", header: "Name" },
  { key: "pid", header: "PID", type: "number", format: (v: unknown) => `#${String(v)}` },
  { key: "ok", header: "OK", type: "boolean" },
] as const;
const rows = [
  { name: "a.exe", pid: 1, ok: true },
  { name: "b.exe", pid: 2, ok: false },
  { name: "c.exe", pid: 3, ok: true },
];

test("rows copy as one line each with tabs between the cells' shown text", () => {
  assert.equal(rowsToText(rows.slice(0, 2), columns), "a.exe\t#1\tYes\r\nb.exe\t#2\tNo");
});

test("columns copy in the order given, and an empty value keeps its place", () => {
  assert.equal(rowsToText([{ name: null, pid: 1, ok: true }], [columns[2], columns[0], columns[1]]), "Yes\t\t#1");
});

test("a value with a tab, a line break or a leading quote is quoted", () => {
  const one = [columns[0]];
  assert.equal(rowsToText([{ name: 'x\ty "z"' }], one), '"x\ty ""z"""');
  assert.equal(rowsToText([{ name: "x\ny" }], one), '"x\ny"');
  assert.equal(rowsToText([{ name: '"x" y' }], one), '"""x"" y"');
  assert.equal(rowsToText([{ name: 'x "y"' }], one), 'x "y"');
});

test("a text selection across cells copies them in reading order", () => {
  assert.equal(spanToText(rows, columns, { row: 0, column: 0 }, { row: 0, column: 1 }), "a.exe\t#1");
  assert.equal(spanToText(rows, columns, { row: 0, column: 2 }, { row: 2, column: 0 }), "Yes\r\nb.exe\t#2\tNo\r\nc.exe");
});
