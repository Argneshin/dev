# Deployment — November 30, 2026

Domain: `https://dev.rrast.ir`. Runtime: Cloudflare Worker with KV, Cron
triggers and (optional) the `RATE_LIMITER` binding.

## Bindings

| Binding | Type | Purpose |
|---|---|---|
| `STATS_KV` (namespace) | KV | All data: content, orders, guestbook, scores, counters, backups. The binding name is `STATS_KV`; the Worker reads `env.STATS_KV`. |
| `LOCK_DO` | Durable Object | Serialises guestbook and Snake writers across isolates (single global instance). Migrated from the in-isolate `kvLocks` Map. |
| `RATE_LIMITER` | Rate Limit binding (optional) | Account-level rate limit; the Worker falls back to in-memory buckets when it is absent |
| Cron `* * * * *` | Cron trigger | Runs every minute; inside it NoaPay is reconciled every 10 minutes, reports and the daily backup run on their own schedules |

A single Durable Object (`LOCK_DO`, class `LockDO`) is used as a cross-isolate lock for guestbook and Snake writes. Guestbook and Snake data still live in KV (`guestbook:v1`, `snake:v1`), so no data migration is required and backups/restores are unchanged.

## Secrets (set in the Cloudflare dashboard, never in code)

| Name | Used by | Notes |
|---|---|---|
| `STATS_PASSWORD` | admin panel | Basic auth password |
| (KV `noapay:v1`) | invoice creation, status polling, webhook HMAC | NoaPay `apiKey` and `webhookSecret` are stored in KV under `noapay:v1` and edited from `/admin` (masked, never echoed); they are **not** Worker secrets/env vars. Set them before taking payments.
| `TELEGRAM_BOT_TOKEN` | Telegram setup, backup delivery, notify | Optional |
| `TELEGRAM_CHAT_ID` | backup delivery | Optional |
| `INDEXNOW_KEY` | IndexNow submission | Optional; `INDEXNOW_DISABLED=1` skips submission |
| `NOWPAYMENTS_IPN_SECRET` | `/api/nowpayments-ipn` | HMAC-SHA512 key for the IPN signature. Unset → the endpoint answers `503 not configured` and records the attempt in the IPN history instead of accepting anything. |
| `USD_TO_TOMAN` | crypto donations → Toman | Exchange rate used to credit the support ledger. Unset → signatures verify but nothing is credited. Must be a positive number. |

`wrangler secret put <NAME>` or the dashboard; never commit `.dev.vars`.

## Hosts and Workers — read before every deploy

One Worker serves the site: **`dev`**, and it owns **both** custom domains.

| Worker | Custom domains |
|---|---|
| `dev` | `dev.rrast.ir` (primary), `arshia.rrast.ir` (legacy, `301` → primary) |

`aslicode` is the pre-migration name. That script no longer exists in the account
(`GET /accounts/<account>/workers/scripts/aslicode` → `404`), so it must not be deployed to:
wrangler would create a fresh, domain-less Worker and the live site would keep the old build —
exactly the "old version stayed on the main site" failure. `wrangler.jsonc` therefore says
`"name": "dev"`, and a plain deploy is the correct deploy:

```
npx wrangler deploy
```

Verify on the primary host, not on `*.workers.dev`:

```
curl -s "https://dev.rrast.ir/healthz?cb=$RANDOM"
```

The `commit` in the answer must be the commit you just deployed. `arshia.rrast.ir` is served by
the same Worker (and `301`s navigations to the primary host), so nothing can stay behind on the
old domain.

Settings from before the rename stay exactly as they are, because none of them depend on the
Worker name: the `STATS_KV` namespace is bound by id, `LOCK_DO` carries its migration tag, and the
backup `app: "aslicode"` value, the `:aslicode-webhook` salt and the `noapay:*` / `content:*` KV
keys are stored data. Renaming the deployment target touches no data.

The old-host redirect (`arshia.rrast.ir` → `dev.rrast.ir`, `GET`/`HEAD` only, `301`) lives in
`src/domain.js` and runs inside the Worker, so it ships with the same deploy and needs no
Cloudflare redirect rule.

## Local run (for the integration tests in this repo)

```
cp .dev.vars.example .dev.vars   # add STATS_PASSWORD, INDEXNOW_DISABLED=1
npx wrangler dev --port 3001 --ip 127.0.0.1 --persist-to .wrangler/state
```

