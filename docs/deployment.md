# Deployment — November 30, 2026

Domain: `https://arshia.rrast.ir`. Runtime: Cloudflare Worker with KV, Cron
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

`wrangler secret put <NAME>` or the dashboard; never commit `.dev.vars`.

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

- The deployed Worker is still named `aslicode` in `wrangler.jsonc` on purpose:
  renaming it creates a different `*.workers.dev` address and a new Worker, so
  the owner has to decide when to move. The KV binding (`STATS_KV`), the
  `aslicode` `app` value in backup files, the `:aslicode-webhook` bot signing
  salt, the `noapay:*` and `content:*` KV keys and the NoaPay webhook URL are
  data/integration contracts and must not be renamed by a branding change.
  Visible identity (page text, footer, terminal, backup file names, MCP/ARD
  identifiers) is `DevParsi` / `Argneshin`.
- No breaking migration is required: old `noapay:orders` is still read and
  converted lazily to `noapay:order:*` on first access, guarded by
  `noapay:legacy-migrated:v1`.
- The pre-restore snapshot key keeps 30 days of rollback data.
- Backup format moved from v1 to v2; v1 files are accepted on restore.

## Deploy steps

1. `npm run check` (must print `OK`).
2. `npm test` (63 unit tests, including branding, translation and auth coverage).
3. `npm run test:seed`, start the local Worker as above, then `npm run test:integration` (70 checks).
4. `npx wrangler deploy`.
5. Smoke-test the production routes listed in [production-test-report.md](production-test-report.md).
6. Check the Cloudflare dashboard for the Cron trigger and the KV namespace.

## Rollback

- Code: `git revert <sha>` then `npx wrangler deploy`.
- Data: restore the pre-restore snapshot or the last Telegram backup.
- Never delete the KV namespace; data lives there.

## Status in this environment

**BLOCKED.** `wrangler whoami` reports "not authenticated" and there is no
`CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` in the environment, so no
deploy was attempted and no production data was read or changed. All work is
committed on `main`-compatible local branches and ready for the owner to deploy.
See [production-test-report.md](production-test-report.md) for the full BLOCKED
list.
