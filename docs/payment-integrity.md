# Payment integrity

Two payment paths exist and both are treated as a financial boundary: NoaPay
(invoices, Toman) and NOWPayments (crypto donations, converted to Toman for the
support bar). The ledger (`don:day:v1`) is the record of money; every other
figure is a view of it.

## NOWPayments IPN

Production status (2026-12-08): the endpoint is live on
`https://dev.rrast.ir/api/nowpayments-ipn` and fails safe — `GET` answers `405`
with `allow: POST`, a plaintext `POST` is answered with `308` to HTTPS, and an
unsigned or unconfigured `POST` is refused (`401` / `503 not configured`, with the
attempt recorded in the IPN history). `NOWPAYMENTS_IPN_SECRET` and `USD_TO_TOMAN`
are **not set on the Worker**, so no real payment has been credited and no charge
was made for testing. Full evidence and the owner actions are in
[production-readiness-report.md](production-readiness-report.md).

Endpoint: `POST /api/nowpayments-ipn`. Rules live in `src/payments.js`
(`nowPaymentsDecision`) and are unit tested in `tests/payments.test.mjs`;
endpoint behaviour is tested by `tests/ipn.local.mjs` against a local Worker.

### Order of checks

1. **Method** — only `POST` (405 otherwise). The route ignores non-POST before
   the handler, and the handler checks again.
2. **Configured** — without `NOWPAYMENTS_IPN_SECRET` or KV the endpoint answers
   `503` instead of pretending to accept. Each such request is recorded in the
   IPN history as `endpoint not configured` with the missing variable as the
   reason (and sent to Telegram), so a secret that was never set or was rotated
   wrongly is visible in the panel exactly like a rejected signature, instead of
   only in Cloudflare logs. Without KV there is nowhere to store the record; the
   Telegram alert is still attempted.
3. **Body size** — `Content-Length` is rejected above 16 KB before the body is
   read, and the real body is re-checked (`src/http.js`). Nested depth above 8 is
   rejected. Oversized → `413`.
4. **Signature** — `x-nowpayments-sig` must be 128 lowercase hex characters and
   must equal HMAC-SHA512 of the key-sorted payload, compared with the
   constant-time `safeEqual`. Failure → `401`.

   Accepted canonical strings (`signatureCandidates` in `src/payments.js`): two
   documented bases, each in three serialisations, deduplicated.

   | base | recipe |
   |---|---|
   | recursively sorted | every object's keys sorted at every level — the provider's `sortObject` helper and its official Node SDK's `sortObjectDeep` |
   | top-level key list | the documented one-liner `JSON.stringify(body, Object.keys(body).sort())`, which integrations and the PHP sample (`ksort` at the top level) reproduce |

   The serialisations are plain, `\uXXXX`-escaped and slash-escaped, because
   providers have shipped each. The two bases are identical unless the payload
   has a nested object, and they differ there: a replacer *array* filters nested
   objects by the same key list, so the nested `fee` object serialises as `{}`.
   That makes the key-list form lossy for nested fields by construction — which
   is safe here only because `nowPaymentsDecision` reads top-level fields
   exclusively, asserted by
   `tests/payments.test.mjs` ("the lossy key-list form cannot change a credit
   decision"). A body that re-uses such a signature while changing only `fee` is
   still refused as a duplicate, because idempotency is keyed on `payment_id`,
   not on the signature.

   Every form is tested against the provider's own webhook example (the payments
   callback with a nested `fee`) in `tests/payments.test.mjs`, and the endpoint
   accepts that example signed under either base in `tests/ipn.local.mjs`.
5. **Payload rules** (`nowPaymentsDecision`):
   - `payment_id` must be `[A-Za-z0-9_-]{1,64}` before it is used in a key or a
     log line;
   - `payment_status` must be present; anything other than `finished` is
     acknowledged and ignored (`waiting`, `confirming`, `sending`,
     `partially_paid`, `failed`, `refunded`, `expired`);
   - **`price_currency` must be `USD`.** `actually_paid_at_fiat` is the invoice's
     fiat figure, only meaningful in `price_currency`; converting a EUR/GBP/IRT
     amount with the USD rate would invent money. Such a payload is refused and
     reported to the owner;
   - the USD amount is `actually_paid_at_fiat` when positive, otherwise
     `price_amount`; zero, negative, non-numeric or above $10,000,000 is refused.
6. **Rate** — `USD_TO_TOMAN` (or the cached live rate) must be positive;
   otherwise the payment is recorded as uncredited and the owner is notified.
7. **Idempotent credit** — `ledgerAdd(env, toman, null, "np:" + payment_id)`.
   The event id is the durable idempotency key; a repeat returns
   `{duplicate:true}` without touching the total, with no 300-entry window.
8. **View update** — `rememberCryptoCredit` recomputes `crypto:v1` inside the
   `crypto` lock and is idempotent on the same payment id, so a retry can repair
   a stale view without crediting twice.
9. **Notifications** — only after the durable write; a failed Telegram call
   cannot undo a confirmed payment.

A non-USD or malformed but correctly signed payload returns `200` with
`counted:false` and a `reason`, so a permanently bad payload is not retried
forever — it is logged and the owner is alerted instead.

### Failure behaviour

