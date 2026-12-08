# KV backup and restore — December 8, 2026

Companion to [deployment.md](deployment.md) and [production-runbook.md](production-runbook.md).
This covers the **raw Cloudflare KV** layer (`STATS_KV`), which is separate from the
app-level content backup (`/admin/content.json`, documented in
[backup-restore.md](backup-restore.md)). Use this before any release that touches data,
and before running a restore through the admin panel.

## Namespace

| Item | Value |
|---|---|
| Binding | `STATS_KV` |
| Namespace id | `186081d6ee8348f89f9ac781849e9228` |
| Config | `wrangler.jsonc` → `kv_namespaces[0]` |

## Automated export (backup)

One command, provided by `scripts/kv-backup.mjs`:

```
npm run backup:kv                 # remote (production) export
npm run backup:kv -- --local      # local .wrangler/state export
npm run backup:kv -- --out backups/pre-release.json
npm run backup:kv -- --prefix noapay:        # only keys with a prefix
npm run backup:kv -- --exclude-secrets       # drop the secret deny-list keys
```

What it does:

1. `wrangler kv key list` (auto-paginated) for `STATS_KV`.
2. Writes the key names to a temp JSON file.
3. `wrangler kv bulk get <keys.json>` and saves the dump to
   `backups/kv-<ISO timestamp>.json` (or `--out`).
4. Prints the key count and file size.

Output format (wrangler's native dump):

```json
{
  "content:v1": { "value": "{\"projects\":[...],\"posts\":[...]}" },
  "guestbook:v1": { "value": "[]" }
}
```

Requirements: `CLOUDFLARE_API_TOKEN` (or `wrangler login`) for remote mode.

Security:

- The dump is a **raw** KV export and may contain secrets (`noapay:v1`,
  `snake:key`, …). `--exclude-secrets` drops the deny-list (mirrored from
  `src/backup.js`: `noapay:v1`, `snake:key`, `content:restore-pending:v1`,
  `content:pre-restore:keys:v1`, and keys starting with `tg:`, `ann:`, `idem:`,
  `noapay:delivery:`).
- `backups/` is gitignored. Never commit a dump, never paste it into chat or
  tickets, and store it in a secret manager or encrypted storage.

## Restore steps

### A. Restore the whole namespace from a raw dump (disaster recovery)

The dump format (`{key: {value}}`) is **not** what `wrangler kv bulk put` accepts.
Convert first, then put.

1. Convert the dump to the put format:

   ```
   node -e '
     const fs = require("node:fs");
     const dump = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
     const out = Object.entries(dump).map(([key, v]) => ({ key, value: v.value }));
     fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2));
   ' backups/kv-<timestamp>.json /tmp/kv-restore.json
   ```

2. Dry-run against local state first:

   ```
   npx wrangler kv bulk put /tmp/kv-restore.json --local --binding STATS_KV
   ```

3. Apply to production (only after verifying the file and the target namespace):

   ```
   npx wrangler kv bulk put /tmp/kv-restore.json --remote --binding STATS_KV
   ```

   `bulk put` overwrites existing keys and does **not** delete keys that are absent
   from the file, so a partial restore leaves stale keys in place. To remove a key,
   use `wrangler kv key delete <key> --remote --binding STATS_KV`.

4. Verify: `npx wrangler kv key list --remote --binding STATS_KV` and
   `curl -s https://dev.rrast.ir/healthz`.

Notes:

- `bulk put` writes values as text. Binary values are not handled by this flow.
- TTL/expiration metadata from the original keys is **not** preserved by `bulk get`
  (it only returns `value`), so re-put keys get no expiration. For this app that is
  acceptable: no KV key relies on TTL except delivery-dedupe keys (`noapay:delivery:*`),
  which are safe to recreate with a fresh TTL or to skip.
- Do **not** restore `noapay:v1` from an untrusted or stale dump without re-checking
  the credentials in `/admin` afterwards.

### B. Restore content/shop through the app (preferred for content)

For content and shop data, prefer the app's own restore flow, which validates the
checksum, denies the secret list, and never un-pays an order:

1. `POST /api/content` with `action=content.preview`, the backup file in the `backup`
   field and `mode=replace|merge`. Nothing public changes yet.
2. Review the preview at `/admin/restore?token=…`.
3. POST `action=content.restore` with the token and `confirm=yes`.

See [backup-restore.md](backup-restore.md) for the full flow, deny-list and safety
checks. The pending plan lives in `content:restore-pending:v1` (15-minute TTL).

### C. Roll back a bad restore

- The app copies the previous `content:v1` + `shop:v1` to `content:pre-restore:v1`
  before applying, and each changed key to `content:pre-restore:keys:v1` (30-day TTL).
- For a raw KV restore, keep the pre-restore dump (step 1 of section A) and
  re-apply it the same way.

## Release checklist integration

Before every production deploy, run:

```
npm run check
npm test
npm run backup:kv          # raw KV snapshot → backups/ (gitignored)
npm run test:seed && BASE=http://127.0.0.1:3002 node tests/integration.local.mjs
npx wrangler deploy --dry-run
npx wrangler deploy
```

Record the backup file name in the release notes. If a deploy or restore goes
wrong, restore from that file (section A) or from the app pre-restore snapshot
(section B/C).
