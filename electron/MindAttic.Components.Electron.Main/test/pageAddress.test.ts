// What a log line shows of a page's address (M.COMP-T765). Run only when the owner asks (golden rule):
// npm test -w @mindattic/electron-main, after a build.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pageAddress, withPageAddresses } from "../dist/log/pageAddress.js";

test("an address keeps its scheme, host and path only", () => {
  assert.equal(pageAddress("https://user:pass@example.com:8443/sign/in?code=abc#id_token=def"), "https://example.com:8443/sign/in");
  assert.equal(pageAddress("https://example.com?code=abc"), "https://example.com/");
  assert.equal(pageAddress("app://gallery/index.html#/about?key=abc"), "app://gallery/index.html");
  assert.equal(pageAddress("file:///C:/site/index.html?code=abc"), "file:///C:/site/index.html");
  assert.equal(pageAddress("about:blank#abc"), "about:blank");
});

test("an address that holds its content gives its scheme only", () => {
  assert.equal(pageAddress("data:text/html,<p>abc</p>"), "data:");
  assert.equal(pageAddress("blob:https://example.com/0f3a"), "blob:");
  assert.equal(pageAddress("javascript:open('abc')"), "javascript:");
  assert.equal(pageAddress("mailto:someone@example.com"), "mailto:");
});

test("an address that does not parse is not repeated", () => {
  assert.equal(pageAddress("https://?code=abc"), "an address that is not valid");
  assert.equal(pageAddress(""), "an empty address");
});

test("addresses inside text are cut the same way", () => {
  assert.equal(
    withPageAddresses("ERR_FAILED (-2) loading 'https://user:pass@example.com/a?code=abc#def'"),
    "ERR_FAILED (-2) loading 'https://example.com/a'",
  );
  assert.equal(withPageAddresses("Refused to load blob:https://example.com/0f3a now"), "Refused to load blob: now");
  assert.equal(withPageAddresses('image "data:image/png;base64,iVBOR" failed'), 'image "data:" failed');
  assert.equal(withPageAddresses("See https://a.com/x?code=1, then https://b.com/y#2."), "See https://a.com/x, then https://b.com/y.");
});

test("a stack frame keeps its line and column", () => {
  assert.equal(withPageAddresses("at f (http://localhost:5173/src/a.tsx?t=17:10:5)"), "at f (http://localhost:5173/src/a.tsx:10:5)");
  const frame = "at g (file:///C:/app/node_modules/@mindattic/x.js:3:9)";
  assert.equal(withPageAddresses(frame), frame);
});

test("text without an address is unchanged", () => {
  for (const text of ["", "data: 42", "{data:1, b:2}", "someone@example.com asked: why?"]) assert.equal(withPageAddresses(text), text);
});