| Failure | Response | Effect |
|---|---|---|
| Secret or KV missing | `503` | logged as `endpoint not configured`, owner alerted; nothing is credited |
| Ledger write fails | `500` | provider retries; the retry is safe |
| View write fails after the ledger write | `500` | provider retries; the ledger is already durable, the retry repairs the view |
| Telegram fails | unaffected | `notifyTelegram` is best effort |

## Where the outcome is visible

The admin panel (`/admin?tab=payments`, English: add `&lang=en`) shows two boxes
below the NoaPay settings:

- **Recent NOWPayments IPN events** — the last 15 of the 50 kept records, each
  with time (UTC), outcome badge (accepted / rejected / duplicate / ignored),
  payment id, price currency and reason (`price currency EUR is not USD`,
  `malformed payment id`, `signature mismatch`, `already credited`,
  `NOWPAYMENTS_IPN_SECRET is not set`, …), plus a count per outcome. A rejected real payment is therefore visible without
  reading Cloudflare logs. The IPN URL is printed in the box for reference.
- **Ledger consistency** — runs `ledgerConsistency()` on page load. The legacy
  KV value is frozen after the migration, so the check measures *coverage*: “the
  durable ledger covers every day the legacy copy had” (normal), a list of days
  where the durable total is **lower** than the frozen one (`legacy → durable`,
  which means lost money or a deliberate removal and is worth a look), “durable
  ledger not active”, or the read failure. A day that exists only in the durable
  ledger is normal growth and is not reported as a difference.

The same records feed the Telegram bot (`a:ipn`), so both views agree. The
history is written under the durable `ipnlog` lock, so two simultaneous
notifications cannot drop each other's row, and each record is bounded
(`src/ipnlog.js`) before it is stored. Both boxes are inside the
`STATS_PASSWORD`-protected page, are `noindex`, and never contain the IPN secret
or the payload itself.

## NoaPay

Existing design, audited and kept (it was already multi-layer):

- Orders have their own KV key `noapay:order:<ref>`; the legacy single-value
  `noapay:orders` is a read-only migration source.
- The record is written **before** the invoice is requested, so an invoice can
  never exist without an order to resolve.
- Webhook signature: `x-starbot-signature-v2: t=<unix>,v1=<hex>`, HMAC-SHA256
  over `t + "." + rawBody`, constant-time compare, 300 s window, body limited to
  32 KB.
- Delivery ids are remembered after the event is handled; an event whose order
  write failed returns `500` and deliberately does **not** mark the delivery, so
  the retry is processed.
- The decision (amount/currency match, allowed transitions, paid is terminal,
  one paid transition) is a pure function in `src/orders.js`.
- The transition runs under the per-order lock, with `lock.assert()` immediately
  before the write.
- `cronNoaPay` reconciles pending orders through the gateway; a reconciliation
  can never un-pay a paid order (`applyTransition` has no edges out of `paid`).

## Ledger

- Authoritative store: Durable Object storage, keys `lb:<YYYY-MM-DD>`,
  `{s: sum, n: count}`.
- One atomic multi-key `put` per event; the whole operation is serialised.
- Event ids are pruned to the newest 5,000 within 40 days. This is a deliberate
  bound: a replay older than 40 days is not de-duplicated by the ledger alone,
  and the `crypto:v1` id list (300 ids) is the second layer for crypto views.
- The legacy KV value is imported **once** (`/ledger/seed`), never overwritten,
  and skipped for any day that already has durable events.
- `ledgerConsistency(env)` compares KV and durable totals day by day and is
  available for diagnostics; it is not wired into the UI.

## Invariants proven by tests

| Invariant | Test |
|---|---|
| One provider payment is credited once, even with 20 concurrent deliveries | `tests/lock.test.mjs` |
| Concurrent events for different payments are all kept | `tests/lock.test.mjs` |
| A total never goes negative; a zero amount is refused | `tests/lock.test.mjs` |
| A non-USD amount is never converted as USD | `tests/payments.test.mjs`, `tests/ipn.local.mjs` |
| A malformed payment id never reaches a key | `tests/payments.test.mjs` |
| A finished USD payment is counted; a replay is not | `tests/ipn.local.mjs` |
| A failed/expired/cancelled order is never revived; paid is terminal | `tests/orders.test.mjs` |
| A webhook cannot pay an order with the wrong amount or currency | `tests/orders.test.mjs` |
| A restore cannot un-pay an order | `tests/orders.test.mjs`, integration suite |
| Concurrent paid callbacks produce exactly one paid transition | integration suite |

## Known limitations

- IPN rows are diagnostics, not a financial record: the ledger and the
  `crypto:v1` view remain the sources of truth. Deleting or losing
  `crypto:ipnlog` loses history only.
- A payment rejected *before* the body is parsed (oversized, invalid JSON) is
  still logged, but without a payment id or currency, because the payload could
  not be read.
- The NOWPayments signature canonicalisation for **nested** objects (the `fee`
  object in real payloads) is not proven against a live provider callback. The
  implementation tries three variants of a deeply key-sorted string; if a real
  `finished` callback is rejected, capture the exact body and compare. This is
  listed as remaining work.
- NOWPayments support counting depends on `USD_TO_TOMAN` or the live rate being
  configured; without it the payment is recorded as uncredited and reported,
  never guessed.
- No refunds are implemented on either path; a refund would need a new explicit
  event type and is out of scope.
