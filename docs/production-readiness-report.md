# Production readiness report — 2026-12-08

Project: `Argneshin/dev` · primary domain `https://dev.rrast.ir` · legacy
`https://arshia.rrast.ir` · Cloudflare Worker **`dev`**.
This report describes state that was measured, not planned. Every check below
was run in this session; anything that could not be run is labelled as such.

## 1. Initial state (measured, before any change)

| Item | Observed |
|---|---|
| Git | `main` at `f6a7f8e`; working tree clean except an ignored `.tmp/`; migration commits `7439752`, `202d6c6`, `f6a7f8e` present |
| Workers in the account | `argpages`, `asli`, `dashali`, `dev`, `friend`, `panel`, `r-rrast-ir`, `tunpanel` — **no `aslicode`** (`GET …/workers/scripts/aslicode` → `404`) |
| Custom domains | `dev.rrast.ir` → service `dev` (enabled), `arshia.rrast.ir` → service `dev` (enabled) |
| `wrangler.jsonc` | `"name": "aslicode"` — a Worker that does not exist |
| Live build | `/healthz` = commit `7439752d…`, version `6a972258-…` |
| Bindings on `dev` | `STATS_KV` (`186081d6…9228`), `LOCK_DO` (`LockDO`), secret `STATS_PASSWORD`; compatibility date `2026-10-01`; observability on with persisted logs |
| Missing secrets | `NOWPAYMENTS_IPN_SECRET`, `USD_TO_TOMAN`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` (and `INDEXNOW_KEY`) |
| `npm audit` | 3 high (dev toolchain: `wrangler` → `miniflare` → `ws`) |
| GitHub Actions | Last 6 runs all **failure** |
| Tests | `npm run check` OK, `npm test` 122/122, `npm run test:integration` 70/70, `npm run test:ipn` 14/21 on reused state / 21/21 on fresh state |

## 2. Confirmed defects

| # | Severity | Defect | Evidence |
|---|---|---|---|
| 1 | **High (deployment)** | `wrangler.jsonc` named `aslicode`, a Worker that no longer exists. `npx wrangler deploy` therefore created a new, domain-less Worker and left `dev.rrast.ir` on the previous build — the "old version stays on the main site" failure. | `workers/scripts/aslicode` → 404; only `dev` owns both custom domains; a real deploy of the old config uploaded a Worker with no traffic |
| 2 | **High (CI)** | CI failed on every push. The integration job ran the IPN suite on the same state straight after the integration suite; the shared `/admin` budget (40/min) was already spent by the 45-guess rate-limit check, and `USD_TO_TOMAN` was missing, so signed IPNs verified but credited nothing. | GitHub Actions API: `Run npm run test:ipn` failed on all six recent runs; reproducing the CI environment locally gave exactly 15/21, and 21/21 once both causes were fixed |
| 3 | **Medium (security)** | `http://dev.rrast.ir/` answered `200` with the full page over plaintext. HSTS only upgrades a visitor after one secure response, so the first request was unprotected. | live `curl -I http://dev.rrast.ir/` → `HTTP/1.1 200 OK` |
| 4 | Low (docs) | `docs/deployment.md` told operators to deploy two Workers (`aslicode` **and** `dev`), and the migration report claimed `aslicode` was still deployed. Both were false and would have produced defect 1 again. | source of this report |

No defect was found in the payment decision logic, the redirect rules, the CSP,
the admin boundary or the data model. The previously hardened areas
(signature canonicalisation, idempotency, ledger, locking, SSRF guard) behave as
their tests describe.

## 3. Root causes

1. **Worker name drift.** The Worker was renamed to `dev` while `wrangler.jsonc`
   kept the old name. Nothing compared the two, and `tests/brand.test.mjs`
   asserted the *stale* name, so the drift was locked in by a passing test.
2. **CI environment never matched the local one.** `.dev.vars` in CI lacked
   `USD_TO_TOMAN` and the suites shared one Durable Object state, so the second
   suite inherited the first suite's spent rate-limit budget.
3. **HTTPS was assumed to be a Cloudflare setting**, but "Always Use HTTPS" is
   off for this zone, and nothing in the Worker upgraded plaintext requests.

