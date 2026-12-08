# Storage consistency

Cloudflare KV is eventually consistent and has no compare-and-swap, so any
read-modify-write on KV can lose an update. The audit classified every KV write
by whether that matters and moved the ones that do.

## Classification

| Write | Safe without atomicity? | Why |
|---|---|---|
| `content:v1`, `shop:v1`, `noapay:v1` | yes | single writer (`/api/content`, admin only), last write wins by design |
| `noapay:order:<ref>` | no | two webhooks / webhook + cron; a slow `cancelled` must not overwrite `paid` |
| `guestbook:v1` | no | two visitors posting together dropped one message |
| `snake:v1` | no | two submissions dropped one score |
| `crypto:v1` | no | two IPNs dropped one donation from the bar |
| `don:day:v1` | no | **money**; lost updates and swallowed errors |
| `clicks:v1`, `stats:v5:*` | yes (approximate) | visit analytics; batched with `waitUntil`, best effort by design |
| `indexnow:last:v1`, `notif:v1`, `mon:v1`, `rate:v1` | yes | single writer (cron/admin) |
| `noapay:delivery:<id>` | append-only | check-then-write is intentional so a failed handler is retried |
| `idem:gb:<key>`, `tg:pend`, `ann:*` | yes | TTL'd best-effort helpers |

## What changed

1. **Ledger** moved from a KV read-modify-write to Durable Object storage
   (`lb:<day>`), written with one atomic multi-key `put` inside a serialised
   operation. The KV value is read once for seeding and never written again by
   the ledger path. A failed write now raises `LedgerError` instead of being
   swallowed by an empty `catch`.
2. **The three locked lists** and the **order record** kept their KV layout (so
   existing data and the restore format stay compatible) but every write is now
   fenced: `lock.assert()` runs immediately before the write, and the lock record
   itself is durable.
3. **The crypto summary** is now derived from the durable credit and written
   under the `crypto` lock, idempotently on the provider payment id.

## Key sizes and bounds

| Record | Bound | Behaviour at the bound |
|---|---|---|
| `guestbook:v1` | 100 messages, text ≤ 300 chars, name ≤ 30, body ≤ 8 KB | oldest dropped |
| `snake:v1` | 20 board entries, 200 seen sessions | oldest dropped |
| `crypto:v1` | 40 recent items, 60 names, 300 ids | trimmed by amount / recency |
| `don:day:v1` legacy | 60 days | oldest dropped |
| `lb:<day>` (durable) | one record per day, ids ≤ 5,000 / 40 days | pruned |
| `clicks:v1` | one entry per path/source/country | existing behaviour |
| `rate:<bucket>:<id>` (DO) | one record per client per bucket, pruned hourly by alarm | deleted |

KV values stay far below the 25 MiB limit; the largest realistic record is
`content:v1` plus the shop catalogue, which is administrator-authored.

## Consistency checks

- `ledgerConsistency(env)` compares each day's legacy KV total with the durable
  total and reports every difference. It is the tool named in the migration
  procedure for the ledger.
- The admin backup export remains the full KV dump (secret keys filtered), and
  the restore path validates checksum, version, secret deny-list and the
  "never un-pay an order" rule before writing anything (`src/backup.js`,
  `src/restore.js`).

## Caches

`memoStore`, `pageCache`, `qrCache`, `donateMem` and the local rate map are
per-isolate memory. They are caches of values, never a source of truth, and are
safe to lose on eviction:

- `memo()` caches finished values only (never a shared promise across requests);
- the guestbook cache is invalidated on write;
- the IPN clears `donateMem` after a credited payment.

The local rate map is documented as an approximation; see
`docs/security-hardening.md`.

## Migration and rollback

The ledger migration is additive and non-destructive:

1. KV `don:day:v1` is read, not modified.
2. `/ledger/seed` imports days that do not exist durably; `lb:seeded` makes it a
   one-time operation.
3. Rolling back the Worker leaves the KV value exactly as it was; the durable
   ledger keeps its own records but is not consulted by an older Worker.

No production data was migrated, modified or deleted during this audit. The
seeding runs on the first donation after deploy.
