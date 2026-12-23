// Relaunching while the previous process is still going away (M.COMP-T747). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { holderIsLeaving, takeLock, writeInstance } from "../dist/instanceFile.js";

/** takeLock against a lock that comes free on request number `freeAt`, held by an instance that is leaving or not. */
function attempt(freeAt: number, leaving: boolean, timeoutMs = 10_000): { result: string; requests: number } {
  let time = 0;
  let requests = 0;
  const result = takeLock({
    request: () => ++requests >= freeAt,
    isHolderLeaving: () => leaving,
    sleep: (ms) => { time += ms; },
    now: () => time,
    timeoutMs,
  });
  return { result, requests };
}

test("a free lock is taken at once", () => {
  assert.deepEqual(attempt(1, false), { result: "held", requests: 1 });
});

test("a live instance is asked once, so it gets the command line once", () => {
  assert.deepEqual(attempt(Infinity, false), { result: "running", requests: 1 });
});

test("a leaving instance's lock is waited for", () => {
  assert.deepEqual(attempt(4, true), { result: "held", requests: 4 });
});

test("a lock that is never released is given up on", () => {
  assert.equal(attempt(Infinity, true, 2_000).result, "stuck");
});

test("the holder is leaving once it says so or its process is dead, and not when the file can't be read", () => {
  const folder = mkdtempSync(join(tmpdir(), "instance-file-"));
  const file = join(folder, "instance.json");
  try {
    assert.equal(holderIsLeaving(file, () => false), false);
    writeInstance(file, 42, false);
    assert.equal(holderIsLeaving(file, (pid) => pid === 42), false);
    assert.equal(holderIsLeaving(file, () => false), true);
    writeInstance(file, 42, true);
    assert.equal(holderIsLeaving(file, () => true), true);
    writeFileSync(file, "{");
    assert.equal(holderIsLeaving(file, () => false), false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
