import test from "node:test";
import assert from "node:assert/strict";
import {
  validateNoaPayConfig,
  isNoaPayConfigured,
  normalizeNoaPayConfig,
  isPlaceholderValue
} from "../src/noapay.js";

test("missing credentials are invalid", () => {
  const r = validateNoaPayConfig({});
  assert.equal(r.valid, false);
  assert.equal(r.apiKeyPresent, false);
  assert.equal(r.webhookSecretPresent, false);
  assert.ok(r.reasons.includes("missing_api_key"));
  assert.ok(r.reasons.includes("missing_webhook_secret"));
  assert.equal(isNoaPayConfigured({}), false);
});

test("placeholder credentials are invalid", () => {
  for (const key of ["new-real-key-123", "changeme", "your-api-key", "xxx"]) {
    const r = validateNoaPayConfig({ apiKey: key, webhookSecret: "new-real-secret-456" });
    assert.equal(r.valid, false, key);
    assert.equal(r.apiKeyPlaceholder, true);
  }
  const r2 = validateNoaPayConfig({ apiKey: "real-key-abcdefgh", webhookSecret: "new-real-secret-456" });
  assert.equal(r2.valid, false);
  assert.equal(r2.webhookSecretPlaceholder, true);
});

test("malformed credentials are invalid", () => {
  const r = validateNoaPayConfig({ apiKey: "short", webhookSecret: "short" });
  assert.equal(r.valid, false);
  assert.ok(r.reasons.includes("api_key_too_short"));
  assert.ok(r.reasons.includes("webhook_secret_too_short"));
  const r2 = validateNoaPayConfig({ apiKey: "has space key", webhookSecret: "secret-value-ok" });
  assert.equal(r2.valid, false);
  assert.ok(r2.reasons.includes("api_key_has_whitespace"));
});

test("valid credentials are valid", () => {
  const cfg = { apiKey: "live-api-key-12345678", webhookSecret: "live-webhook-secret-abcdefgh" };
  const r = validateNoaPayConfig(cfg);
  assert.equal(r.valid, true);
  assert.equal(r.reasons.length, 0);
  assert.equal(isNoaPayConfigured(cfg), true);
});

test("normalize trims and coerces", () => {
  const n = normalizeNoaPayConfig({ apiKey: "  key  ", webhookSecret: 42 });
  assert.equal(n.apiKey, "key");
  assert.equal(n.webhookSecret, "");
});

test("isPlaceholderValue detects known placeholders", () => {
  assert.equal(isPlaceholderValue("new-real-key-123"), true);
  assert.equal(isPlaceholderValue("  CHANGEME  "), true);
  assert.equal(isPlaceholderValue("real-production-key"), false);
  assert.equal(isPlaceholderValue(""), false);
});