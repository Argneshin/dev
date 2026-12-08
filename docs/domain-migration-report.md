# Domain migration report — arshia.rrast.ir → dev.rrast.ir

Date: 2026-12-08. Commit: `7439752` (feature) and `202d6c6` (version stamp), both on `main`.
Runtime: Cloudflare Worker `dev` (the Worker both custom domains are attached to). The same
code was also deployed under the old name `aslicode` on that day; that script no longer exists,
see §11.

## 1. Summary

`https://dev.rrast.ir` is now the single primary address of the site. Every URL the
application generates — canonical, hreflang, Open Graph, JSON-LD identifiers, sitemap,
robots, feed, IndexNow payload, OpenAPI `servers`, the agent files and the payment URLs
shown in `/admin` — derives from `seo.siteUrl` in `site.config.js`, which now holds the new
host. `https://arshia.rrast.ir` stays attached to the Worker and answers navigations with a
permanent 301 to the equivalent path and query on the new host.

No feature was removed, no visual identity, branding, product name, Worker name, KV
namespace, Durable Object, backup namespace, Telegram identity, Daramet account or
third-party URL was changed.

## 2. Domains

| | Value |
|---|---|
| Previous primary | `https://arshia.rrast.ir` |
| New primary | `https://dev.rrast.ir` |
| Old host role | 301 redirect to the same path and query on the new host |
| Worker | `dev` (both custom domains attached) |
| Bindings (unchanged) | `STATS_KV` (namespace `186081d6…9228`), `LOCK_DO` (`LockDO`), cron `* * * * *` |

## 3. Files changed

| File | Change |
|---|---|
| `site.config.js` | `seo.siteUrl` → `https://dev.rrast.ir`. This is the only place the primary address is defined. |
| `src/domain.js` | **New.** `LEGACY_HOSTS`, `FALLBACK_ORIGIN`, `legacyRedirectTarget()` (redirect decision) and `primaryHost()` (host shown in text). Pure, no I/O. |
| `src/worker.js` | The redirect runs first in `fetch()`, before rate limiting. `SEO_HOST` is derived from `seo.siteUrl` and used in the developer portal, `auth.md`, OpenAPI summary, agent skills, ARD `urn:air` identifiers, MCP instructions and the MCP server card. The `/admin` IPN and NoaPay webhook URLs use `SEO_SITE` with the primary origin as fallback. |
| `public/skills/devparsi-site-guide.md`, `public/skills/devparsi-shop.md` | Public agent files now point at `https://dev.rrast.ir`. |
| `tests/domain.test.mjs` | **New.** 8 tests for the redirect and the advertised host. |
| `tests/net.test.mjs` | CSRF fixtures use the new production host. |
| `docs/deployment.md`, `docs/seo-geo-keywords.md`, `docs/seo-geo-keywords.fa.md`, `docs/security-audit.md`, `AGENTS.md` | Documented address updated; the new module listed. |
| `docs/domain-migration-report.md` | **New.** This report. |

## 4. Every old-domain reference found, and what happened to it

The audit searched the whole tree (not only the usual folders) for `arshia.rrast.ir`,
including inside strings, identifiers and assembled URLs. 56 occurrences were found in
12 files.

| Where | Count / kind | Disposition |
|---|---|---|
| `site.config.js` `seo.siteUrl` | canonical address | **Migrated** — the single source of truth |
| `src/worker.js` `/admin` IPN + NoaPay webhook note | 3 hardcoded fallbacks | **Migrated** — now `SEO_SITE \|\| FALLBACK_ORIGIN` |
| `src/worker.js` developer portal, `auth.md`, OpenAPI summary, agent-skills description, ARD `urn:air` identifiers, MCP instructions, MCP server card | 10 mentions in prose/identifiers | **Migrated** — derived from `SEO_HOST` so they cannot drift from the config again |
| `public/skills/devparsi-site-guide.md`, `public/skills/devparsi-shop.md` | 11 links | **Migrated** |
| `tests/net.test.mjs` | CSRF fixtures | **Migrated** — the fixture host is now the real production host |
| `docs/deployment.md`, `docs/seo-geo-keywords.md`, `docs/seo-geo-keywords.fa.md` | stated canonical address and curl examples | **Migrated** |
| `docs/security-audit.md` | named CSRF origin | **Migrated**, and reworded to say the comparison is against the request's own host |
| `docs/screenshots.md`, `docs/screenshots.fa.md`, `docs/production-test-report.md`, `docs/phase5-final-audit.md` | historical reports | **Kept unchanged** — they describe what was true on the day of capture; rewriting them would falsify the record |
| `DevParsi@am.rrast.ir` (config, worker prose, privacy page) | email identity | **Kept unchanged** — a mail domain, not the website, and part of the protected identity |
| `source_identity`/`sameAs` social URLs (Telegram, GitHub, Instagram, Daramet, NoaPay) | third-party identities | **Kept unchanged** |

