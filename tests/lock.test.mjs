// Concurrency, lease and idempotency tests for the LOCK_DO Durable Object.
//
// The storage fake below awaits a macrotask on every operation, so a second
// request really can interleave between a read and a write. That is what the
// old in-memory lock lost, and what these tests prove the new one does not.

import test from "node:test";
import assert from "node:assert/strict";
import { LockDO } from "../src/lockdo.js";
import { acquireDecision, releaseDecision, verifyDecision, nextFence, addToBucket, pruneEvents } from "../src/lock.js";

function fakeStorage(opts) {
  const m = new Map();
  // The default fake yields on every operation so two requests can interleave.
  // The churn test turns that off: it is about storage cleanup, not ordering.
  const gap = opts && opts.fast ? () => Promise.resolve() : () => new Promise((r) => setTimeout(r, 0));
  return {
    _map: m,
    async get(k) {
      await gap();
      return m.has(k) ? structuredClone(m.get(k)) : undefined;
    },
    async put(entries, value) {
      await gap();
      if (typeof entries === "string") {
        m.set(entries, structuredClone(value));
        return;
      }
      for (const [k, v] of Object.entries(entries)) m.set(k, structuredClone(v));
    },
    async delete(k) {
      await gap();
      if (Array.isArray(k)) for (const x of k) m.delete(x);
      else m.delete(k);
    },
    async list(opts) {
      await gap();
      const prefix = (opts && opts.prefix) || "";
      const limit = (opts && opts.limit) || 0;
      const out = new Map();
      for (const [k, v] of [...m.entries()].sort()) {
        if (!k.startsWith(prefix)) continue;
        out.set(k, structuredClone(v));
        if (limit && out.size >= limit) break;
      }
      return out;
    },
    async getAlarm() {
      await gap();
      return m.get("__alarm") ?? null;
    },
    async setAlarm(t) {
      await gap();
      m.set("__alarm", t);
    }
  };
}

function makeDO(opts) {
  const storage = fakeStorage(opts);
  const state = { storage };
  return { do: new LockDO(state, {}), storage };
}

async function call(doObj, path, body) {
  const res = await doObj.fetch(
    new Request("https://lock" + path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body || {})
    })
  );
  return { status: res.status, body: await res.json() };
}

async function withClock(offsetMs, fn) {
  const real = Date.now;
  const base = real();
  Date.now = () => base + offsetMs;
  try {
    return await fn();
  } finally {
    Date.now = real;
  }
}

test("pure decisions: a fresh record is free, a live one is denied, an expired one is free again", () => {
  assert.equal(acquireDecision(null, 1000).ok, true);
  const live = { token: "a", fence: 1, expires: 5000 };
  const denied = acquireDecision(live, 1000);
  assert.equal(denied.ok, false);
  assert.ok(denied.retryAfterMs >= 25 && denied.retryAfterMs <= 250);
  assert.equal(acquireDecision(live, 5000).ok, true);
  assert.equal(acquireDecision(live, 9000).ok, true);
});

test("pure decisions: only the owner may release or pass the fence check", () => {
  const rec = { token: "owner", fence: 7, expires: 10000 };
  assert.equal(releaseDecision(rec, "other").ok, false);
  assert.equal(releaseDecision(rec, "owner").ok, true);
  assert.equal(releaseDecision(null, "owner").ok, false);
  assert.equal(verifyDecision(rec, "owner", 7, 1000).ok, true);
  assert.equal(verifyDecision(rec, "owner", 6, 1000).ok, false);
  assert.equal(verifyDecision(rec, "other", 7, 1000).ok, false);
  assert.equal(verifyDecision(rec, "owner", 7, 10000).ok, false, "an expired lease cannot write");
  assert.equal(nextFence(0), 1);
  assert.equal(nextFence(41), 42);
});

test("100 concurrent acquisitions for one resource: exactly one owner", async () => {
  const { do: dobj } = makeDO();
  const results = await Promise.all(Array.from({ length: 100 }, () => call(dobj, "/acquire", { key: "gb" })));
  const winners = results.filter((r) => r.body.ok);
  assert.equal(winners.length, 1);
  assert.equal(new Set(winners.map((r) => r.body.token)).size, 1);
  for (const r of results.filter((x) => !x.body.ok)) assert.ok(r.body.retryAfterMs > 0);
});

