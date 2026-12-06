// The terminal dialog lives in public/app.js, which the Worker serves as a
// static asset, so this test reads the source and checks the translation table
// directly: every Persian key has an English one, none is empty, and every
// help entry points at a key that exists.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");

function extract(name) {
  const start = src.indexOf("var " + name + " = ");
  assert.ok(start !== -1, name + " not found in public/app.js");
  const open = src.slice(start).search(/[{\[]/) + start;
  const [openCh, closeCh] = src[open] === "{" ? ["{", "}"] : ["[", "]"];
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === openCh) depth++;
    else if (ch === closeCh) {
      depth--;
      if (depth === 0) return src.slice(open, i + 1);
    }
  }
  throw new Error("unterminated " + name);
}

const TT = new Function("return (" + extract("TT") + ")")();
const HELP = new Function("return (" + extract("TERM_HELP") + ")")();

test("terminal translations exist for both languages", () => {
  assert.deepEqual(Object.keys(TT).sort(), ["en", "fa"]);
  const fa = Object.keys(TT.fa).sort();
  const en = Object.keys(TT.en).sort();
  assert.deepEqual(fa, en, "terminal translation keys differ between fa and en");
  for (const lang of ["fa", "en"]) {
    for (const [k, v] of Object.entries(TT[lang])) {
      assert.equal(typeof v, "string", k + " is not a string");
      assert.ok(v.trim().length > 0, lang + "." + k + " is empty");
    }
  }
});

test("every terminal help row has a translated description", () => {
  assert.ok(HELP.length > 10);
  for (const row of HELP) {
    assert.equal(row.length, 2);
    assert.ok(TT.fa[row[1]], "missing fa translation for " + row[1]);
    assert.ok(TT.en[row[1]], "missing en translation for " + row[1]);
  }
});

test("terminal no longer ships hardcoded English-only lines", () => {
  const removed = [
    "termLine('Available commands'",
    "termLine('Tab completes, up/down browse history, Ctrl+L clears.'",
    "termLine('Still loading, try again in a second.'",
    "termLine('No videos available right now.'",
    "termLine('No posts available right now.'",
    "termLine('usage: open <'",
    "termLine('usage: lang <'",
    "termLine('language → '",
    "termLine('Fetching IP info for '",
    "termLine('Failed to reach API.'",
    "termLine('cd: nowhere to go",
    "termLine('rm: this is a link page"
  ];
  for (const needle of removed) assert.ok(!src.includes(needle), "still hardcoded: " + needle);
});