Seed the synthetic test data with one idempotent command:

```
npm run test:seed
```

`tests/seed.local.mjs` writes everything `tests/integration.local.mjs` expects
(`content:v1`, `shop:v1`, two orders and their invoice tokens, a legacy
`noapay:orders` record and an empty guestbook) into the local KV under
`.wrangler/state`, and keeps a copy in the git-ignored `.tmp/` folder. Run it
again after a test run to reset the orders to `pending` and clear the delivery
dedupe keys (`rm -rf .wrangler/state` first if a paid order or a seen delivery
id is left behind).

Then `node tests/integration.local.mjs` (expects `BASE=http://127.0.0.1:3001`).

## Migration

- The Worker is `dev` in `wrangler.jsonc` and in the Cloudflare account; it owns both
  custom domains. `aslicode` was the name before the move and the script no longer exists, so it
  is only mentioned as a data contract now: the KV binding (`STATS_KV`), the `aslicode` `app`
  value in backup files, the `:aslicode-webhook` bot signing salt, the `noapay:*` and `content:*`
  KV keys and the NoaPay webhook URL are data/integration contracts and must not be renamed by
  a branding change.
  Visible identity (page text, footer, terminal, backup file names, MCP/ARD
  identifiers) is `DevParsi` / `Argneshin`.
- No breaking migration is required: old `noapay:orders` is still read and
  converted lazily to `noapay:order:*` on first access, guarded by
  `noapay:legacy-migrated:v1`.
- The pre-restore snapshot key keeps 30 days of rollback data.
- Backup format moved from v1 to v2; v1 files are accepted on restore.

## Deploy steps

1. `npm run check` (must print `OK`).
2. `npm test` (unit tests, including branding, translation and auth coverage).
3. `npm run test:seed`, start the local Worker as above, then `npm run test:integration` (integration checks).
4. `npm run backup:kv` — raw KV snapshot to `backups/` (gitignored). Record the file name in the release notes; this is the rollback source for data. See [kv-backup-restore.md](kv-backup-restore.md).
5. `npx wrangler deploy` — this targets `dev`, the Worker behind both custom domains (see
   [Hosts and Workers](#hosts-and-workers--read-before-every-deploy)). Never deploy to
   `aslicode`: that script does not exist any more, so wrangler would create a new Worker and the
   live site would keep the previous version.
5. Confirm the new version is live on the primary host:
   `curl -s "https://dev.rrast.ir/healthz?cb=$RANDOM"` must report the commit you just deployed.
6. Smoke-test the production routes listed in [production-test-report.md](production-test-report.md)
   on `https://dev.rrast.ir`, and check that `https://arshia.rrast.ir/` answers `301` to it.
7. Check the Cloudflare dashboard for the Cron trigger and the KV namespace.

## Rollback

- Code: `git revert <sha>`, then `npx wrangler deploy` (Worker `dev`) and re-check `/healthz`.
- Data: restore the pre-restore snapshot or the last Telegram backup.
- Never delete the KV namespace; data lives there.

## Status in this environment

Deploys are run from this workspace with `CLOUDFLARE_API_TOKEN` (scope: Workers
scripts). `npx wrangler deploy` targets `dev` and was verified on
`https://dev.rrast.ir`, see [production-readiness-report.md](production-readiness-report.md).

The token cannot read DNS (zone API answers `Authentication error`), so the host
→ Worker mapping above comes from the Workers custom-domain list, not from the
DNS records; adding or moving a custom domain still has to be done in the
Cloudflare dashboard.

Production carries one secret, `STATS_PASSWORD` (value not readable through the
API, so it can only be confirmed as present). `/admin` and `/stats` therefore
answer `401` to anonymous requests — which is the intended boundary. Absent:
`NOWPAYMENTS_IPN_SECRET`, `USD_TO_TOMAN`, `TELEGRAM_BOT_TOKEN`,
`TELEGRAM_CHAT_ID`. While they are unset, `POST /api/nowpayments-ipn` answers
`503` and Telegram notifications are skipped. That is a configuration gap, not a
deploy problem; see [production-readiness-report.md](production-readiness-report.md)
for the exact owner actions.
See [production-test-report.md](production-test-report.md) for older BLOCKED
items.
