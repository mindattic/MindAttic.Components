// Holding a close or quit for the page's answer (M.COMP-T727). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { CloseGuard } from "../dist/windows/closeGuard.js";

function setup(t: TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const events: string[] = [];
  const guard = new CloseGuard({
    timeoutMs: 1000,
    ask: (id, reason) => { events.push(`ask ${String(id)} ${reason}`); },
    show: () => { events.push("show"); },
    proceed: (reason) => { events.push(`proceed ${reason}`); },
    log: () => { events.push("log"); },
  });
  return { guard, events, tick: (ms: number) => { t.mock.timers.tick(ms); } };
}

test("a page without a handler never holds a close", (t) => {
  const { guard, events } = setup(t);
  assert.equal(guard.holds("close"), false);
  guard.setActive(true);
  guard.setActive(false);
  assert.equal(guard.holds("quit"), false);
  assert.deepEqual(events, []);
});

test("close goes on once the page answers, and stay asks again next time", (t) => {
  const { guard, events } = setup(t);
  guard.setActive(true);
  assert.equal(guard.holds("close"), true);
  guard.answer(1, "stay");
  assert.equal(guard.holds("close"), true);
  guard.answer(1, "close");
  guard.answer(2, "close");
  assert.equal(guard.holds("close"), false);
  assert.deepEqual(events, ["ask 1 close", "ask 2 close", "proceed close"]);
});

test("a page that never answers is closed after the time limit", (t) => {
  const { guard, events, tick } = setup(t);
  guard.setActive(true);
  guard.holds("quit");
  tick(999);
  assert.deepEqual(events, ["ask 1 quit"]);
  tick(1);
  assert.deepEqual(events, ["ask 1 quit", "log", "proceed quit"]);
});

test("a question has no time limit, but a page that stops responding does", (t) => {
  const { guard, events, tick } = setup(t);
  guard.setActive(true);
  guard.holds("close");
  guard.answer(1, "hold");
  tick(60_000);
  assert.equal(guard.holds("close"), true);
  guard.answer(1, "hold");
  tick(60_000);
  assert.deepEqual(events, ["ask 1 close", "show", "show", "ask 1 close"]);
  guard.holds("close");
  tick(1000);
  assert.equal(events.at(-1), "proceed close");
});

test("quitting during a close question quits once it is answered", (t) => {
  const { guard, events } = setup(t);
  guard.setActive(true);
  guard.holds("close");
  assert.equal(guard.holds("quit"), true);
  guard.answer(1, "close");
  assert.deepEqual(events, ["ask 1 close", "proceed quit"]);
});

test("a handler that fails keeps the window open once", (t) => {
  const { guard, events } = setup(t);
  guard.setActive(true);
  guard.holds("close");
  guard.answer(1, "failed");
  assert.deepEqual(events, ["ask 1 close", "log"]);
  guard.holds("close");
  guard.answer(2, "failed");
  assert.equal(events.at(-1), "proceed close");
});

test("a crashed page lets a held close go", (t) => {
  const { guard, events } = setup(t);
  guard.setActive(true);
  guard.holds("close");
  guard.pageGone();
  assert.equal(events.at(-1), "proceed close");
});

test("Windows logging off tells the page and never waits", (t) => {
  const { guard, events, tick } = setup(t);
  guard.setActive(true);
  guard.holds("close");
  guard.answer(1, "hold");
  guard.sessionEnding();
  guard.sessionEnded();
  assert.equal(guard.holds("quit"), false);
  tick(60_000);
  assert.deepEqual(events, ["ask 1 close", "show", "ask 2 sessionEnd"]);
});
