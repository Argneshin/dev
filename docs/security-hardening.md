# Security hardening

Scope: what protects this Worker, what changed in the audit, and which
guarantees are real versus best effort. Nothing here weakens an existing
control.

## Threat model (short)

| Adversary | Capability | Primary controls |
|---|---|---|
| Anonymous internet | any public request | size limits, validation, rate limits, CSP, server-side prices |
| Payment attacker | forged or replayed webhooks | HMAC over the raw payload, constant-time compare, timestamp window, durable idempotency |
| Password guesser | `/admin`, `/stats` | Basic auth with constant-time compare, local + Durable Object rate counters |
| Abuse of public compute | `/mcp`, `/ask`, `/api/network/*`, store checkout | per-endpoint limits, bounded bodies, SSRF guard |
| Cross-site page | forms on another origin | `crossSite()` origin check on every state-changing POST |
| Malicious backup file | `/api/content` restore | checksum, version, secret deny-list, preview token, never un-pay |

## Authentication and authorization

- Admin is HTTP Basic with `STATS_PASSWORD` (≥ 10 characters, sample values
  rejected by `getEnv`). The password is compared with `safeEqual`, which folds
  the length difference into the result instead of returning early.
- Every privileged route calls `basicAuthOr401` / `basicAuthOk` itself; there is
  no client-side-only gate. `/admin`, `/admin/restore`, `/admin/content.json`,
  `POST /api/content`, guestbook delete, notify-test and Telegram setup all
  re-check the password server-side.
- Destructive actions are POST-only (`GET` on `/api/notify-test` and
  `/api/telegram-setup` is `405`, covered by the integration suite).
- A refused admin request is counted in the `auth` bucket, so guessing costs.

**Remaining limitation:** Basic auth has no session, so there is no CSRF token;
CSRF is covered by the cross-origin check plus the browser's credential
handling. A future move to session cookies would require a token.

## Input validation and body limits

`src/http.js` is now the single bounded reader:

- `Content-Length` above the limit is refused before reading;
- the actual body is re-checked (a chunked or lying client cannot exceed it);
- JSON parse errors are typed (`BodyInvalidError`), oversize is
  `BodyTooLargeError` (413);
- `maxDepth` bounds nesting; `jsonBytes` bounds serialised argument lists.

Applied to: NOWPayments IPN (16 KB, depth 8), NoaPay webhook (32 KB), guestbook
(8 KB, depth 6), snake (4 KB), MCP (32 KB, depth 10, batch ≤ 20, args ≤ 8 KB,
method ≤ 64 chars, id must be string/number/null).

`/ask` keeps its existing 16 KB limit; `/api/sandbox/echo` keeps its 8 KB.

## Rate limiting

Layered, with the limitations stated:

1. **Local counter** (`hitLimit`) — per isolate, cheap, always applied.
2. **Durable Object counter** (`/rate/hit`) — shared across isolates for the
   buckets that guard money or credentials: `admin`, `hook`, `ipn`, `mcp`, `gb`,
   `snstart`, `snpost`, `net`. Records are persisted and pruned hourly by the
   object's alarm.
3. **Edge binding** (`RATE_LIMITER`) — used when the binding exists. It is **not**
   configured in `wrangler.jsonc`; enabling it is an owner/dashboard action.
4. **WAF** — recommended in Cloudflare for a hard global ceiling; not applied by
   this repository.

Client identity is `cf-connecting-ip` (set by Cloudflare, not spoofable by the
caller), then `x-real-ip`, otherwise `unknown`. `x-forwarded-for` is deliberately
ignored. When the address is unknown (local dev, tests) the Durable Object counter
is skipped so every caller does not share one bucket; on Cloudflare the header is
always present.

**Guarantees:** the local layer is approximate; the Durable Object layer is
enforced globally per client for the listed buckets; the edge/WAF layer is not
proven here. If the Durable Object is unavailable the request is **allowed**
(availability over strictness) while the local counter still applies — this is a
deliberate fail-open, documented rather than hidden.

## SSRF (CheckHost)

`src/net.js` resolves the name, refuses any answer in a private, loopback,
link-local, CGNAT, multicast or reserved range (IPv4 and IPv6, including
IPv4-mapped and NAT64), refuses reserved suffixes and single-label hosts, then
re-validates every redirect (max 3), uses `HEAD`, an 8 s timeout and no cache.
Covered by `tests/net.test.mjs` and the integration suite ("checkhost refuses
`169.254.169.254`", loopback, `10.0.0.1`, `[::1]`, non-standard ports).

## XSS and output encoding

- `escHtml` for HTML text, `scriptJson` for values embedded in scripts, CSP with
  per-response nonces.
- Guestbook and snake input are length-bounded and control characters stripped;
  the integration suite asserts markup is stored as data and served escaped.
- No `eval`, no `new Function`, no `document.write` in the shipped assets.

## Secrets

- No secret is in `site.config.js` (public by design); passwords, bot token,
  NoaPay key/secret and the IPN secret live in Worker secrets or KV
  (`noapay:v1`).
- Backup export filters `noapay:v1`, `snake:key`, restore tokens and `tg:`/`ann:`/
  `idem:`/`noapay:delivery:` prefixes (`src/backup.js`), asserted by the
  integration suite ("full backup never contains the NoaPay API key").
- Logs record event names, ids and statuses; a signature, password or token is
  never logged. The IPN logs a payment id and an outcome, not the payload.

## Error handling and observability

- New failure paths are explicit: lock timeout, lock lost, ledger failure and
  rate-backend failure each produce a structured `console.error` line
  (`{event, ...}`) and the caller sees a real error rather than a success.
- Webhook storage failures return `500` so the provider retries; in-memory or KV
  failures are never reported as success.
- `observability.enabled` is true in `wrangler.jsonc`.

**Remaining limitation:** there is no external alerting/metric sink; failures are
visible in Cloudflare logs and in the owner's Telegram notifications. Request
correlation ids are not implemented.

## Dependency surface

`package.json` has two direct dev dependencies (`wrangler`, `axe-core`); the
Worker itself has no runtime dependency. `npm audit --omit=dev` reports
0 vulnerabilities. CI runs the audit on every push.