test("concurrent acquisitions for different resources all succeed", async () => {
  const { do: dobj } = makeDO();
  const keys = Array.from({ length: 40 }, (_, i) => "order-" + i);
  const results = await Promise.all(keys.map((key) => call(dobj, "/acquire", { key })));
  assert.equal(results.filter((r) => r.body.ok).length, keys.length);
});

test("release by the wrong owner is refused and changes nothing", async () => {
  const { do: dobj } = makeDO();
  const got = await call(dobj, "/acquire", { key: "gb" });
  assert.equal(got.body.ok, true);
  const bad = await call(dobj, "/release", { key: "gb", token: "not-the-token" });
  assert.equal(bad.body.ok, false);
  assert.equal(bad.status, 409);
  const stillMine = await call(dobj, "/verify", { key: "gb", token: got.body.token, fence: got.body.fence });
  assert.equal(stillMine.body.ok, true);
  const other = await call(dobj, "/acquire", { key: "gb" });
  assert.equal(other.body.ok, false, "the lock was not freed by a stranger");
});

test("a released lock is immediately reusable and the fence only grows", async () => {
  const { do: dobj } = makeDO();
  const a = await call(dobj, "/acquire", { key: "k" });
  await call(dobj, "/release", { key: "k", token: a.body.token });
  const b = await call(dobj, "/acquire", { key: "k" });
  assert.equal(b.body.ok, true);
  assert.ok(b.body.fence > a.body.fence);
  const stale = await call(dobj, "/verify", { key: "k", token: a.body.token, fence: a.body.fence });
  assert.equal(stale.body.ok, false, "the previous owner is fenced out");
});

test("an expired lease frees the resource and fences out the stale owner", async () => {
  const { do: dobj } = makeDO();
  const a = await call(dobj, "/acquire", { key: "gb", ttlMs: 1000 });
  assert.equal(a.body.ok, true);
  // The holder is interrupted: no release. Time moves past the lease.
  await withClock(60000, async () => {
    const b = await call(dobj, "/acquire", { key: "gb", ttlMs: 1000 });
    assert.equal(b.body.ok, true, "recovered without a release");
    assert.ok(b.body.fence > a.body.fence);
    const stale = await call(dobj, "/verify", { key: "gb", token: a.body.token, fence: a.body.fence });
    assert.equal(stale.body.ok, false);
    const staleRelease = await call(dobj, "/release", { key: "gb", token: a.body.token });
    assert.equal(staleRelease.body.ok, false, "the stale owner cannot free the new lock");
  });
});

test("renewal extends only the owner's lease", async () => {
  const { do: dobj } = makeDO();
  const a = await call(dobj, "/acquire", { key: "k", ttlMs: 1000 });
  const bad = await call(dobj, "/renew", { key: "k", token: "x", ttlMs: 1000 });
  assert.equal(bad.body.ok, false);
  const good = await call(dobj, "/renew", { key: "k", token: a.body.token, ttlMs: 5000 });
  assert.equal(good.body.ok, true);
});

test("storage failure is reported as a failure and does not poison later calls", async () => {
  const { do: dobj, storage } = makeDO();
  const realPut = storage.put.bind(storage);
  let failed = false;
  storage.put = async (entries, value) => {
    if (!failed) {
      failed = true;
      throw new Error("simulated storage outage");
    }
    return realPut(entries, value);
  };
  const bad = await call(dobj, "/acquire", { key: "k" });
  assert.equal(bad.status, 500);
  assert.equal(bad.body.ok, false);
  const good = await call(dobj, "/acquire", { key: "k" });
  assert.equal(good.body.ok, true, "the queue recovers after a failed operation");
});

test("thousands of acquire/release cycles leave no lock records behind", async () => {
  const { do: dobj, storage } = makeDO({ fast: true });
  for (let i = 0; i < 2000; i++) {
    const a = await call(dobj, "/acquire", { key: "churn" });
    assert.equal(a.body.ok, true);
    const r = await call(dobj, "/release", { key: "churn", token: a.body.token });
    assert.equal(r.body.ok, true);
  }
  const locks = [...storage._map.keys()].filter((k) => k.startsWith("lock:"));
  assert.deepEqual(locks, []);
  assert.equal(storage._map.get("fence:churn"), 2000, "the fence counter is the only thing that grows, by one per acquisition");
});

