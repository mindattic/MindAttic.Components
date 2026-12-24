// Waiting for a backend that starts slowly (M.COMP-T766). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { DEFAULT_DISCOVERY_TIMEOUT_MS, spawnBackend, type SpawnBackendOptions } from "../dist/backend/spawnBackend.js";

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Says its pid, then writes its token and discovery files after `readyMs`; without it, it never does. */
function backendScript(folder: string, readyMs?: number): string {
  const ready = `
    const token = process.env.MINDATTIC_UIHOST_TOKEN;
    fs.writeFileSync(path.join(folder, "uihost.token"), token);
    fs.writeFileSync(path.join(folder, "uihost.json"), JSON.stringify({
      protocolVersion: 1, minProtocolVersion: 1, host: "Slow", hostVersion: "1.0.0", pid: process.pid, port: 1234,
      startedAt: new Date().toISOString(), epoch: "e",
      tokenHash: "sha256:" + require("crypto").createHash("sha256").update(token).digest("hex"),
    }));`;
  return `const fs = require("fs"), path = require("path"), folder = ${JSON.stringify(folder)};
    fs.writeFileSync(path.join(folder, "pid"), String(process.pid));
    setInterval(() => {}, 1000);
    ${readyMs === undefined ? "" : `setTimeout(() => {${ready}}, ${String(readyMs)});`}`;
}

async function inFolder(run: (folder: string, options: (script: string) => SpawnBackendOptions) => Promise<void>): Promise<void> {
  const folder = mkdtempSync(join(tmpdir(), "spawn-backend-"));
  try {
    await run(folder, (script) => ({ appName: "SpawnBackendTest", exe: process.execPath, args: ["-e", script], folder }));
  } finally {
    const pidFile = join(folder, "pid");
    const pid = existsSync(pidFile) ? Number(readFileSync(pidFile, "utf8")) : 0;
    if (pid && isAlive(pid)) process.kill(pid);
    rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
}

test("a backend that is alive gets minutes to start", () => {
  assert.ok(DEFAULT_DISCOVERY_TIMEOUT_MS >= 120_000);
});

test("a slow backend is waited for, past a stale discovery file from an earlier run", () =>
  inFolder(async (folder, options) => {
    writeFileSync(join(folder, "uihost.token"), "old");
    writeFileSync(
      join(folder, "uihost.json"),
      JSON.stringify({ protocolVersion: 1, minProtocolVersion: 1, host: "Old", hostVersion: "1", pid: process.pid, port: 1, startedAt: "", epoch: "", tokenHash: "sha256:old" }),
    );
    const spawned = await spawnBackend(options(backendScript(folder, 1_500)));
    assert.equal(spawned.discovery.pid, spawned.child.pid);
    assert.equal(spawned.discovery.host, "Slow");
    assert.ok(isAlive(spawned.discovery.pid));
  }));

test("a backend that exits fails at once with its exit code", () =>
  inFolder(async (_folder, options) => {
    const started = Date.now();
    await assert.rejects(spawnBackend(options("process.exit(3)")), /exited before it was ready \(code 3\)/);
    assert.ok(Date.now() - started < 30_000);
  }));

test("an exe that is missing fails at once", () =>
  inFolder(async (folder, options) => {
    await assert.rejects(spawnBackend({ ...options(""), exe: join(folder, "missing.exe") }), /could not start/);
  }));

test("one that misses the app's own limit is gone before the start fails", () =>
  inFolder(async (folder, options) => {
    await assert.rejects(spawnBackend({ ...options(backendScript(folder)), discoveryTimeoutMs: 3_000 }), /within 3 s/);
    assert.ok(!isAlive(Number(readFileSync(join(folder, "pid"), "utf8"))));
  }));
