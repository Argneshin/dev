# Release notes

## v1.0.0 — 2026-12-08

Initial production release of the DevParsi link page on Cloudflare Workers.

### Supported in v1.0.0

- Link page, projects, blog, shop catalogue, pricing page, entities, about/contact/privacy.
- Admin panel (content, products, custom payments, guestbook, backup, ads, help).
- Daramet support card and stats.
- NOWPayments IPN (endpoint behaviour verified; live crediting blocked on missing credentials).
- Backup/restore (content JSON, KV backup/export).
- Accessibility and browser CI (Playwright + axe-core).

### Explicitly excluded from v1.0.0

- **NoaPay payments are excluded from the v1.0.0 supported feature set.** The gateway
  is unverified: no real NoaPay payment or webhook delivery has been tested. It stays
  disabled by default (no credentials configured) and is not part of v1.0.0. Do not
  enable it in production for v1.0.0; treat any NoaPay configuration as experimental.

### Known limitations

- Real NoaPay transaction verification: not performed.
- NOWPayments live crediting: blocked on missing `NOWPAYMENTS_IPN_SECRET` / `USD_TO_TOMAN`.
- Telegram bot: blocked on missing token/chat id.
- Provider-side dashboard configuration (NOWPayments IPN URL, NoaPay webhook URL): not accessible from this environment.

### Provenance

- Source HEAD at release: `c219fb7a772f4cc02679c1f0197132efbb0a7363` (tag `v1.0.0`).
- Production Worker version: `b0e9c185-3e12-4f42-be3f-4fef67b7254c`.
- CI: https://github.com/Argneshin/dev/actions/runs/48061400999 (all jobs success).
