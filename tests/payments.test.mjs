import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  nowPaymentsDecision,
  canonicalVariants,
  signatureCandidates,
  sortKeysDeep,
  topLevelKeyListJson,
  NOWPAYMENTS_MAX_BODY
} from "../src/payments.js";

const finished = {
  payment_id: 123456789,
  payment_status: "finished",
  price_amount: 5,
  price_currency: "usd",
  actually_paid_at_fiat: 5,
  pay_currency: "trx",
  order_description: "Coffee"
};

test("a finished USD payment is credited with its USD amount", () => {
  const d = nowPaymentsDecision(finished);
  assert.equal(d.action, "credit");
  assert.equal(d.id, "123456789");
  assert.equal(d.usd, 5);
  assert.equal(d.name, "Coffee");
});

test("actually_paid_at_fiat wins over the invoice price when it is positive", () => {
  assert.equal(nowPaymentsDecision({ ...finished, actually_paid_at_fiat: 7.5 }).usd, 7.5);
});

test("a missing or zero fiat figure falls back to the invoice price, not to zero", () => {
  assert.equal(nowPaymentsDecision({ ...finished, actually_paid_at_fiat: 0 }).usd, 5);
  assert.equal(nowPaymentsDecision({ ...finished, actually_paid_at_fiat: null }).usd, 5);
});

test("a non-USD price currency is never converted as if it were USD", () => {
  for (const currency of ["eur", "gbp", "irt", "aed"]) {
    const d = nowPaymentsDecision({ ...finished, price_currency: currency });
    assert.equal(d.action, "reject");
    assert.match(d.reason, /not USD/);
  }
  assert.equal(nowPaymentsDecision({ ...finished, price_currency: "" }).action, "reject");
});

test("a payment without a status is rejected; a non-final status is ignored", () => {
  assert.equal(nowPaymentsDecision({ ...finished, payment_status: "" }).action, "reject");
  for (const status of ["waiting", "confirming", "sending", "partially_paid", "failed", "refunded", "expired"]) {
    const d = nowPaymentsDecision({ ...finished, payment_status: status });
    assert.equal(d.action, "ignore", status);
    assert.equal(d.status, status);
  }
});

test("malformed payment ids are rejected before they reach a storage key", () => {
  for (const id of ["", "   ", "../../etc", "a".repeat(65), { x: 1 }, null, undefined, ["1"]]) {
    const d = nowPaymentsDecision({ ...finished, payment_id: id });
    assert.equal(d.action, "reject", JSON.stringify(id));
  }
  assert.equal(nowPaymentsDecision({ ...finished, payment_id: "abc_DEF-123" }).action, "credit");
});

test("a non-positive or absurdly large amount is rejected", () => {
  assert.equal(nowPaymentsDecision({ ...finished, actually_paid_at_fiat: 0, price_amount: 0 }).action, "reject");
  assert.equal(nowPaymentsDecision({ ...finished, actually_paid_at_fiat: -5, price_amount: -1 }).action, "reject");
  assert.equal(nowPaymentsDecision({ ...finished, actually_paid_at_fiat: 1e12 }).action, "reject");
  assert.equal(nowPaymentsDecision({ ...finished, actually_paid_at_fiat: "not a number", price_amount: "x" }).action, "reject");
});

test("a body that is not an object is rejected", () => {
  for (const body of [null, undefined, "text", 42, [1, 2, 3]]) {
    assert.equal(nowPaymentsDecision(body).action, "reject");
  }
});

test("control characters in the donor name are removed and the name is bounded", () => {
  const d = nowPaymentsDecision({ ...finished, order_description: "  bad\u0000name\u001f  " });
  assert.equal(d.name, "bad name");
  assert.equal(nowPaymentsDecision({ ...finished, order_description: "x".repeat(200) }).name.length, 40);
});

test("signature canonical forms cover the plain, escaped and slash-escaped payload", () => {
  const variants = canonicalVariants('{"a":"é/ü"}');
  assert.equal(variants.length, 3);
  assert.equal(variants[0], '{"a":"é/ü"}');
  assert.equal(variants[1], '{"a":"\\u00e9/\\u00fc"}');
  assert.equal(variants[2], '{"a":"\\u00e9\\/\\u00fc"}');
});

