# Security audit — November 30, 2026

Scope: Cloudflare Worker (`src/worker.js`), the public pages in `public/`, and
the local build scripts. No production traffic was changed.

## Fixed in this change set

| Risk | Where | Fix | Evidence |
|---|---|---|---|
| Secret in backup | `buildBackup()` | `src/backup.js` deny-list removes `noapay:v1`, `snake:key`, `tg:`, `ann:`, `idem:`, `noapay:delivery:`, `noapay:restore-pending`, `content:pre-restore:keys:v1` from every backup | `tests/backup.test.mjs` + integration check |
| Restore un-paying orders | restore path | `restoreOrderValue()` never overwrites a paid order with a non-paid value | `tests/orders.test.mjs` |
| SSRF / DNS rebinding | `handleCheckHost` | `src/net.js`: IPv4/IPv6 private + ULA + link-local + NAT64 + mapped; credentials and non-80/443 ports refused; DoH A+AAAA with "all answers must be public"; redirects followed manually (max 3) and re-validated per hop | `tests/net.test.mjs` + 7 integration refusals |
| Telegram webhook removal | `handleTelegramSetup` | POST only, same-origin, `confirm=1`, `drop_pending_updates: false` on set and delete | reviewed |
| Notify side effect on GET | router | `POST` only (405 on GET) | integration check |
| CSRF on state-changing POST | `crossSite` | Origin check against the request's own host, i.e. `https://dev.rrast.ir` in production (and loopback in dev) | integration check: evil origin 403, trusted origin 303 |
| Basic-auth password guessing | router | `admin` bucket (40/min) separate from the public bucket | integration check: 18/45 → 429 |
| Webhook replay | webhook | per-delivery key `noapay:delivery:<id>` with 7-day TTL | integration check (duplicate → `duplicate`) |
| Webhook amount tampering | webhook | token match + amount within 0.5 Toman + currency group + terminal `paid` | integration checks |
| Payment state regression | `orders` | `isPaidTransition` + transition table | unit tests |
| Backup exposure | `/admin/content.json` | unchanged (still auth-gated); `?all=1` returns the same auth-gated v2 backup | verified 401 without creds |
| Backup restore abuse | `/admin/restore` | two-step preview + confirm, one-time token, pre-restore snapshot, size limit | integration check |
| Open redirect | router redirects | no user-controlled redirect target; `/shop2` → `/shop` is a constant | verified |
| XSS in guestbook | `handlePostGuestbook` + render | content is stored as data and rendered escaped; integration payload never appears in home HTML | integration check |
| XSS in Snake name | `handleSnake` | name validated/sanitised server-side | reviewed |
| Token leakage | logs/responses | bot token never returned; the webhook secret is read from `env.NOAPAY_WEBHOOK_SECRET` only | reviewed |
| Internal error leakage | handlers | 500 bodies say "internal error" only; details go to `console.error` | reviewed |
| Audit of payment decisions | webhook | `noapay:audit:v1` (last 50, no secrets) | reviewed |

## Still open / accepted

| Item | Status | Note |
|---|---|---|
| Guestbook/Snake cross-isolate races | FIXED | Lock moved to the `LOCK_DO` Durable Object (single global instance), serialising writers across isolates; in-isolate Map kept only as a fallback when the binding is absent. Data stays in KV (`guestbook:v1`, `snake:v1`), so no data migration is required and backups/restores are unchanged. |
| In-memory rate limit | PARTIAL | Per isolate unless `RATE_LIMITER` is bound; add a Cloudflare WAF rate-limit rule for the account-level layer. |
| Achievements in `localStorage` | ACCEPTED | Cosmetic only; no payment, permission or access is granted from them. |
| CSP allows `unsafe-inline` (none) | RESOLVED | Both `script-src` and `style-src` now use a per-request nonce and contain no `'unsafe-inline'`. Inline `style="…"` attributes were converted to classes/data attributes, and all `<style>` elements carry the nonce. Cloudflare Web Analytics beacon loads under the new CSP (verified: `static.cloudflareinsights.com/beacon.min.js` → 200, no console violation). |
| Real production verification | DONE (2026-12-08) | Verified against the live Worker; see the production pass below and [production-readiness-report.md](production-readiness-report.md). |

## 2026-12-08 production pass

Checked against the live Worker, not only the source.

| Item | Result | Evidence |
|---|---|---|
| Plaintext HTTP | **FIXED** — `http://dev.rrast.ir/` answered `200` with the whole page over plaintext; HSTS only upgrades a visitor after one secure visit. The Worker now answers `301` (`308` for a method-bearing request) to the same URL on `https://`. Loopback/local test hosts are exempt so `wrangler dev` still serves plain HTTP. | `src/domain.js` (`httpsUpgradeTarget`, `httpsUpgradeStatus`), `tests/domain.test.mjs`, live re-check |
| Response headers | PASS — `content-security-policy` with a per-request nonce and no `unsafe-inline`, `strict-transport-security: max-age=31536000`, `x-content-type-options: nosniff`, `x-frame-options: SAMEORIGIN`, `permissions-policy`, `referrer-policy: strict-origin-when-cross-origin` | live `curl -I https://dev.rrast.ir/` |
| Admin boundary | PASS — `/admin`, `/admin?tab=payments` and `/stats` answer `401` with `cache-control: no-store` and `WWW-Authenticate` for anonymous requests | live |
| Payment endpoint surface | PASS — `GET /api/nowpayments-ipn` → `405` + `allow: POST`; `POST` → `503 not configured` while `NOWPAYMENTS_IPN_SECRET` is unset; `POST /noapay/webhook` → `401` for an unsigned body | live |
| Shared rate limiting | PASS (sensitive buckets) — `admin`, `hook`, `ipn`, `mcp`, `gb`, `sn*`, `net` go through `edgeLimit` on the `LOCK_DO` durable counters, so the budget is shared across isolates, not per instance. The public `api`/`count`/`static` buckets stay in-memory per isolate; `RATE_LIMITER` is not bound in production. | `DO_RATE_BUCKETS` in `src/worker.js`, integration check (18/45 → 429) |
| Accessibility (WCAG 2.2 A/AA) | PASS on the audited pages — axe-core reports **0 violations** on `/`, `/?lang=en` and `/shop` (29/29/17 rules passing); skip link present, focus outline visible | cloud browser + axe-core 4.x |
| Dependency audit | PASS — `npm audit` reports 0 vulnerabilities after the dev-toolchain lockfile update | `npm audit` |
| Secrets | `STATS_PASSWORD` present on the `dev` Worker; `NOWPAYMENTS_IPN_SECRET`, `USD_TO_TOMAN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` absent. Absence fails safe (`503`/skipped notifications), never a fake success. | Workers API bindings + `wrangler secret list` |

Residual risk: the public `api` bucket is per isolate, so a distributed flood can exceed it by the number of isolates. An account-level Cloudflare rate-limit rule (or binding `RATE_LIMITER`) remains the owner-side hardening step.

## Security headers observed (local)

`X-Content-Type-Options: nosniff`, no `X-Frame-Options` header (clickjacking is covered by CSP `frame-ancestors 'self'`), `Referrer-Policy:
strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(),
geolocation=()`, `X-Robots-Tag: noindex` on admin. CSP is present and unchanged.
CORS is not set (same-origin only), which is correct for this site.

## Secrets handling

No value was printed, logged or committed. `.dev.vars` was used only locally and
is gitignored. The test key `test-api-key` / `test-webhook-secret` are synthetic
and were checked into `.tmp/` (also gitignored) only to seed local KV.
