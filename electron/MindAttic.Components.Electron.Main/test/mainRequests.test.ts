// Host-to-main requests (M.COMP-T716). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";

// The bridge's main entry also imports Electron, which plain Node does not have.
registerHooks({
  resolve: (specifier, context, next) =>
    specifier === "electron"
      ? { url: "data:text/javascript,export const app = {}, MessageChannelMain = undefined;", shortCircuit: true }
      : next(specifier, context),
});
const { assertMainRequests, MainRequestRegistry } = await import("../dist/backend/mainRequests.js");
const { withHelloToken } = await import("@mindattic/electron-bridge/main");

const context = (method: string, backend = "default") => ({ backend, method, signal: new AbortController().signal, window: undefined });

test("only the methods registered for the backend are answered", async () => {
  const registry = new MainRequestRegistry();
  registry.addAll({ "gallery.file.pick": () => "a.png", "gallery.other": { backend: "other", handle: () => 1 } });

  assert.equal(await registry.answer({}, context("gallery.file.pick")), "a.png");
  await assert.rejects(registry.answer({}, context("gallery.nope")), { code: "methodNotFound" });
  await assert.rejects(registry.answer({}, context("gallery.other")), { code: "methodNotFound" });
  assert.throws(() => { registry.add("default", "gallery.file.pick", () => 1); });
});

test("reserved names and unsupervised backends are refused at start", () => {
  const supervised = (name: string) => name === "default";
  assertMainRequests({ "gallery.file.pick": () => 1 }, supervised);
  assert.throws(() => { assertMainRequests({ "main.media.set": () => 1 }, supervised); });
  assert.throws(() => { assertMainRequests({ pick: () => 1 }, supervised); });
  assert.throws(() => { assertMainRequests({ "gallery.x": { backend: "node", handle: () => 1 } }, supervised); });
});

test("the relay removes main.requests from a renderer's hello", () => {
  const hello = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "session.hello", params: { capabilities: ["cancel", "main.requests"] } });
  const sent = JSON.parse(withHelloToken(hello, "t")) as { params: { token: string; capabilities: string[] } };
  assert.deepEqual(sent.params, { capabilities: ["cancel"], token: "t" });
});
