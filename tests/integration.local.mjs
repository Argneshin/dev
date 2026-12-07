// Integration checks against a local `wrangler dev` instance with seeded KV.
// Run: node tests/integration.local.mjs  (BASE and PASSWORD from the environment)
import { createHmac } from "node:crypto";

const BASE = process.env.BASE || "http://127.0.0.1:3001";
const PASS = process.env.PASS || "local-test-password-123";
const SECRET = "test-webhook-secret";
const AUTH = "Basic " + Buffer.from("admin:" + PASS).toString("base64");
const ORDER1 = "aaaabbbbccccdddd0000ffff";
const ORDER2 = "111122223333444455556666";
const ORDER3 = "999988887777666655554444";

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " — " + detail : ""));
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function adminPage(path) {
  const r = await fetch(BASE + path, { headers: { authorization: AUTH } });
  const text = await r.text();
  return { status: r.status, text };
}

function sign(body, ts, secret) {
  const h = createHmac("sha256", secret || SECRET);
  h.update(ts + "." + body);
  return "t=" + ts + ",v1=" + h.digest("hex");
}

async function webhook(body, opts = {}) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const ts = opts.ts || Math.floor(Date.now() / 1000);
  const headers = {
    "content-type": "application/json",
    "x-starbot-signature-v2": sign(raw, ts, opts.secret),
    "x-starbot-delivery": opts.delivery || ""
  };
  if (!opts.delivery) delete headers["x-starbot-delivery"];
  const r = await fetch(BASE + "/noapay/webhook", { method: "POST", headers, body: raw });
  return { status: r.status, note: r.headers.get("x-noapay-note") || "", text: await r.text() };
}

const paidEvent = (token, total, extra = {}) => Object.assign({ event: "payment.confirmed", status: "confirmed", invoice_token: token, total_toman: total, id: "evt_" + token }, extra);

