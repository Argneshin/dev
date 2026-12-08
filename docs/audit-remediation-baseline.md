# Audit baseline — DevParsi Worker

Recorded before any remediation edit, as Phase 1 of the audit. This file is the
reference the remediation report links back to.

## Architecture

One Cloudflare Worker (`src/worker.js`, ~8,000 lines) serves everything:

- HTML shells rendered from `src/home.html`, `src/overlay.html`, `src/404.html`
  with `{{key}}` placeholders filled from `site.config.js`.
- Static assets from `public/` (`app.js`, `style.css`, grid/world map, skills).
- The public API (`/api/*`), the developer surface (`/mcp`, `/openapi.json`,
  `/ask`, `/api/sandbox/echo`, `/.well-known/*`).
- The admin panel (`/admin`, Basic auth with `STATS_PASSWORD`) which edits one
  KV entry (`content:v1`), the shop (`shop:v1`), NoaPay config (`noapay:v1`)
  and restores full backups.
- Payment webhooks: NoaPay (`/noapay/webhook`, HMAC-SHA256 over
  `timestamp.body`) and NOWPayments (`/api/nowpayments-ipn`, HMAC-SHA512 over
  the key-sorted body).
- A cron trigger every minute (`runCron`): NoaPay reconciliation, Daramet
  donation polling, notifications, backups, queued bot commands.
- One Durable Object (`LockDO`, SQLite class, binding `LOCK_DO`) used as a
  cross-isolate mutex.
- One KV namespace (`STATS_KV`).

There is no build step and no framework. `wrangler.jsonc` keeps the deployed
Worker name `aslicode` on purpose (data/integration contract).

## Feature inventory

| Area | Route(s) | Auth |
|---|---|---|
| Landing page + short links | `/`, `/<id>`, `/go/<id>` | public |
| Content pages | `/about`, `/contact`, `/privacy`, `/pricing`, `/projects`, `/blog`, `/blog/<slug>`, `.md` twins, `/blog/feed.xml` | public (drafts need Basic auth) |
| Shop | `/shop`, `/shop.md`, `/shop2` (301) | public |
| Checkout | `POST /api/shop/order`, `POST /api/shop/custom` | public, server-side price |
| NoaPay webhook | `POST /noapay/webhook` | HMAC-SHA256 + 300 s window |
| NOWPayments IPN | `POST /api/nowpayments-ipn` | HMAC-SHA512 |
| Telegram webhook | `POST /api/telegram-webhook` | secret token path |
| Guestbook | `GET/POST/DELETE /api/guestbook` | public / Basic auth for delete |
| Snake leaderboard | `GET/POST /api/snake`, `POST /api/snake/start` | signed session |
| Stats | `/stats`, `/api/stats`, `/api/achievements` | Basic auth / public |
| Admin | `/admin`, `/admin/restore`, `/admin/content.json`, `POST /api/content` | Basic auth |
| Developer surface | `/mcp`, `/ask`, `/openapi.json`, `/api/sandbox/echo`, `/.well-known/*` | public |
| Network tools | `/api/network/ipinfo`, `/api/network/checkhost` | public |
| SEO/machine files | `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/index.md`, `/entities`, `/keywords.txt`, `/feeds/schema.jsonl`, `/<key>.txt` | public |

## Security boundaries

1. **Admin/operator** — HTTP Basic, password from `STATS_PASSWORD`, compared
   with a constant-time helper (`src/auth.js`). Admin writes additionally pass
   a cross-site check (`crossSite()` in `src/net.js`).
2. **Payment providers** — HMAC signature over the exact payload, compared
   constantly, with a timestamp window for NoaPay and delivery-id dedupe.
3. **Order ownership** — orders are addressed by a 24-hex ref and an invoice
   token; a webhook may only move the order its token resolves to.
4. **Telegram** — webhook path contains a derived secret, compared constantly.
5. **Public inputs** — validated per endpoint; `CheckHost` has an SSRF guard
   (`src/net.js`) that resolves names and refuses private/loopback/link-local
   answers and re-validates every redirect.
6. **Browser** — CSP with nonces, `escHtml` for HTML and `scriptJson` for
   script contexts, `noopener noreferrer` on external links.

## Storage inventory (KV `STATS_KV`)

