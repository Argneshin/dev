// NOWPayments IPN validation, kept pure so the rules are testable without a
// Worker or a real payment.
//
// Field meanings come from the provider's IPN documentation: `price_amount` is
// the invoice price in `price_currency` (the fiat currency), and
// `actually_paid_at_fiat` is that same invoice's fiat figure. The currency is
// therefore only known when `price_currency` is `usd`, which is the currency the
// invoices for this site are created in. A payload in any other fiat currency
// must never be turned into Toman with a USD rate: it is rejected and reported
// instead of being credited with a guessed amount.

export const NOWPAYMENTS_MAX_BODY = 16 * 1024;
export const NOWPAYMENTS_PAYMENT_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const NOWPAYMENTS_SIGNATURE = /^[a-f0-9]{128}$/;
// $10,000,000 of support in one payment is far outside any real donation; a
// larger number is a malformed payload, not a payment.
export const NOWPAYMENTS_MAX_USD = 10000000;

function positiveNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Returns one of:
//   { action: "reject", reason }  -> malformed or uncreditable; never credited
//   { action: "ignore", status }  -> a legitimate status transition that is not
//                                    a finished payment
//   { action: "credit", id, usd, currency, name } -> a finished USD payment
export function nowPaymentsDecision(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { action: "reject", reason: "body is not an object" };
  }

  const rawId = body.payment_id;
  if (rawId === undefined || rawId === null || typeof rawId === "object") {
    return { action: "reject", reason: "missing payment id" };
  }
  const id = String(rawId).trim();
  if (!NOWPAYMENTS_PAYMENT_ID.test(id)) {
    return { action: "reject", reason: "malformed payment id" };
  }

  const status = typeof body.payment_status === "string" ? body.payment_status.trim().toLowerCase() : "";
  if (!status) return { action: "reject", id, reason: "missing payment status" };
  if (status !== "finished") {
    // waiting / confirming / sending / partially_paid / failed / refunded / expired
    return { action: "ignore", id, status, reason: "status " + status };
  }

  const currency = typeof body.price_currency === "string" ? body.price_currency.trim().toUpperCase() : "";
  if (!currency) return { action: "reject", id, status, reason: "missing price currency" };
  if (currency !== "USD") {
    return { action: "reject", id, status, currency, reason: "price currency " + currency + " is not USD" };
  }

  // `actually_paid_at_fiat` is the amount the provider recorded for the invoice
  // in its fiat currency; when it is absent or zero the invoice price is the
  // only USD figure in the payload.
  const atFiat = positiveNumber(body.actually_paid_at_fiat);
  const priceAmount = positiveNumber(body.price_amount);
  const usd = atFiat > 0 ? atFiat : priceAmount;
  if (!(usd > 0)) return { action: "reject", id, status, currency, reason: "no positive USD amount" };
  if (usd > NOWPAYMENTS_MAX_USD) {
    return { action: "reject", id, status, currency, reason: "amount out of range" };
  }

  const name = String(body.order_description || "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .trim()
    .slice(0, 40) || "Anonymous";
  return { action: "credit", id, status, currency, usd, name };
}

// The signature covers the payload with every object's keys sorted, exactly as
// the provider builds it. Returns the byte strings that are accepted.
export function canonicalVariants(sortedJson) {
  const plain = String(sortedJson);
  const escaped = plain.replace(/[\u007f-\uffff]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  return [plain, escaped, escaped.replace(/\//g, "\\/")];
}
