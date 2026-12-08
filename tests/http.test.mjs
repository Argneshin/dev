import test from "node:test";
import assert from "node:assert/strict";
import { readLimitedJson, readLimitedText, maxDepth, jsonBytes, BodyTooLargeError, BodyInvalidError } from "../src/http.js";

const req = (body, headers) =>
  new Request("https://example.test/x", {
    method: "POST",
    headers: Object.assign({ "content-type": "application/json" }, headers || {}),
    body: body === undefined ? undefined : body
  });

test("a small JSON body is parsed", async () => {
  assert.deepEqual(await readLimitedJson(req('{"a":1}'), 1024), { a: 1 });
});

test("an empty body is an empty object, not a parse error", async () => {
  assert.deepEqual(await readLimitedJson(req(""), 1024), {});
});

test("a declared length over the limit is refused before the body is read", async () => {
  await assert.rejects(() => readLimitedText(req("x".repeat(10), { "content-length": "999999" }), 100), BodyTooLargeError);
});

test("a body longer than the limit is refused even without a truthful header", async () => {
  await assert.rejects(() => readLimitedText(req("x".repeat(2000)), 100), BodyTooLargeError);
});

test("invalid JSON is a 400-class error, not a crash", async () => {
  await assert.rejects(() => readLimitedJson(req("{nope"), 1024), BodyInvalidError);
});

test("maxDepth measures nesting and stops at the limit", () => {
  assert.equal(maxDepth({ a: 1 }), 2);
  assert.equal(maxDepth({ a: { b: { c: 1 } } }), 4);
  assert.ok(maxDepth({ a: { b: { c: { d: { e: 1 } } } } }, 3) > 3);
  assert.equal(maxDepth(null), 1);
});

test("jsonBytes measures the serialised argument list", () => {
  assert.equal(jsonBytes({ a: "b" }), 9);
});
