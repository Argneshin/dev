import test from "node:test";
import assert from "node:assert/strict";
import { nowPaymentsDecision, canonicalVariants, NOWPAYMENTS_MAX_BODY } from "../src/payments.js";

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

test("the body limit is small enough to reject a flood", () => {
  assert.ok(NOWPAYMENTS_MAX_BODY > 0 && NOWPAYMENTS_MAX_BODY <= 64 * 1024);
});
