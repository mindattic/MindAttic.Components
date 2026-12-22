// A renderer's notification request (M.COMP-T723). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseNotificationRequest } from "../dist/desktop/notificationRequest.js";

test("a command id is kept", () => {
  assert.deepEqual(parseNotificationRequest({ title: "Done", body: "3 steps", command: "open-last-run" }), {
    title: "Done",
    body: "3 steps",
    command: "open-last-run",
  });
});

test("without a command the request is as before", () => {
  assert.deepEqual(parseNotificationRequest({ title: "Done" }), { title: "Done", body: "" });
  assert.deepEqual(parseNotificationRequest({ title: "Done", link: "x://a" }), { title: "Done", body: "", link: "x://a" });
});

test("a link and a command together are refused", () => {
  assert.throws(() => parseNotificationRequest({ title: "Done", link: "x://a", command: "open" }), /not both/);
});

test("a command that is not a command id is refused", () => {
  for (const command of ["", 7, null, "x".repeat(513)]) {
    assert.throws(() => parseNotificationRequest({ title: "Done", command }), /command id/);
  }
});
