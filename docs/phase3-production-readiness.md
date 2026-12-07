# Phase 3 — Production Readiness & Final Audit

Date: 2026-12-07
Branch: `freebuff/6e04463fe8714852f5fcd57a` (HEAD `a17e1df`)
Scope: audit only — no deploy, no push, no production data change.

## 1. Executive summary

Code-level audit, fixes, tests and measurements for this release are complete.
The audited paths (security, accessibility, performance, payment webhook) now
meet the targets set for this phase, and the full local suite is green.

**Production go-live: NO (not yet).** The code and the audited flows are ready,
but the items in section 9 (owner-side secrets, real payment smoke, monitoring,
and field performance data) are still open. See section 10 for the full
PASS / FAIL / BLOCKED / NOT TESTED matrix.

## 2. Baseline and method

- `npm test`: 63/63 unit tests.
- `npm run test:seed` + `BASE=http://127.0.0.1:3002 node tests/integration.local.mjs`: 70/70.
- `npm run check`: `OK`.
- `npx wrangler deploy --dry-run`: 24 assets, 724.75 KiB / 172.17 KiB gzip, bindings `STATS_KV` + `LOCK_DO`.
- axe-core 4.14.1 on 13 pages (fa/en + admin + stats): 0 violations, 0 JS errors.
- Performance: Chromium, 4x CPU throttle, Slow 3G-ish (1.6 Mbps down / 150 ms RTT),
  cold cache, fresh page + context per run. Lighthouse is not installed; INP is
  not measurable without field/interaction data (recorded as NOT TESTED).

## 3. Performance

| Page / viewport | LCP | CLS | Horizontal overflow |
|---|---|---|---|
| Home, 390 px | 2.24–2.42 s | 0.055–0.058 | none |
| About, 390 px | 1.36–1.56 s | 0.003 | none |
| Shop, 390 px | 0.95–0.98 s | 0.000 | none |
| Home, 1280 px | 1.14–1.48 s | 0.001 | none |
| Shop, 1280 px | 0.74–0.80 s | 0.001 | none |

All LCP values are inside the 2.5 s target. Mobile CLS on Home is inside the
0.1 target but is the weakest number in the set; it comes from the web font
swap and is addressed by `display=optional` plus a preload of the page-language
font (see trade-off below). Zoom 200% overflow was found on `/about`, `/pricing`
and `/shop` (80–175 px) and is fixed (section 4).

Transfer reduction for the mobile Home page: 581 KiB → 244 KiB. Two causes:
the hero logo moved to a 32.8 KiB WebP served through `<picture>`, and the
341 KiB `logo.png` that was being downloaded as favicon / apple-touch-icon on
every page was replaced by `icon-64.png` (4.2 KiB) and `icon-180.png` (19.9 KiB).

Font trade-off (documented, intentional): `FONTS_URL` now uses
`display=optional`. A first-time visitor on a slow link may see the fallback
font for that visit instead of a late swap; this keeps CLS at ~0.05 instead of
up to ~0.31. Repeat visitors get the cached font with no shift.

## 4. Accessibility

- axe-core: 0 violations on all 13 pages, with `bypassCSP` and the preview
  cookie; admin tested with the Basic auth header.
- Keyboard: skip link is the first Tab stop and becomes visible; visible focus
  outline on the next five elements; `#cardDialog` traps focus; Escape closes
  it and returns focus to `#cardOpen`; `prefers-reduced-motion` leaves 0
  animations running.
- Zoom 200%: overflow removed on `/about`, `/pricing`, `/shop` (`header.top`
  now wraps via `flex-wrap: wrap` in `PROSE_CSS`; `.price-grid` collapses to
  one column at 200% text; `.p-notes p` breaks long tokens).
- `scrollbar-gutter: stable` added to `public/style.css` and `PROSE_CSS`.
- `picture { display: contents }` added so the new `<picture>` elements do not
  change layout.

## 5. Security findings and fixes

