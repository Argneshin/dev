// Lease and fencing decisions for the LOCK_DO Durable Object.
//
// A lock is a record `{ token, fence, expires }` kept in Durable Object
// storage (so it survives eviction) plus a monotonic per-key fencing counter.
// Every decision below is a pure function of the stored record, the presented
// owner token/fence and the clock, which is what the unit tests exercise.
// The Durable Object only supplies serialisation and durable storage.

export const MAX_LOCK_KEY_LENGTH = 128;
// A held lock is abandoned after this long even if the holder never releases
// it (Worker eviction, timeout, crashed request). Long enough for a KV
// read-modify-write in the same region, short enough to avoid a long stall.
export const DEFAULT_LOCK_TTL_MS = 15000;
// How long an acquisition is retried before the caller is told it timed out.
export const DEFAULT_LOCK_WAIT_MS = 5000;
export const MIN_RETRY_MS = 25;
export const MAX_RETRY_MS = 250;
export const MAX_LOCK_TTL_MS = 60000;

export class LockTimeoutError extends Error {
  constructor(key, waitedMs) {
    super("could not acquire the lock for " + key + " within " + waitedMs + " ms");
    this.name = "LockTimeoutError";
    this.key = key;
    this.waitedMs = waitedMs;
  }
}

export class LockLostError extends Error {
  constructor(key, reason) {
    super("lock lost for " + key + (reason ? ": " + reason : ""));
    this.name = "LockLostError";
    this.key = key;
    this.reason = reason || "";
  }
}

export function lockKey(key) {
  const s = String(key == null ? "" : key).trim();
  return (s || "global").replace(/[^\w:.\-]/g, "_").slice(0, MAX_LOCK_KEY_LENGTH);
}

export function lockTtl(ttlMs) {
  const n = Number(ttlMs);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LOCK_TTL_MS;
  return Math.min(MAX_LOCK_TTL_MS, Math.max(1000, Math.round(n)));
}

// Can this caller take the lock right now? An expired record is free again and
// the caller gets a *new* fence, so the old holder can never win a later check.
export function acquireDecision(record, now) {
  const at = Number.isFinite(now) ? now : Date.now();
  if (!record || typeof record !== "object") return { ok: true, expired: false };
  const expires = Number(record.expires);
  if (!Number.isFinite(expires)) return { ok: true, expired: true };
  if (expires <= at) return { ok: true, expired: true };
  const wait = expires - at;
  return {
    ok: false,
    expired: false,
    retryAfterMs: Math.max(MIN_RETRY_MS, Math.min(MAX_RETRY_MS, wait))
  };
}

// Only the owner may release or renew. A stale owner gets `ok:false` and the
// stored lock is left untouched, so it cannot free somebody else's lock.
export function releaseDecision(record, token) {
  if (!record || typeof record !== "object") return { ok: false, reason: "no lock held" };
  if (!token || record.token !== token) return { ok: false, reason: "not the owner" };
  return { ok: true, reason: "" };
}

// The stale-writer guard used by the protected write path: the owner token, the
// fencing token and an unexpired lease must all still match. A token that is
// generated but never checked protects nothing, so callers run this immediately
// before their write.
export function verifyDecision(record, token, fence, now) {
  if (!record || typeof record !== "object") return { ok: false, reason: "lock released" };
  if (!token || record.token !== token) return { ok: false, reason: "ownership changed" };
  const f = Number(fence);
  if (!Number.isFinite(f) || Number(record.fence) !== f) return { ok: false, reason: "stale fence" };
  const at = Number.isFinite(now) ? now : Date.now();
  if (!Number.isFinite(Number(record.expires)) || Number(record.expires) <= at) {
    return { ok: false, reason: "lease expired" };
  }
  return { ok: true, reason: "" };
}

export function nextFence(current) {
  const n = Number(current);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) + 1 : 1;
}

// ---- financial day buckets (shared by the ledger endpoints) ----

export function isDay(day) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(day || ""));
}

export function utcDay(now) {
  const t = now instanceof Date ? now : new Date(Number.isFinite(now) ? now : Date.now());
  return t.toISOString().slice(0, 10);
}

// One ledger event moves the sum by `amount` and the count by its sign. The
// stored value is never negative, but an event id is what makes it idempotent.
export function addToBucket(bucket, amount) {
  const cur = bucket && typeof bucket === "object" ? bucket : { s: 0, n: 0 };
  const a = Number(amount);
  const s = Number.isFinite(Number(cur.s)) ? Number(cur.s) : 0;
  const n = Number.isFinite(Number(cur.n)) ? Number(cur.n) : 0;
  if (!Number.isFinite(a) || a === 0) return { s, n };
  return { s: Math.max(0, s + a), n: Math.max(0, n + (a > 0 ? 1 : -1)) };
}

// An event id is remembered for a bounded window so a retried webhook cannot
// credit twice, without keeping the history forever.
export const LEDGER_EVENT_TTL_MS = 40 * 24 * 60 * 60 * 1000;
export const LEDGER_MAX_EVENTS = 5000;

export function pruneEvents(events, now) {
  const src = events && typeof events === "object" ? events : {};
  const at = Number.isFinite(now) ? now : Date.now();
  const kept = [];
  for (const id of Object.keys(src)) {
    const t = Number(src[id]);
    if (!Number.isFinite(t) || at - t > LEDGER_EVENT_TTL_MS) continue;
    kept.push([id, t]);
  }
  kept.sort((a, b) => b[1] - a[1]);
  const out = {};
  for (const [id, t] of kept.slice(0, LEDGER_MAX_EVENTS)) out[id] = t;
  return out;
}

export function eventSeen(events, id) {
  if (!id) return false;
  return !!(events && typeof events === "object" && Object.prototype.hasOwnProperty.call(events, id));
}
