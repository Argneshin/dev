// Automated accessibility and browser smoke checks for the main pages.
// Run against a live Worker (wrangler dev): `npm run test:a11y`.
// BASE URL can be overridden with A11Y_BASE (default http://127.0.0.1:3001).
//
// Exit code is 0 only when no serious/critical axe violations are found and
// the admin authorization contract holds.

import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const BASE = process.env.A11Y_BASE || "http://127.0.0.1:3001";
const AXE_PATH = resolve(process.cwd(), "node_modules/axe-core/axe.min.js");
const STATS_PASSWORD = process.env.STATS_PASSWORD || "local-test-password-123";

const VIEWPORTS = [
  { name: "320", width: 320, height: 568 },
  { name: "360", width: 360, height: 640 },
  { name: "390", width: 390, height: 844 },
  { name: "414", width: 414, height: 896 },
  { name: "desktop", width: 1280, height: 800 }
];

// Pages that a visitor can open without credentials.
const PUBLIC_PAGES = [
  "/",
  "/?lang=en",
  "/about",
  "/about?lang=en",
  "/contact",
  "/privacy",
  "/projects",
  "/blog",
  "/shop",
  "/entities",
  "/developers",
  "/docs",
  "/pricing",
  "/overlay?demo=1"
];

const axeSrc = readFileSync(AXE_PATH, "utf8");

async function runAxe(page) {
  await page.addScriptTag({ content: axeSrc });
  const results = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    return await window.axe.run({
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] }
    });
  });
  return results.violations || [];
}

function summarize(violations) {
  const byImpact = {};
  for (const v of violations) {
    const k = v.impact || "unknown";
    byImpact[k] = (byImpact[k] || 0) + 1;
  }
  return byImpact;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  let failed = false;
  const report = [];

  // Admin authorization contract: no credentials -> 401.
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    const resp = await page.goto(BASE + "/admin", { waitUntil: "domcontentloaded" });
    if (!resp || resp.status() !== 401) {
      console.log(`FAIL /admin unauthorized expected 401 got ${resp ? resp.status() : "none"}`);
      failed = true;
    } else {
      console.log("OK /admin unauthorized -> 401");
    }
    await page.close();
    await ctx.close();
  }

  for (const vp of VIEWPORTS) {
    const context = await browser.newContext({ bypassCSP: true, viewport: { width: vp.width, height: vp.height } });
    for (const p of PUBLIC_PAGES) {
      // RTL check on Persian pages, LTR on English pages is implied by lang attr;
      // only run axe at each viewport for a subset to keep runtime bounded.
      if (vp.name !== "desktop" && !["/", "/shop", "/about", "/contact"].includes(p)) continue;
      const page = await context.newPage();
      const url = BASE + p;
      try {
        const resp = await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
        if (!resp || !resp.ok()) {
          console.log(`SKIP ${p} @${vp.name} (HTTP ${resp ? resp.status() : "no response"})`);
          await page.close();
          continue;
        }
        await page.waitForTimeout(300);
        // Verify dir/lang consistency for RTL/LTR.
        const dir = await page.getAttribute("html", "dir");
        const lang = await page.getAttribute("html", "lang");
        const isEn = p.includes("lang=en");
        const expectedDir = isEn ? "ltr" : "rtl";
        if (dir && dir !== expectedDir) {
          console.log(`WARN ${p} @${vp.name}: dir=${dir} expected ${expectedDir}`);
        }
        if (lang && ((isEn && lang !== "en") || (!isEn && lang !== "fa"))) {
          console.log(`WARN ${p} @${vp.name}: lang=${lang}`);
        }
        const violations = await runAxe(page);
        const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        const counts = summarize(violations);
        console.log(`${p} @${vp.name}: ${violations.length} violation(s) ${JSON.stringify(counts)}`);
        if (violations.length) {
          for (const v of violations) {
            console.log(`  [${v.impact}] ${v.id}: ${v.help}`);
          }
        }
        report.push({ path: p, viewport: vp.name, violations: violations.length, serious: serious.length });
        if (serious.length > 0) failed = true;
      } catch (e) {
        console.log(`ERROR ${p} @${vp.name}: ${e && e.message ? e.message : e}`);
        failed = true;
      } finally {
        await page.close();
      }
    }
    await context.close();
  }

  // Admin authenticated smoke: login and render payments tab.
  {
    const context = await browser.newContext({ bypassCSP: true, viewport: { width: 1280, height: 800 } });
    const page = await context.newPage();
    await page.setExtraHTTPHeaders({ Authorization: "Basic " + Buffer.from(":" + STATS_PASSWORD).toString("base64") });
    try {
      const resp = await page.goto(BASE + "/admin?tab=payments", { waitUntil: "networkidle", timeout: 30000 });
      console.log(`/admin?tab=payments authed: HTTP ${resp ? resp.status() : "none"}`);
      if (!resp || !resp.ok()) failed = true;
      else {
        const violations = await runAxe(page);
        console.log(`/admin?tab=payments: ${violations.length} violation(s)`);
        if (violations.some((v) => v.impact === "serious" || v.impact === "critical")) failed = true;
      }
    } catch (e) {
      console.log(`ERROR admin authed: ${e && e.message ? e.message : e}`);
      failed = true;
    } finally {
      await page.close();
      await context.close();
    }
  }

  await browser.close();

  console.log("\nSummary:");
  for (const r of report) console.log(`  ${r.path} @${r.viewport}: ${r.violations} total, ${r.serious} serious/critical`);

  if (failed) {
    console.error("\nAccessibility/browser check FAILED.");
    process.exit(1);
  }
  console.log("\nAccessibility/browser check passed.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});