## 4. Changes implemented

| File | Change |
|---|---|
| `wrangler.jsonc` | `"name": "aslicode"` → `"dev"`, with a comment saying why. A plain `npx wrangler deploy` now updates the Worker behind both custom domains. No binding, KV id, DO class, cron or compatibility value changed. |
| `tests/brand.test.mjs` | The identifier test now asserts the name that actually owns the custom domains instead of the retired one. |
| `src/domain.js` | New `httpsUpgradeTarget()` and `httpsUpgradeStatus()`: plaintext → `https://` (301 for `GET`/`HEAD`, 308 otherwise), loopback/`.local`/`.test` hosts exempt. |
| `src/worker.js` | The upgrade runs first in `fetch()`, before the legacy-host redirect and before any handler. |
| `tests/domain.test.mjs` | +3 tests (upgrade target, local-host exemption, status codes) — 8 → 11 domain tests. |
| `.github/workflows/ci.yml` | `USD_TO_TOMAN=100000` added to the CI `.dev.vars`; a dedicated step restarts the Worker on fresh seeded state before the IPN suite. |
| `tests/ipn.local.mjs` | A `429` on `/admin` now prints the exact cause (spent shared admin budget) instead of only failing seven checks. |
| `package-lock.json` | `npm audit fix` (dev toolchain only; `wrangler` 4.171.1). |
| `AGENTS.md`, `docs/deployment.md`, `docs/production-runbook.md`, `docs/domain-migration-report.md`, `docs/security-audit.md` | Corrected the Worker story, documented the missing secrets, recorded the plaintext-HTTP fix and the production-pass findings. |

No branding, product name, KV key, backup value, webhook salt, Telegram identity,
Daramet account or third-party URL was touched.

## 5. Cloudflare configuration changes

| Change | Detail |
|---|---|
| Deployed Worker | `dev` version `2b0df34a-d68b-42a4-bb34-0d27786ac869` from commit `6cea1be5ca40b0e22b963538ce86eb47670641da` (build `2026-12-08T03:18:34Z`) |
| Bindings | Unchanged: `STATS_KV` `186081d6…9228`, `LOCK_DO`/`LockDO`, cron `* * * * *`, `observability.enabled` |
| Custom domains | Unchanged: `dev.rrast.ir` and `arshia.rrast.ir` both on `dev`, `enabled: true`. No domain was added, moved or removed. |
| Deleted resources | None. No KV namespace, Durable Object, secret or record was deleted or rewritten. |
| Not possible | Reading DNS records (token scope is Workers only: `/zones/<id>/dns_records` → `Authentication error`), so DNS changes must be made in the dashboard. |

## 6. Secret availability (names only, values never read)

| Name | Status on `dev` | Behaviour while absent |
|---|---|---|
| `STATS_PASSWORD` | **present** (value not readable through the API, so only existence is confirmed) | `/admin`, `/stats` answer `401` — intended boundary |
| `NOWPAYMENTS_IPN_SECRET` | **absent** | `POST /api/nowpayments-ipn` → `503 not configured`, recorded in IPN history and counted as `not_configured` |
| `USD_TO_TOMAN` | **absent** | signatures verify, nothing is credited to the ledger |
| `TELEGRAM_BOT_TOKEN` | **absent** | notifications skipped, no crash |
| `TELEGRAM_CHAT_ID` | **absent** | same |
| `INDEXNOW_KEY` | absent (optional) | index submission skipped |

No secret was invented, generated or written to a file. `wrangler secret put`
was not used, because setting a password the owner cannot retrieve would lock
the owner out of their own panel.

## 7. Provider-side configuration

| Provider | Access | State |
|---|---|---|
| NOWPayments dashboard | **not available** (no API key/dashboard session) | IPN URL and secret could not be inspected or changed — BLOCKED BY MISSING ACCESS |
| NoaPay | **not available** | webhook URL could not be inspected or changed — BLOCKED BY MISSING ACCESS |
| Telegram Bot API | **not available** (no token) | webhook could not be set or verified — BLOCKED BY MISSING CREDENTIAL |

## 8. Security fixes and findings

