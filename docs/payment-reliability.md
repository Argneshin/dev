# Payment reliability — November 30, 2026

Source of truth: `src/worker.js` (webhook, cron, handlers) + `src/orders.js`.
NoaPay is the payment provider; the Worker stores orders and reconciles them.

## Order state machine

```
created → invoice_pending → pending ──webhook paid──► paid (terminal)
   │          │                │
   │          │                ├─ failed ──► failed (terminal)
   │          │                ├─ expired ──► expired (terminal)
   │          │                ├─ cancelled ──► cancelled (terminal)
   │          │                └─ timeout ──► verification_required (retryable)
   │          └─ invoice create failed ──► verification_required
   └─ store failed ──► verification_required
```

Transitions are enforced by `applyTransition()` in `src/orders.js`. A paid order
never moves back to pending/failed/expired/cancelled; a failed/expired/cancelled
order cannot be revived by a later webhook. Unknown states are rejected. Every
transition appends one entry to `order.history` (capped at 20).

## Storage layout

- `noapay:order:<ref>` — one KV key per order, the only place the order lives.
- `noapay:invoice:<token>` — token → ref index, so a webhook can resolve the
  order in one read.
- `noapay:orders` — **legacy** whole-map key, still read for pre-migration
  orders and read-only; never overwritten.
- `noapay:legacy-migrated:v1` — set once after the first legacy conversion, so
  the conversion is idempotent and never re-runs.
- `noapay:delivery:<id>` — one key per webhook delivery, 7-day TTL.
- `noapay:audit:v1` — last 50 webhook decisions (no secrets).

## Invoice creation

1. Validate amount server-side against `shopConfig.prices` or the validated
   custom amount (min/max enforced).
2. Create the order record first with state `created` and a stable `ref` (8
   random bytes, hex).
3. Write the token index.
4. Call NoaPay `createInvoice`; on success move to `pending` with the token.
5. On any failure between steps 2 and 4, the order is parked in
   `verification_required` with whatever token/id we have, so a manual retry can
   finish it. No invoice is orphaned.

Retrying invoice creation uses the same `ref` only after the previous attempt has
terminated; otherwise a new ref is issued (idempotent on the client via the
existing request guard, server-side via the order record).

## Webhook

- Signature: HMAC-SHA256 over `timestamp + ":" + raw body`, compared with
  `crypto.subtle` constant-time compare. Stale window: 300 s. HMAC failures
  return 401.
- Delivery idempotency: `noapay:delivery:<id>` with a 7-day TTL; a duplicate
  delivery returns `200 { ok: true, duplicate: true }` and changes nothing.
- Resolution: token → ref index → order. If the index is missing but the order
  exists, the order is found by scanning `noapay:order:*` (bounded, 500 keys).
- Validation: `total_toman` within 0.5 Toman, currency group (`IRT`/`TMN`/
  `TOMAN`), `status: "paid"`, and the invoice id in the payload must match the
  stored token.
- State: only `pending` (or `verification_required`) can move to `paid`; a
  second `paid` event for an already-paid order answers `already paid` without
  writing.
- A payment that disagrees with the order (amount/currency/token/status) is
  acknowledged (`200`) but ignored, and the decision is written to the audit log.
- Write failures return 500 so NoaPay retries; the delivery key is not written
  in that case, so the retry is not treated as a duplicate.
- Concurrency: the `pending → paid` transition runs inside the `LOCK_DO`
  Durable Object lock (`noapayTransition`), so concurrent deliveries for the
  same ref are serialised across isolates; the second observes `already paid`.

## Cron reconciliation

Every 10 minutes (`*/10 * * * *`):

- List `noapay:order:*` (500 keys max).
- For orders older than 2 minutes in `pending` or `verification_required`,
  poll NoaPay's status endpoint.
- A confirmed payment moves the order to `paid` and records the source as
  `cron`.
- A mismatched or failed upstream status moves the order to
  `verification_required` (never to `failed` from cron, so a transient upstream
  error cannot lose a payment).
- `paid` orders are never touched.

## Recovery

- `verification_required` orders are visible in the admin payments tab with a
  "retry" action that re-runs the reconciliation for that order.
- The full backup (`?all=1`) includes every order and the token index, so a
  restore brings payments back.
- A restore never un-pays: `restoreOrderValue()` keeps the stored `paid` value
  when the backup value is not paid.

## Tests

Unit: `tests/orders.test.mjs` (17). Integration: `tests/integration.local.mjs`
(webhook signature, stale timestamp, amount mismatch, currency, happy path,
legacy read, idempotency, state transitions, unknown invoice, audit presence).

## Blocked

- A real NoaPay invoice and a real payment cannot be exercised in this
  environment. The webhook tests use a signed payload shaped like NoaPay's
  documented callback. The cron path is covered by unit tests on the polling
  decision only.
