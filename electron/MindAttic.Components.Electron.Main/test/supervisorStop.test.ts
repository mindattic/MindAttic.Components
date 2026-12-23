// Quitting while the backend is still starting (M.COMP-T742). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

// The supervisor's bridge client comes from a package that also imports Electron, which plain Node does not have.
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "electron"
      ? { url: "data:text/javascript,export const app = { isPackaged: false, getAppPath: () => process.cwd() }, MessageChannelMain = undefined;", shortCircuit: true }
      : next(specifier, context),
});
const { BackendSupervisor } = await import("../dist/backend/supervisor.js");

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function until(done: () => boolean): Promise<boolean> {
  for (let i = 0; i < 100 && !done(); i++) await sleep(50);
  return done();
}

test("stopping during startup ends the backend that has no discovery file yet", async () => {
  const folder = mkdtempSync(join(tmpdir(), "supervisor-stop-"));
  const pidFile = join(folder, "pid");
  // Stands in for a slow backend: it says its pid and never writes a discovery file.
  const script = `require("fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000);`;
  const supervisor = new BackendSupervisor(
    { appName: "SupervisorStopTest", exe: process.execPath, args: ["-e", script], discoveryFolder: folder },
    () => undefined,
  );
  let pid = 0;
  try {
    const started = supervisor.start();
    started.catch(() => undefined);
    assert.ok(await until(() => existsSync(pidFile) && readFileSync(pidFile, "utf8") !== ""));
    pid = Number(readFileSync(pidFile, "utf8"));

    await supervisor.stop();

    await assert.rejects(started);
    assert.equal(supervisor.state, "stopped");
    assert.ok(await until(() => !isAlive(pid)), "the backend is still running");
  } finally {
    if (pid && isAlive(pid)) process.kill(pid);
    rmSync(folder, { recursive: true, force: true });
  }
});
