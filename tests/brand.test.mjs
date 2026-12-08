// Branding regression: the visible identity must stay DevParsi / Argneshin, the
// footer must be exactly the two requested lines on every page shell, and the
// identifiers that carry production data or signatures must NOT be renamed.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const config = read("site.config.js");
const worker = read("src/worker.js");
const home = read("src/home.html");
const notFound = read("src/404.html");
const app = read("public/app.js");
const backup = read("src/backup.js");
const wrangler = read("wrangler.jsonc");
const readme = read("README.md");
const readmeFa = read("README.fa.md");
const daramet = read("src/daramet.js");

const SIG = "· 𝐍𝐨 𝐌𝐚𝐠𝐢𝐜, 𝐍𝐨 𝐓𝐫𝐢𝐜𝐤𝐬, 𝐉𝐮𝐬𝐭 𝐃𝐞𝐯𝐏𝐚𝐫𝐬𝐢 & 𝐂𝐨𝐟𝐟𝐞𝐞";
const COPY = "𝐂𝐨𝐩𝐲𝐫𝐢𝐠𝐡𝐭 © 𝐀𝐫𝐠𝐧𝐞𝐬𝐡𝐢𝐧";

test("footer signature and copyright are configured exactly", () => {
  assert.ok(config.includes(SIG), "site.config.js must carry the exact signature");
  assert.ok(config.includes(COPY), "site.config.js must carry the exact copyright");
});

test("footer renders the signature directly above the copyright on every shell", () => {
  for (const [name, src] of [["home", home], ["404", notFound]]) {
    const sig = src.indexOf("{{signature}}");
    const copy = src.indexOf("{{copyright}}");
    assert.ok(sig !== -1, name + " must render {{signature}}");
    assert.ok(copy !== -1, name + " must render {{copyright}}");
    assert.ok(sig < copy, name + ": signature must come before the copyright");
    assert.ok(src.includes('class="crf"') || src.includes("class=\"sig\""), name + ": footer block missing");
  }
  // Doc shell, admin panel and 404 all pass the two values.
  assert.ok(worker.includes('FOOTER_SIG ='), "worker fallback signature missing");
  assert.ok(worker.includes('FOOTER_COPY ='), "worker fallback copyright missing");
  assert.ok(worker.includes('escHtml(FOOTER_SIG)'), "worker must escape the signature");
  assert.ok(worker.includes('escHtml(FOOTER_COPY)'), "worker must escape the copyright");
  assert.ok((worker.match(/class="crf"/g) || []).length >= 2, "doc shell and admin footer expected");
  assert.ok(worker.includes("FOOTER_CSS"), "footer CSS must be defined once and reused");
});

test("Telegram identity is @Dev_Parsi everywhere it is linked", () => {
  assert.match(config, /telegram:\s*"Dev_Parsi"/);
  assert.ok(config.includes("t.me/Dev_Parsi"), "the public t.me link must use Dev_Parsi");
  assert.ok(!/t\.me\/DevParsi(?![\w])/.test(config), "old t.me/DevParsi link must be gone");
  assert.match(config, /https:\/\/t\.me\/Dev_Parsi/);
});

test("the source repository is Argneshin/dev in config and docs", () => {
  assert.match(config, /repo:\s*"https:\/\/github\.com\/Argneshin\/dev"/);
  for (const [name, src] of [["README.md", readme], ["README.fa.md", readmeFa]]) {
    assert.ok(!src.includes("Argneshin/arshia"), name + " still points at the old repository");
    assert.ok(src.includes("Argneshin/dev"), name + " must point at Argneshin/dev");
    assert.ok(!/cd arshia\b/.test(src), name + " must not tell people to cd into the old folder");
  }
});

test("visible surfaces no longer show the legacy product name", () => {
  for (const [name, src] of [["home.html", home], ["404.html", notFound], ["app.js", app]]) {
    assert.ok(!/aslicode/i.test(src), name + " still contains the legacy identifier");
  }
  // Only the two compatibility values may keep the old word.
  const hits = worker.match(/aslicode/g) || [];
  assert.equal(hits.length, 2, "worker.js may keep only the webhook salt and the backup app id");
  assert.ok(worker.includes(':aslicode-webhook"'), "webhook signing salt must not change (existing integrations)");
});

test("the Daramet card cannot echo a stale account name from the embed", () => {
  // The embed response still carries the previous display name for a renamed
  // account; the configured username must win for both the label and the link.
  assert.ok(daramet.includes("displayname: o.user ||"), "configured user must win over the embed display name");
  assert.ok(daramet.includes("username: o.user ||"), "the public username must come from config");
  assert.ok(worker.includes("link: DM_LINK ||"), "the Daramet link must be the configured profile");
});

test("production identifiers that hold state are preserved", () => {
  assert.match(backup, /BACKUP_APP = "aslicode"/, "backup app id is a file-format contract; do not rename it");
  // The Worker name must match the Worker that actually owns the custom domains
  // (`dev`). The old `aslicode` script no longer exists, so deploying under that
  // name would create a second Worker and leave the live site on the old build.
  assert.match(wrangler, /"name":\s*"dev"/, "the Worker name must stay the one that owns the custom domains");
  assert.match(wrangler, /"binding":\s*"STATS_KV"/, "the KV binding is referenced by the worker and must stay");
});
