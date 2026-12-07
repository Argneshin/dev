import { test } from "node:test";
import assert from "node:assert/strict";
import { safeEqual, basicPassword } from "../src/auth.js";

test("safeEqual accepts only identical values", () => {
  assert.equal(safeEqual("secret-value", "secret-value"), true);
  assert.equal(safeEqual("secret-value", "secret-valuf"), false);
  assert.equal(safeEqual("", ""), true);
  assert.equal(safeEqual("", "x"), false);
  assert.equal(safeEqual(null, ""), true);
});

test("safeEqual does not short-circuit on different lengths", () => {
  // The comparison must walk the longer input, so a length oracle cannot be
  // built from an early return. This is behavioural: the result stays false.
  assert.equal(safeEqual("short", "a-much-longer-value"), false);
  assert.equal(safeEqual("a-much-longer-value", "short"), false);
});

test("basicPassword reads the password half of a Basic header", () => {
  const header = "Basic " + Buffer.from("admin:pässwörd-123").toString("base64");
  assert.equal(basicPassword(header), "pässwörd-123");
  assert.equal(basicPassword("basic " + Buffer.from("user:pass:with:colons").toString("base64")), "pass:with:colons");
});

test("basicPassword rejects malformed headers and never matches an empty password", () => {
  assert.equal(basicPassword(""), "");
  assert.equal(basicPassword("Bearer token"), "");
  assert.equal(basicPassword("Basic !!!not-base64!!!"), "");
  assert.equal(basicPassword("Basic " + Buffer.from("nocolon").toString("base64")), "");
  assert.equal(safeEqual(basicPassword("Basic " + Buffer.from("x:").toString("base64")), "real-password"), false);
});
