# Production test report — November 30, 2026

Environment: Node 24.22.1, wrangler 4.167.0, `wrangler dev --port 3001 --ip
127.0.0.1 --persist-to .wrangler/state` with `.dev.vars`
(`STATS_PASSWORD=local-test-password-123`, `INDEXNOW_DISABLED=1`). All data is
synthetic and local: seeded KV keys, no production KV, no real order, no real
payment. Production was not modified.

## Commands

```
npm test                     # 33 unit tests, node:test
npm run check                # site.config.js + syntax check
node tests/integration.local.mjs   # 48 checks against a running local Worker
```

The integration run needs a seeded KV first (the exact `wrangler kv key put`
commands are in [deployment.md](deployment.md#local-integration-run)); it was
run twice in this change set, the second time after every fix.

## Unit tests — 33/33 pass

| File | Covers |
|---|---|
| `tests/orders.test.mjs` (17) | ref/key format, token validation, `created → pending → review → paid`, paid is terminal, failed/expired/cancelled terminal, unknown state, no-op transitions, history cap, Toman parsing (formatted and Persian digits), amount tolerance, currency groups, webhook decisions (unknown token, token mismatch, amount, currency, already paid, illegal transition, missing total), cron polling window, legacy conversion, restore never un-pays |
| `tests/backup.test.mjs` (8) | secret deny-list, version/checksum/count, checksum stability, edited file rejected, newer version rejected, v1 file accepted with secrets stripped, key-restore planning never deletes |
| `tests/net.test.mjs` (6) | public vs private IPv4, IPv6 loopback/link-local/ULA/mapped/NAT64, host name rules, target normalisation, all-DNS-answers rule |
| `tests/restore.test.mjs` (4) | replace/merge diffs, identical lists, plan table shape |

## Integration checks — 48/48 pass

Run against a real Worker handler with a seeded KV, over HTTP.

| Group | Checks | Result |
|---|---|---|
| Routes | `/`, `/shop`, `/pricing`, `/blog`, `/blog/feed.xml`, `/sitemap.xml`, `/llms.txt`, `/entities`, `/developers` = 200; `/shop2` = 301 to `/shop` | 10/10 |
| Admin auth | no credentials 401, wrong password 401 | 2/2 |
| Webhook signature | wrong secret 401, timestamp 400 s old 401 | 2/2 |
| Webhook amount/currency | different `total_toman` acknowledged and ignored, order stays unpaid | 2/2 |
| Webhook happy path | signed paid event accepted, order stored as paid, admin list reads the per-order key | 3/3 |
| Legacy orders | an order that only exists in `noapay:orders` is still listed | 1/1 |
| Idempotency | same delivery id → `duplicate`; new delivery for a paid order → `already paid` | 2/2 |
| State machine over HTTP | failed event applied; a paid event cannot revive it; badge stays "failed" | 3/3 |
| Unknown invoice | acknowledged, no order created | 2/2 |
| Guestbook | two posts accepted and both kept, markup stored as data (not executable), home HTML never contains the payload | 3/3 |
| Full backup | version 2 + checksum, contains orders/guestbook/content, contains neither `test-api-key` nor `test-webhook-secret` | 3/3 |
| Restore | preview token issued, preview page renders, confirm applies, a restored backup cannot un-pay order 1, restored guestbook data is visible immediately, token cannot be reused | 6/6 |
| Notify endpoint | GET → 405 | 1/1 |
| CheckHost | refuses `127.0.0.1`, `10.0.0.1`, `169.254.169.254`, `intranet`, port 8080, `[::1]`; follows a real public host (`example.com` → 200, 0 redirects) | 7/7 |
| Rate limit | 45 wrong-password attempts on `/admin`: 18 answered 429 | 1/1 |

CSRF was checked separately with the production host header, because a loopback
host is deliberately trusted for local development:

| Request | Result |
|---|---|
| `POST /api/content` with `Host: arshia.rrast.ir`, `Origin: https://evil.example`, valid Basic auth | **403** |
| Same with `Origin: https://arshia.rrast.ir` | **303** (the action ran and redirected) |
| `GET /admin` with a wrong password and the production host | **401** |

## Not tested (and why)

| Item | Status | Reason |
|---|---|---|
| Real NoaPay invoice + real payment | BLOCKED / EXCLUDED from v1.0.0 | Needs the owner's NoaPay key and a real transaction. The state machine and webhook are tested against the documented payload shape. NoaPay is not part of the v1.0.0 supported feature set and stays disabled by default. |
| Production deploy | BLOCKED | `wrangler whoami` → not authenticated; no `CLOUDFLARE_API_TOKEN` in this environment. |
| Production panel login | BLOCKED | The production `STATS_PASSWORD` is not available here; only the 401 path was confirmed earlier. |
| Search Console / Bing / Yandex indexing | BLOCKED | Account login required. IndexNow receipts are not indexing evidence. |
| Lighthouse / field Core Web Vitals | BLOCKED | No browser in this environment; a Lab score taken elsewhere would not be production data. |
| Telegram setup / notify runtime | BLOCKED | Needs a bot token and chat id. Code path reviewed; the GET method change is verified (405). |
| Snake and guestbook deletion at runtime | PARTIAL | Guestbook is covered; Snake is covered by unit-level state checks only. |
| Daramet live/cached/unavailable transitions | PARTIAL | The public endpoints were read (totals only, no supporter list); a forced failure was not simulated in this run. |

## Regression surface touched

`src/worker.js` (order storage, webhook, cron, backup, restore, CheckHost,
Telegram setup, rate limits, guestbook and Snake writes), `package.json` (test
script), `docs/*`. No page template, CSS, copy, route, identity string or public
API shape was changed; all routes above still answer as before.
