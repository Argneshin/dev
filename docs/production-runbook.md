# Production Runbook

Operational reference for deploying, verifying and rolling back this site.
Companion to `docs/deployment.md` (build/deploy steps) and
`docs/phase3-production-readiness.md` (audit result).

## 1. Bindings and secrets

Bindings (set once per environment):

| Name | Type | Notes |
|---|---|---|
| `STATS_KV` | KV namespace | All data: content, orders, guestbook, scores, counters, backups. Binding name is fixed. |
| `LOCK_DO` | Durable Object (`LockDO`) | Cross-isolate lock for guestbook and Snake writes. |
| `RATE_LIMITER` | Rate Limit binding (optional) | Account-level rate limit; falls back to in-memory buckets when absent. |

Secrets (Cloudflare dashboard → Worker → Settings → Variables, never in code):

| Name | Required | Notes |
|---|---|---|
| `STATS_PASSWORD` | yes (for admin) | Basic auth password for `/stats` and `/admin/guestbook`. Must be 10+ chars and not `changeme`. |
| `TELEGRAM_BOT_TOKEN` | optional | Telegram setup, backup delivery, notify-test. |
| `TELEGRAM_CHAT_ID` | optional | Backup delivery target. |
| `INDEXNOW_KEY` | optional | `INDEXNOW_DISABLED=1` skips submission. |

NoaPay is **not** configured through secrets: `apiKey` and `webhookSecret` live in
KV under `noapay:v1` and are edited from `/admin` (masked, never echoed). Set
them before taking payments.

Compatibility identifiers that must never be renamed: `STATS_KV`, `BACKUP_APP`
(the value is `aslicode`), the `:aslicode-webhook` bot signing salt, `noapay:*`
and `content:*` KV keys, and the NoaPay webhook URL.

One Worker serves the site: `dev`, and it owns **both** custom domains —
`dev.rrast.ir` (primary) and `arshia.rrast.ir` (legacy, `301` → primary). The old
`aslicode` script no longer exists, so `wrangler.jsonc` names `dev` and a plain
`npx wrangler deploy` updates production. Details in
[deployment.md](deployment.md#hosts-and-workers--read-before-every-deploy).

## 2. Pre-deploy checklist

1. `npm run check` prints `OK`.
2. `npm test` is fully green.
3. `npm run test:seed`, then start a local Worker and
   `BASE=http://127.0.0.1:3002 node tests/integration.local.mjs` (integration checks).
4. `npm run backup:kv` — raw KV snapshot to `backups/` (gitignored). Record the file
   name; this is the rollback source for data. See [kv-backup-restore.md](kv-backup-restore.md).
5. `npx wrangler deploy --dry-run` succeeds.
6. Confirm `.dev.vars` is not staged (`git status`).

## 3. Deploy

```
npm run check && npm test
npm run test:seed
npx wrangler dev --port 3002 --ip 127.0.0.1 --persist-to .wrangler/state
BASE=http://127.0.0.1:3002 node tests/integration.local.mjs
npx wrangler deploy
```

After deploy, verify on the primary host: `dev` is the Worker behind
`dev.rrast.ir` **and** `arshia.rrast.ir`, so one deploy covers both.
- `https://dev.rrast.ir/healthz?cb=<random>` reports the commit just deployed.
- `https://arshia.rrast.ir/` answers `301` to the matching `https://dev.rrast.ir/…` URL.
- `/`, `/about`, `/pricing`, `/shop` return 200.
- `/stats` and `/admin/guestbook` require Basic auth.
- `/api/telegram-setup` rejects GET (405).
- Webhook endpoint rejects a bad signature (401).

## 4. Payment operations

- Invoice creation uses `noapay:v1` config; if unconfigured the shop redirects
  with `unconfigured`.
- Webhook: HMAC over `timestamp:body`, 300 s stale window, delivery idempotency
  with 7-day TTL. A failed write returns 500 and leaves the delivery key
  unset so NoaPay retries without a false duplicate.
- Cron runs every minute; NoaPay reconciliation every 10 minutes.
- Order states: `created → invoice_pending → pending → paid` (terminal). A
  second `paid` event answers `already paid` and writes nothing.

## 5. Backup and restore

- Daily backup runs on its cron schedule; format v2 (v1 accepted on restore).
- Pre-restore snapshot kept for 30 days.
- Restore validates checksum and denies the secret deny-list; failed key writes
  are reported before content is rewritten.
- Raw KV disaster-recovery dump: `npm run backup:kv` (see
  [kv-backup-restore.md](kv-backup-restore.md)). `backups/` is gitignored; dumps
  may contain secrets.
- Never rename `BACKUP_APP` or the `:aslicode-webhook` salt.

## 6. Rollback

- Code: redeploy the previous Worker version (Cloudflare keeps prior deployments).
- Data: restore from the pre-restore snapshot key (30-day window), the latest app
  backup file, or the raw KV dump from `npm run backup:kv` (see
  [kv-backup-restore.md](kv-backup-restore.md)). Verify checksum before applying.
- If a bad deploy changed only assets, redeploying the previous version is
  enough; KV is untouched by deploys.

## 7. Incident triage

- 401 on admin: check `STATS_PASSWORD` is set and ≥ 10 chars.
- 503 on `/stats`: `STATS_PASSWORD` missing.
- Payments not reconciling: check `noapay:v1` config and cron trigger.
- High CLS on first visit: expected with `display=optional` on a cold cache;
  repeat visits use the cached font.
- `RATE_LIMITER` absent: rate limits are per-isolate only; add a WAF rule for
  account-level protection.

## 8. Contacts

- Owner identity: DevParsi / Argneshin. Footer and Telegram identity are fixed
  and must not change.
- No deploy, push or production data change is performed by automated agents.
