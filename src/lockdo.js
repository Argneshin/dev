// The site's single Durable Object: persistent leases with fencing tokens, the
// durable financial ledger, and shared rate-limit counters.
//
// Everything that has to survive an eviction is in Durable Object storage. The
// promise chain only orders operations inside one instance: a Durable Object is
// single-threaded, but `await storage.get()` still lets a second request
// interleave, which is exactly the lost-update bug this class prevents.
//
// The class lives in its own module so the concurrency and idempotency tests can
// drive it with an in-memory storage fake, without importing the Worker (its
// HTML and asset imports are not loadable in plain Node).

import {
  lockKey,
  lockTtl,
  acquireDecision,
  releaseDecision,
  verifyDecision,
  nextFence,
  addToBucket,
  pruneEvents,
  eventSeen,
  isDay,
  utcDay
} from "./lock.js";

function lockJson(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}

export class LockDO {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.storage = state.storage;
    this.q = Promise.resolve();
  }
  _serial(fn) {
    const run = this.q.then(() => fn());
    this.q = run.then(() => {}, () => {});
    return run;
  }
  async fetch(request) {
    const url = new URL(request.url);
    let body = {};
    try {
      body = await request.json();
    } catch (e) {
      body = {};
    }
    const p = url.pathname;
    try {
      if (p === "/acquire") return lockJson(await this._serial(() => this.acquire(body)));
      if (p === "/release") {
        const r = await this._serial(() => this.release(body));
        return lockJson(r, r.ok ? 200 : 409);
      }
      if (p === "/renew") {
        const r = await this._serial(() => this.renew(body));
        return lockJson(r, r.ok ? 200 : 409);
      }
      if (p === "/verify") return lockJson(await this._serial(() => this.verify(body)));
      if (p === "/ledger/add") return lockJson(await this._serial(() => this.ledgerAdd(body)));
      if (p === "/ledger/seed") return lockJson(await this._serial(() => this.ledgerSeed(body)));
      if (p === "/ledger/sum") return lockJson(await this._serial(() => this.ledgerSum(body)));
      if (p === "/ledger/all") return lockJson(await this._serial(() => this.ledgerAll()));
      if (p === "/rate/hit") return lockJson(await this._serial(() => this.rateHit(body)));
      return new Response("not found", { status: 404 });
    } catch (e) {
      console.error(JSON.stringify({ event: "lock_do.error", path: p, message: String((e && e.message) || e).slice(0, 200) }));
      return lockJson({ ok: false, error: "storage failure" }, 500);
    }
  }
  async acquire(body) {
    const key = lockKey(body && body.key);
    const ttl = lockTtl(body && body.ttlMs);
    const now = Date.now();
    const rec = await this.storage.get("lock:" + key);
    const dec = acquireDecision(rec, now);
    if (!dec.ok) return { ok: false, retryAfterMs: dec.retryAfterMs, expires: Number(rec && rec.expires) || 0 };
    const fence = nextFence(Number(await this.storage.get("fence:" + key)) || 0);
    const token = crypto.randomUUID();
    const expires = now + ttl;
    // One atomic multi-key write: the fence and the lock record cannot disagree.
    await this.storage.put({ ["fence:" + key]: fence, ["lock:" + key]: { token, fence, expires, key } });
    return { ok: true, token, fence, expires, ttlMs: ttl };
  }
  async release(body) {
    const key = lockKey(body && body.key);
    const rec = await this.storage.get("lock:" + key);
    const dec = releaseDecision(rec, body && body.token);
    if (!dec.ok) return { ok: false, reason: dec.reason };
    await this.storage.delete("lock:" + key);
    return { ok: true };
  }
  async renew(body) {
    const key = lockKey(body && body.key);
    const rec = await this.storage.get("lock:" + key);
    const dec = releaseDecision(rec, body && body.token);
    if (!dec.ok) return { ok: false, reason: dec.reason };
    const expires = Date.now() + lockTtl(body && body.ttlMs);
    await this.storage.put("lock:" + key, { token: rec.token, fence: rec.fence, expires, key });
    return { ok: true, expires };
  }
  async verify(body) {
    const key = lockKey(body && body.key);
    const rec = await this.storage.get("lock:" + key);
    const dec = verifyDecision(rec, body && body.token, body && body.fence, Date.now());
    return { ok: dec.ok, reason: dec.reason };
  }
  async ledgerAdd(body) {
    const day = isDay(body && body.day) ? String(body.day) : utcDay();
    const amount = Number(body && body.amount);
    const id = String((body && body.id) || "").slice(0, 120);
    if (!Number.isFinite(amount) || amount === 0) return { ok: false, reason: "bad amount" };
    const now = Date.now();
    const events = pruneEvents(await this.storage.get("lb:events"), now);
    if (eventSeen(events, id)) return { ok: true, duplicate: true, day, amount, id };
    const next = addToBucket(await this.storage.get("lb:" + day), amount);
    const entries = { ["lb:" + day]: next };
    if (id) entries["lb:events"] = pruneEvents(Object.assign({}, events, { [id]: now }), now);
    await this.storage.put(entries);
    return { ok: true, duplicate: false, day, amount, bucket: next };
  }
  // Imports the legacy KV totals once, without overwriting a durable day that
  // already has events (a restored backup must not reset newer money).
  async ledgerSeed(body) {
    if (await this.storage.get("lb:seeded")) return { ok: true, seeded: false };
    const days = body && body.days && typeof body.days === "object" ? body.days : {};
    const entries = {};
    let n = 0;
    for (const k of Object.keys(days)) {
      if (!isDay(k)) continue;
      if (await this.storage.get("lb:" + k)) continue;
      entries["lb:" + k] = addToBucket({ s: Number(days[k] && days[k].s) || 0, n: Number(days[k] && days[k].n) || 0 }, 0);
      n++;
    }
    entries["lb:seeded"] = true;
    await this.storage.put(entries);
    return { ok: true, seeded: true, days: n };
  }
  async ledgerSum(body) {
    const wanted = Array.isArray(body && body.days) ? body.days.filter(isDay).slice(0, 400) : [];
    const days = {};
    let s = 0, n = 0;
    for (const d of wanted) {
      const b = await this.storage.get("lb:" + d);
      if (!b) continue;
      const bucket = { s: Number(b.s) || 0, n: Number(b.n) || 0 };
      days[d] = bucket;
      s += bucket.s;
      n += bucket.n;
    }
    return { ok: true, totals: { s, n }, days };
  }
  async ledgerAll() {
    const map = await this.storage.list({ prefix: "lb:" });
    const days = {};
    for (const [k, v] of map) {
      const day = String(k).slice(3);
      if (!isDay(day)) continue;
      days[day] = { s: Number(v && v.s) || 0, n: Number(v && v.n) || 0 };
    }
    return { ok: true, days };
  }
  async rateHit(body) {
    const bucket = String((body && body.bucket) || "default").replace(/[^\w-]/g, "").slice(0, 32) || "default";
    const id = String((body && body.id) || "unknown").replace(/[^\w:.\-]/g, "_").slice(0, 64);
    const max = Math.min(10000, Math.max(1, Math.floor(Number(body && body.max) || 60)));
    const windowMs = Math.min(3600000, Math.max(1000, Math.floor(Number(body && body.windowMs) || 60000)));
    const now = Date.now();
    const k = "rate:" + bucket + ":" + id;
    const cur = await this.storage.get(k);
    const fresh = !(cur && Number.isFinite(Number(cur.t)) && now - Number(cur.t) <= windowMs);
    const start = fresh ? now : Number(cur.t);
    const count = (fresh ? 0 : Number(cur.n) || 0) + 1;
    await this.storage.put(k, { t: start, n: count });
    if ((await this.storage.getAlarm()) == null) {
      await this.storage.setAlarm(now + 600000);
    }
    return { ok: true, over: count > max, count, max, resetMs: Math.max(1, start + windowMs - now) };
  }
  // Clears expired rate counters so the storage cannot grow without bound.
  async alarm() {
    const now = Date.now();
    const map = await this.storage.list({ prefix: "rate:" });
    const dead = [];
    for (const [k, v] of map) {
      const t = Number(v && v.t);
      if (!Number.isFinite(t) || now - t > 3600000) dead.push(k);
    }
    if (dead.length) await this.storage.delete(dead);
    const left = await this.storage.list({ prefix: "rate:", limit: 1 });
    if (left.size) await this.storage.setAlarm(now + 600000);
  }
}
