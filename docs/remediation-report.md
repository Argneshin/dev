# Remediation report — DevParsi Worker audit

Date: 2026-12-08. Repository: `Argneshin/dev`. Baseline:
[audit-remediation-baseline.md](audit-remediation-baseline.md).

## A. Executive summary

**Initial condition.** One Cloudflare Worker (~8,000 lines) with KV storage and
one Durable Object. The existing suite was green (63 unit tests, 70 integration
checks), yet three critical defects sat outside its coverage: an in-memory lock
with no lease or fencing, a money ledger built on a KV read-modify-write with an
empty `catch`, and a crypto IPN endpoint that trusted an assumed USD amount,
kept only 300 idempotency ids and had no body limit.

**Final condition.** Locks, the ledger and shared rate counters now live in
Durable Object storage; leases expire, fencing tokens are checked at the write,
financial events are idempotent and atomic, and every public POST parse path is
bounded. New coverage: **98 unit tests, 70 integration checks, 9 new IPN endpoint
checks**, plus a CI workflow that also validates the bundle.

**Main improvements.**

1. Persistent leases + fencing in `LockDO` (eviction-safe, no deadlock).
2. Atomic, idempotent financial ledger with a non-destructive import of the old
   KV totals.
3. NOWPayments IPN: body limit, payment-id validation, explicit USD currency
   rule, durable idempotency, correct failure codes.
4. Cross-isolate rate counters for money/credential buckets, plus `/mcp` limits.
5. CI (syntax, unit, integration, bundle, audit, secret scan).

**Remaining risks** are listed in section H; the largest are that no live
NOWPayments callback has been replayed end-to-end (both documented
canonicalisations are now accepted and tested against the provider's example, but
which one the provider actually signs for nested fields has not been observed),
there is no external rate limit/WAF configured, and there is no alert sink.

## B. Findings

### C1 — Lock ownership lived in memory (Critical)

- **Files:** `src/worker.js` (`withKvLock`), `LockDO`.
- **Root cause:** `LockDO` kept `tails`/`releases` maps in instance memory; no
  lease, no expiry, no fencing, no acquisition timeout. `withKvLock` silently
  fell back to an in-isolate queue when acquisition failed.
- **Impact:** a crashed or evicted holder blocked guestbook, snake and order
  transitions forever; concurrent isolates could both believe they held a lock;
  a stale holder could write after losing it.
- **Fix:** `src/lockdo.js` + `src/lock.js`. Durable record
  `{token, fence, expires}`, monotonic per-key fence, atomic multi-key write,
  owner-only release/renew, `verify` used as `lock.assert()` immediately before
  every protected write, bounded retry with a 5 s timeout that raises
  `LockTimeoutError` instead of degrading.
- **Proof:** `tests/lock.test.mjs` — 100 concurrent acquisitions (one owner),
  per-key isolation, wrong-owner release, expired lease recovery, stale owner
  blocked, storage failure recovered, 2,000 cycles leave no records.
- **Limits:** no FIFO fairness (not needed), no re-entrancy.

### C2 — Ledger was not atomic and hid failures (Critical)

- **Files:** `src/worker.js` (`ledgerAdd`, `ledgerSum`).
- **Root cause:** KV read → modify → write, all inside `try { } catch (e) { }`.
- **Impact:** two donations at the same time lost one; a failed write looked
  successful, so totals silently drifted from reality.
- **Fix:** ledger moved to Durable Object storage (`lb:<day>`), one atomic
  multi-key `put` per event, serialised operations, optional event id for
  idempotency, one-time seeding of the legacy KV value (never overwritten),
  `ledgerConsistency()` for diagnostics, and `LedgerError` thrown on failure.
- **Proof:** `tests/lock.test.mjs` — 20 concurrent deliveries of one payment
  credit once; 50 concurrent payments all kept; negative totals clamped; zero
  refused; seeding does not overwrite newer days.
- **Limits:** event ids are pruned at 5,000 / 40 days; a replay older than that is
  not de-duplicated by the ledger alone.

