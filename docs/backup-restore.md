# Backup and restore — December 6, 2026

Source of truth: `src/backup.js` (format, deny-list, checksum),
`src/restore.js` (diff planning) and, in `src/worker.js`,
`buildBackup()`, `handleContentExport()`, `handleRestorePreview()` and the
`content.preview` / `content.restore` actions in `handleContentPost()`.

## Two kinds of file

| File | How to get it | What it contains |
|---|---|---|
| Content backup | `/admin?tab=backup` → **Download backup file**, or `GET /admin/content.json` | `{ exportedAt, source, content, shop }` — the `content:v1` and `shop:v1` values |
| Full backup (v2) | `GET /admin/content.json?all=1` | every restorable KV key with a checksum (orders, guestbook, scores, counters, content, shop) |
| Pre-restore copy | `GET /admin/content.json?previous=1` | the `content:v1` + `shop:v1` state saved just before the last restore |

The preview accepts both the content file and the full v2 file. A full file is
recognised by `app: "aslicode"` + a `keys` object; the `app` value is a file
format contract kept from the previous name, not visible branding.

### Full backup format (v2)

```json
{
  "app": "aslicode",
  "version": 2,
  "at": "2026-12-06T00:00:00.000Z",
  "keyCount": 42,
  "skippedSecretKeys": 0,
  "checksum": "<sha256>",
  "keys": { "<kv-key>": "<value as text>" }
}
```

- `version` is required; v1 files are still accepted (their checksum, when
  present, is recomputed over the same canonical form).
- `checksum` is SHA-256 of `JSON.stringify()` of the keys object with its keys
  sorted, so JSON formatting in the file does not matter. A mismatch rejects the
  file before any write.
- Content/full upload limit: **2 MB** (`file.size`), checked in
  `content.preview`.
- Secrets are never written into a backup: `noapay:v1`, `snake:key`,
  `content:restore-pending:v1`, `content:pre-restore:keys:v1` and every key
  starting with `tg:`, `ann:`, `idem:` or `noapay:delivery:`.
  Orders (`noapay:order:*`) are data, not secrets, and are kept.

## Restore flow (two steps, no JS needed)

1. `POST /api/content` with `action=content.preview`, the file in the `backup`
   field and `mode=replace|merge`. The file is validated, the diff is computed
   for projects, posts and products, and the plan is stored in
   `content:restore-pending:v1` with a **15-minute TTL**. The response is a
   redirect to `/admin/restore?token=…`; nothing public has changed.
2. The preview page shows added/changed/removed counts. The form posts
   `action=content.restore` with that `token` and `confirm=yes` to
   `/api/content`. The stored plan must exist and its token must match.

- Before anything is applied, the current content and shop are copied to
  `content:pre-restore:v1`; for a full backup each key that will change is also
  copied to `content:pre-restore:keys:v1` with a 30-day TTL.
- Replace mode replaces the three content lists and any shop products in the
  file. Merge mode keeps everything with an id/slug that is not in the file.
- A restore never deletes a KV key: keys that are not in the backup are left
  untouched. Orders are special-cased by `restoreOrderValue()`, so a stored
  `paid` order is never overwritten with a non-paid value.
- The pending plan is deleted after a successful apply. A failed apply leaves it
  valid, so the same preview can be retried.
- The token is checked against the stored plan. Admin Basic auth is still
  required for both the preview page and the POST.

## Safety checks in the meantime

- Invalid JSON, a missing/unknown version, a checksum mismatch, an oversized
  file, or a content file without `projects`/`posts` arrays are rejected with a
  visible error and change nothing.
- Old `noapay:orders` is read through `legacyOrdersToRecords()`; a legacy record
  with an unknown status is not trusted as paid.
- The Telegram daily backup uses the same v2 document
  (`devparsi-backup-<date>.json`) and the same deny-list.

## Tests

- `tests/backup.test.mjs` — secret deny-list, checksum, version ceiling, legacy
  files.
- `tests/restore.test.mjs` — replace/merge diffs, plan counts, no deletion.
- `tests/integration.local.mjs` — preview → confirm, token reuse, restore does
  not un-pay an order (against a local Worker with seeded KV).