- **Fixed:** plaintext HTTP served the site. Now `301`/`308` to HTTPS. Loopback
  stays plain HTTP so `wrangler dev` and the integration suite keep working
  (re-verified: 70/70 after the change).
- **Verified live:** CSP with a per-request nonce and no `'unsafe-inline'`;
  `strict-transport-security: max-age=31536000`; `nosniff`; `SAMEORIGIN`;
  `permissions-policy`; `referrer-policy`; `cache-control: no-store` on `/admin`.
- **Verified live:** anonymous `/admin`, `/admin?tab=payments`, `/stats` → `401`;
  `GET /api/nowpayments-ipn` → `405` with `allow: POST`; unsigned
  `POST /noapay/webhook` → `401`.
- **Shared rate limiting:** the sensitive buckets (`admin`, `hook`, `ipn`, `mcp`,
  `gb`, `sn*`, `net`) are counted in `LOCK_DO` durable counters, so the budget is
  shared across isolates. The public `api`/`count`/`static` buckets remain
  per-isolate and `RATE_LIMITER` is not bound in production — residual risk,
  owner-side Cloudflare rule recommended.
- **Dependencies:** `npm audit` → 0 vulnerabilities.
- **Not re-audited line by line in this session:** the full route surface. The
  existing audit in `docs/security-audit.md` covers those areas and their tests
  still pass; this report does not claim a fresh white-box review of every
  handler.

## 9. Payment verification

| Check | Result |
|---|---|
| Unit rules (`src/payments.js`, signature canonicalisation, currency, amounts, idempotency) | PASS — 122/122 unit tests |
| Endpoint behaviour against a local Worker | PASS — 21/21 on fresh state: documented key-list form, recursive sorted form, tampered nested fee, tampered amount/currency/payment id, malformed id, oversized body → 413, unsigned → 401, replay → `duplicate`, unconfigured → recorded |
| Admin payments panel (local, authenticated) | PASS — accepted/rejected/duplicate rows, reasons, ledger-consistency box, no secret echoed |
| Live IPN endpoint | `GET` 405, `POST` 503 `not configured`, plaintext `POST` 308 → HTTPS |
| Live credit of a real payment | **NOT EXECUTED** — would be a real financial transaction, and the secret is absent anyway |
| Provider-side IPN URL | **BLOCKED** — no dashboard access |

## 10. Data reliability

- KV (`STATS_KV`) and `LOCK_DO` are unchanged; the deploy does not touch data.
- Backup/restore rules are covered by the unit suite (`tests/backup.test.mjs`,
  `tests/restore.test.mjs`) and the local integration suite (preview → confirm,
  one-time token, pre-restore snapshot, secret deny-list). Those tests passed in
  this session.
- A restore was **not** run against production, and no production key was read or
  written. Recovering a bad deploy is documented in `docs/backup-restore.md` and
  in the rollback section of `docs/deployment.md`.
- Retention/limits (backup payload cap, IPN history cap, delivery dedupe TTL)
  are unchanged and still asserted by tests.

## 11. Frontend and accessibility

Checked in the cloud browser against production (`/`, `/?lang=en`, `/shop`, at
1440 and 390 CSS pixels):

- No console errors and no failed requests (the only CSP messages came from the
  audit script injecting into the page, which the policy correctly refused).
- No horizontal overflow at 390 or 1440 (`scrollWidth === clientWidth`), `lang`
  and `dir` correct per language (`fa`/`rtl`, `en`/`ltr`), single `h1` per page.
- axe-core (WCAG 2.0/2.1/2.2 A+AA): **0 violations** on all three pages
  (29, 29 and 17 rule groups passing); skip link present; focus outline visible
  (`solid 1.6px`).
- Not covered: every interactive flow (guestbook submit, admin login, shop
  checkout) was not clicked through, and screenshots were not compared
  pixel-by-pixel. This is a sampled audit, not a full manual WCAG conformance
  review.

## 12. Performance (single cloud-browser run per page)

| Page / viewport | FCP | LCP | CLS | TTFB | Resources / transferred |
|---|---|---|---|---|---|
| `/` 1440 | 432 ms | 1048 ms | 0.0008 | 2 ms (edge cache hit) | 18 / 209 KB |
| `/?lang=en` 390 | 480 ms | 1732 ms | 0.058 | 259 ms | 19 / 3.7 KB (assets cached) |
| `/shop` 390 | 204 ms | 204 ms | 0 | 80 ms | 11 / 0.6 KB (cached) |