| Finding | Status | Fix |
|---|---|---|
| Guestbook / notify-test CSRF | FIXED | CSRF token added to both forms |
| `handleTelegramSetup` reachable by GET | FIXED | POST-only, cross-site check, URL taken from `SEO_SITE` |
| Basic auth / restore token comparison timing | FIXED | `safeEqual` moved to `src/auth.js`, constant-time, no short-circuit on length; restore token compare also constant-time |
| NoaPay delivery id marked before success | FIXED | `noapayDeliveryMark` runs only after a successful transition; `noapayTransition` serialised through `withKvLock` |
| Silent failure on restore key writes | FIXED | failed keys collected into `failedKeys` and surfaced through `fail(...)` before content is rewritten |
| SSRF in CheckHost | MITIGATED | `src/net.js` blocks private/loopback/link-local and IPv6 ranges; DoH path covered |
| Rate limiting | PARTIAL | per-isolate unless `RATE_LIMITER` is bound; account-level WAF rule recommended |

No secret value was printed, logged or committed. `.dev.vars` is gitignored.

## 6. Payment reliability

- Webhook HMAC (SHA-256, 300 s stale window, 401 on failure).
- Delivery idempotency with 7-day TTL; duplicate delivery returns
  `200 { ok, duplicate }`.
- Transition guarded by `LOCK_DO`; concurrent deliveries serialise.
- Delivery key is written only after success, so a 500 leaves the retry
  non-duplicate.
- Cron reconciliation every 10 minutes; full audit log (last 50 decisions, no
  secrets).

Partial-failure paths (KV write error mid-transition, partial restore) were
verified by code review only; injecting a KV fault over HTTP is not possible
in this environment. Recorded as NOT TESTED.

## 7. Tests

- Unit: `npm test` → 63/63 (added `tests/auth.test.mjs`, 4 cases).
- Integration: 70/70 against a fresh local seed, including 3 new checks:
  `GET /api/telegram-setup` → 405, 8 concurrent paid webhooks collapse to one
  transition, and the `ORDER3` fixture.
- Seed fixtures: `ORDER1` / `ORDER2` / `ORDER3` (`tok_ccc333`, 7000 Toman)
  plus legacy `tok_legacy1`.

## 8. SEO, branding and assets

- Footer and Telegram identity preserved exactly.
- Compatibility identifiers unchanged: `aslicode` Worker name, `STATS_KV`,
  `BACKUP_APP`, `:aslicode-webhook`.
- Lexicon count corrected in `README.md`: 1,157 unique terms (was 1,224;
  `docs/keywords.md` already said 1,157).
- New assets: `public/logo.webp` (32,796 B), `public/icon-64.png` (4,229 B),
  `public/icon-180.png` (19,993 B). `<picture>` used in home, docShell, admin,
  404; lazy loading on the video thumbnail.

## 9. Open blockers (owner-side)

1. Cloudflare secrets not set in this environment (`STATS_PASSWORD`,
   `TELEGRAM_BOT_TOKEN`, `INDEXNOW_KEY`, NoaPay config in KV).
2. No real NoaPay payment smoke test has been run against production.
3. No production monitoring / alerting wired yet.
4. Lighthouse and field (CrUX) performance data unavailable; INP not measured.
5. Partial-failure paths not exercised over HTTP.

## 10. Checklist

| Item | Status |
|---|---|
| `npm test` (63) | PASS |
| `npm run test:integration` (70) | PASS |
| `npm run check` | PASS |
| `wrangler deploy --dry-run` | PASS |
| axe-core, 13 pages | PASS |
| Keyboard + reduced motion | PASS |
| Zoom 200%, target pages | PASS |
| Horizontal overflow, 320–1440 | PASS |
| Mobile LCP ≤ 2.5 s | PASS |
| Mobile CLS ≤ 0.1 | PASS |
| Desktop LCP ≤ 2.5 s | PASS |
| JS errors in browser | PASS |
| Security fixes listed in section 5 | PASS |
| Real deploy | BLOCKED (no credentials, not authorised) |
| Real payment smoke | BLOCKED (no production NoaPay config) |
| Lighthouse / INP | NOT TESTED |
| Partial-failure HTTP paths | NOT TESTED |
| Production monitoring | NOT TESTED |

## 11. Answer to "is this version safe for production?"

Code and audited flows: **yes**, within the limits recorded above (no XSS/CSRF
on the audited forms, constant-time secret compares, locked payment transition,
SSRF guard, 0 axe violations, LCP/CLS inside targets).

Production go-live: **no, not yet**. Close the five blockers in section 9 first,
then re-run sections 2 and 10 on the deployed preview origin before publishing.