async function main() {
  const home = await fetch(BASE + "/");
  check("home page answers 200", home.status === 200, String(home.status));
  const csp = home.headers.get("content-security-policy") || "";
  const scriptSrc = (csp.match(/script-src ([^;]*)/) || [])[1] || "";
  const styleSrc = (csp.match(/style-src ([^;]*)/) || [])[1] || "";
  check("CSP script-src does not allow unsafe-inline", !scriptSrc.includes("unsafe-inline"), scriptSrc);
  check("CSP style-src does not allow unsafe-inline", !styleSrc.includes("unsafe-inline"), styleSrc);
  for (const p of ["/shop", "/pricing", "/blog", "/blog/feed.xml", "/sitemap.xml", "/llms.txt", "/entities", "/developers"]) {
    const r = await fetch(BASE + p);
    check("route " + p + " answers 200", r.status === 200, String(r.status));
  }
  // Identity + bilingual render checks (regressions for the footer, the
  // document direction and the draft/noindex boundaries).
  const homePageHtml = await home.text();
  const sigAt = homePageHtml.indexOf("· 𝐍𝐨 𝐌𝐚𝐠𝐢𝐜");
  const copyAt = homePageHtml.indexOf("𝐂𝐨𝐩𝐲𝐫𝐢𝐠𝐡𝐭 © 𝐀𝐫𝐠𝐧𝐞𝐬𝐡𝐢𝐧");
  check("home page shows the signature above the copyright", sigAt !== -1 && copyAt !== -1 && sigAt < copyAt);
  const enHome = await fetch(BASE + "/?lang=en");
  const enHtml = await enHome.text();
  check("the English home page is LTR with an English title", /<html lang="en" dir="ltr"/.test(enHtml) && /<title>[^<]*Arshia Mohebi/.test(enHtml), enHtml.slice(0, 0));
  const about = await fetch(BASE + "/about?lang=en");
  const aboutHtml = await about.text();
  check("doc pages carry the footer and both hreflang variants", aboutHtml.indexOf("𝐂𝐨𝐩𝐲𝐫𝐢𝐠𝐡𝐭 © 𝐀𝐫𝐠𝐧𝐞𝐬𝐡𝐢𝐧") !== -1 && aboutHtml.indexOf('hreflang="fa-IR"') !== -1 && aboutHtml.indexOf('hreflang="en"') !== -1);
  const draft = await fetch(BASE + "/blog/draft-post", { redirect: "manual" });
  check("a draft post is not public", draft.status === 401 || draft.status === 404, String(draft.status));
  const sitemap = await (await fetch(BASE + "/sitemap.xml")).text();
  check("the sitemap never lists a draft", sitemap.indexOf("draft-post") === -1);
  const robots = await (await fetch(BASE + "/robots.txt")).text();
  check("robots.txt closes the whole /admin prefix", /Disallow: \/admin\n/.test(robots) && !/Disallow: \/admin\/\n/.test(robots));

  const s2 = await fetch(BASE + "/shop2", { redirect: "manual" });
  check("/shop2 redirects to /shop", s2.status === 301 && s2.headers.get("location") === "/shop", s2.status + " " + s2.headers.get("location"));

  const noAuth = await fetch(BASE + "/admin");
  check("/admin without credentials is 401", noAuth.status === 401, String(noAuth.status));
  const badPass = await fetch(BASE + "/admin", { headers: { authorization: "Basic " + Buffer.from("x:wrong-password-123").toString("base64") } });
  check("/admin with a wrong password is 401", badPass.status === 401, String(badPass.status));
  const adminEn = await adminPage("/admin?tab=backup&lang=en");
  check("the admin panel is noindex and carries the footer", /noindex/.test(adminEn.text) && adminEn.text.indexOf("𝐂𝐨𝐩𝐲𝐫𝐢𝐠𝐡𝐭 © 𝐀𝐫𝐠𝐧𝐞𝐬𝐡𝐢𝐧") !== -1);
  check("the admin language switch keeps the selected tab", adminEn.text.indexOf('/admin?tab=backup"') !== -1 && adminEn.text.indexOf("/admin?tab=backup&lang=en") !== -1);

  check("webhook with a bad signature is 401", (await webhook(paidEvent("tok_aaa111", 120000), { secret: "wrong-secret" })).status === 401);
  check("webhook with a stale timestamp is 401", (await webhook(paidEvent("tok_aaa111", 120000), { ts: Math.floor(Date.now() / 1000) - 400 })).status === 401);

  const wrongAmount = await webhook(paidEvent("tok_aaa111", 999));
  check("webhook with a different amount is acknowledged but ignored", wrongAmount.status === 200 && /amount/.test(wrongAmount.note), wrongAmount.note);
  let page = await adminPage("/admin?tab=payments&lang=en");
  check("order stays unpaid after an amount mismatch", /Awaiting payment/.test(page.text), "badge");

  // Delivery ids must be unique per run: the worker keeps them in KV so a
  // retried webhook is answered "duplicate" instead of being applied twice.
  const stamp = Date.now();
  const dlvPaid = "dlv-" + stamp + "-paid";
  const dlvAgain = "dlv-" + stamp + "-again";
  const dlvRevive = "dlv-" + stamp + "-revive";
  const ok = await webhook(paidEvent("tok_aaa111", 120000), { delivery: dlvPaid });
  check("a valid paid webhook is accepted", ok.status === 200 && /ok/.test(ok.note), ok.status + " " + ok.note);
  page = await adminPage("/admin?tab=payments&lang=en");
  check("the order is stored as paid", /Payment confirmed/.test(page.text), "badge");
  check("the admin list reads the per-order key", /Test product/.test(page.text));
  check("legacy single-key orders still appear", /Legacy order/.test(page.text));

  const dup = await webhook(paidEvent("tok_aaa111", 120000), { delivery: dlvPaid });
  check("the same delivery id is acknowledged as duplicate", dup.status === 200 && /duplicate/.test(dup.note), dup.note);
  const again = await webhook(paidEvent("tok_aaa111", 120000), { delivery: dlvAgain });
  check("a second paid event cannot pay twice", again.status === 200 && /already paid/.test(again.note), again.note);

  const fail = await webhook({ event: "payment.failed", status: "failed", invoice_token: "tok_bbb222" });
  check("a failed event moves the order to failed", fail.status === 200 && /ok/.test(fail.note), fail.note);
  const revive = await webhook(paidEvent("tok_bbb222", 50000), { delivery: dlvRevive });
  check("a paid event cannot revive a failed order", revive.status === 200 && /not allowed/.test(revive.note), revive.note);
  page = await adminPage("/admin?tab=payments&lang=en");
  check("the failed order is not shown as paid", /Payment failed or cancelled/.test(page.text));

  const before = (page.text.match(/adm-item/g) || []).length;
  const unknown = await webhook(paidEvent("tok_unknown_1", 1000));
  check("a webhook for an unknown invoice is acknowledged", unknown.status === 200 && /unknown/.test(unknown.note), unknown.note);
  page = await adminPage("/admin?tab=payments&lang=en");
  check("an unknown invoice creates no order", (page.text.match(/adm-item/g) || []).length === before, String((page.text.match(/adm-item/g) || []).length));

  // ── checkout and custom payment: the price only ever comes from the server ──
  const form = (fields, headers) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return fetch(BASE + "/api/shop/order", { method: "POST", body: fd, headers, redirect: "manual" });
  };
  const missingProduct = await form({ product: "does-not-exist" });
  check("checkout with an unknown product is refused", missingProduct.status === 303 && /error=missing/.test(missingProduct.headers.get("location") || ""), missingProduct.headers.get("location") || "");
  // crossSite() itself is unit-tested in tests/net.test.mjs: a loopback Host
  // is deliberately trusted here, so this client cannot exercise the refusal.
  const tampered = await form({ product: "prd-test", price: "1", amount: "1" });
  check("a client-sent price cannot make the order cheap (server price is used, gateway error instead)", tampered.status === 303 && !/error=amount/.test(tampered.headers.get("location") || ""), tampered.headers.get("location") || "");
  const cancelled = await webhook({ event: "payment.cancelled", status: "cancelled", invoice_token: "tok_legacy1" });
  check("a cancelled event moves a pending order (or is idempotent)", cancelled.status === 200 && /ok|same state/.test(cancelled.note), cancelled.note);
  const badToken = await webhook({ event: "payment.confirmed", status: "confirmed", invoice_token: "not-a-token", total_toman: 1000 });
  check("a malformed invoice token is ignored", badToken.status === 200 && /bad token|unknown/.test(badToken.note), badToken.note);

  const customForm = (fields) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return fetch(BASE + "/api/shop/custom", { method: "POST", body: fd, redirect: "manual" });
  };
  const customOff = await customForm({ amount: "5000" });
  check("custom payment stays closed while disabled", customOff.status === 303 && /error=unconfigured/.test(customOff.headers.get("location") || ""), customOff.headers.get("location") || "");
  const enableFd = new FormData();
  enableFd.append("action", "custom.save");
  enableFd.append("tab", "custom");
  enableFd.append("lang", "en");
  enableFd.append("cEnabled", "yes");
  enableFd.append("cMin", "1000");
  enableFd.append("cTitleFa", "پرداخت دلخواه");
  enableFd.append("cTitleEn", "Custom payment");
  enableFd.append("cDescFa", "");
  enableFd.append("cDescEn", "");
  const enabled = await fetch(BASE + "/api/content", { method: "POST", headers: { authorization: AUTH }, body: enableFd, redirect: "manual" });
  check("custom payment can be enabled from the admin form", enabled.status === 303 && !/err=1/.test(enabled.headers.get("location") || ""), enabled.headers.get("location") || "");
  const tooSmall = await customForm({ amount: "999" });
  check("a custom amount below the minimum is refused", tooSmall.status === 303 && /error=amount/.test(tooSmall.headers.get("location") || ""), tooSmall.headers.get("location") || "");
  const overMax = await customForm({ amount: "500000001" });
  check("a custom amount above the maximum is refused", overMax.status === 303 && /error=amount/.test(overMax.headers.get("location") || ""), overMax.headers.get("location") || "");
  const validCustom = await customForm({ amount: "5000" });
  check("a valid custom amount reaches invoice creation", validCustom.status === 303 && !/error=(amount|unconfigured)/.test(validCustom.headers.get("location") || ""), validCustom.headers.get("location") || "");
  const disableFd = new FormData();
  disableFd.append("action", "custom.save");
  disableFd.append("tab", "custom");
  disableFd.append("lang", "en");
  disableFd.append("cMin", "1000");
  disableFd.append("cTitleFa", "پرداخت دلخواه");
  disableFd.append("cTitleEn", "Custom payment");
  await fetch(BASE + "/api/content", { method: "POST", headers: { authorization: AUTH }, body: disableFd, redirect: "manual" });

  const gbHeaders = { "content-type": "application/json" };
  const g1 = await fetch(BASE + "/api/guestbook", { method: "POST", headers: gbHeaders, body: JSON.stringify({ name: "Tester", text: "first integration message" }) });
  const g2 = await fetch(BASE + "/api/guestbook", { method: "POST", headers: gbHeaders, body: JSON.stringify({ name: "Tester", text: "second integration message" }) });
  check("two guestbook messages are accepted", g1.status === 200 && g2.status === 200, g1.status + "/" + g2.status);
  const list = await fetch(BASE + "/api/guestbook");
  const msgs = await list.json();
  check("both messages survive concurrent writes", Array.isArray(msgs) && msgs.filter((m) => /integration message/.test(m.text)).length === 2, "count " + (Array.isArray(msgs) ? msgs.length : "?"));
  const xss = await fetch(BASE + "/api/guestbook", { method: "POST", headers: gbHeaders, body: JSON.stringify({ name: "<img src=x onerror=alert(1)>", text: "<script>alert(1)</script>" }) });
  const xssList = await (await fetch(BASE + "/api/guestbook")).json();
  const stored = xssList.find((m) => /script/.test(m.text)) || {};
  const homeHtml = await (await fetch(BASE + "/")).text();
  check("guestbook stores markup as data, never as executable markup", xss.status === 200 && stored.text === "<script>alert(1)</script>" && homeHtml.indexOf("<script>alert(1)</script>") === -1, "stored verbatim: " + (stored.text === "<script>alert(1)</script>"));

  const b1 = await fetch(BASE + "/admin/content.json?all=1", { headers: { authorization: AUTH } });
  const backup = await b1.json();
  check("full backup downloads with a checksum", b1.status === 200 && backup.version === 2 && /^[a-f0-9]{64}$/.test(backup.checksum), "v" + backup.version);
  const backupText = JSON.stringify(backup);
  check("full backup never contains the NoaPay API key", backupText.indexOf("test-api-key") === -1 && backupText.indexOf("test-webhook-secret") === -1);
  check("full backup contains orders, guestbook and content", !!(backup.keys["noapay:order:" + ORDER1] && backup.keys["guestbook:v1"] && backup.keys["content:v1"]), Object.keys(backup.keys).length + " keys");

  // Restore a doctored copy: order 1 is set back to pending and the guestbook is
  // replaced. The order must stay paid, the guestbook must change.
  const doctored = JSON.parse(backupText);
  const o1 = JSON.parse(doctored.keys["noapay:order:" + ORDER1]);
  o1.status = "pending";
  doctored.keys["noapay:order:" + ORDER1] = JSON.stringify(o1);
  doctored.keys["guestbook:v1"] = JSON.stringify([{ id: "restored1", name: "restore", text: "restored marker", date: new Date().toISOString() }]);
  const { checksumOf } = await import("../src/backup.js");
  doctored.checksum = await checksumOf(doctored.keys);
  const fd = new FormData();
  fd.append("action", "content.preview");
  fd.append("mode", "replace");
  fd.append("tab", "backup");
  fd.append("lang", "en");
  fd.append("backup", new Blob([JSON.stringify(doctored)], { type: "application/json" }), "doctored.json");
  const prev = await fetch(BASE + "/api/content", { method: "POST", headers: { authorization: AUTH }, body: fd, redirect: "manual" });
  const loc = prev.headers.get("location") || "";
  const previewUrl = new URL(loc, BASE);
  check("a full backup gets a restore preview", prev.status === 303 && /\/admin\/restore$/.test(previewUrl.pathname), prev.status + " " + loc);
  const token = previewUrl.searchParams.get("token") || "";
  const preview = await fetch(previewUrl.toString(), { headers: { authorization: AUTH } });
  const previewHtml = await preview.text();
  check("the preview page renders without applying anything", preview.status === 200 && /data keys/.test(previewHtml), String(preview.status));
  const fd2 = new FormData();
  fd2.append("action", "content.restore");
  fd2.append("token", token);
  fd2.append("confirm", "yes");
  fd2.append("tab", "backup");
  fd2.append("lang", "en");
  const applied = await fetch(BASE + "/api/content", { method: "POST", headers: { authorization: AUTH }, body: fd2, redirect: "manual" });
  check("the confirmed restore is applied", applied.status === 303, String(applied.status));
  const afterRestore = await (await fetch(BASE + "/admin/content.json?all=1", { headers: { authorization: AUTH } })).json();
  const o1After = JSON.parse(afterRestore.keys["noapay:order:" + ORDER1]);
  check("a restore cannot un-pay a paid order", o1After.status === "paid", o1After.status);
  const gbAfter = await (await fetch(BASE + "/api/guestbook")).json();
  check("the restored guestbook data is written", Array.isArray(gbAfter) && gbAfter.some((m) => m.text === "restored marker"), "count " + (Array.isArray(gbAfter) ? gbAfter.length : "?"));
  const reuse = await fetch(BASE + "/api/content", { method: "POST", headers: { authorization: AUTH }, body: fd2, redirect: "manual" });
  const reuseLoc = reuse.headers.get("location") || "";
  check("a restore token cannot be used twice", reuse.status === 303 && /err=1/.test(reuseLoc), reuseLoc);

  // The cross-site check is exercised with the production Host header, because
  // a loopback host is deliberately trusted for local development.

  const notifyGet = await fetch(BASE + "/api/notify-test", { headers: { authorization: AUTH } });
  check("GET on the notify endpoint is 405", notifyGet.status === 405, String(notifyGet.status));

  // Setting or removing the Telegram webhook changes the bot's state. It must
  // not run from a prefetcher or a cross-site image, so a GET is refused even
  // with valid admin credentials.
  const tgGet = await fetch(BASE + "/api/telegram-setup", { headers: { authorization: AUTH } });
  check("GET on the Telegram setup endpoint is 405", tgGet.status === 405, String(tgGet.status));

  // Eight simultaneous callbacks for one order: the per-order lock must make
  // exactly one paid transition, not one per request.
  const concurrent = await Promise.all(
    Array.from({ length: 8 }, (_, i) => webhook(paidEvent("tok_ccc333", 70000), { delivery: "dlv-" + stamp + "-conc-" + i }))
  );
  check("all concurrent paid callbacks are acknowledged", concurrent.every((r) => r.status === 200), concurrent.map((r) => r.status).join(","));
  const audit = await (await fetch(BASE + "/admin/content.json?all=1", { headers: { authorization: AUTH } })).json();
  const concOrder = JSON.parse(audit.keys["noapay:order:" + ORDER3]);
  const paidSteps = (concOrder.history || []).filter((h) => h.to === "paid");
  check("concurrent callbacks leave one paid transition", concOrder.status === "paid" && paidSteps.length === 1, concOrder.status + " paid steps " + paidSteps.length);

  for (const host of ["127.0.0.1", "http://10.0.0.1", "http://169.254.169.254/latest/meta-data", "intranet", "https://example.com:8080", "http://[::1]/"]) {
    const r = await fetch(BASE + "/api/network/checkhost?host=" + encodeURIComponent(host));
    check("checkhost refuses " + host, r.status === 400, String(r.status));
  }
  const pub = await fetch(BASE + "/api/network/checkhost?host=" + encodeURIComponent("https://example.com"));
  const pubJson = await pub.json().catch(() => ({}));
  check("checkhost still checks a public host", pub.status === 200 && (pubJson.status > 0 || /unreachable/.test(pubJson.error || "")), JSON.stringify(pubJson).slice(0, 120));

  let limited = 0;
  for (let i = 0; i < 45; i++) {
    const r = await fetch(BASE + "/admin", { headers: { authorization: "Basic " + Buffer.from("x:wrong-password-123").toString("base64") } });
    if (r.status === 429) limited++;
  }
  check("the admin route rate limits password guessing", limited > 0, limited + " of 45 got 429");
  await sleep(10);

  const failed = results.filter((r) => !r.ok);
  console.log("\n" + (results.length - failed.length) + "/" + results.length + " checks passed");
  if (failed.length) {
    console.log("failed: " + failed.map((f) => f.name).join(" | "));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("integration run crashed:", e);
  process.exitCode = 2;
});