// The exact payments webhook body from the provider's IPN documentation
// ("Webhook example: Payments"), including the nested `fee` object that the two
// documented canonicalisations treat differently.
const documented = {
  payment_id: 123456789,
  parent_payment_id: 987654321,
  invoice_id: null,
  payment_status: "finished",
  pay_address: "address",
  payin_extra_id: null,
  price_amount: 1,
  price_currency: "usd",
  pay_amount: 15,
  actually_paid: 15,
  actually_paid_at_fiat: 0,
  pay_currency: "trx",
  order_id: null,
  order_description: null,
  purchase_id: "123456789",
  outcome_amount: 14.8106,
  outcome_currency: "trx",
  payment_extra_ids: null,
  fee: { currency: "btc", depositFee: 0.09853637216235617, withdrawalFee: 0, serviceFee: 0 }
};

// Sign/verify exactly as the endpoint does, without a Worker.
const SECRET = "test-ipn-secret";
const sign = (msg) => createHmac("sha512", SECRET).update(msg).digest("hex");
const accepted = (given) => signatureCandidates(documented).some((v) => sign(v) === given);

// An independent recursive sort, so the test does not just re-run production code.
function sortedCopy(value) {
  if (Array.isArray(value)) return value.map(sortedCopy);
  if (value && typeof value === "object") {
    return Object.keys(value)
      .sort()
      .reduce((out, key) => ({ ...out, [key]: sortedCopy(value[key]) }), {});
  }
  return value;
}

test("the documented top-level key-list form is accepted for the example payload", () => {
  const expected = JSON.stringify(documented, Object.keys(documented).sort());
  assert.ok(signatureCandidates(documented).includes(expected));
  // A replacer array filters nested objects by the same key list: `fee` -> {}.
  assert.match(expected, /"fee":\{\}/);
  assert.equal(topLevelKeyListJson(documented), expected);
});

test("the recursive sorted form keeps working and keeps the whole nested fee", () => {
  const expected = JSON.stringify(sortedCopy(documented));
  const candidates = signatureCandidates(documented);
  assert.ok(candidates.includes(expected));
  assert.equal(JSON.stringify(sortKeysDeep(documented)), expected);
  assert.match(expected, /"depositFee":0\.09853637216235617/);
  // The two documented forms really are different for this payload.
  assert.notEqual(expected, topLevelKeyListJson(documented));
});

test("every accepted canonical form verifies with its own HMAC-SHA512 signature", () => {
  const candidates = signatureCandidates(documented);
  assert.ok(candidates.length >= 2, "both bases present");
  for (const candidate of candidates) assert.equal(accepted(sign(candidate)), true, candidate.slice(0, 60));
  // A signature over either base is accepted, so a provider using either works.
  assert.equal(accepted(sign(JSON.stringify(sortedCopy(documented)))), true);
  assert.equal(accepted(sign(topLevelKeyListJson(documented))), true);
  assert.notEqual(sign(JSON.stringify(sortedCopy(documented))), sign(topLevelKeyListJson(documented)));
});

test("a wrong, missing or malformed signature is still refused", () => {
  assert.equal(accepted(sign("not the body")), false);
  assert.equal(accepted(""), false);
  assert.equal(accepted("0".repeat(128)), false);
  assert.equal(accepted(sign(JSON.stringify({ ...documented, price_amount: 1000 }))), false);
  assert.deepEqual(signatureCandidates(null), []);
  assert.deepEqual(signatureCandidates([documented]), []);
});

test("the unicode and slash escaping still applies to both bases", () => {
  const candidates = signatureCandidates({ a: "é/ü", z: 1 });
  for (const expected of ['{"a":"\\u00e9/\\u00fc","z":1}', '{"a":"\\u00e9\\/\\u00fc","z":1}']) {
    assert.ok(candidates.includes(expected), expected);
  }
});

test("the lossy key-list form cannot change a credit decision", () => {
  // Nested fee values are not bound by the top-level form, so every field the
  // decision reads must stay top-level. This guards that invariant.
  const projected = JSON.parse(topLevelKeyListJson(documented));
  const a = nowPaymentsDecision(documented);
  const b = nowPaymentsDecision(projected);
  assert.equal(a.action, "credit");
  assert.deepEqual(b, a);
  assert.equal(a.usd, 1);
});

test("a tampered nested fee keeps the same top-level form but not the sorted one", () => {
  const tampered = { ...documented, fee: { ...documented.fee, depositFee: 999 } };
  assert.equal(topLevelKeyListJson(tampered), topLevelKeyListJson(documented));
  assert.notEqual(JSON.stringify(sortKeysDeep(tampered)), JSON.stringify(sortKeysDeep(documented)));
});

test("the body limit is small enough to reject a flood", () => {
  assert.ok(NOWPAYMENTS_MAX_BODY > 0 && NOWPAYMENTS_MAX_BODY <= 64 * 1024);
});