No dynamically assembled old-domain URL was found: every public URL is built from
`seoBase()` / `SEO_SITE`, so the config change moved all of them at once. After the change,
`arshia.rrast.ir` appears in the repository only in `src/domain.js` (the redirect table), its
tests, and the historical reports above.

## 5. Cloudflare and DNS — verified

| Check | Result |
|---|---|
| `dev.rrast.ir` attached to the Worker | **Yes** — Workers custom domain `e87bf77b6e98…` → service `dev`, `enabled: true` |
| `arshia.rrast.ir` still attached | **Yes** — custom domain `f867e7eddc4d…` → service `dev`, kept so it can redirect |
| Custom domain hostname conflict | None — the two hostnames are separate domains on the same service |
| DNS resolves | `dev.rrast.ir` and `arshia.rrast.ir` both answer the same two Cloudflare anycast addresses |
| TLS | Valid certificate, HTTPS answers on both hosts (`HTTP/2 200` / `HTTP/2 301`) |
| Redirect loop | None — a single hop to the new host, `num_redirects=1` |
| HTTP → HTTPS | Cloudflare answers `301` to `https://dev.rrast.ir/…` |
| Zone SSL mode | `full` (unchanged) |

Limitation: the API token in this workspace is a Workers-scoped token, so the DNS record
list (`GET /zones/…/dns_records`) returns `Authentication error`. DNS was therefore verified
by resolution and by the custom-domain API, not by reading the record set. No DNS record was
created, changed or deleted by this migration: the custom domains already existed.

## 6. Redirect behaviour

Implemented in `legacyRedirectTarget(url, method, primaryOrigin)` (`src/domain.js`) and called
as the first thing in `fetch()`.

- `301 Moved Permanently`, `Location: https://dev.rrast.ir<path><query>`, `Cache-Control: public, max-age=3600`, empty body.
- The path, its trailing slash and every query parameter are preserved. There is no
  catch-all redirect to the home page: `/unknown-route` lands on `/unknown-route`.
- Only `GET` and `HEAD` are redirected. `POST`, `PUT`, `PATCH` and `DELETE` are answered on
  the old host exactly as on the new one, so a NOWPayments IPN, a NoaPay webhook or a shop
  order that still points at the old URL keeps working and its body is never turned into a
  GET.
- The host match is exact (`arshia.rrast.ir`, `www.arshia.rrast.ir`, trailing dot and case
  normalised). `dev.rrast.ir`, `*.workers.dev`, loopback and every unknown host are served,
  never redirected — the `Host` header cannot steer a redirect.
- The redirect target comes from the config, and the function returns no redirect if the
  configured origin would point back at the legacy host, so a misconfiguration cannot loop.

Live result: `/`, `/projects`, `/?lang=fa`, `/?lang=en`, `/blog`, `/shop`, `/about?x=1`,
`/unknown-route`, `/sitemap.xml`, `/robots.txt`, `/admin` and `/healthz` all answer `301` to
the matching new URL; `POST /api/nowpayments-ipn` answers `503` (its own configuration
state, see §9) and `POST /noapay/webhook` answers `401` — both without a redirect.

## 7. Security review

| Area | Finding | Action |
|---|---|---|
| CORS | Only public, read-only surfaces send `Access-Control-Allow-Origin: *` (openapi, catalog, ARD, MCP, ask, sandbox). No authenticated endpoint sends CORS headers. | No change needed; origin-agnostic and unchanged. |
| CSRF | `crossSite()` compares the `Origin` host with the request's own `Host` / `X-Forwarded-Host`; loopback keeps its dev exception; browsers' `Sec-Fetch-Site: same-origin` is trusted. | No hardcoded origin exists, so the check already works on the new host. Fixtures updated. |
| CSP | `default-src 'self'` with a per-response script nonce; `connect-src 'self'`; `form-action 'self'`; `frame-ancestors 'self'`. | Nothing host-based to change; verified header still present on the new host. |
| Cookies / sessions | The application sets no cookie at all: `/admin` uses HTTP Basic auth, and public APIs issue no token. | No cookie-domain migration required. Sign-in on the new host is Basic auth and works. |
| Host validation | Redirect trusts only two literal hostnames; generated absolute URLs come from the config, not from the request (except `/healthz`-style JSON and the QR helpers, unchanged). | New logic is allow-list based. |
| Mixed content | Every generated absolute URL is `https://`. | Verified on the rendered home page (0 old-host references). |

