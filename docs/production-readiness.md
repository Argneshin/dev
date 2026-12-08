# Production readiness

All numbers below come from commands actually executed on 2026-12-08 in this
workspace. Where something was not measured, it says so.

## Evidence

| Check | Command | Result |
|---|---|---|
| Syntax | `node --check src/*.js public/*.js tests/*.mjs` | pass |
| Project checker | `npm run check` | `OK` |
| Unit tests | `npm test` | **114 / 114 pass** (63 before) |
| Integration | `npm run test:seed` + `npm run test:integration` | **70 / 70 pass** |
| IPN endpoint + admin panel | `node tests/ipn.local.mjs` | **21 / 21 pass** (new) |
| Bundle | `npx wrangler deploy --dry-run --outdir dist` | ok, `LockDO` resolved, 752.93 KiB gzip 179.09 KiB |
| Dependencies | `npm audit --omit=dev` | 0 vulnerabilities |
| Protected files | `git diff --stat -- site.config.js wrangler.jsonc src/version.js` | empty |
| Secrets in source | CI grep step | none found |

Not executed here: a real deployment, a real Cloudflare WAF/rate-limit binding,
a live payment callback, browser accessibility runs, Lighthouse.

## Deployment prerequisites

1. `STATS_PASSWORD` secret (≥ 10 characters).
2. `NOWPAYMENTS_IPN_SECRET` secret, matching the NOWPayments dashboard.
3. `USD_TO_TOMAN` (or the live rate source) or crypto support cannot be counted.
4. NoaPay `apiKey` + `webhookSecret` in KV via `/admin?tab=payments` (NoaPay is excluded from the v1.0.0 supported feature set and stays disabled by default; do not enable in v1.0.0).
5. Durable Object binding `LOCK_DO` (already declared) — **do not remove it**;
   without it the lock degrades to a single isolate and the ledger falls back to
   the KV path.
6. Optional: `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` for notifications and
   backup delivery.
7. Recommended (owner action, not in the repo): Cloudflare WAF rate-limiting rule
   in front of `/admin`, `/noapay/webhook` and `/api/nowpayments-ipn` as the
   outer ceiling.

## Scores (evidence-based)

| Area | Score | Basis |
|---|---|---|
| Security | 8/10 | signature + constant-time + idempotency + SSRF + CSP verified by tests; no CSRF token, no external rate limit configured, no alert sink |
| Architecture | 7/10 | one Worker with one DO and one KV; clear separation of pure modules; monolith still large |
| Financial integrity | 8.5/10 | atomic durable ledger, event ids, terminal `paid`, amount/currency validation, recomputable views; both documented signature canonicalisations tested against the provider's example, none yet seen on a live callback |
| Reliability | 8/10 | leases, fencing, retries, explicit failure responses; no external monitoring |
| Testing | 8/10 | 114 unit + 70 integration + 21 IPN/admin checks, concurrency and idempotency covered; no browser E2E |
| Maintainability | 7.5/10 | new logic is in small tested modules; `worker.js` remains ~8k lines |
| Performance | 6.5/10 | no regression measured; the DO adds one round trip on locked writes and on sensitive rate buckets; no profiling done |
| Accessibility | not re-measured | no frontend change in this audit; existing screenshots and axe-based tests were not re-run |
| SEO | 9/10 | no SEO change; existing sitemap/canonical/IndexNow logic untouched |

Overall production readiness: **8/10** for the backend changes made here, with
the explicit caveats above. The site is not "fully audited" in the broad sense
this brief asks for — a single session cannot honestly certify accessibility,
performance and every one of the ~75 routes; what is certified is listed in the
table.

## Operational checklist after deploy

1. `GET /healthz` returns `{status:"ok", commit, buildTime}`.
2. `/admin` opens with the password and the Backup tab lints.
3. Send one small real NoaPay invoice in test mode; confirm the webhook moves it
   to `pending`/`paid` once (Cloudflare logs show one transition).
4. Send one small NOWPayments payment if possible; confirm
   `counted:true` then repeat the same IPN id → `duplicate:true`.
5. Check `wrangler tail` for `lock_do.error`, `ledger.seed_read_failed` or
   `rate.backend_error`.
6. Confirm `/stats` totals for "Support" match the Daramet page plus crypto.

## Rollback

The change is additive and backward compatible: KV layouts are unchanged, the
legacy ledger value is only read, and no data is deleted. Redeploying the previous
Worker restores the previous behaviour; the durable ledger rows and DO lock
records are simply ignored by the older code.
