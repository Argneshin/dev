// Shape and labels for the NOWPayments IPN history shown in the admin panel.
//
// Every inbound IPN leaves one bounded record in KV (`crypto:ipnlog`, newest
// first). The record is written whatever the outcome, so a rejected real
// payment is visible in the panel instead of only in Cloudflare logs. This
// module keeps the stored shape, the outcome labels and the ledger summary pure
// so both the panel and the tests use the same definitions.

export const IPN_HISTORY_KEY = "crypto:ipnlog";
export const IPN_HISTORY_MAX = 50;

// tone drives the badge: ok = accepted, warn = needs a look, bad = refused or
// failed, muted = acknowledged but intentionally not counted.
export const IPN_OUTCOMES = {
  counted: { tone: "ok", fa: "ثبت شد", en: "accepted" },
  duplicate: { tone: "warn", fa: "تکراری، دوباره ثبت نشد", en: "duplicate, not credited" },
  rejected: { tone: "bad", fa: "رد شد", en: "rejected" },
  bad_sig: { tone: "bad", fa: "امضای نامعتبر", en: "bad signature" },
  not_configured: { tone: "bad", fa: "اندپوینت تنظیم نشده", en: "endpoint not configured" },
  ledger_failed: { tone: "bad", fa: "خطای ثبت در دفتر", en: "ledger write failed" },
  view_failed: { tone: "warn", fa: "خطای به‌روزرسانی نما", en: "summary refresh failed" },
  no_rate: { tone: "bad", fa: "بدون نرخ تبدیل", en: "no exchange rate" },
  ignored: { tone: "muted", fa: "نادیده (وضعیت پرداخت)", en: "ignored (payment status)" },
  too_large: { tone: "bad", fa: "بدنهٔ بزرگ‌تر از حد", en: "body too large" },
  bad_json: { tone: "bad", fa: "JSON نامعتبر", en: "invalid JSON" },
  too_deep: { tone: "bad", fa: "ساختار تودرتوی بیش از حد", en: "nested too deeply" }
};

export function ipnOutcome(code) {
  const key = String(code || "").trim();
  return IPN_OUTCOMES[key] || { tone: "muted", fa: key || "نامشخص", en: key || "unknown" };
}

function text(value, max) {
  return String(value == null ? "" : value).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

function number(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// The stored record is built from untrusted provider input, so every field is
// bounded here as well as at the read side.
export function storedIpnEntry(entry, now) {
  const e = entry && typeof entry === "object" ? entry : {};
  const at = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(String(e.t || "")) ? String(e.t) : new Date(now == null ? Date.now() : now).toISOString();
  const out = {
    t: at,
    r: text(e.r, 32) || "unknown",
    id: text(e.id, 64),
    cur: text(e.cur, 8).toUpperCase(),
    st: text(e.st, 32),
    why: text(e.why, 160)
  };
  const usd = number(e.usd);
  const toman = number(e.toman);
  if (usd) out.usd = Math.round(usd * 100) / 100;
  if (toman) out.toman = Math.round(toman);
  if (e.hasSig) out.hasSig = true;
  return out;
}

// What the panel shows for one row.
export function describeIpn(entry) {
  const e = entry && typeof entry === "object" ? entry : {};
  const outcome = ipnOutcome(e.r);
  const reason = text(e.why, 160) || (e.st ? "status: " + text(e.st, 32) : "");
  return {
    at: String(e.t || ""),
    code: text(e.r, 32) || "unknown",
    tone: outcome.tone,
    label: { fa: outcome.fa, en: outcome.en },
    id: text(e.id, 64),
    currency: text(e.cur, 8).toUpperCase(),
    reason,
    usd: number(e.usd),
    toman: number(e.toman),
    hasSig: !!e.hasSig
  };
}

// Newest first, bounded, plus the counts the panel puts above the table.
export function summariseIpn(list, limit) {
  const max = Number.isFinite(limit) && limit > 0 ? limit : 12;
  const arr = Array.isArray(list) ? list : [];
  const counts = { accepted: 0, rejected: 0, duplicate: 0, ignored: 0, other: 0 };
  const events = [];
  for (const raw of arr) {
    const row = describeIpn(raw);
    if (row.code === "counted") counts.accepted++;
    else if (row.code === "duplicate") counts.duplicate++;
    else if (row.code === "ignored") counts.ignored++;
    else if (row.tone === "bad" || row.tone === "warn") counts.rejected++;
    else counts.other++;
    if (events.length < max) events.push(row);
  }
  return { total: arr.length, counts, events };
}

// Short verdict for the panel from what ledgerConsistency() returned.
//
// The legacy KV value is frozen by design once the durable ledger takes over,
// so "equal" would turn every new donation into a false alarm. `consistent`
// therefore means the durable ledger still covers every day the frozen copy had;
// a day lower than the frozen value is `review` (lost money, or a deliberate
// removal); days that only exist in the durable ledger are normal growth.
export function describeLedger(consistency) {
  const c = consistency && typeof consistency === "object" ? consistency : {};
  const diffs = Array.isArray(c.diffs) ? c.diffs : [];
  const days = new Set(Object.keys(c.kv || {}).concat(Object.keys(c.do || {}))).size;
  if (c.kv === null || c.kv === undefined) {
    return { ok: false, status: "unknown", days: 0, diffs: [], reason: text(c.reason, 120) || "ledger could not be read" };
  }
  if (!c.do) return { ok: true, status: "legacy", days, diffs: [], reason: text(c.reason, 120) };
  return {
    ok: !!c.ok && diffs.length === 0,
    status: diffs.length === 0 ? "consistent" : "review",
    days,
    grown: Number(c.grown) || 0,
    diffs: diffs.slice(0, 10).map((d) => ({
      day: text(d && d.day, 10),
      legacy: Number(d && d.kv) || 0,
      durable: Number(d && d.durable) || 0
    })),
    reason: text(c.reason, 120)
  };
}