## 8. SEO and public URL consistency

| Surface | Before | After |
|---|---|---|
| Canonical | `https://arshia.rrast.ir/` | `https://dev.rrast.ir/` |
| `hreflang` (fa-IR, en, x-default) | old host | new host |
| `og:url`, `og:image`, `twitter:image` | old host | new host |
| JSON-LD (`@id`, `url`, `logo`, breadcrumbs, `isPartOf`) | old host | new host only |
| `sitemap.xml` (20 URLs) | old host | `https://dev.rrast.ir` only |
| `robots.txt` `Sitemap:` | old host | `https://dev.rrast.ir/sitemap.xml` |
| `llms.txt`, `index.md`, section `llms.txt`, `developers.md`, `auth.md` | old host | new host |
| `.well-known/ard.json` `urn:air:` identifiers | old host | new host |
| `openapi.json` `servers` + summary | old host | new host |
| `/blog/feed.xml`, IndexNow payload | old host | new host |
| Agent skills (`.md` + digest) | old host | new host, digest still matches the served bytes |

No `robots` rule, `noindex` or content was added or removed; Persian and English routes are
unchanged.

## 9. Payments and external integrations

- **NOWPayments IPN**: the endpoint, its method rules, signature rules, rate limit and the
  IPN log are untouched. `POST /api/nowpayments-ipn` on the new host answers `503 Not
  configured` because production has no `NOWPAYMENTS_IPN_SECRET` (the pre-existing state,
  reported before this migration). A POST to the *old* host reaches the same handler and
  returns the same status instead of a redirect.
- **NoaPay**: `/noapay/webhook` unchanged; on the old host a POST still reaches it (`401`
  for an unsigned body, same as the new host). Invoice return URLs are built from
  `SEO_SITE` and therefore now return to `https://dev.rrast.ir/shop`.
- **`/admin` payment tab**: now shows `https://dev.rrast.ir/api/nowpayments-ipn` and
  `https://dev.rrast.ir/noapay/webhook`.
- **Telegram**: bot identity, salt `:aslicode-webhook` and the webhook path are unchanged.
  The webhook URL `/api/telegram-setup` registers comes from `SEO_SITE`, so a re-run points it
  at the new host; the old registration keeps working in the meantime because POSTs are not
  redirected.
- **Daramet**: account `AsliCode` / `63448`, read-only, untouched.
- **Provider dashboards**: not touched. See "Requires owner action" below.

## 10. Automated tests

| Suite | Result |
|---|---|
| `npm run check` | OK |
| `npm test` (all unit tests, incl. the 8 new domain tests) | **122 / 122 pass** |
| `npm run test:integration` (local `wrangler dev`, seeded KV) | **70 / 70 checks pass** |
| `npm run test:ipn` (local, fresh state, secret set) | **21 / 21 checks pass** |

The new `tests/domain.test.mjs` covers: root and deep-path moves, `?lang=fa` / `?lang=en`,
query preservation, trailing slash, `HEAD`, refusal to redirect POST/PUT/PATCH/DELETE, the
new host and `*.workers.dev` and loopback passing through, trailing-dot and upper-case hosts,
unknown hosts, the loop guard and the unusable-origin fallback.

No existing test was removed, skipped or weakened.

A first `test:ipn` run failed 10 of 21 checks because a previous `wrangler dev` was still
holding port 3001 while the state directory had been re-seeded; the suite was re-run against
a clean server and 21/21 passed. That was a test-environment fault, not a code change.

## 11. Live verification (after deployment)

Deployed: Worker `aslicode` version `cbac10f0-a302-4543-9e2b-e5b75efdfce7`, Worker `dev`
version `0ee50782-20b0-410b-bf44-e34355817a77`. `/healthz` on both custom domains reports
commit `7439752d6192ae0b822c019a443b4619ae97b22b`.

**Correction (2026-12-08, later that day):** the `aslicode` script is gone from the account
(`workers/scripts/aslicode` → `404`) and only `dev` remains, holding `dev.rrast.ir` and
`arshia.rrast.ir`. `wrangler.jsonc` was aligned to `"name": "dev"` so a plain deploy updates
the live site instead of creating an orphan Worker. Data contracts (`BACKUP_APP`, webhook salt,
KV ids) are unchanged. See [production-readiness-report.md](production-readiness-report.md).

New host — `https://dev.rrast.ir`:

| Path | Status |
|---|---|
| `/` | 200 `text/html` |
| `/?lang=fa`, `/?lang=en` | 200 |
| `/projects`, `/blog`, `/shop`, `/about`, `/pricing`, `/entities`, `/developers` | 200 |
| `/sitemap.xml` 200 `application/xml`, `/robots.txt` 200, `/llms.txt` 200, `/index.md` 200 `text/markdown`, `/openapi.json` 200 `application/openapi+json` | 200 |
| `/admin` | 401 (Basic auth boundary — expected) |
| `GET /api/nowpayments-ipn` | 405 (expected) |
| `POST /api/nowpayments-ipn` | 503 — `NOWPAYMENTS_IPN_SECRET` is not set in production (pre-existing) |
| `GET /api/donate-stats` | 200 |
| `/healthz`, `/version` | 200, correct commit |

Old host — `https://arshia.rrast.ir`: `/`, `/projects`, `/?lang=fa`, `/?lang=en`, `/blog`,
`/shop`, `/about?x=1`, `/unknown-route`, `/sitemap.xml`, `/robots.txt`, `/admin`, `/healthz`
all answer `301` to the equivalent `https://dev.rrast.ir/…`; `curl -L` follows exactly one
hop and ends at `200` on the new host; `HEAD` is 301; `http://` is 301 to HTTPS;
`POST /api/nowpayments-ipn` (503) and `POST /noapay/webhook` (401) are not redirected.

Content checks on the live new host: canonical, hreflang, `og:url` and JSON-LD use
`https://dev.rrast.ir` only; the home page contains 0 occurrences of `arshia.rrast.ir`; the
sitemap's 20 URLs use one host, `https://dev.rrast.ir`; `robots.txt` advertises the new
sitemap; `llms.txt`, `index.md`, `auth.md`, `developers.md`, `ard.json`, the agent-skills
index, the A2A card, the API catalog, both skill files and the blog feed contain 0 old-host
references; CSP with a nonce and `access-control-allow-origin: *` on the public JSON are
still served.

Not verified live: the `/admin` payment tab (needs `STATS_PASSWORD`, which production does
not have), a signature-valid IPN round trip (needs `NOWPAYMENTS_IPN_SECRET`), a real
Telegram send (needs `TELEGRAM_BOT_TOKEN`), and any visual/mobile layout check (no browser
was used; only HTTP responses were inspected).

## 12. Commit and deployment

| | Value |
|---|---|
| Feature commit | `7439752` — "Move the site to dev.rrast.ir and redirect the old host" |
| Version stamp commit | `202d6c6` — "Stamp version for deploy" |
| Pushed to | `main` (`e1dc64d..202d6c6`, fast-forward, no force) |
| Deployed | `aslicode` → `cbac10f0-a302-4543-9e2b-e5b75efdfce7`; `dev` → `0ee50782-20b0-410b-bf44-e34355817a77` |
| Commit footers | None (no co-author or generated-by trailer) |
| Secrets in the diff | None |

## 13. Requires owner action

1. **NOWPayments dashboard** → IPN URL: set it to `https://dev.rrast.ir/api/nowpayments-ipn`.
   The old URL still accepts POSTs, so payments are not broken while it changes.
2. **NoaPay dashboard** → webhook URL: set it to `https://dev.rrast.ir/noapay/webhook`.
3. **Telegram** → if a webhook is already registered, call
   `POST https://dev.rrast.ir/api/telegram-setup` once (Basic auth) after the bot token is
   set, so the registration moves to the new host. Not required for delivery to keep working.
4. **Production secrets are still missing** — `NOWPAYMENTS_IPN_SECRET`, `USD_TO_TOMAN`,
   `STATS_PASSWORD`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`. Until they are set, `/admin`
   and `/stats` answer 401, the IPN endpoint answers 503 and Telegram is silent. This was
   true before the migration and is not caused by it. Values belong in the Cloudflare
   dashboard, never in chat or in the repository.
5. **Search Console**: explicitly out of scope for this task; no property was added.

## 14. Known limitations

- The DNS record set could not be read with the available token (Workers scope only). DNS was
  verified through resolution and the custom-domain API, and no DNS record was modified.
- Visual rendering, mobile layout and JavaScript console behaviour were not inspected: this
  migration was verified with HTTP responses and automated tests only.
- The redirect is implemented in the Worker, so it costs one invocation per old-host request.
  A Cloudflare bulk redirect rule could replace it later; that was out of scope.
- `www.arshia.rrast.ir` is in the redirect table but has no DNS record of its own, so it
  currently does not resolve. Adding it would need a DNS record and a custom domain.
- `securityContact` is empty in `site.config.js`, so `/.well-known/security.txt` answers 404 —
  unchanged by this migration.
