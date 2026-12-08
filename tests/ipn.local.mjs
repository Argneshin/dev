// Integration checks for the NOWPayments IPN endpoint against a local Worker.
// Run: START the dev server with NOWPAYMENTS_IPN_SECRET set, then
//   node tests/ipn.local.mjs
import { createHmac } from "node:crypto";

const BASE = process.env.BASE || "http://127.0.0.1:3001";
const SECRET = process.env.IPN_SECRET || "test-ipn-secret";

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

const failed = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
if (failed.length) {
  console.log("failed: " + failed.map((f) => f.name).join(" | "));
  process.exitCode = 1;
}