### C3 — NOWPayments IPN could mis-credit (Critical)

- **File:** `src/worker.js` (`handleNowPaymentsIpn`), new `src/payments.js`.
- **Root cause:** unbounded `request.text()`; idempotency list capped at 300 and
  read-modified-written without a lock; no `payment_id` validation; no currency
  check, `actually_paid_at_fiat` treated as USD.
- **Impact:** double credit on retry/concurrency, unbounded memory on a large
  body, a EUR invoice converted with the USD rate, and a malformed id written into
  KV keys and log lines.
- **Fix:** bounded body (16 KB, depth 8), 128-hex signature requirement,
  `nowPaymentsDecision()` with id/status/currency/amount rules, ledger-first
  idempotent credit keyed `np:<payment_id>`, idempotent view update under the
  `crypto` lock, `500` on storage failure so the provider retries safely, owner
  notification on every rejection.
- **Proof:** `tests/payments.test.mjs` (18 cases) and `tests/ipn.local.mjs`
  (11 endpoint checks: unsigned, wrong signature, EUR, malformed id, non-final
  status, oversized body, credited, replay, plus the provider's own example
  signed with each documented canonicalisation and a nested-`fee` replay).
- **Limits:** both documented canonicalisations are covered, but neither has been
  observed on a real callback (see H).

### H1 — Rate limiting was per-isolate (High)

- **Fix:** `edgeLimit()` adds a Durable Object counter for `admin`, `hook`,
  `ipn`, `mcp`, `gb`, `snstart`, `snpost`, `net`; counters are pruned hourly by
  the object's alarm; a failure logs `rate.backend_error` and falls back to the
  local counter. `clientIp` no longer trusts `x-forwarded-for`.
- **Proof:** `tests/lock.test.mjs` (limit crossing, per-client isolation, alarm
  pruning) and the existing integration check "the admin route rate limits
  password guessing" (23 of 45 rejected).
- **Limits:** analytics buckets stay local by design; the edge `RATE_LIMITER`
  binding and WAF are not configured in the repo.

### H2 — `/mcp` was unbounded (High)

- **Fix:** 60 req/min (local + DO), 32 KB body with depth check, batch ≤ 20,
  arguments ≤ 8 KB and depth ≤ 6, method ≤ 64 chars, JSON-RPC id type validated.
- **Proof:** syntax + bundle + existing MCP integration checks; no dedicated
  endpoint test was added (listed as remaining test work).

### H3 — Unbounded bodies on webhooks and forms (High)

- **Fix:** NoaPay webhook 32 KB, guestbook 8 KB + depth, snake 4 KB, all through
  `src/http.js`.
- **Proof:** `tests/http.test.mjs`; integration guestbook checks; IPN 413 check.

### M1 — Crypto view could drift from the ledger (Medium)

- **Fix:** `rememberCryptoCredit()` is idempotent on the payment id and runs under
  the `crypto` lock; a retry repairs the view after a partial failure.

### M2 — No CI (Medium)

- **Fix:** `.github/workflows/ci.yml` — four jobs (unit/check, bundle + secret
  scan, integration + IPN, dependency audit), pinned actions, `npm ci`.

### F1 — A rejected payment was only visible in Cloudflare logs (Follow-up, High)

- **Files:** `src/worker.js` (`ipnLog`, payments tab), new `src/ipnlog.js`.
- **Root cause:** every IPN wrote a 30-row KV log, but the panel never showed it,
  it did not record the price currency, it lost rows under concurrency (plain
  KV read-modify-write) and `bad_sig` rows were only counted.
- **Impact:** an owner whose real NOWPayments payment was refused would not
  notice unless they opened Cloudflare logs or the Telegram `a:ipn` view.
- **Fix:** history is written under the durable `ipnlog` lock, keeps 50 bounded
  records with payment id, price currency, reason and UTC time, and is rendered
  in `/admin?tab=payments` with per-outcome counts. The same tab now shows the
  `ledgerConsistency()` verdict (covered / days lower than the frozen copy /
  not active / unreadable). Because the legacy KV value is frozen after the
  migration, the check measures coverage rather than equality — a strict
  equality check would have flagged every new donation as a mismatch. Both boxes
  are admin-only and escaped.