test("one provider payment credited concurrently is counted once", async () => {
  const { do: dobj } = makeDO();
  const results = await Promise.all(
    Array.from({ length: 20 }, () => call(dobj, "/ledger/add", { day: "2026-12-08", amount: 1000, id: "np:123" }))
  );
  assert.equal(results.filter((r) => r.body.ok).length, 20);
  assert.equal(results.filter((r) => r.body.duplicate).length, 19);
  const sum = await call(dobj, "/ledger/sum", { days: ["2026-12-08"] });
  assert.equal(sum.body.totals.s, 1000);
  assert.equal(sum.body.totals.n, 1);
});

test("concurrent ledger events for different payments are all kept", async () => {
  const { do: dobj } = makeDO();
  await Promise.all(
    Array.from({ length: 50 }, (_, i) => call(dobj, "/ledger/add", { day: "2026-12-08", amount: 10, id: "np:" + i }))
  );
  const sum = await call(dobj, "/ledger/sum", { days: ["2026-12-08"] });
  assert.equal(sum.body.totals.s, 500);
  assert.equal(sum.body.totals.n, 50);
});

test("the ledger never goes negative and ignores a zero amount", async () => {
  const { do: dobj } = makeDO();
  await call(dobj, "/ledger/add", { day: "2026-12-08", amount: -500, id: "adj:1" });
  const negative = await call(dobj, "/ledger/sum", { days: ["2026-12-08"] });
  assert.equal(negative.body.totals.s, 0);
  const zero = await call(dobj, "/ledger/add", { day: "2026-12-08", amount: 0, id: "adj:2" });
  assert.equal(zero.body.ok, false);
});

test("legacy totals are seeded once and never overwrite newer durable days", async () => {
  const { do: dobj } = makeDO();
  await call(dobj, "/ledger/add", { day: "2026-12-01", amount: 900, id: "seed-test" });
  const seed = await call(dobj, "/ledger/seed", {
    days: { "2026-11-30": { s: 5000, n: 3 }, "2026-12-01": { s: 1, n: 1 } }
  });
  assert.equal(seed.body.seeded, true);
  const all = await call(dobj, "/ledger/all", {});
  assert.equal(all.body.days["2026-11-30"].s, 5000, "the historical day is imported");
  assert.equal(all.body.days["2026-12-01"].s, 900, "the newer durable day wins");
  const again = await call(dobj, "/ledger/seed", { days: { "2026-11-30": { s: 1, n: 1 } } });
  assert.equal(again.body.seeded, false);
  assert.equal((await call(dobj, "/ledger/all", {})).body.days["2026-11-30"].s, 5000);
});

test("rate counters are shared by the Durable Object and stop over the limit", async () => {
  const { do: dobj } = makeDO();
  const hits = [];
  for (let i = 0; i < 4; i++) hits.push((await call(dobj, "/rate/hit", { bucket: "admin", id: "1.2.3.4", max: 3, windowMs: 60000 })).body);
  assert.deepEqual(hits.map((h) => h.over), [false, false, false, true]);
  assert.equal(hits[3].count, 4);
  const other = await call(dobj, "/rate/hit", { bucket: "admin", id: "5.6.7.8", max: 3, windowMs: 60000 });
  assert.equal(other.body.over, false, "counters are per client");
});

test("a burst of counters is pruned by the alarm instead of growing forever", async () => {
  const { do: dobj, storage } = makeDO();
  for (let i = 0; i < 300; i++) {
    await call(dobj, "/rate/hit", { bucket: "net", id: "ip-" + i, max: 5, windowMs: 1000 });
  }
  assert.equal([...storage._map.keys()].filter((k) => k.startsWith("rate:")).length, 300);
  await withClock(2 * 3600000, async () => {
    await dobj.alarm();
  });
  assert.equal([...storage._map.keys()].filter((k) => k.startsWith("rate:")).length, 0);
});

test("event pruning keeps the set bounded and drops old ids", () => {
  const now = Date.now();
  const events = {};
  for (let i = 0; i < 7000; i++) events["e" + i] = now - i;
  const pruned = pruneEvents(events, now);
  assert.equal(Object.keys(pruned).length, 5000);
  const old = pruneEvents({ ancient: now - 41 * 24 * 3600 * 1000, fresh: now }, now);
  assert.deepEqual(Object.keys(old), ["fresh"]);
  assert.deepEqual(addToBucket({ s: 10, n: 2 }, -10), { s: 0, n: 1 });
});
