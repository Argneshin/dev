// Translation coverage: both languages must define the same client keys, and
// every key the HTML asks for must exist in both dictionaries. This is the
// systematic check that catches a string added to only one language.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const app = read("public/app.js");
const home = read("src/home.html");

// Keys filled from site.config.js by the Worker (SITE.text) are not in the
// client literal, but they are still required to exist in both languages.
const FROM_CONFIG = new Set(["donateTitle", "donateButton", "donateCrypto", "goalDefault", "toman"]);

function dictKeys(src, start, end) {
  const from = src.indexOf(start);
  const to = src.indexOf(end, from + start.length);
  assert.ok(from !== -1 && to !== -1, "I18N block " + start + " not found");
  const block = src.slice(from, to);
  // Several keys share one line in the source, so match every `key: '…'` pair.
  return new Set([...block.matchAll(/(?:^|[,{\n])\s*([A-Za-z0-9_]+):\s*'/g)].map((m) => m[1]));
}

const fa = dictKeys(app, "    fa: {", "\n    en: {");
const en = dictKeys(app, "\n    en: {", "\n  };");

test("the client dictionary is substantial and symmetric", () => {
  assert.ok(fa.size > 60, "expected the full Persian dictionary, found " + fa.size);
  assert.equal(fa.size, en.size, "both languages must have the same number of keys");
  const missingEn = [...fa].filter((k) => !en.has(k));
  const missingFa = [...en].filter((k) => !fa.has(k));
  assert.deepEqual(missingEn, [], "keys missing from English: " + missingEn.join(", "));
  assert.deepEqual(missingFa, [], "keys missing from Persian: " + missingFa.join(", "));
});

test("every data-i18n key in the home template exists in both languages", () => {
  const attrs = [...home.matchAll(/data-i18n(?:-aria|-placeholder)?="([A-Za-z0-9_]+)"/g)].map((m) => m[1]);
  const keys = [...new Set(attrs)];
  const missing = keys.filter((k) => !fa.has(k) && !en.has(k) && !FROM_CONFIG.has(k) && !k.startsWith("link_"));
  assert.deepEqual(missing, [], "template keys with no translation: " + missing.join(", "));
  // Persian is the default language, so nothing may exist only in English.
  const enOnly = keys.filter((k) => !fa.has(k) && en.has(k));
  assert.deepEqual(enOnly, [], "template keys missing in Persian: " + enOnly.join(", "));
});

test("the same translation is not copy-pasted from the other language", () => {
  // A handful of keys are intentionally identical (GitHub, QR, SCORE, BEST...).
  const SAME_OK = new Set(["github", "qr", "snScore", "snBest", "download", "copied"]);
  const faBlock = app.slice(app.indexOf("    fa: {"), app.indexOf("\n    en: {"));
  const enBlock = app.slice(app.indexOf("\n    en: {"), app.indexOf("\n  };"));
  const pick = (block, key) => {
    const m = block.match(new RegExp("(?:^|[,{\\s])" + key + ":\\s*'([^']*)'", "m"));
    return m ? m[1] : null;
  };
  const shared = [];
  for (const k of fa) {
    if (SAME_OK.has(k) || FROM_CONFIG.has(k)) continue;
    const a = pick(faBlock, k);
    const b = pick(enBlock, k);
    if (a && b && a === b) shared.push(k);
  }
  assert.deepEqual(shared, [], "untranslated values shared by both languages: " + shared.join(", "));
});