| Key | Purpose | Writer | Concurrency |
|---|---|---|---|
| `content:v1` | projects, posts | `/api/content` | single admin writer |
| `shop:v1` | product catalogue | `/api/content` | single admin writer |
| `noapay:v1` | NoaPay apiKey + webhook secret | `/api/content` | single admin writer |
| `noapay:order:<ref>` | one order | webhook, cron, admin | read-modify-write, needs a lock |
| `noapay:invoice:<token>` | token → ref index | order creation | write once |
| `noapay:delivery:<id>` | webhook delivery dedupe | webhook | write once, TTL |
| `noapay:orders` | legacy single-value orders | read-only migration source | read only |
| `content:pre-restore:v1` | snapshot before restore | restore | write once |
| `guestbook:v1` | guestbook messages (max 100) | guestbook API | read-modify-write, needs a lock |
| `snake:v1` | leaderboard + seen sessions | snake API | read-modify-write, needs a lock |
| `crypto:v1` | crypto donation summary | NOWPayments IPN | read-modify-write, needs a lock |
| `don:day:v1` | daily donation ledger | cron + IPN | read-modify-write, needs atomicity |
| `notif:v1`, `mon:v1`, `rate:v1`, `indexnow:last:v1` | cursors, alerts, rate, IndexNow result | cron/admin | single writer |
| `clicks:v1`, `stats:v5:*` | visit counters and cached stats | batched via `waitUntil` | best effort |
| `tg:pend`, `tg:cmd:*`, `ann:*`, `idem:*` | bot queues, announcements, idempotency | bot | TTL'd |

Durable Object `LockDO`: locks only, **in memory** before this audit (see
finding C1).

## Integration inventory

- Daramet (`daramet.com`) donation page scrape — read-only, cached.
- NoaPay (`api.noapay` style invoice API) — invoice creation, status polling.
- NOWPayments IPN — inbound only.
- Telegram Bot API — notifications, webhook, backup delivery.
- GitHub / YouTube / Instagram / Telegram public counters.
- Google Fonts (`fonts.googleapis.com`, `fonts.gstatic.com`) proxied.
- IndexNow (Bing, Yandex) — outbound after a publish.
- Cloudflare DNS-over-HTTPS for `CheckHost`.

## Initial state of the checks (before remediation)

```
npm run check            OK
npm test                 63 tests, 63 pass
npm run test:seed        ok
npm run test:integration 70/70 checks passed
npx wrangler deploy --dry-run   ok
npm audit --omit=dev     0 vulnerabilities
```

All existing tests passed, which is exactly why the defects below matter: the
suite did not cover cross-isolate locking, ledger atomicity, IPN currency
handling or body limits.

## Known defects recorded at baseline

| ID | Severity | Finding |
|---|---|---|
| C1 | Critical | `LockDO` kept ownership and its wait queue in memory only: no lease, no expiry, no fencing token, no acquisition timeout. A crashed or evicted holder blocked the resource forever, and `withKvLock` silently fell back to a single-isolate lock when acquisition failed. |
| C2 | Critical | `ledgerAdd` was a KV read-modify-write with an empty `catch`: concurrent donations lost events and a failed write looked successful. |
| C3 | Critical | NOWPayments IPN had no body limit, an in-KV idempotency list capped at 300, a read-modify-write race on `crypto:v1`, no payment-id validation, and treated `actually_paid_at_fiat` as USD without checking `price_currency`. |
| H1 | High | Rate limits were process-local `Map` counters only; there was no shared or edge layer for `/admin`, webhooks, MCP or the IPN. |
| H2 | High | `/mcp` had no rate limit, no body cap, no batch cap and no argument cap. |
| H3 | High | Guestbook, snake and NoaPay webhook bodies were read unbounded. |
| M1 | Medium | Crypto summary and ledger were two independent writes: the summary could drift from the financial record. |
| M2 | Medium | No CI workflow existed; nothing enforced the suite on push. |

## Protected configuration fingerprints (must not change)

SHA-256 at the start of the audit:

```
27dc753b1b226856d08fb119f1fde78d29c64bc2991bd8557cca9455e7c41dcd  site.config.js
e9e9420a5e59a51c423972388289be8d01e4315296f3cbb7b968d5a4483dfb9f  wrangler.jsonc
ef4c1bd5415a61bfd07ad7c6489a4354cf820ff74e5cd027577cbac87873ad0f  src/home.html
b6aee7b42bedbab3ae91cc09f603cd27eacafa270f5437af2b2f29d38dd9ac53  src/overlay.html
```

These files were not edited. `git diff --stat -- site.config.js wrangler.jsonc
src/version.js` is empty at the end of the remediation. Nothing in the protected
list (domain, canonical URL, preview domain, brand, Worker name `aslicode`,
`STATS_KV`, backup `app: "aslicode"`, `:aslicode-webhook` salt, `noapay:*`,
`content:*`, Daramet `63448`/`AsliCode`, Telegram `@Dev_Parsi`) was touched.

## Limitations of this baseline

- No production credentials or production data were available or used.
- Cloudflare's edge rate-limiting binding (`RATE_LIMITER`) is not present in
  `wrangler.jsonc`; the audit did not create it (that is a dashboard/WAF
  change for the owner).
- No real NOWPayments callback was replayed; the signature canonicalisation is
  exercised against locally generated payloads only.