Worker total upload 769.94 KiB (183.40 KiB gzip). Values come from a single
run on a shared cloud browser, so they indicate magnitude, not a lab benchmark;
no before/after comparison was possible because the previous build is no longer
reachable. No bottleneck required a code change; nothing was "optimised" on a
guess.

## 13. Tests and CI

| Command | Result |
|---|---|
| `npm run check` | OK |
| `npm test` | **125/125** (122 + 3 new domain tests) |
| `npm run test:integration` | **70/70** |
| `npm run test:ipn` | **21/21** (fresh state) |
| CI step order reproduced locally (fresh state → integration → restart → ipn) | 70/70 then 21/21 |
| `npx wrangler deploy --dry-run` | OK, `LOCK_DO` resolved, 769.94 KiB / 183.40 KiB gzip |
| `npm audit` | 0 vulnerabilities |

The workflow now has five jobs (syntax/unit, bundle with its secret scan,
integration + IPN, audit). CI after the fix: the GitHub Actions runs for
`7d0c093` and `b72c859` both concluded **success** (the six runs before them had
all failed).

## 14. Deployment

- `npx wrangler deploy` (Worker `dev`, from `wrangler.jsonc`).
- Version `2b0df34a-d68b-42a4-bb34-0d27786ac869`, commit
  `6cea1be5ca40b0e22b963538ce86eb47670641da`, `/healthz` and `/version` on both
  hosts report that commit.
- Pushed to `main` (`7d0c093..b72c859`, then `4d25707`) without force.
- Earlier in the session the same config was deployed as version
  `c1e7eec0-…` from `be023a9`; that deploy is what proved defect 1 was gone.

### Deployment provenance — one open question

After the manual deploy, three more Worker versions appeared that this session
did not upload: `fed3e94f` (03:13:04Z), `988f42f5` (03:19:32Z) and `c5e2da04`
(03:25:26Z), all attributed to the same account token, each a few seconds after a
push (03:12:19, 03:18:58, ~03:25). That pattern fits an automatic build/deploy on
push (Workers Builds / Git integration), but the account's builds endpoints
returned errors to this token and no build trigger was readable, so the trigger
**could not be confirmed**. What is certain, and was re-checked after all of
them: `https://dev.rrast.ir/healthz` reports commit `6cea1be` with
`buildTime 2026-12-08T03:18:34Z`, HTTPS redirects and headers
behave as described below, and every version's author is the same account, so
nothing foreign was deployed. The owner should confirm whether a Git integration
auto-deploys, because two deploy paths make "which build is live" harder to
answer than one.

## 15. Live acceptance (after the final deploy)

| Path | Result |
|---|---|
| `/`, `/?lang=fa`, `/?lang=en`, `/projects`, `/blog`, `/shop`, `/pricing`, `/support` (302 → Daramet), `/developers` | 200 (support: 302 by design) |
| `/openapi.json` 200 `application/openapi+json`, `/llms.txt` 200, `/index.md` 200 `text/markdown`, `/sitemap.xml` 200 `application/xml`, `/robots.txt` 200 | 200 |
| `/healthz`, `/version` | 200, commit `6cea1be` |
| `/admin`, `/admin?tab=payments` | 401 (Basic auth boundary) |
| `/stats` | 401 |
| `GET /api/nowpayments-ipn` | 405 + `allow: POST` |
| `POST /api/nowpayments-ipn` (unsigned) | 503 `not configured` |
| `GET/POST /noapay/webhook` | 405 / 401 |
| `http://dev.rrast.ir/` | 301 → `https://dev.rrast.ir/` (new) |
| `POST http://dev.rrast.ir/api/nowpayments-ipn` | 308 → HTTPS, method preserved (new) |
| `http://arshia.rrast.ir/projects` | 301 → `https://arshia.rrast.ir/projects` |
| `arshia.rrast.ir` `/`, `/?lang=fa`, `/projects`, `/blog`, `/shop`, `/about?x=1`, `/unknown-route`, `/sitemap.xml`, `/healthz` | 301 to the same path/query on `dev.rrast.ir`, one hop, `200` after following |
| `POST arshia.rrast.ir/api/nowpayments-ipn` | 503, **not** redirected (webhook keeps working) |
| `POST arshia.rrast.ir/noapay/webhook` | 401, not redirected |
| Canonical/sitemap/robots on the new host | `dev.rrast.ir` only; old host name appears 0 times in `/`, `/projects`, `/blog`, `/shop` |

