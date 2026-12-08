// Validation helpers for NoaPay credentials stored under noapay:v1.
// Kept dependency-free so they can be unit-tested without a Worker runtime.

const PLACEHOLDER_VALUES = new Set([
  "new-real-key-123",
  "new-real-secret-456",
  "your-api-key",
  "your-webhook-secret",
  "changeme",
  "placeholder",
  "test",
  "example",
  "xxx"
]);

function isPlaceholderValue(value) {
  const v = String(value || "").trim().toLowerCase();
  if (!v) return false;
  if (PLACEHOLDER_VALUES.has(v)) return true;
  if (v.includes("new-real-")) return true;
  if (v.includes("placeholder")) return true;
  if (v.includes("changeme")) return true;
  if (v.includes("your-")) return true;
  if (/^x{3,}$/.test(v)) return true;
  return false;
}

export function normalizeNoaPayConfig(cfg) {
  const c = cfg && typeof cfg === "object" ? cfg : {};
  return {
    apiKey: typeof c.apiKey === "string" ? c.apiKey.trim() : "",
    webhookSecret: typeof c.webhookSecret === "string" ? c.webhookSecret.trim() : ""
  };
}

export function validateNoaPayConfig(cfg) {
  const { apiKey, webhookSecret } = normalizeNoaPayConfig(cfg);
  const reasons = [];
  if (!apiKey) reasons.push("missing_api_key");
  else if (isPlaceholderValue(apiKey)) reasons.push("placeholder_api_key");
  else if (apiKey.length < 8) reasons.push("api_key_too_short");
  else if (/\s/.test(apiKey)) reasons.push("api_key_has_whitespace");

  if (!webhookSecret) reasons.push("missing_webhook_secret");
  else if (isPlaceholderValue(webhookSecret)) reasons.push("placeholder_webhook_secret");
  else if (webhookSecret.length < 8) reasons.push("webhook_secret_too_short");
  else if (/\s/.test(webhookSecret)) reasons.push("webhook_secret_has_whitespace");

  return {
    valid: reasons.length === 0,
    reasons,
    apiKeyPresent: !!apiKey,
    webhookSecretPresent: !!webhookSecret,
    apiKeyPlaceholder: isPlaceholderValue(apiKey),
    webhookSecretPlaceholder: isPlaceholderValue(webhookSecret)
  };
}

export function isNoaPayConfigured(cfg) {
  return validateNoaPayConfig(cfg).valid;
}

export { isPlaceholderValue };