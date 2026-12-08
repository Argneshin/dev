// Integration checks for the NOWPayments IPN endpoint against a local Worker.
// Run: START the dev server with NOWPAYMENTS_IPN_SECRET set, then
//   node tests/ipn.local.mjs
import { createHmac } from "node:crypto";

const BASE = process.env.BASE || "http://127.0.0.1:3001";
const SECRET = process.env.IPN_SECRET || "test-ipn-secret";
const PASS = process.env.PASS || "local-test-password-123";
const AUTH = "Basic " + Buffer.from("admin:" + PASS).toString("base64");

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " — " + detail : ""));
}

function sorted(value) {
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value).sort()) out[k] = sorted(value[k]);
    return out;
  }
  return value;
}
function sign(body) {
  const canonical = JSON.stringify(sorted(body));
  return createHmac("sha512", SECRET).update(canonical).digest("hex");
}
async function post(body, opts = {}) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const headers = { "content-type": "application/json" };
  if (opts.sign !== false) headers["x-nowpayments-sig"] = opts.sig || sign(typeof body === "string" ? JSON.parse(body) : body);
  const r = await fetch(BASE + "/api/nowpayments-ipn", { method: "POST", headers, body: raw });
  const text = await r.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) {}
  return { status: r.status, json, text };
}

const base = {
  payment_id: 987654321,
  payment_status: "finished",
  price_amount: 5,
  price_currency: "usd",
  actually_paid_at_fiat: 5,
  pay_currency: "trx",
  order_description: "IPN test"
};

const get = await fetch(BASE + "/api/nowpayments-ipn");
check("GET on the IPN endpoint is 405", get.status === 405, String(get.status));

const unsigned = await post(base, { sign: false });
check("an unsigned IPN is refused", unsigned.status === 401, String(unsigned.status));

const badSig = await post(base, { sig: "a".repeat(128) });
check("a wrong signature is refused", badSig.status === 401, String(badSig.status));

// Both documented canonicalisations of the provider's own webhook example (the
// one with the nested `fee` object) must be accepted.
const documented = {
  payment_id: 123456789,
  parent_payment_id: 987654321,
  invoice_id: null,
  payment_status: "finished",
  pay_address: "address",
  payin_extra_id: null,
  price_amount: 1,
  price_currency: "usd",
  pay_amount: 15,
  actually_paid: 15,
  actually_paid_at_fiat: 0,
  pay_currency: "trx",
  order_id: null,
  order_description: null,
  purchase_id: "123456789",
  outcome_amount: 14.8106,
  outcome_currency: "trx",
  payment_extra_ids: null,
  fee: { currency: "btc", depositFee: 0.09853637216235617, withdrawalFee: 0, serviceFee: 0 }
};
const keyListJson = JSON.stringify(documented, Object.keys(documented).sort());
const keyListSig = createHmac("sha512", SECRET).update(keyListJson).digest("hex");
const keyList = await post(documented, { sig: keyListSig });
check(
  "the documented example is accepted when signed with the top-level key-list form",
  keyList.status === 200 && keyList.json && keyList.json.counted === true,
  JSON.stringify(keyList.json)
);
const deep = await post({ ...documented, payment_id: 123456788 });
check(
  "the documented example is accepted when signed with the recursively sorted form",
  deep.status === 200 && deep.json && deep.json.counted === true,
  JSON.stringify(deep.json)
);
// The top-level form does not bind nested fields, so this body re-uses the
// accepted signature above while changing `fee`. Idempotency is keyed on
// payment_id, not on the signature, so it must not buy a second credit.
const feeReplay = await post(
  { ...documented, fee: { currency: "btc", depositFee: 999, withdrawalFee: 999, serviceFee: 999 } },
  { sig: keyListSig }
);
check(
  "changing only the nested fee does not buy a second credit for the same payment",
  feeReplay.status === 200 && feeReplay.json && feeReplay.json.duplicate === true && feeReplay.json.counted !== true,
  JSON.stringify(feeReplay.json)
);

const eur = await post({ ...base, payment_id: 111, price_currency: "eur", actually_paid_at_fiat: 5 });
check("a non-USD price currency is not credited", eur.status === 200 && eur.json && eur.json.counted === false, JSON.stringify(eur.json));

const noId = await post({ ...base, payment_id: "../../etc" });
check("a malformed payment id is not credited", noId.status === 200 && noId.json && noId.json.counted === false, JSON.stringify(noId.json));

const waiting = await post({ ...base, payment_id: 222, payment_status: "waiting" });
check("a non-final status is acknowledged and ignored", waiting.status === 200 && waiting.json && waiting.json.ignored === "waiting", JSON.stringify(waiting.json));

const tooBig = await post({ ...base, payment_id: 333, order_description: "x".repeat(20000) });
check("an oversized IPN body is refused with 413", tooBig.status === 413, String(tooBig.status));

const first = await post({ ...base, payment_id: 444 });
check("a signed finished USD payment is counted", first.status === 200 && first.json && first.json.counted === true, JSON.stringify(first.json));

const replay = await post({ ...base, payment_id: 444 });
check("a replayed payment is not counted twice", replay.status === 200 && replay.json && replay.json.duplicate === true, JSON.stringify(replay.json));

// The owner must be able to notice a rejected real payment in the panel, not
// only in Cloudflare logs, and see whether the durable ledger still agrees with
// the legacy totals.
const admin = await fetch(BASE + "/admin?tab=payments&lang=en", { headers: { authorization: AUTH } });
const panel = await admin.text();
check("the admin payments tab renders for an authenticated owner", admin.status === 200, String(admin.status));
if (admin.status === 429) {
  console.error(
    "\n429 on /admin: the shared admin rate limit (40/min per IP) is already spent, usually by an\n" +
      "earlier integration run on the same Durable Object state. Restart the Worker with a fresh\n" +
      "state (rm -rf .wrangler/state && npm run test:seed) before running this suite.\n",
  );
}
check("the panel lists the accepted payment id and currency", panel.includes("444 · USD"), "444 · USD");
check("the panel lists the rejected EUR payment with its reason", panel.includes("111 · EUR") && panel.includes("price currency EUR is not USD"), "EUR reason");
check("the panel lists the malformed payment id as rejected", panel.includes("malformed payment id"), "malformed reason");
check("the panel marks the replay as a duplicate", panel.includes("duplicate, not credited"), "duplicate badge");
check("the panel shows the ledger consistency section", panel.includes("Ledger consistency"), "ledger box");
// The local Worker always has the LOCK_DO binding, so the positive verdict is
// the only acceptable one here: any other string means the check fell into a
// "not active" / "could not run" branch with the durable ledger present.
check("the ledger check reports the durable ledger as covering the legacy days", panel.includes("covers every day the legacy KV copy had"), "verdict");
check("the ledger check does not claim the durable ledger is missing", !panel.includes("The durable ledger is not active"), "not active");
check("the panel does not leak the IPN secret", !panel.includes(SECRET), "secret absent");

const failed = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
if (failed.length) {
  console.log("failed: " + failed.map((f) => f.name).join(" | "));
  process.exitCode = 1;
}