## 16. Task classification

| Task | Status |
|---|---|
| Establish real repository and Cloudflare state | **VERIFIED COMPLETE** |
| Align the deploy target with the Worker that owns the domains | **VERIFIED COMPLETE** (deployed, live commit confirmed) |
| Domain redirects and canonical host | **VERIFIED COMPLETE** (live) |
| Plaintext HTTP → HTTPS | **VERIFIED COMPLETE** (deployed, live 301/308) |
| Security headers, admin boundary, endpoint methods | **VERIFIED COMPLETE** (live) |
| Automated tests (unit / integration / IPN) | **VERIFIED COMPLETE** (125/70/21) |
| CI workflow correctness | **VERIFIED COMPLETE** — GitHub Actions runs `7d0c093` and `b72c859` both `success`, after six consecutive failures |
| Dependency audit | **VERIFIED COMPLETE** (0 vulnerabilities) |
| Accessibility sample | **VERIFIED COMPLETE** for three pages; full WCAG conformance **NOT** claimed |
| Performance measurement | **VERIFIED COMPLETE** (sampled); no regression baseline |
| NOWPayments live crediting | **BLOCKED BY MISSING CREDENTIAL** (`NOWPAYMENTS_IPN_SECRET`, `USD_TO_TOMAN`) |
| NOWPayments dashboard IPN URL | **BLOCKED BY MISSING ACCESS** |
| NoaPay webhook URL and sandbox callback | **BLOCKED BY MISSING ACCESS** |
| Telegram webhook and test notification | **BLOCKED BY MISSING CREDENTIAL** |
| Admin payments panel on production | **BLOCKED BY MISSING CREDENTIAL** — the panel is `401` to this session; `STATS_PASSWORD` exists but its value is the owner's |
| Backup/restore against production | **NOT APPLICABLE / INTENTIONALLY NOT RUN** — would touch live data; covered by local tests |
| Full white-box review of every handler | **NOT COMPLETE** — existing audit and its tests pass; no new full review was performed |
| Search Console / webmaster registration | **NOT APPLICABLE** (excluded by the brief) |

## 17. Remaining blockers and owner actions

1. **Cloudflare dashboard → Worker `dev` → Settings → Variables and Secrets**
   (or `npx wrangler secret put <NAME>`):
   - `NOWPAYMENTS_IPN_SECRET` — from NOWPayments → Settings → the IPN secret of
     the *same* store whose callbacks this site handles. Never the API key.
   - `USD_TO_TOMAN` — a positive number, the rate policy the owner wants. The
     code does not invent one; unset means nothing is credited.
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` — the existing bot; do not create a
     new identity.
   Then `POST https://dev.rrast.ir/api/telegram-setup` once (Basic auth) to point
   the bot's webhook at the new domain, and confirm a harmless test notification.
2. **NOWPayments dashboard** — set the IPN URL to
   `https://dev.rrast.ir/api/nowpayments-ipn`.
3. **NoaPay dashboard** — set the webhook to
   `https://dev.rrast.ir/noapay/webhook`.
4. **Confirm `STATS_PASSWORD`** is the intended value; if it is a placeholder,
   rotate it with `npx wrangler secret put STATS_PASSWORD` (10+ characters).
5. **Optional hardening**: enable Cloudflare "Always Use HTTPS" for `rrast.ir`
   (the Worker already upgrades, this is belt-and-braces) and add an
   account-level rate-limit rule for `/api/*`, or bind `RATE_LIMITER`, to cover
   the per-isolate public bucket.
6. `www.arshia.rrast.ir` is in the redirect list but has no DNS record; add one
   only if that name was ever published.
7. DNS edits need a token with zone permissions, or the dashboard — the current
   token is Workers-scoped.
