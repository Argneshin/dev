# Concurrency and locking

## What is locked, and why

Three KV values and one order record are read-modify-write cycles. Without
serialisation two requests read the same value and the slower write erases the
other one:

| Resource | Lock key | Writer |
|---|---|---|
| `guestbook:v1` | `gb` | `POST /api/guestbook`, admin delete |
| `snake:v1` | `snake` | `POST /api/snake` |
| `noapay:order:<ref>` | `noapay-order:<ref>` | webhook, cron, admin |
| `crypto:v1` | `crypto` | NOWPayments IPN |

Each resource has its own key, so unrelated work never waits behind an unrelated
write.

## Design

The lock lives in the `LockDO` Durable Object (`src/lockdo.js`), whose storage is
the source of truth:

```
fence:<key> -> integer, monotonic
lock:<key>  -> { token, fence, expires }
```

**Acquire** (`POST /acquire {key, ttlMs}`):

1. Read `lock:<key>`.
2. If a record exists and `expires > now`, answer `{ok:false, retryAfterMs}`
   (bounded to 25–250 ms so a waiter cannot hammer the object).
3. Otherwise take `fence = nextFence(previous)` and a random UUID owner token,
   and write `fence` and the lock record in **one multi-key `storage.put`**, so
   the two can never disagree.

**Release** (`POST /release {key, token}`) deletes the record only when
`record.token === token`; a wrong owner gets `409` and the lock is untouched.

**Renew** extends only the owner's lease.

**Verify** (`POST /verify {key, token, fence}`) succeeds only if the token
matches, the fence matches and `expires > now`.

All mutating operations run through a per-instance promise chain. A Durable
Object is single-threaded, but `await storage.get()` lets a second request
interleave; the chain closes exactly that window. Nothing about the *lock state*
depends on the chain: it is persisted before the response is returned.

### Lease

Default 15 s (`DEFAULT_LOCK_TTL_MS`), clamped to 1–60 s. The critical sections
are a KV read plus a KV write in the same region (milliseconds). The lease is the
recovery path: if the holder disappears, the resource frees itself instead of
deadlocking.

### Fencing

The fence is a per-key counter that increases on every acquisition. A holder that
lost its lease cannot write, because the write path calls `lock.assert()` **inside
the critical section, immediately before the KV write**:

```js
await withKvLock(env, "noapay-order:" + ref, async (lock) => {
  const current = await noapayGetOrder(env, ref);
  const res = applyTransition(current, to, patch);
  if (res.ok && res.changed) {
    await lock.assert();      // throws LockLostError if the lease is gone
    await noapayPutOrder(env, res.order);
  }
  return res;
});
```

A token that is generated but never checked protects nothing, which is why the
fence check sits at the write, not at acquisition.

### Waiting, timeouts, errors

`withKvLock` retries the acquisition with bounded backoff for at most 5 s, then
throws `LockTimeoutError`. It no longer silently degrades to a single-isolate
lock while the binding exists. The in-isolate queue is used only when `LOCK_DO`
is absent (unit tests, a local run without Durable Objects) and cannot fence;
that is a documented deployment prerequisite, not a production path.

A failed release is ignored *after* the protected work completed: the lease
expires on its own, so a release error cannot turn a durable write into a
reported failure. A failed acquisition or a failing critical section surfaces as
an error (HTTP 5xx for the webhook, which triggers a provider retry).

## Guarantees

1. At most one holder per key at a time, across isolates.
2. No permanent deadlock: an interrupted holder's lease expires.
3. A stale owner cannot release another owner's lock.
4. A stale owner cannot write after losing its lease (fence check at the write).
5. Queue memory is bounded: the object stores no wait list, only one record per
   key, and completed records are deleted.
6. Storage failure is reported, not hidden.

## What is *not* guaranteed

- Ordering between waiters (there is no FIFO queue; waiters retry). For these
  resources ordering is irrelevant — every writer re-reads inside the lock.
- Re-entrancy: taking the same key twice in one call chain deadlocks until the
  outer lease is released; the code never nests the same key.
- The fallback path (no `LOCK_DO`) has no cross-isolate guarantee.

## Tests

`tests/lock.test.mjs` drives the real `LockDO` class with an in-memory storage
fake that yields on every operation, so requests genuinely interleave:

- 100 concurrent acquisitions for one key → exactly one owner;
- 40 concurrent acquisitions for different keys → all succeed;
- wrong-owner release refused and the lock stays held;
- release → reacquire increases the fence and fences out the previous owner;
- expired lease → recovered without a release, stale owner cannot verify,
  release or write;
- renewal only by the owner;
- simulated storage failure → 500, and the next call succeeds (the queue is not
  poisoned);
- 2,000 acquire/release cycles → zero `lock:` records left, fence grew by exactly
  2,000;
- ledger idempotency and rate counters (same object) under concurrency.

Run with `npm test`.
