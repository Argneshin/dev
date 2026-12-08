import test from "node:test";
import assert from "node:assert/strict";
import {
  storedIpnEntry,
  describeIpn,
  summariseIpn,
  describeLedger,
  ipnOutcome,
  IPN_HISTORY_MAX
} from "../src/ipnlog.js";

test("stored entries are bounded and normalised", () => {
  const e = storedIpnEntry({
    r: "rejected",
    id: " 123456789 ",
    cur: "eur",
    why: "price currency EUR is not USD",
    t: "2026-12-08T01:02:03.000Z",
    usd: 5.126,
    toman: 512.6
  });
  assert.equal(e.t, "2026-12-08T01:02:03.000Z");
  assert.equal(e.id, "123456789");
  assert.equal(e.cur, "EUR");
  assert.equal(e.why, "price currency EUR is not USD");
  assert.equal(e.usd, 5.13);
  assert.equal(e.toman, 513);
  assert.equal(e.r, "rejected");
});

test("a bad timestamp is replaced and control characters are stripped", () => {
  const e = storedIpnEntry({ r: "bad_sig\u0000", t: "not-a-date", why: "a\u001fb" }, Date.parse("2026-12-08T00:00:00Z"));
  assert.equal(e.t, "2026-12-08T00:00:00.000Z");
  assert.equal(e.r, "bad_sig");
  assert.equal(e.why, "a b");
});

test("unknown outcomes get a muted label instead of crashing the panel", () => {
  const o = ipnOutcome("something_new");
  assert.equal(o.tone, "muted");
  assert.equal(ipnOutcome("").en, "unknown");
  assert.equal(ipnOutcome("counted").tone, "ok");
  assert.equal(ipnOutcome("bad_sig").tone, "bad");
  assert.equal(ipnOutcome("not_configured").tone, "bad");
  assert.equal(ipnOutcome("not_configured").en, "endpoint not configured");
  assert.equal(ipnOutcome("duplicate").tone, "warn");
});

test("a row carries the id, currency, reason and time the panel shows", () => {
  const row = describeIpn({ t: "2026-12-08T01:02:03.000Z", r: "rejected", id: "42", cur: "EUR", why: "price currency EUR is not USD" });
  assert.equal(row.id, "42");
  assert.equal(row.currency, "EUR");
  assert.equal(row.reason, "price currency EUR is not USD");
  assert.equal(row.at.slice(0, 10), "2026-12-08");
  assert.equal(row.tone, "bad");
  assert.equal(row.label.en, "rejected");
});

test("an ignored event shows its payment status as the reason", () => {
  const row = describeIpn({ r: "ignored", id: "7", cur: "USD", st: "waiting" });
  assert.equal(row.reason, "status: waiting");
  assert.equal(row.tone, "muted");
});

test("the summary counts accepted, rejected, duplicate and ignored in order", () => {
  const list = [
    { r: "counted" },
    { r: "duplicate" },
    { r: "rejected" },
    { r: "bad_sig" },
    // An endpoint that answers 503 because its secret is missing is a refused
    // payment, so it belongs in the same "rejected" count as a bad signature.
    { r: "not_configured", why: "NOWPAYMENTS_IPN_SECRET is not set" },
    { r: "ignored" },
    { r: "too_large" },
    { r: "counted" }
  ];
  const s = summariseIpn(list, 3);
  assert.equal(s.total, 8);
  assert.deepEqual(s.counts, { accepted: 2, rejected: 4, duplicate: 1, ignored: 1, other: 0 });
  assert.equal(s.events.length, 3, "the panel only renders the newest rows");
  assert.equal(s.events[0].code, "counted");
});

test("the summary never renders more than the requested limit and handles bad input", () => {
  assert.deepEqual(summariseIpn(null).events, []);
  assert.equal(summariseIpn(Array.from({ length: 60 }, () => ({ r: "counted" })), 15).events.length, 15);
  assert.ok(IPN_HISTORY_MAX >= 15);
});

test("the ledger verdict measures coverage, not equality with the frozen copy", () => {
  // The legacy KV value stops being written after the migration, so a newer
  // durable day that is higher than the frozen one is normal growth.
  assert.equal(describeLedger({ ok: true, diffs: [], grown: 3, kv: { "2026-12-01": {} }, do: { "2026-12-01": {}, "2026-12-08": {} } }).status, "consistent");
  // A durable day below the frozen copy is the case worth looking at.
  const review = describeLedger({ ok: false, kv: { d: {} }, do: { d: {} }, diffs: [{ day: "d", kv: 10, durable: 4 }] });
  assert.equal(review.status, "review");
  assert.equal(review.ok, false);
  assert.deepEqual(review.diffs, [{ day: "d", legacy: 10, durable: 4 }]);
  // A day that only exists durably is not a difference at all.
  assert.equal(describeLedger({ ok: true, diffs: [], kv: {}, do: { "2026-12-08": {} } }).status, "consistent");
  assert.equal(describeLedger({ ok: true, kv: {}, do: null }).status, "legacy");
  const unknown = describeLedger(null);
  assert.equal(unknown.status, "unknown");
  assert.ok(unknown.reason.length > 0);
});

test("only the first differences are kept, and they are bounded", () => {
  const diffs = Array.from({ length: 25 }, (_, i) => ({ day: "2026-12-" + String(i + 1).padStart(2, "0"), kv: i, durable: i + 1 }));
  const d = describeLedger({ ok: false, kv: {}, do: {}, diffs });
  assert.equal(d.status, "review");
  assert.equal(d.diffs.length, 10);
});