- **Proof:** `tests/ipnlog.test.mjs` (9 cases) and 9 new checks in
  `tests/ipn.local.mjs`: the panel renders, lists the accepted `444 · USD`, the
  rejected `111 · EUR` with `price currency EUR is not USD`, the malformed id,
  the duplicate badge, the ledger box and a verdict, and contains no IPN secret.
- **Limits:** diagnostics only, not a financial record; a body that cannot be
  parsed has no id/currency to show.

## C. Changes

| File | Change |
|---|---|
| `src/lock.js` | new — pure lease/fence/ledger/rate decision helpers |
| `src/lockdo.js` | new — durable `LockDO`: locks, ledger, rate counters |
| `src/http.js` | new — bounded body readers, depth/size guards |
| `src/payments.js` | new — pure NOWPayments IPN validator |
| `src/ipnlog.js` | new — bounded IPN history records, outcome labels, ledger summary |
| `src/worker.js` | `withKvLock` rewritten; ledger rewritten; IPN hardened; MCP/guestbook/snake/NoaPay limits; shared rate limiter; `LockDO` re-exported |
| `tests/lock.test.mjs` | new — concurrency, leases, fencing, ledger idempotency, rate counters |
| `tests/payments.test.mjs` | new — IPN decision matrix |
| `tests/http.test.mjs` | new — body limits and depth |
| `tests/ipn.local.mjs` | new — IPN endpoint **and admin-panel** checks against a local Worker |
| `tests/ipnlog.test.mjs` | new — history normalisation, outcome counts, ledger verdicts |
| `.github/workflows/ci.yml` | new — CI |
| `docs/audit-remediation-baseline.md` | new |
| `docs/concurrency-and-locking.md` | new |
| `docs/payment-integrity.md` | new |
| `docs/storage-consistency.md` | new |
| `docs/security-hardening.md` | new |
| `docs/production-readiness.md` | new |
| `docs/remediation-report.md` | new (this file) |
| `docs/payment-integrity.md` | added the “Where the outcome is visible” section |
| `package.json` | added the `test:ipn` script |
| `AGENTS.md` | updated the test count and the new modules |

Deleted files: none. Frontend assets: unchanged. Protected configuration
(`site.config.js`, `wrangler.jsonc`, `src/home.html`, `src/overlay.html`,
`src/version.js`): unchanged, verified by `git diff`.

## D. Test results

Passed:

```
npm run check                                        OK
npm test                                             98/98
npm run test:seed                                    ok
npm run test:integration                             70/70
node tests/ipn.local.mjs                             9/9
npx wrangler deploy --dry-run --outdir dist           ok (LockDO resolved)
npm audit --omit=dev                                  0 vulnerabilities
node --check on every src/public/test/script file     ok
```

Failed during the work and fixed (not skipped): two guestbook integration checks
and one stored-markup check failed because the guestbook and snake callbacks did
not accept the new lock handle, so `lock.assert()` threw and the handler answered
`400`. Fixed by taking the handle; the suite then passed 70/70.

Not executed / not available:

- production deployment (no Cloudflare credentials in this workspace; see H);
- a real NOWPayments or NoaPay callback with real credentials;
- Cloudflare edge rate limiting / WAF;
- browser accessibility runs and Lighthouse (no frontend change, so not re-run —
  this means accessibility was **not** re-verified in this session);
- Cloudflare Durable Object eviction in the real runtime; the tests simulate a
  fresh instance and advancing time, not a real eviction.

## E. Security assessment

- **Authentication:** Basic auth, constant-time compare, server-side checks on
  every privileged route, POST-only destructive actions. No session, so no
  session fixation or cookie flags to audit.
- **Authorization:** every admin route re-checks the password; order webhooks are
  bound to a token that resolves to that order.
- **CSRF:** `crossSite()` on every state-changing POST; Basic auth reduces the
  browser-driven attack surface. No explicit token.
- **XSS:** escaping helpers + CSP nonces unchanged; guestbook/snake inputs
  bounded and stored as data (verified by the integration suite).
- **SSRF:** unchanged and verified — loopback, private, link-local, metadata and
  non-standard ports refused, redirects re-validated.
- **Webhooks:** HMAC, constant-time compare, timestamp window (NoaPay), delivery
  dedupe, durable idempotency (NOWPayments), `500` on local failure so retries are
  safe.
- **Rate limiting:** global per client for the sensitive buckets via the Durable
  Object; local counters elsewhere; edge/WAF not configured.
- **Financial integrity:** see `docs/payment-integrity.md`; ledger atomic and
  idempotent, `paid` terminal, amounts/currencies validated server-side.
- **Storage:** money in durable storage, locked read-modify-write for the three
  lists, KV retained where a single writer makes it safe.
- **Backups:** existing checksum/version/secret-deny-list/preview-token/never-un-pay
  behaviour audited and covered by tests; unchanged.
- **Secrets:** no secret in tracked source (CI grep), backup export filters
  secret keys (integration-verified), logs do not contain signatures or payloads.
- **Dependencies:** two dev-only direct dependencies, 0 known vulnerabilities.

## F. Performance assessment

Measured: bundle size 752.93 KiB raw / 179.09 KiB gzip (wrangler dry run). Test
suite durations are in the test output but are not application latency.

Not measured: Worker startup time, real request latency, KV operation counts in
production, DO contention under load. The changes add at most one Durable Object
round trip to a locked write and to the sensitive rate buckets; no benchmark was
run, so **no speedup or slowdown is claimed**.

## G. Production readiness

Security 8/10, Architecture 7/10, Financial integrity 8.5/10, Reliability 8/10,
Testing 8/10, Maintainability 7.5/10, Performance 6.5/10, Accessibility not
re-measured, SEO 9/10 (untouched), overall **8/10** for the audited backend
surface. Rationale per score is in `docs/production-readiness.md`.

## H. Remaining work

**Must fix before relying on crypto donations**

1. Confirm the NOWPayments signature against one real `finished` callback whose
   payload includes the nested `fee` object. The code now accepts both documented
   bases — a deeply key-sorted body and the documented top-level key list
   `JSON.stringify(body, Object.keys(body).sort())` — each in three
   serialisations, so either choice the provider makes validates. What cannot be
   known from the documentation alone is which one it actually uses; the admin
   panel's IPN log shows a signature mismatch if neither matches. Capture the raw
   body and the header from the first real callback as a fixture.

**Should fix soon**

2. Add a Cloudflare WAF rate-limiting rule (or the `RATE_LIMITER` binding) in
   front of `/admin`, `/noapay/webhook`, `/api/nowpayments-ipn`.
3. Add a durable alert sink for `lock_do.error`, `ledger.*` and `rate.backend_error`
   (today they are console + Telegram only).
4. Add MCP endpoint tests (rate limit, body cap, batch cap) — currently covered by
   the pure helpers only.
5. Request correlation ids in logs.

**Optional**

6. Split `src/worker.js` (~8,000 lines) into route modules; the new pure modules
   show the pattern.
7. Replace Basic auth with a session + CSRF token if the panel grows.
8. Re-run the accessibility and Lighthouse passes and record the numbers.

**Requires owner action / external access**

9. Set `NOWPAYMENTS_IPN_SECRET`, `USD_TO_TOMAN`, `STATS_PASSWORD` in production.
10. Deploy (`npx wrangler deploy`) — no Cloudflare credentials exist in this
    workspace, so the production Worker was **not** updated by this audit.
11. Approve the ledger seeding by sending the first real donation (it is
    automatic and non-destructive).

**Requires explicit approval**

12. Any change to the protected identifiers, domain, Worker name or Daramet /
    Telegram destinations — none were changed.
