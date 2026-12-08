// DevParsi — Copyright (c) 2026 DevParsi. PolyForm Noncommercial 1.0.0, see LICENSE.md and LICENSE-PERMISSIONS.md
// One Cloudflare Worker. Settings live in ../site.config.js
import SITE from "../site.config.js";
import HTML from "./home.html";
import OVERLAY_HTML from "./overlay.html";
import NOT_FOUND_HTML from "./404.html";
import SKILL_SITE_GUIDE from "../public/skills/devparsi-site-guide.md";
import SKILL_SHOP from "../public/skills/devparsi-shop.md";
import { ENTITIES, KEYWORD_GROUPS, ALL_KEYWORDS } from "./lexicon.js";
import {
  ORDER_KEY_PREFIX,
  LEGACY_ORDERS_KEY,
  restoreOrderValue,
  orderKey,
  invoiceKey,
  deliveryKey,
  isOrderRef,
  isInvoiceToken,
  newOrderRef,
  applyTransition,
  parseToman,
  amountMatches,
  webhookDecision,
  shouldPoll,
  legacyOrdersToRecords
} from "./orders.js";
import { isSecretKey, buildBackupDoc, validateBackupDoc, isFullBackup } from "./backup.js";
import { parseCheckTarget, answersAllowed, ipAllowed, crossSite } from "./net.js";
import { legacyRedirectTarget, httpsUpgradeTarget, httpsUpgradeStatus, primaryHost, FALLBACK_ORIGIN } from "./domain.js";
import { restoreListDiff, restorePlanCounts } from "./restore.js";
import { COMMIT, BUILD_TIME } from "./version.js";
import { readDaramet, mergeDaramet } from "./daramet.js";
import { safeEqual, basicPassword } from "./auth.js";
import { isNoaPayConfigured, validateNoaPayConfig, normalizeNoaPayConfig } from "./noapay.js";
import {
  lockKey,
  lockTtl,
  acquireDecision,
  releaseDecision,
  verifyDecision,
  nextFence,
  addToBucket,
  pruneEvents,
  eventSeen,
  isDay,
  utcDay,
  LockTimeoutError,
  LockLostError,
  DEFAULT_LOCK_TTL_MS,
  DEFAULT_LOCK_WAIT_MS
} from "./lock.js";
import { readLimitedText, readLimitedJson, maxDepth, jsonBytes, BodyTooLargeError, BodyInvalidError } from "./http.js";
import { NOWPAYMENTS_MAX_BODY, NOWPAYMENTS_SIGNATURE, nowPaymentsDecision, signatureCandidates } from "./payments.js";
import { LockDO } from "./lockdo.js";
import { IPN_HISTORY_KEY, IPN_HISTORY_MAX, storedIpnEntry, describeIpn, summariseIpn, describeLedger, ipnOutcome } from "./ipnlog.js";

// ── settings ──
var SOCIAL = SITE.social || {};
var YOUTUBE_HANDLE = SOCIAL.youtube || "";
var GITHUB_USER = SOCIAL.github || "";
var TELEGRAM_CHANNEL = SOCIAL.telegram || "";
var TELEGRAM_POSTS_CHANNEL = (SOCIAL && SOCIAL.telegramPosts) || TELEGRAM_CHANNEL || "";
var GITHUB_FEATURED = GITHUB_USER ? SOCIAL.featuredRepo || "" : "";
var DONATE = SITE.donate || {};
var DONATE_ON = !!DONATE.enabled;
var DONATE_URL = DONATE_ON && DONATE.button ? DONATE.button.url || "" : "";
var CRYPTO_URL = DONATE_ON && DONATE.crypto ? DONATE.crypto.url || "" : "";
// ── Daramet (daramet.com): its public embed endpoint returns the donation totals ──
// POST {rule:"embed", data:<user id>} to /backbone/embedBanner.php -> totalAmountCount, totalDonateCount.
var DM = DONATE_ON && DONATE.daramet && DONATE.daramet.id ? DONATE.daramet : null;
var DM_ON = !!DM;
var DM_API = "https://daramet.com/backbone/embedBanner.php";
var DM_USER = DM ? String(DM.username || "") : "";
var DM_LINK = DM_ON ? "https://daramet.com/" + encodeURIComponent(DM_USER) : "";
async function darametStats() {
  if (!DM_ON) return null;
  return memo("daramet", 12e4, async () => {
    const r = await readDaramet(fetch, {
      api: DM_API,
      profileUrl: "https://daramet.com/backbone/wapi.php",
      id: DM.id,
      user: DM_USER,
      timeoutMs: 8e3
    });
    if (!r) return null;
    // The link always points at the configured profile, never at whatever
    // username the embed response happens to echo.
    return Object.assign({}, r, { link: DM_LINK || "https://daramet.com/" + encodeURIComponent(r.username) });
  });
}

var EXTRA_LINKS = (SITE.links || []).filter((l) => l && /^(https?:|mailto:|tel:|tg:)/i.test(l.url || "") && /^[a-z0-9-]{1,30}$/.test(l.id || ""));
var LANGS = (SITE.languages || ["fa", "en"]).filter((l) => l === "fa" || l === "en");
if (!LANGS.length) LANGS = ["fa", "en"];
var DEFAULT_LANG = LANGS.indexOf(SITE.defaultLang) !== -1 ? SITE.defaultLang : LANGS[0];
// Footer identity: the signature sits directly above the copyright on every
// page. site.config.js can set them; these fallbacks keep the required text
// when a value is blank (and are what the tests assert).
var FOOTER_SIG = String(SITE.signature || "").trim() || "· 𝐍𝐨 𝐌𝐚𝐠𝐢𝐜, 𝐍𝐨 𝐓𝐫𝐢𝐜𝐤𝐬, 𝐉𝐮𝐬𝐭 𝐃𝐞𝐯𝐏𝐚𝐫𝐬𝐢 & 𝐂𝐨𝐟𝐟𝐞𝐞";
var FOOTER_COPY = String(SITE.copyright || "").trim() || "𝐂𝐨𝐩𝐲𝐫𝐢𝐠𝐡𝐭 © 𝐀𝐫𝐠𝐧𝐞𝐬𝐡𝐢𝐧";
var FOOTER_CSS = ".crf{margin:1.5rem 0 .2rem;padding:0;text-align:center;display:flex;flex-direction:column;align-items:center;gap:.1rem}" +
  ".crf .sig{margin:0;padding:0;border:0;background:none;font-size:.78rem;line-height:1.8;color:var(--muted);direction:ltr;unicode-bidi:plaintext;overflow-wrap:anywhere;max-width:100%}" +
  ".crf .cr{margin:0;font-size:.76rem;line-height:1.8;color:var(--muted);direction:ltr;unicode-bidi:plaintext;letter-spacing:.02em}";
function tr(v, lang) {
  if (v && typeof v === "object") return v[lang] || v[DEFAULT_LANG] || v.en || v.fa || "";
  return String(v || "");
}
var DONATE_TITLE = tr(DONATE.goalName, DEFAULT_LANG) || tr(DONATE.title, DEFAULT_LANG);
var LINKS = {};
if (TELEGRAM_CHANNEL) LINKS.telegram = "https://t.me/" + TELEGRAM_CHANNEL;
if (YOUTUBE_HANDLE) LINKS.youtube = "https://youtube.com/@" + YOUTUBE_HANDLE;
if (SOCIAL.instagram) LINKS.instagram = "https://www.instagram.com/" + SOCIAL.instagram;
if (GITHUB_USER) LINKS.github = "https://github.com/" + GITHUB_USER;
if (DONATE_URL) LINKS.donate = DONATE_URL;
if (CRYPTO_URL) LINKS.crypto = CRYPTO_URL;
for (const l of EXTRA_LINKS) LINKS[l.id] = l.url;
var ALIASES = { tg: "telegram", yt: "youtube", ig: "instagram", insta: "instagram", gh: "github", support: "donate", coffee: "donate", usdt: "crypto", nowpayments: "crypto" };
for (const l of EXTRA_LINKS) delete ALIASES[l.id];
// ── SEO / GEO: canonical address, titles, keywords, structured data, /llms.txt ──
var SEO = SITE.seo || {};
var SEO_SITE = /^https?:\/\/[^\s]+$/i.test(String(SEO.siteUrl || "").trim()) ? String(SEO.siteUrl).trim().replace(/\/+$/, "") : "";
// The host the site says it lives on (no scheme), used by the text and the
// agent identifiers below so they follow seo.siteUrl instead of a second copy.
var SEO_HOST = primaryHost(SEO_SITE);
// IndexNow key (public by design: it is served at /<key>.txt so an engine can
// check that the sender owns the host). Empty means no submissions.
var INDEXNOW_KEY = /^[A-Za-z0-9-]{8,128}$/.test(String(SEO.indexNowKey || "")) ? String(SEO.indexNowKey) : "";
var SEO_NAMES = (Array.isArray(SEO.names) ? SEO.names : []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim());
var SEO_KEYWORDS = (Array.isArray(SEO.keywords) ? SEO.keywords : []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim());
var SEO_KNOWS = (Array.isArray(SEO.knowsAbout) ? SEO.knowsAbout : []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim());
var SEO_EXTRA_SAME = (Array.isArray(SEO.sameAs) ? SEO.sameAs : []).filter((u) => /^https:\/\/[^\s]+$/i.test(String(u || "")));
// Source repository of this site. It is private, so no public page links to it.
var SEO_REPO = /^https:\/\/[^\s]+$/i.test(String(SEO.repo || "")) ? String(SEO.repo).replace(/\/+$/, "") : "";
// Contact and identity facts: these are published in the page, the Person schema and /llms.txt.
var SEO_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(SEO.email || "").trim()) ? String(SEO.email).trim() : "";
var SEO_CITY = SEO.location && SEO.location.city ? SEO.location.city : "";
var SEO_COUNTRY = /^[A-Z]{2}$/.test(String(SEO.location && SEO.location.country || "")) ? String(SEO.location.country) : "";
var SEO_SINCE = /^\d{4}$/.test(String(SEO.since || "")) ? String(SEO.since) : "";
var SEO_UPDATED = /^\d{4}-\d{2}-\d{2}$/.test(String(SEO.updated || "")) ? String(SEO.updated) : "";
var SEO_ORG_URL = "https://github.com/Argneshin";
var SEO_FAQ = (Array.isArray(SEO.faq) ? SEO.faq : []).filter((x) => x && x.q && x.a && (tr(x.q, "en") || tr(x.q, "fa")) && (tr(x.a, "en") || tr(x.a, "fa")));
// The address this page claims to live at, whatever host it was opened on.
function seoBase(url) {
  return SEO_SITE || url.origin;
}
function seoTitle(lang) {
  return tr(SEO.title, lang) || SITE.name;
}
function seoDesc(lang) {
  return tr(SEO.description, lang) || tr(SITE.description, lang);
}
function seoLangTag(lang) {
  return lang === "fa" ? "fa-IR" : lang === "en" ? "en" : lang;
}
// Identity profiles only (not the page's own links): this is what ties the person
// node to the same person on other sites.
function seoSameAs() {
  const profiles = [];
  if (TELEGRAM_CHANNEL) profiles.push("https://t.me/" + TELEGRAM_CHANNEL);
  if (YOUTUBE_HANDLE) profiles.push("https://youtube.com/@" + YOUTUBE_HANDLE);
  if (SOCIAL.instagram) profiles.push("https://www.instagram.com/" + SOCIAL.instagram);
  if (GITHUB_USER) profiles.push("https://github.com/" + GITHUB_USER);
  const list = SEO_EXTRA_SAME.concat(profiles);
  const seen = [];
  return list.filter((u) => {
    if (!/^https:\/\/[^\s]+$/i.test(u)) return false;
    const key = String(u).toLowerCase().replace(/^https:\/\/(www\.)?/, "").replace(/\/+$/, "");
    if (seen.indexOf(key) !== -1) return false;
    seen.push(key);
    return true;
  });
}
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
var worker_default = {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(runCron(env, ctx).catch(() => {
    }));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    // Plaintext first: HSTS only upgrades a visitor who already had one secure
    // response, so an http:// request is moved to https:// before anything else
    // runs. Loopback and local test hosts are served as they are
    // (httpsUpgradeTarget filters them), which is what wrangler dev needs.
    const upgraded = httpsUpgradeTarget(url);
    if (upgraded) return new Response(null, { status: httpsUpgradeStatus(request.method), headers: { location: upgraded, "cache-control": "public, max-age=3600" } });
    // Old primary host: a permanent move to the canonical origin, preserving the
    // path and query. Only navigations are redirected; a POST is answered here so
    // a webhook still configured against the old host keeps working. Hosts that
    // must never be redirected (the canonical host, workers.dev, loopback) are
    // filtered by legacyRedirectTarget.
    const moved = legacyRedirectTarget(url, request.method, SEO_SITE);
    if (moved) return new Response(null, { status: 301, headers: { location: moved, "cache-control": "public, max-age=3600" } });
    if (path.indexOf("/api/") === 0 && path !== "/api/telegram-webhook" && path !== "/api/nowpayments-ipn") {
      if (await overLimit(request, env, "api", 90, 6e4)) return tooMany();
    }
    // The panel and the two webhooks get their own budgets: a password-guessing
    // loop cannot spend the public API allowance, and a busy gateway cannot lock
    // the owner out of /admin.
    if ((path === "/admin" || path === "/admin/" || path === "/admin/restore" || path === "/admin/content.json" || path === "/api/content" || path === "/api/telegram-setup" || path === "/api/notify-test") && await overLimit(request, env, "admin", 40, 6e4)) return tooMany();
    if ((path === "/api/telegram-webhook" || path === "/noapay/webhook") && await overLimit(request, env, "hook", 120, 6e4)) return tooMany();
    if (path.indexOf("/thumb/") === 0 || path.indexOf("/f/") === 0 || path === "/fonts.css") {
      if (hitLimit(request, "static", 120, 6e4)) return tooMany();
    }
    // Page counters, one per view: the path is the only thing kept, next to the
    // source and the country. No cookie, no IP, no user agent, nothing personal.
    if (request.method === "GET" && isCountedPath(path) && !isBot(request) && !hitLimit(request, "count", 10, 6e4)) {
      trackClick(env, ctx, visitKeys(request, url, path));
    }
    if (path === "/api/network/ipinfo") return handleIpInfo(request, url);
    if (path === "/api/network/checkhost") return handleCheckHost(request, url);
    if (path === "/api/nowpayments-ipn") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
      // Its own budget, counted across isolates: a webhook flood cannot spend the
      // public API allowance and a retry burst from the gateway is still allowed.
      if (await overLimit(request, env, "ipn", 120, 6e4)) return tooMany();
      return handleNowPaymentsIpn(request, env, ctx);
    }
    if (path === "/api/donate-stats") {
      if (request.method === "GET") return withRate(await handleGetDonateStats(request, env, ctx), request, 90, 6e4);
      return new Response("Method not allowed", { status: 405, headers: { allow: "GET" } });
    }
    if (path === "/api/guestbook") {
      if (request.method === "GET") return withRate(await handleGetGuestbook(env, url), request, 90, 6e4);
      if (request.method === "POST") return withRate(await handlePostGuestbook(request, env, ctx), request, 90, 6e4);
      if (request.method === "DELETE") return handleDeleteGuestbook(request, env);
    }
    if (path === "/api/notify-test") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
      return handleNotifyTest(request, env);
    }
    if (path === "/api/telegram-webhook" && request.method === "POST") return handleTelegramWebhook(request, env, ctx);
    if (path === "/api/telegram-setup") return handleTelegramSetup(request, env);
    if (path === "/overlay") return handleOverlay(request, url);
    if (path === "/admin/guestbook") return new Response(null, { status: 301, headers: { location: "/admin#guestbook", "cache-control": "no-store" } });
    if (path === "/api/boot") return handleBoot(request, env, ctx);
    if (path === "/api/me") return handleMe(request, env);
    if (path === "/healthz" || path === "/version") {
      return new Response(JSON.stringify({ status: "ok", commit: COMMIT, buildTime: BUILD_TIME }), {
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }
    if (path === "/api/geo") return handleGeo(env);
    if (path === "/api/snake" || path === "/api/snake/start") return handleSnake(request, env, ctx, url);
    if (path === "/api/stats") return handleStats(request, env, ctx);
    if (path.startsWith("/go/")) return handleGo(request, url, env, ctx);
    if (path === "/stats") return handleStatsPage(request, env);
    if (path.startsWith("/thumb/")) return handleThumb(path.slice(7));
    // relative Location: behind a proxy the request origin can be the internal
    // address, which a browser cannot reach
    if (path === "/favicon.ico") return new Response(null, { status: 302, headers: { location: "/icon-64.png" } });
    if (path === "/manifest.webmanifest") return handleManifest();
    if (path === "/robots.txt") return handleRobots(url);
    if (INDEXNOW_KEY && path === "/" + INDEXNOW_KEY + ".txt") return indexNowKeyFile();
    if (path === "/.well-known/security.txt" || path === "/security.txt") return handleSecurityTxt(url);
    if (path === "/sitemap.xml") return handleSitemap(url, env);
    if (path === "/schemamap.xml") return handleSchemaMap(url);
    if (path === "/feeds/schema.jsonl") return handleSchemaFeed(url);
    if (path === "/llms.txt") return handleLlms(url);
    if (path === "/index.md" || path === "/llms.md") return handleMarkdownHome(request, url);
    if (path === "/about" || path === "/contact" || path === "/privacy") {
      if (wantsMarkdown(request)) return handleProseMarkdown(url, path.slice(1));
      return handleProsePage(url, path.slice(1));
    }
    if (path === "/about.md" || path === "/contact.md" || path === "/privacy.md") return handleProseMarkdown(url, path.slice(1, -3));
    if (path === "/about/llms.txt" || path === "/contact/llms.txt" || path === "/privacy/llms.txt") return handleSectionLlms(url, path.split("/")[1]);
    if (path === "/projects") return handleProjectsPage(request, url, env);
    if (path === "/blog") return handleBlogPage(request, url, env);
    if (path === "/shop") return handleShopPage(request, url, env);
    if (path === "/shop.md") return handleShopMarkdown(url, env);
    if (path === "/entities") {
      if (wantsMarkdown(request)) return handleEntitiesMarkdown(url);
      return handleEntitiesPage(url);
    }
    if (path === "/entities.md") return handleEntitiesMarkdown(url);
    if (path === "/keywords.txt") return handleKeywordsTxt(url);
    // keep the query (lang, custom) when the old shop2 URL is reached
    if (path === "/shop2") return new Response(null, { status: 301, headers: { location: "/shop" + url.search, "cache-control": "public, max-age=3600" } });
    if (path === "/api/achievements" && request.method === "GET") return withRate(await handleAchievements(request, env, url), request, 90, 6e4);
    if (path === "/api/shop/order" && request.method === "POST") return withRate(await handleShopOrder(request, env), request, 20, 6e4);
    if (path === "/api/shop/custom" && request.method === "POST") return withRate(await handleShopCustom(request, env), request, 20, 6e4);
    if (path === "/noapay/webhook") return handleNoaPayWebhook(request, env);
    if (path === "/projects.md") return contentMarkdown("projects", seoBase(url), pageLang(url), await getContent(env));
    if (path === "/blog.md") return contentMarkdown("blog", seoBase(url), pageLang(url), await getContent(env));
    if (path === "/blog/feed.xml" || path === "/blog/rss.xml") return handleBlogFeed(url, env);
    if (path.indexOf("/blog/") === 0) {
      const rest = path.slice(6).replace(/\/+$/, "");
      if (/\.md$/i.test(rest)) {
        const slug = rest.slice(0, -3);
        if (/^[a-z0-9\u0600-\u06FF-]{1,60}$/i.test(slug)) {
          const post = (await getContent(env)).posts.filter((p) => p && p.slug === slug)[0];
          if (post) {
            if (post.status === "draft") {
              const guard = basicAuthOr401(request, env, "Content Admin");
              if (guard) return guard;
            }
            const resp = postMarkdown(post, seoBase(url), pageLang(url));
            if (post.status === "draft") {
              const h = new Headers(resp.headers);
              h.set("cache-control", "no-store");
              h.set("x-robots-tag", "noindex, nofollow");
              return new Response(resp.body, { status: resp.status, headers: h });
            }
            return resp;
          }
        }
        return notFoundResponse(path, request);
      }
      if (/^[a-z0-9\u0600-\u06FF-]{1,60}$/i.test(rest)) return handleBlogPost(request, url, env, rest);
      return notFoundResponse(path, request);
    }
    if (path === "/admin" || path === "/admin/") return handleAdminContent(request, env);
    if (path === "/admin/restore") return handleRestorePreview(request, env);
    if (path === "/admin/content.json") return handleContentExport(request, env);
    if (path === "/admin/content") return new Response(null, { status: 301, headers: { location: "/admin", "cache-control": "no-store" } });
    if (path === "/api/content" && request.method === "POST") return handleContentPost(request, env, ctx);
    if (path === "/mcp" || path === "/mcp/") return handleMcp(request, url, env);
    if (path === "/mcp/server-card" || path === "/.well-known/mcp/server-card.json") return handleMcpServerCard(url);
    if (path === "/.well-known/mcp.json") return handleMcpDiscovery(url);
    if (path === "/.well-known/ard.json") return handleArd(url);
    if (path === "/.well-known/ai-catalog.json") return handleAiCatalog(url);
    if (path === "/fonts.css") return handleFontsCss();
    // Public developer surface: portal, OpenAPI, RFC 9727 catalog, NLWeb /ask, sandbox, agent skills.
    if (path === "/developers" || path === "/docs") return handleDevelopers(url);
    if (path === "/developers.md" || path === "/docs.md") return handleDevMarkdown(url);
    if (path === "/auth.md") return handleAuthMd(url);
    if (path === "/.well-known/agent-card.json" || path === "/agent-card.json") return handleAgentCard(url);
    if (path === "/sandbox") return handleSandboxPage(url);
    if (path === "/openapi.json" || path === "/api/openapi.json") return handleOpenApi(url);
    if (path === "/.well-known/api-catalog") return handleApiCatalog(url);
    if (path === "/.well-known/agent-skills/index.json") return handleAgentSkills(env, url);
    if (path === "/ask") return withRate(await handleAsk(request, url, env), request, 30, 6e4);
    if (path === "/api/sandbox/echo") return withRate(await handleSandboxEcho(request, env), request, 60, 6e4);
    if (path.startsWith("/f/")) return handleFontFile(path.slice(3));
    const shortName = path.slice(1).toLowerCase();
    if (shortName && shortName.indexOf("/") === -1 && (Object.prototype.hasOwnProperty.call(LINKS, shortName) || Object.prototype.hasOwnProperty.call(ALIASES, shortName))) {
      const u = new URL(url.toString());
      u.pathname = "/go/" + shortName;
      return handleGo(request, u, env, ctx);
    }
    if (path !== "/") return notFoundResponse(path, request);
    const asked = url.searchParams.get("lang");
    const lang = LANGS.indexOf(asked) !== -1 ? asked : DEFAULT_LANG;
    // Agents that ask for markdown, or that fetch the page for a person, get markdown.
    if (wantsMarkdown(request)) return handleMarkdownHome(request, url);
    if (hitLimit(request, "page", 60, 6e4)) return tooMany();
    const pkey = url.origin + "|" + lang;
    let page = pageCache.get(pkey);
    if (!page) {
      let qr = "";
      try {
        qr = qrSvg(url.origin + "/");
      } catch (e) {
      }
      page = renderHome(seoBase(url), lang, qr);
      if (pageCache.size > 6) pageCache.clear();
      pageCache.set(pkey, page);
    }
    if (DONATE_ON) {
      // Populate window.DONATE from Daramet server-side so the support card
      // never shows manual/fallback (0 / stale) values before the client fetch.
      if (!donateMem) {
        try { await withTimeout(getDonate(env, ctx, false, 0), 3000); } catch (e) { }
      }
      if (donateMem && donateMem.data) {
        page = page.replace("window.DONATE=null", () => "window.DONATE=" + scriptJson(donateMem.data));
      }
    }
    // Populate window.AD from KV so the ad banner reflects admin settings.
    try {
      const ad = await getAd(env);
      page = page.replace("window.AD=null", () => "window.AD=" + scriptJson(ad));
    } catch (e) { }
    // Populate featured product card from shop KV (admin-controlled).
    try {
      const shop = await getShop(env);
      const L = (fa, en) => lang === "fa" ? fa : en;
      let fpHtml = "";
      const fp = shop.featuredId ? shop.products.filter((p) => p.id === shop.featuredId)[0] : null;
      if (fp && fp.active) {
        const name = escHtml(tr(fp.name, lang) || tr(fp.name, "en") || tr(fp.name, "fa") || fp.id);
        const desc = escHtml(tr(fp.desc, lang) || tr(fp.desc, "en") || tr(fp.desc, "fa") || "");
        const price = escHtml(shopPriceLabel(fp.price));
        const mode = fp.mode === "redirect" ? L("هدایت به فروشگاه", "Open store") : L("خرید", "Buy");
        fpHtml = '<section class="project" data-c="79,191,146" data-d=".55s" aria-label="Featured product"><span class="edge"></span>' +
          '<span class="ptop2"><span class="clabel"><i class="cpulse"></i><span data-i18n="featuredProduct">' + escHtml(L("محصول منتخب", "Featured product")) + '</span></span></span>' +
          '<span class="pname"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M3 4h2l2.4 10.5a1 1 0 0 0 1 .8h9.6a1 1 0 0 0 1-.8L21 7H7"/></svg><b>' + name + "</b></span>" +
          (desc ? '<span class="pdesc" dir="auto">' + desc + "</span>" : "") +
          '<span class="pmeta"><span class="pchip"><b class="num">' + price + '</b><span class="unit">' + escHtml(L("تومان", "Toman")) + '</span></span></span>' +
          '<a class="dbtn main" href="/shop" style="margin-top:8px;display:inline-block" data-i18n="' + (fp.mode === "redirect" ? "featuredOpenStore" : "featuredBuy") + '">' + mode + "</a></section>";
      }
      page = page.replace("{{featuredProductHtml}}", () => fpHtml);
    } catch (e) { page = page.replace("{{featuredProductHtml}}", () => ""); }
    return new Response(page, {
      headers: {
        "content-type": "text/html; charset=UTF-8",
        "cache-control": "public, max-age=60",
        vary: "Accept"
      }
    });
  }
};
// ── page rendering: fills src/home.html and src/overlay.html from site.config.js ──
var ICONS = {
  code: '<path d="M4 6.5 9.5 12 4 17.5"/><path d="M12.5 17.5h7.5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.7 3.9 5.7 3.9 9S14.6 18.3 12 21c-2.6-2.7-3.9-5.7-3.9-9S9.4 5.7 12 3z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7.5 8 5.5 8-5.5"/>',
  chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  x: '<path d="M4 4l16 16M20 4L4 20"/>',
  discord: '<path d="M8 17c-2.5 0-4.5-1.5-4.5-1.5C3.5 11 5 6.5 5 6.500S6.8 5 9 5l.7 1.500a12 12 0 0 1 4.6 0L15 5c2.2 0 4 1.5 4 1.500s1.5 4.5 1.5 9c0 0-2 1.5-4.5 1.500l-1-1.700a10 10 0 0 1-6 0z"/><circle cx="9.3" cy="11.7" r="1"/><circle cx="14.7" cy="11.7" r="1"/>',
  linkedin: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 11v5.500M8 7.800v.01M12 16.500V11M12 13.500c0-1.5 1-2.5 2.250-2.500s2.250 1 2.250 2.500v3"/>',
  store: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
  star: '<path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.500L12 17.400l-5.9 3.1 1.2-6.500L2.5 9.400l6.6-.9z"/>'
};
function scriptJson(v) {
  return JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028|\u2029/g, "");
}
// Replaces {{key}} with a value in one pass, so a value can never inject another placeholder.
function fill(template, values) {
  return template.replace(/\{\{([\w.]+)\}\}/g, (all, k) => Object.prototype.hasOwnProperty.call(values, k) ? values[k] : all);
}
// The two font files used above the fold are preloaded for the page's own
// language, so the first paint does not wait for CSS parsing and the font swap
// cannot move the layout seconds later. Only files that language needs are
// fetched; the hashed paths are the ones /fonts.css serves.
var FONT_PRELOAD = {
  fa: ["/f/s/vazirmatn/v16/Dxxo8j6PP2D_kU2muijlGMWWMmk.woff2"],
  en: ["/f/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2"]
};
function fontPreload(lang) {
  return (FONT_PRELOAD[lang] || FONT_PRELOAD.en).map((u) => '<link rel="preload" as="font" type="font/woff2" crossorigin href="' + u + '" />').join("");
}
function copyChip(text) {
  const t = escHtml(text);
  return '<span class="chip static copy" data-copy="' + t + '" title="Copy"><span class="dot"></span><b class="num">' + t + '</b><svg class="cp" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/></svg></span>';
}
var GO_ARROW = '<svg class="qgo" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>';
function extraLinksHtml(lang) {
  return EXTRA_LINKS.map((l) => '<a class="qrow" data-c="' + (/^[\d, ]+$/.test(l.color || "") ? l.color : "79,191,146") + '" href="' + (/^http/i.test(l.url) ? "/go/" + l.id : escHtml(l.url)) + '" target="_blank" rel="noopener"><span class="icon-wrap"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + (Object.prototype.hasOwnProperty.call(ICONS, l.icon) ? ICONS[l.icon] : ICONS.globe) + '</svg></span><span class="label" data-i18n="link_' + l.id + '">' + escHtml(tr(l.label, lang) || l.id) + "</span>" + (l.handle ? copyChip(l.handle) : GO_ARROW) + "</a>").join("\n        ");
}
function extraLinksCss() {
  const colors = new Set(EXTRA_LINKS.map((l) => (/^[\d, ]+$/.test(l.color || "") ? l.color : "79,191,146")));
  colors.add("79,191,146");
  return [...colors].map((c) => '.qrow[data-c="' + c + '"]{--c:' + c + '}').join('');
}
// Names of the parts that are off; the page hides them with CSS (.off-<name>)
function offParts() {
  const sec = SITE.sections || {};
  const off = Object.keys(sec).filter((k) => sec[k] === false && /^\w+$/.test(k));
  const need = { videos: YOUTUBE_HANDLE, posts: TELEGRAM_CHANNEL, project: GITHUB_FEATURED, donate: DONATE_ON, daramet: DM_ON, donateButton: DONATE_URL, cryptoButton: CRYPTO_URL, telegram: TELEGRAM_CHANNEL, youtube: YOUTUBE_HANDLE, instagram: SOCIAL.instagram, github: GITHUB_USER, lang: LANGS.length > 1, credit: SITE.showCredit !== false };
  for (const k of Object.keys(need)) if (!need[k] && off.indexOf(k) === -1) off.push(k);
  return off;
}
function handleOf(id) {
  if (id === "telegram") return "@" + TELEGRAM_CHANNEL;
  if (id === "youtube") return "@" + YOUTUBE_HANDLE;
  if (id === "instagram") return "@" + SOCIAL.instagram;
  if (id === "github") return "github.com/" + GITHUB_USER;
  const l = EXTRA_LINKS.find((x) => x.id === id);
  return l && l.handle || shortUrl(LINKS[id]);
}
function shortUrl(u) {
  return String(u || "").replace(/^(https?:\/\/(www\.)?|mailto:|tel:)/, "").replace(/\/$/, "");
}
// What the browser needs to know (everything here is public)
function clientSite() {
  const text = {};
  for (const l of ["fa", "en"]) {
    text[l] = {
      tagline: escHtml(tr(SITE.tagline, l)),
      desc: tr(SITE.description, l),
      donateTitle: tr(DONATE.title, l),
      goalDefault: tr(DONATE.goalName, l) || tr(DONATE.title, l),
      toman: tr(DONATE.currency, l) || "",
      donateButton: DONATE.button ? tr(DONATE.button.label, l) : "",
      donateCrypto: DONATE.crypto ? tr(DONATE.crypto.label, l) : ""
    };
    for (const x of EXTRA_LINKS) text[l]["link_" + x.id] = tr(x.label, l) || x.id;
  }
  const ids = ["telegram", "youtube", "instagram", "github"].filter((k) => LINKS[k]).concat(EXTRA_LINKS.map((l) => l.id));
  // What the in-page WebMCP tools answer from: the same facts the page shows.
  const LINK_LABELS = { telegram: "Telegram", youtube: "YouTube", instagram: "Instagram", github: "GitHub", donate: "Donate", crypto: "Crypto" };
  const agentLinks = Object.keys(LINKS).filter((k) => /^https?:\/\//i.test(LINKS[k] || "")).map((k) => {
    const extra = EXTRA_LINKS.filter((l) => l.id === k)[0];
    const label = extra ? { fa: tr(extra.label, "fa") || k, en: tr(extra.label, "en") || k } : { fa: LINK_LABELS[k] || k, en: LINK_LABELS[k] || k };
    return { id: k, label, url: LINKS[k] };
  });
  const contact = [];
  if (LINKS.telegram) contact.push({ kind: "telegram", label: "Telegram", url: LINKS.telegram, note: { fa: "سریع‌ترین راه تماس؛ پیام مستقیم", en: "Fastest way to reach me; direct messages" } });
  if (SEO_EMAIL) contact.push({ kind: "email", label: "Email", url: "mailto:" + SEO_EMAIL, note: { fa: "برای پیام‌های رسمی‌تر", en: "For more formal messages" } });
  if (LINKS.instagram) contact.push({ kind: "instagram", label: "Instagram", url: LINKS.instagram, note: { fa: "پیام مستقیم خوانده می‌شود", en: "Direct messages are read" } });
  if (LINKS.github) contact.push({ kind: "github", label: "GitHub", url: LINKS.github, note: { fa: "برای کد و پروژه‌ها: ایشو و پول‌ریکوئست", en: "For code and projects: issues and pull requests" } });
  contact.push({ kind: "contact-page", label: "Contact page", url: "/contact", note: { fa: "همهٔ راه‌های تماس", en: "Every contact channel" } });
  return {
    name: SITE.name,
    text,
    langs: LANGS,
    defaultLang: DEFAULT_LANG,
    off: offParts(),
    agent: {
      about: { fa: tr(SEO.about, "fa"), en: tr(SEO.about, "en") },
      role: { fa: tr(SEO.jobTitle, "fa"), en: tr(SEO.jobTitle, "en") },
      knows: SEO_KNOWS,
      names: SEO_NAMES,
      links: agentLinks,
      contact
    },
    links: ids.map((id) => ({ id, handle: handleOf(id), host: shortUrl(LINKS[id]) })),
    accent: SITE.theme && SITE.theme.accent || null,
    hub: SITE.hubCountry || "DE",
    hubLabel: SITE.hubLabel || "HQ",
    user: SITE.terminalUser || "guest",
    signature: FOOTER_SIG,
    copyright: FOOTER_COPY,
    // Browser-tab titles per language: a client-side switch must not leave the
    // <title> in the other language.
    titles: { fa: seoTitle("fa"), en: seoTitle("en") },
    cardSubtitle: SITE.cardSubtitle || ""
  };
}
// Where to reach this site. Only channels that are actually published are listed,
// so the structured data never claims a phone number or inbox that does not exist.
function orgContactPoints(origin, lang) {
  const points = [];
  if (LINKS.telegram) {
    points.push({
      "@type": "ContactPoint",
      contactType: "personal inquiries",
      url: LINKS.telegram,
      availableLanguage: LANGS.map((l) => l === "fa" ? "Persian" : "English")
    });
  }
  if (SEO_EMAIL) {
    points.push({ "@type": "ContactPoint", contactType: "formal inquiries", email: SEO_EMAIL, availableLanguage: LANGS.map((l) => l === "fa" ? "Persian" : "English") });
  }
  if (LINKS.github) {
    points.push({ "@type": "ContactPoint", contactType: "technical support", url: LINKS.github });
  }
  if (!points.length) {
    points.push({ "@type": "ContactPoint", contactType: "personal inquiries", url: origin + "/contact", availableLanguage: LANGS.map((l) => l === "fa" ? "Persian" : "English") });
  }
  return points;
}
function renderHome(origin, lang, qr) {
  const tiles = ["telegram", "youtube", "instagram", "github"].filter((k) => LINKS[k]);
  // ── structured data: who this page is about, for Google and for AI answers ──
  const personName = tr(SEO.fullName, lang) || SITE.name;
  const names = SEO_NAMES.length ? SEO_NAMES : [SITE.name];
  const sameAs = seoSameAs();
  const pageUrl = origin + (lang === DEFAULT_LANG ? "/" : "/?lang=" + lang);
  const logoId = origin + "/#logo";
  const person = {
    "@type": "Person",
    "@id": origin + "/#person",
    name: personName,
    alternateName: names,
    url: origin + "/",
    mainEntityOfPage: { "@id": origin + "/#page" },
    image: { "@id": logoId },
    description: seoDesc(lang)
  };
  if (tr(SEO.jobTitle, lang)) person.jobTitle = tr(SEO.jobTitle, lang);
  if (sameAs.length) person.sameAs = sameAs;
  if (SEO_KNOWS.length) person.knowsAbout = SEO_KNOWS;
  if (SEO_KEYWORDS.length) person.keywords = SEO_KEYWORDS.join(", ");
  if (SEO_EMAIL) person.email = "mailto:" + SEO_EMAIL;
  if (SEO_CITY || SEO_COUNTRY) {
    person.address = { "@type": "PostalAddress" };
    if (SEO_CITY) person.address.addressLocality = tr(SEO_CITY, lang) || tr(SEO_CITY, "en");
    if (SEO_COUNTRY) person.address.addressCountry = SEO_COUNTRY;
  }
  // Who he works with: an entity an answer engine can link the person to.
  person.worksFor = { "@type": "Organization", name: "Argneshin", url: SEO_ORG_URL };
  if (SEO_SINCE) person.hasOccupation = { "@type": "Occupation", name: tr(SEO.jobTitle, lang) || "Developer", description: tr(SEO.about, lang) };
  const jsonLd = { "@context": "https://schema.org", "@graph": [
    {
      "@type": "WebSite",
      "@id": origin + "/#site",
      url: origin + "/",
      name: SITE.name,
      alternateName: names,
      description: seoDesc(lang),
      inLanguage: LANGS.map(seoLangTag),
      publisher: { "@id": origin + "/#person" }
    },
    {
      "@type": "ProfilePage",
      "@id": origin + "/#page",
      url: pageUrl,
      name: seoTitle(lang),
      description: seoDesc(lang),
      inLanguage: seoLangTag(lang),
      isPartOf: { "@id": origin + "/#site" },
      about: { "@id": origin + "/#person" },
      mainEntity: { "@id": origin + "/#person" },
      primaryImageOfPage: { "@type": "ImageObject", "@id": logoId, url: origin + "/logo.png", width: 512, height: 512, caption: personName }
    },
    person,
    {
      "@type": "Organization",
      "@id": origin + "/#brand",
      name: SITE.name,
      alternateName: names,
      url: origin + "/",
      description: seoDesc(lang),
      logo: { "@type": "ImageObject", "@id": logoId, url: origin + "/logo.png", width: 512, height: 512, caption: SITE.name },
      image: origin + "/og.png",
      founder: { "@id": origin + "/#person" },
      // contact + address: the two signals an AI checks to see a real business
      contactPoint: orgContactPoints(origin, lang),
      address: { "@type": "PostalAddress", addressCountry: "IR" },
      sameAs
    }
  ] };
  const aboutTitle = lang === "fa" ? "دربارهٔ " + personName : "About " + personName;
  const aboutMore = {
    fa: '<p class="about-more">کارهای منتشرشده‌ام در <a href="/projects">پروژه‌ها</a> است و نوشته‌های فنی‌ام در <a href="/blog">نوشته‌ها</a>. برای تماس از همان راه‌های بالای صفحه استفاده کنید؛ صفحهٔ <a href="/contact">تماس</a> همه را یک‌جا دارد و <a href="/privacy">حریم خصوصی</a> می‌گوید این سایت چه چیزی نگه می‌دارد.</p>',
    en: '<p class="about-more">What I have published lives under <a href="/projects">projects</a>, and my technical notes under <a href="/blog">writing</a>. To get in touch, use the channels above; the <a href="/contact">contact page</a> has them all, and the <a href="/privacy">privacy page</a> says what this site stores.</p>'
  };
  const aboutHtml = ["fa", "en"].filter((l) => LANGS.indexOf(l) !== -1).map((l) => '<div class="about-' + l + '" lang="' + seoLangTag(l) + '" dir="' + (l === "fa" ? "rtl" : "ltr") + '"><h2>' + escHtml(l === "fa" ? "دربارهٔ " + (tr(SEO.fullName, "fa") || SITE.name) : "About " + (tr(SEO.fullName, "en") || SITE.name)) + "</h2><p>" + escHtml(tr(SEO.about, l)) + "</p>" + aboutMore[l] + "</div>").join("");
  return fill(HTML, {
    origin,
    title: escHtml(seoTitle(lang)),
    author: escHtml(personName),
    seoDesc: escHtml(seoDesc(lang)),
    keywords: escHtml(SEO_KEYWORDS.join(", ")),
    bclang: seoLangTag(lang),
    fontPreload: fontPreload(lang),
    ogLocale: lang === "fa" ? "fa_IR" : "en_US",
    ogLocaleAlt: lang === "fa" ? "en_US" : "fa_IR",
    pageUrl: escHtml(pageUrl),
    aboutHtml,
    lang,
    dir: lang === "fa" ? "rtl" : "ltr",
    langs: scriptJson(LANGS),
    defaultLang: DEFAULT_LANG,
    off: offParts().map((k) => "off-" + k).concat(tiles.length ? ["tiles-" + tiles.length, "last-" + tiles[tiles.length - 1]] : []).join(" "),
    name: escHtml(SITE.name),
    skip: escHtml(skipLabel(lang)),
    desc: escHtml(tr(SITE.description, lang)),
    tagline: escHtml(tr(SITE.tagline, lang)),
    signature: escHtml(FOOTER_SIG),
    copyright: escHtml(FOOTER_COPY),
    terminalUser: escHtml(SITE.terminalUser || "guest"),
    telegram: escHtml(TELEGRAM_CHANNEL),
    youtube: escHtml(YOUTUBE_HANDLE),
    github: escHtml(GITHUB_USER),
    instagramChip: copyChip("@" + (SOCIAL.instagram || "")),
    donateTitle: escHtml(tr(DONATE.title, lang)),
    darametLink: escHtml(DM_LINK),
    darametName: escHtml(DM_USER || "Daramet"),
    darametHidden: DM_ON ? "" : " hidden",
    darametShopUrl: escHtml(DM_LINK ? DM_LINK + "/products" : ("https://daramet.com/" + encodeURIComponent(DM_USER || "") + "/products")),
    goalName: escHtml(tr(DONATE.goalName, lang) || tr(DONATE.title, lang)),
    currency: escHtml(tr(DONATE.currency, lang)),
    donateButton: escHtml(DONATE.button ? tr(DONATE.button.label, lang) : ""),
    cryptoButton: escHtml(DONATE.crypto ? tr(DONATE.crypto.label, lang) : ""),
    extraLinks: extraLinksHtml(lang),
    extraLinksCss: extraLinksCss(),
    jsonLd: scriptJson(jsonLd),
    site: scriptJson(clientSite()),
    qr
  });
}
// ── security headers, 404 ──
function notFoundResponse(path, req) {
  if (path.indexOf("/api/") === 0) {
    return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  const base = SEO_SITE || "";
  // A markdown 404 tells an agent what happened and where to go next.
  if (wantsMarkdown(req)) {
    const body = "# Not found\n\nThere is no page at `" + path + "` on this site (HTTP 404). Nothing was removed that you can recover here; the address is simply not one this site serves.\n\n## Where to go instead\n\n" +
      "- [Home](" + base + "/) — links, projects and contact\n" +
      "- [About](" + base + "/about)\n" +
      "- [Contact](" + base + "/contact)\n" +
      "- [llms.txt](" + base + "/llms.txt) — facts and a map of the site\n" +
      "- [sitemap.xml](" + base + "/sitemap.xml) — every indexable URL\n";
    return new Response(body, { status: 404, headers: { "content-type": "text/markdown; charset=UTF-8", "cache-control": "public, max-age=300", "x-robots-tag": "noindex", vary: "Accept" } });
  }
  let lang = DEFAULT_LANG;
  try {
    if (req && req.url) lang = pageLang(new URL(req.url));
  } catch (e) {
  }
  return new Response(renderNotFound(path, lang), { status: 404, headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "public, max-age=300", "x-robots-tag": "noindex", "content-language": lang, vary: "Accept" } });
}
// The 404 is a real page in the visitor's language: same shell as the prose
// pages, a switch to the other language for this exact address, and the main
// pages one tap away. It stays out of the index in every language.
var NF_CSS = ".code{margin:0 0 .15rem;font:800 2.6rem/1 'Inter',sans-serif;color:var(--accent);letter-spacing:.08em}.asked{color:var(--muted);font-size:.9rem;margin:0 0 1.3rem}.asked code{unicode-bidi:plaintext;overflow-wrap:anywhere;direction:ltr;display:inline-block}";
function renderNotFound(path, lang) {
  const base = SEO_SITE || "";
  const dir = lang === "fa" ? "rtl" : "ltr";
  const safePath = String(path || "/").slice(0, 180);
  const home = base + (lang === DEFAULT_LANG ? "/" : "/?lang=" + lang);
  const switchHtml = LANGS.map((l) =>
    '<a href="' + escHtml(safePath + (l === DEFAULT_LANG ? "" : "?lang=" + l)) + '" hreflang="' + escHtml(seoLangTag(l)) + '" lang="' + escHtml(l) + '"' + (l === lang ? ' aria-current="true"' : "") + ">" + (l === "fa" ? "فارسی" : "English") + "</a>"
  ).join("");
  const mainLinks = [["", lang === "fa" ? "صفحهٔ اصلی" : "Home"]].concat(["projects", "blog", "about", "contact"].map((k) => [k, tr(NAV_LABELS[k], lang)]));
  const links = mainLinks.map(([slug, label]) =>
    '<a href="' + escHtml(slug ? pageUrlFor(base, slug, lang) : home) + '">' + escHtml(label) + "</a>"
  ).join("");
  return fill(NOT_FOUND_HTML, {
    lang,
    dir,
    title: escHtml((lang === "fa" ? "صفحه پیدا نشد" : "Page not found") + " | " + SITE.name),
    name: escHtml(SITE.name),
    home: escHtml(home),
    skip: escHtml(skipLabel(lang)),
    heading: escHtml(lang === "fa" ? "صفحه پیدا نشد" : "Page not found"),
    msg: escHtml(lang === "fa"
      ? "این آدرس روی سایت وجود ندارد؛ ممکن است نشانی عوض شده باشد یا هرگز چنین صفحه‌ای نبوده باشد."
      : "There is nothing at this address. It may have moved, or it never existed."),
    askedLabel: escHtml(lang === "fa" ? "نشانی درخواستی:" : "Requested address:"),
    path: escHtml(safePath),
    links,
    switch: switchHtml,
    langLabel: escHtml(lang === "fa" ? "زبان" : "Language"),
    navLabel: escHtml(lang === "fa" ? "صفحه‌های اصلی" : "Main pages"),
    signature: escHtml(FOOTER_SIG),
    copyright: escHtml(FOOTER_COPY),
    css: PROSE_CSS + A11Y_CSS + NF_CSS + FOOTER_CSS
  });
}
// Both script-src and style-src now use a per-request nonce (added in
// withSecurityHeaders); neither needs 'unsafe-inline'. All inline style="…"
// attributes have been converted to classes/data attributes, and all <style>
// elements carry the nonce. Cloudflare Web Analytics injects its beacon at the
// edge, so the two insights hosts are allowed: the script itself and the RUM
// endpoint it posts to.
var PAGE_CSP = "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; media-src 'self' data: blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'";
async function withSecurityHeaders(request, res) {
  let h;
  try {
    h = new Headers(res.headers);
  } catch (e) {
    return res;
  }
  const path = new URL(request.url).pathname;
  h.set("x-content-type-options", "nosniff");
  h.set("referrer-policy", "strict-origin-when-cross-origin");
  h.set("permissions-policy", "camera=(), microphone=(), geolocation=(), payment=(), usb=()");
  h.set("strict-transport-security", "max-age=31536000");
  if (path !== "/overlay") h.set("x-frame-options", "SAMEORIGIN");
  const isHtml = (h.get("content-type") || "").indexOf("text/html") === 0;
  let body = res.body;
  if (isHtml && path !== "/overlay") {
    const nonce = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID().replace(/-/g, "") : (Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
    const csp = PAGE_CSP
      .replace("script-src 'self' https://static.cloudflareinsights.com", "script-src 'self' 'nonce-" + nonce + "' https://static.cloudflareinsights.com")
      .replace("style-src 'self'", "style-src 'self' 'nonce-" + nonce + "'");
    h.set("content-security-policy", csp);
    try {
      const text = await res.text();
      body = text.split("{{CSP_NONCE}}").join(nonce);
      h.delete("content-length");
      h.delete("etag");
    } catch (e) {
      body = res.body;
    }
  }
  // RFC 8288 discovery: an agent learns where the sitemap, the markdown twin and
  // the machine-readable catalogs are before it parses a single page.
  // RFC 8288 discovery: an agent learns where the sitemap, the markdown twin and
  // the machine-readable catalogs are before it parses a single page.
  if (!h.has("link") && isHtml) {
    const base = SEO_SITE || new URL(request.url).origin;
    const twin = mdTwin(path);
    const parts = ['<' + base + '/sitemap.xml>; rel="sitemap"; type="application/xml"'];
    if (twin) parts.push('<' + base + twin + '>; rel="alternate"; type="text/markdown"');
    parts.push('<' + base + '/llms.txt>; rel="describedby"; type="text/plain"');
    parts.push('<' + base + '/.well-known/ard.json>; rel="ard"; type="application/json"');
    h.set("link", parts.join(", "));
  }
  return new Response(body, { status: res.status, statusText: res.statusText, headers: h });
}
var baseFetch = worker_default.fetch;
worker_default.fetch = async function(request, env, ctx) {
  return await withSecurityHeaders(request, await baseFetch.call(worker_default, request, env, ctx));
};

async function meInfo(request, env) {
  const cf = request.cf || {};
  let views = 0;
  try {
    const d = await memo("clicks", 2e4, () => tgClickData(env));
    views = d.total && d.total.page || 0;
  } catch (e) {
  }
  const cc = typeof cf.country === "string" && /^[A-Z][A-Z0-9]$/.test(cf.country) ? cf.country : null;
  const colo = typeof cf.colo === "string" && /^[A-Z0-9]{2,4}$/.test(cf.colo) ? cf.colo : null;
  const tz = typeof cf.timezone === "string" && /^[A-Za-z_\/+-]{1,40}$/.test(cf.timezone) ? cf.timezone : null;
  return { country: cc, colo, tz, views };
}
async function handleMe(request, env) {
  return new Response(JSON.stringify(await meInfo(request, env)), {
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
async function handleBoot(request, env, ctx) {
  const safe = (p, ms) => {
    const q = p.catch(() => void 0);
    ctx.waitUntil(q); // a slow source still finishes and fills the cache for the next request
    return withTimeout(q, ms);
  };
  const [me, geo, snake, stats, donate] = await Promise.all([
    safe(meInfo(request, env), 2500),
    safe(memo("geo", 3e4, () => geoData(env)), 2500),
    safe(memo("snake", 2e4, async () => ({ board: snakePublic(await loadSnake(env)) })), 2500),
    safe(memo("stats", 3e4, () => statsData(env, ctx)), 2500),
    safe(memo("donate", 3e4, async () => (await getDonate(env, ctx, false, 3e4)).data), 1800)
  ]);
  return new Response(JSON.stringify({ me, geo, snake, stats, donate }), {
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
async function handleIpInfo(request, url) {
  let targetIp = url.searchParams.get("ip") || "";
  targetIp = targetIp.trim();
  if (targetIp && !/^[0-9a-fA-F:.]{2,45}$/.test(targetIp)) return new Response(JSON.stringify({ error: "Invalid IP" }), { status: 400 });
  if (targetIp && hitLimit(request, "net", 10, 6e4)) return tooMany();
  if (!targetIp) {
    const cf = request.cf || {};
    return new Response(JSON.stringify({
      ip: request.headers.get("cf-connecting-ip") || "Unknown",
      country: cf.country || "Unknown",
      city: cf.city || "Unknown",
      asn: cf.asn || "Unknown",
      asOrganization: cf.asOrganization || "Unknown"
    }), { headers: { "content-type": "application/json" } });
  }
  try {
    const UA2 = request.headers.get("User-Agent") || "Mozilla/5.0";
    const res = await fetch("http://ip-api.com/json/" + targetIp, { headers: { "User-Agent": UA2 } });
    const data = await res.json();
    if (data.status === "success") {
      return new Response(JSON.stringify({
        ip: data.query,
        country: data.country || "Unknown",
        city: data.city || "Unknown",
        asn: data.as ? data.as.split(" ")[0].replace("AS", "") : "Unknown",
        asOrganization: data.isp || "Unknown"
      }), { headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ error: "Invalid IP or lookup failed" }), { status: 400 });
  } catch (e) {
    return new Response(JSON.stringify({ error: e.message }), { status: 500 });
  }
}
function checkHostError(reason, code) {
  return new Response(JSON.stringify({ error: reason }), {
    status: code || 400,
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
// The name is resolved first and every answer must be public: that stops a DNS
// name (or a rebinding one) from pointing the checker at an internal service.
async function resolveCheckHost(hostname) {
  const h = String(hostname || "").replace(/^\[|\]$/g, "");
  if (h.indexOf(":") !== -1 || /^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const r = ipAllowed(h);
    return r.ok ? { ok: true, ips: [h] } : { ok: false, reason: r.reason };
  }
  const answers = [];
  for (const type of ["A", "AAAA"]) {
    try {
      const res = await fetch("https://cloudflare-dns.com/dns-query?name=" + encodeURIComponent(h) + "&type=" + type, {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(4e3),
        cf: { cacheTtl: 120 }
      });
      if (!res.ok) continue;
      const d = await res.json().catch(() => null);
      for (const a of (d && Array.isArray(d.Answer) ? d.Answer : [])) {
        if (a && (a.type === 1 || a.type === 28) && a.data) answers.push(String(a.data));
      }
    } catch (e) {
    }
  }
  const check = answersAllowed(answers);
  return check.ok ? { ok: true, ips: answers } : { ok: false, reason: check.reason };
}
async function handleCheckHost(request, url) {
  if (hitLimit(request, "net", 10, 6e4)) return tooMany();
  const target = parseCheckTarget(url.searchParams.get("host") || "");
  if (!target.ok) return checkHostError(target.reason, 400);
  const dns = await resolveCheckHost(target.url.hostname);
  if (!dns.ok) return checkHostError("Host not allowed: " + dns.reason, 400);
  const start = Date.now();
  const UA2 = request.headers.get("User-Agent") || UA;
  let current = target.url;
  let hops = 0;
  try {
    // Redirects are followed by hand, at most three, and every hop is validated
    // again: an open redirect cannot point the check at a private address.
    for (;;) {
      const res = await fetch(current.toString(), {
        method: "HEAD",
        redirect: "manual",
        headers: { "User-Agent": UA2 },
        signal: AbortSignal.timeout(8e3),
        cf: { cacheTtl: 0 }
      });
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : "";
      if (loc) {
        if (hops >= 3) return checkHostError("Too many redirects", 400);
        let next;
        try {
          next = new URL(loc, current);
        } catch (e) {
          return checkHostError("Invalid redirect", 400);
        }
        const hop = parseCheckTarget(next.toString());
        if (!hop.ok) return checkHostError("Redirect not allowed: " + hop.reason, 400);
        const hopDns = await resolveCheckHost(hop.url.hostname);
        if (!hopDns.ok) return checkHostError("Redirect not allowed: " + hopDns.reason, 400);
        current = hop.url;
        hops++;
        continue;
      }
      const ms = Date.now() - start;
      return new Response(JSON.stringify({
        status: res.status,
        statusText: res.statusText || "OK",
        timeMs: ms,
        server: res.headers.get("server") || "Unknown",
        finalUrl: current.toString(),
        redirects: hops
      }), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
    }
  } catch (e) {
    const ms = Date.now() - start;
    return checkHostError("Host unreachable after " + ms + " ms", 400);
  }
}
var QR_EC = [
  null,
  [10, 1, 16, 0, 0],
  [16, 1, 28, 0, 0],
  [26, 1, 44, 0, 0],
  [18, 2, 32, 0, 0],
  [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0],
  [18, 4, 31, 0, 0],
  [22, 2, 38, 2, 39],
  [22, 3, 36, 2, 37],
  [26, 4, 43, 1, 44]
];
var QR_ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
var GF_EXP = new Uint8Array(512);
var GF_LOG = new Uint8Array(256);
(function() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 256) x ^= 285;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();
function gfMul(a, b) {
  return a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;
}
function rsGenerator(deg) {
  let g = [1];
  for (let i = 0; i < deg; i++) {
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) {
      next[j] ^= g[j];
      next[j + 1] ^= gfMul(g[j], GF_EXP[i]);
    }
    g = next;
  }
  return g;
}
function rsRemainder(data, deg) {
  const gen = rsGenerator(deg);
  const rem = new Array(deg).fill(0);
  for (const b of data) {
    const factor = b ^ rem.shift();
    rem.push(0);
    for (let i = 0; i < deg; i++) rem[i] ^= gfMul(gen[i + 1], factor);
  }
  return rem;
}
function qrMatrix(text) {
  const bytes = new TextEncoder().encode(text);
  let ver = 0;
  for (let v = 1; v <= 10; v++) {
    const e = QR_EC[v];
    if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= (e[1] * e[2] + e[3] * e[4]) * 8) {
      ver = v;
      break;
    }
  }
  if (!ver) throw new Error("QR: text too long");
  const [ecb, b1, d1, b2, d2] = QR_EC[ver];
  const dataCw = b1 * d1 + b2 * d2;
  const bits = [];
  const push = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push(val >>> i & 1);
  };
  push(4, 4);
  push(bytes.length, ver < 10 ? 8 : 16);
  for (const b of bytes) push(b, 8);
  push(0, Math.min(4, dataCw * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 236; bits.length < dataCw * 8; pad ^= 236 ^ 17) push(pad, 8);
  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = b << 1 | bits[i + j];
    codewords.push(b);
  }
  const blocks = [];
  let off = 0;
  for (let i = 0; i < b1 + b2; i++) {
    const len = i < b1 ? d1 : d2;
    const d = codewords.slice(off, off + len);
    off += len;
    blocks.push({ d, e: rsRemainder(d, ecb) });
  }
  const finalCw = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const bl of blocks) if (i < bl.d.length) finalCw.push(bl.d[i]);
  for (let i = 0; i < ecb; i++) for (const bl of blocks) finalCw.push(bl.e[i]);
  const size = ver * 4 + 17;
  const mod = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const setF = (x, y, dark) => {
    mod[y][x] = dark;
    fn[y][x] = true;
  };
  for (let i = 0; i < size; i++) {
    setF(6, i, i % 2 === 0);
    setF(i, 6, i % 2 === 0);
  }
  const finder = (cx, cy) => {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        setF(x, y, d !== 2 && d !== 4);
      }
    }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  const ap = QR_ALIGN[ver];
  for (let i = 0; i < ap.length; i++) {
    for (let j = 0; j < ap.length; j++) {
      if (i === 0 && j === 0 || i === 0 && j === ap.length - 1 || i === ap.length - 1 && j === 0) continue;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) setF(ap[i] + dx, ap[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  const drawFormat = (mask) => {
    const data = mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = rem << 1 ^ (rem >>> 9) * 1335;
    const fb = (data << 10 | rem) ^ 21522;
    const bit = (i) => (fb >>> i & 1) !== 0;
    for (let i = 0; i <= 5; i++) setF(8, i, bit(i));
    setF(8, 7, bit(6));
    setF(8, 8, bit(7));
    setF(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setF(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setF(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setF(8, size - 15 + i, bit(i));
    setF(8, size - 8, true);
  };
  drawFormat(0);
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = rem << 1 ^ (rem >>> 11) * 7973;
    const vb = ver << 12 | rem;
    for (let i = 0; i < 18; i++) {
      const b = (vb >>> i & 1) !== 0;
      const a = size - 11 + i % 3, c = Math.floor(i / 3);
      setF(a, c, b);
      setF(c, a, b);
    }
  }
  let bi = 0;
  const totalBits = finalCw.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = (right + 1 & 2) === 0 ? size - 1 - vert : vert;
        if (!fn[y][x] && bi < totalBits) {
          mod[y][x] = (finalCw[bi >>> 3] >>> 7 - (bi & 7) & 1) !== 0;
          bi++;
        }
      }
    }
  }
  const applyMask = (m) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (fn[y][x]) continue;
        let inv;
        switch (m) {
          case 0:
            inv = (x + y) % 2 === 0;
            break;
          case 1:
            inv = y % 2 === 0;
            break;
          case 2:
            inv = x % 3 === 0;
            break;
          case 3:
            inv = (x + y) % 3 === 0;
            break;
          case 4:
            inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
            break;
          case 5:
            inv = x * y % 2 + x * y % 3 === 0;
            break;
          case 6:
            inv = (x * y % 2 + x * y % 3) % 2 === 0;
            break;
          default:
            inv = ((x + y) % 2 + x * y % 3) % 2 === 0;
        }
        if (inv) mod[y][x] = !mod[y][x];
      }
    }
  };
  const penalty = () => {
    let score = 0;
    const line = (get) => {
      let run = 1;
      for (let i = 1; i < size; i++) {
        if (get(i) === get(i - 1)) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
      if (run >= 5) score += 3 + (run - 5);
      for (let i = 0; i + 7 <= size; i++) {
        if (get(i) && !get(i + 1) && get(i + 2) && get(i + 3) && get(i + 4) && !get(i + 5) && get(i + 6)) {
          const before = i >= 4 && !get(i - 1) && !get(i - 2) && !get(i - 3) && !get(i - 4);
          const after = i + 10 < size + 0 && !get(i + 7) && !get(i + 8) && !get(i + 9) && !get(i + 10);
          if (before || after) score += 40;
        }
      }
    };
    for (let y = 0; y < size; y++) line((i) => mod[y][i]);
    for (let x = 0; x < size; x++) line((i) => mod[i][x]);
    let dark = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (mod[y][x]) dark++;
        if (x < size - 1 && y < size - 1 && mod[y][x] === mod[y][x + 1] && mod[y][x] === mod[y + 1][x] && mod[y][x] === mod[y + 1][x + 1]) score += 3;
      }
    }
    score += 10 * Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size));
    return score;
  };
  let best = 0, bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    applyMask(m);
    drawFormat(m);
    const s = penalty();
    if (s < bestScore) {
      bestScore = s;
      best = m;
    }
    applyMask(m);
  }
  applyMask(best);
  drawFormat(best);
  return mod;
}
var qrCache = new Map();
function qrSvg(text) {
  if (qrCache.has(text)) return qrCache.get(text);
  const m = qrMatrix(text);
  const n = m.length, q = 4;
  let d = "";
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!m[y][x]) continue;
      let len = 1;
      while (x + len < n && m[y][x + len]) len++;
      d += "M" + (x + q) + " " + (y + q) + "h" + len + "v1h-" + len + "z";
      x += len - 1;
    }
  }
  const total = n + q * 2;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + " " + total + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="' + total + '" height="' + total + '" fill="#fff"/><path d="' + d + '" fill="#123b2c"/></svg>';
  qrCache.set(text, svg);
  return svg;
}
function getEnv(env, name) {
  let v = env[name];
  if (v === void 0) {
    const k = Object.keys(env).find((x) => x.trim().toUpperCase() === name);
    if (k) v = env[k];
  }
  if (typeof v !== "string") return "";
  v = v.trim().replace(/^[\s("'`]+|[\s)"'`]+$/g, "");
  // A sample or very short password counts as not set: the private pages stay closed
  if (name === "STATS_PASSWORD" && (v.length < 10 || /^change-?me/i.test(v))) return "";
  return v;
}
var memoStore = new Map();
// Caches finished values only: in Workers a promise must not be shared between requests.
async function memo(key, ttlMs, fn) {
  const hit = memoStore.get(key);
  if (hit && Date.now() - hit.t < ttlMs) return hit.v;
  const v = await fn();
  memoStore.set(key, { t: Date.now(), v });
  return v;
}
function withTimeout(p, ms) {
  return Promise.race([p, new Promise((resolve) => setTimeout(() => resolve(void 0), ms))]);
}
// Cross-isolate lock for the read-modify-write lists (guestbook, snake, orders,
// crypto accounting). The lock record, its lease and its fencing counter live in
// the LOCK_DO Durable Object's persistent storage: an evicted isolate or a
// crashed request cannot leave a resource locked forever, the lease expires, and
// a holder that lost its lease cannot write because `lock.assert()` re-checks
// owner, fence and lease immediately before the write.
//
// The in-isolate queue below is used only when the binding is absent (unit tests
// and local runs without Durable Objects). It serialises one isolate and cannot
// fence a stale writer; that limitation is documented in
// docs/concurrency-and-locking.md.
var kvLocks = new Map();
var LOCK_DO_NAME = "global";
function lockStub(env) {
  const ns = env && env.LOCK_DO;
  if (!ns || typeof ns.idFromName !== "function" || typeof ns.get !== "function") return null;
  return ns.get(ns.idFromName(LOCK_DO_NAME));
}
async function lockCall(stub, path, payload) {
  const res = await stub.fetch("https://lock" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload || {})
  });
  if (!res.ok && res.status !== 409) throw new Error("lock service status " + res.status);
  return await res.json();
}
async function lockVerify(stub, key, token, fence) {
  try {
    return await lockCall(stub, "/verify", { key, token, fence });
  } catch (e) {
    return { ok: false, reason: "lock service unreachable" };
  }
}
async function withKvLock(env, key, fn) {
  const name = lockKey(key);
  const stub = lockStub(env);
  if (stub) {
    const started = Date.now();
    for (;;) {
      let got = null;
      try {
        got = await lockCall(stub, "/acquire", { key: name, ttlMs: DEFAULT_LOCK_TTL_MS });
      } catch (e) {
        got = null;
      }
      if (got && got.ok && got.token) {
        const token = got.token, fence = got.fence;
        const handle = {
          key: name,
          token,
          fence,
          assert: async () => {
            const r = await lockVerify(stub, name, token, fence);
            if (!r.ok) throw new LockLostError(name, r.reason);
            return true;
          }
        };
        try {
          return await fn(handle);
        } finally {
          try {
            await lockCall(stub, "/release", { key: name, token });
          } catch (e) {
            // The lease expires on its own; a failed release cannot block the
            // resource forever, so the primary result must not be replaced by
            // a release error. The next holder waits at most one TTL.
          }
        }
      }
      const wait = Math.max(25, Math.min(250, Number(got && got.retryAfterMs) || 50));
      if (Date.now() - started + wait >= DEFAULT_LOCK_WAIT_MS) {
        throw new LockTimeoutError(name, Date.now() - started);
      }
      await new Promise((r) => setTimeout(r, wait));
    }
  }
  // Fallback: one isolate only, no fencing.
  const tail = kvLocks.get(name) || Promise.resolve();
  let release;
  const mine = new Promise((r) => { release = r; });
  const chained = tail.then(() => mine).catch(() => mine);
  kvLocks.set(name, chained);
  let timer = null;
  const timeout = new Promise((r) => { timer = setTimeout(() => r("timeout"), DEFAULT_LOCK_WAIT_MS); });
  const waited = await Promise.race([tail.catch(() => null).then(() => "ok"), timeout]);
  if (timer) clearTimeout(timer);
  if (waited === "timeout") {
    release();
    if (kvLocks.get(name) === chained) kvLocks.delete(name);
    throw new LockTimeoutError(name, DEFAULT_LOCK_WAIT_MS);
  }
  try {
    return await fn({ key: name, token: "", fence: 0, assert: async () => true });
  } finally {
    release();
    if (kvLocks.get(name) === chained) kvLocks.delete(name);
  }
}
var limitStore = new Map();
// Cloudflare sets `cf-connecting-ip` itself, so it cannot be spoofed by the
// client. `x-forwarded-for` is deliberately not read: it is caller-controlled.
function clientIp(request) {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf && cf.trim()) return cf.trim().slice(0, 64);
  const real = request.headers.get("x-real-ip");
  if (real && real.trim()) return real.trim().slice(0, 64);
  return "unknown";
}
function hitLimit(request, bucket, max, windowMs) {
  const now = Date.now(), key = bucket + "|" + clientIp(request);
  let e = limitStore.get(key);
  if (!e || now - e.t > windowMs) {
    e = { t: now, n: 0 };
    limitStore.set(key, e);
  }
  e.n++;
  if (limitStore.size > 6e3) {
    for (const [k, v] of limitStore) if (now - v.t > 6e5) limitStore.delete(k);
    if (limitStore.size > 9e3) limitStore.clear();
  }
  return e.n > max;
}
// Standard RateLimit headers (draft-ietf-httpapi-ratelimit-headers) plus the API
// version, so an agent can throttle itself instead of collecting 429s.
function rateSnapshot(request, max, windowMs) {
  const e = limitStore.get("api|" + clientIp(request));
  const now = Date.now();
  if (!e || now - e.t > windowMs) return { remaining: max, reset: Math.ceil(windowMs / 1e3) };
  return { remaining: Math.max(0, max - e.n), reset: Math.max(1, Math.ceil((windowMs - (now - e.t)) / 1e3)) };
}
function withRate(res, request, limit, windowMs) {
  if (!res || !res.headers) return res;
  const snap = rateSnapshot(request, limit, windowMs);
  const copy = new Response(res.body, res);
  copy.headers.set("ratelimit-policy", limit + ";w=" + Math.round(windowMs / 1e3));
  copy.headers.set("ratelimit-limit", String(limit));
  copy.headers.set("ratelimit-remaining", String(snap.remaining));
  copy.headers.set("ratelimit-reset", String(snap.reset));
  copy.headers.set("x-api-version", "1");
  return copy;
}
// Buckets that guard money, credentials or expensive work also count in the
// Durable Object, so the limit holds across every isolate instead of resetting
// with each cold start. High-volume analytics buckets stay local on purpose: a
// DO round trip per page view would cost more than it protects.
var DO_RATE_BUCKETS = ["admin", "hook", "ipn", "mcp", "gb", "snstart", "snpost", "net"];
async function edgeLimit(env, request, bucket, max, windowMs) {
  const stub = lockStub(env);
  if (!stub) return false;
  // Without a real client address every caller would share one counter (local
  // dev, tests). Production is behind Cloudflare, which always sets
  // `cf-connecting-ip`, so the shared bucket only exists off the edge.
  if (clientIp(request) === "unknown") return false;
  try {
    const r = await lockCall(stub, "/rate/hit", { bucket, id: clientIp(request), max, windowMs });
    return !!(r && r.over);
  } catch (e) {
    // Availability first: the local counter above still applies, and a failing
    // limiter must not take /admin down for its owner.
    console.error(JSON.stringify({ event: "rate.backend_error", bucket, message: String(e && e.message || e).slice(0, 200) }));
    return false;
  }
}
async function overLimit(request, env, bucket, max, windowMs) {
  if (hitLimit(request, bucket, max, windowMs)) return true;
  if (DO_RATE_BUCKETS.indexOf(bucket) !== -1 && await edgeLimit(env, request, bucket, max, windowMs)) return true;
  if (env.RATE_LIMITER && typeof env.RATE_LIMITER.limit === "function") {
    try {
      const r = await env.RATE_LIMITER.limit({ key: clientIp(request) });
      if (!r.success) return true;
    } catch (e) {
      console.error(JSON.stringify({ event: "rate.edge_error", bucket, message: String(e && e.message || e).slice(0, 200) }));
    }
  }
  return false;
}
function tooMany() {
  return new Response(JSON.stringify({ error: "too many requests" }), {
    status: 429,
    headers: { "content-type": "application/json", "retry-after": "30", "cache-control": "no-store" }
  });
}
var pageCache = new Map();
function decodeEntities(s) {
  const cp = (n) => {
    try {
      return n > 0 && n <= 1114111 ? String.fromCodePoint(n) : "";
    } catch (e) {
      return "";
    }
  };
  return String(s).replace(/&#x([0-9a-f]+);/gi, (_, h) => cp(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => cp(parseInt(n, 10))).replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
}
var FONTS_URL = "https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Rajdhani:wght@700&display=optional";
async function handleFontsCss() {
  const res = await fetch(FONTS_URL, {
    headers: { "User-Agent": UA },
    cf: { cacheTtl: 86400, cacheEverything: true }
  });
  if (!res.ok) {
    return new Response("/* fonts unavailable */", { status: 502, headers: { "content-type": "text/css" } });
  }
  const css = (await res.text()).split("https://fonts.gstatic.com/").join("/f/");
  return new Response(css, {
    headers: { "content-type": "text/css; charset=utf-8", "cache-control": "public, max-age=86400" }
  });
}
async function handleFontFile(path) {
  if (!/^[\w\-./]+\.woff2$/.test(path) || path.indexOf("..") !== -1) {
    return new Response("bad path", { status: 400 });
  }
  const res = await fetch("https://fonts.gstatic.com/" + path, {
    cf: { cacheTtl: 31536e3, cacheEverything: true }
  });
  if (!res.ok) return new Response("not found", { status: 404 });
  return new Response(res.body, {
    headers: {
      "content-type": "font/woff2",
      "cache-control": "public, max-age=31536000, immutable",
      "access-control-allow-origin": "*"
    }
  });
}
async function handleThumb(id) {
  if (!/^[\w-]{11}$/.test(id)) return new Response("bad id", { status: 400 });
  for (const name of ["maxresdefault", "hqdefault"]) {
    const res = await fetch("https://i.ytimg.com/vi/" + id + "/" + name + ".jpg", {
      cf: { cacheTtl: 86400, cacheEverything: true }
    });
    if (res.ok) {
      return new Response(res.body, {
        headers: {
          "content-type": res.headers.get("content-type") || "image/jpeg",
          "cache-control": "public, max-age=86400"
        }
      });
    }
  }
  return new Response("not found", { status: 404 });
}
var BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|discord|curl|wget|headless|monitor/i;
var SOURCE_MAP = [
  [/(^|\.)instagram\.com$|^(ig|insta|instagram)$/, "Instagram"],
  [/(^|\.)(t\.me|telegram\.org|telegram\.me)$|^(tg|telegram)$/, "Telegram"],
  [/(^|\.)(youtube\.com|youtu\.be)$|^(yt|youtube)$/, "YouTube"],
  [/(^|\.)github\.com$|^(gh|github)$/, "GitHub"],
  [/(^|\.)(x\.com|twitter\.com|t\.co)$|^(x|twitter)$/, "X"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$|^(fb|facebook)$/, "Facebook"],
  [/(^|\.)linkedin\.com$|^linkedin$/, "LinkedIn"],
  [/(^|\.)google\.[a-z.]+$|^google$/, "Google"],
  [/(^|\.)bing\.com$|^bing$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)(whatsapp\.com|wa\.me)$|^whatsapp$/, "WhatsApp"],
  [/(^|\.)reddit\.com$|^reddit$/, "Reddit"]
];
function classifySource(request, url) {
  const tag = (url.searchParams.get("ref") || url.searchParams.get("utm_source") || "").toLowerCase();
  let raw = /^[\w.-]{1,30}$/.test(tag) ? tag : "";
  if (!raw) {
    try {
      const host = new URL(request.headers.get("referer") || "").hostname.toLowerCase().replace(/^www\./, "");
      if (host && host !== url.hostname.toLowerCase().replace(/^www\./, "")) raw = host;
    } catch (e) {
    }
  }
  if (!raw) return "Direct";
  for (const item of SOURCE_MAP) {
    const re = item[0];
    const label = item[1];
    if (re instanceof RegExp && re.test(raw)) return String(label);
  }
  return /^[a-z0-9.-]{1,40}$/.test(raw) ? raw : "Other";
}
function pageKey(path) {
  const p = String(path || "/");
  if (p === "/") return "/";
  return p.replace(/\/+$/, "").slice(0, 120) || "/";
}
// Only pages this site renders are counted: assets, the admin panel, the stats
// page itself, redirects and the markdown twins stay out of the numbers.
function isCountedPath(path) {
  if (path === "/" || path === "/about" || path === "/contact" || path === "/privacy" || path === "/projects" || path === "/blog") return true;
  return /^\/blog\/[a-z0-9\u0600-\u06FF-]{1,60}\/?$/i.test(String(path || ""));
}
function visitKeys(request, url, path) {
  const keys = ["page", "u:" + pageKey(path || url.pathname), "s:" + classifySource(request, url)];
  const cc = request.cf && request.cf.country;
  if (typeof cc === "string" && /^[A-Z][A-Z0-9]$/.test(cc)) keys.push("c:" + cc);
  return keys;
}
function isBot(request) {
  return request.method === "HEAD" || BOT_RE.test(request.headers.get("user-agent") || "");
}
var CLICKS_KEY = "clicks:v1";
var CLICK_FLUSH_MS = 5 * 60 * 1e3;
var CLICK_FLUSH_BUSY_MS = 15 * 60 * 1e3;
var clickPending = {};
var clickFlushTimes = [];
var clickLastFlush = 0;
var clickFlushing = false;
var clickTrailing = false;
function clickWindow(now) {
  while (clickFlushTimes.length && now - clickFlushTimes[0] > 36e5) clickFlushTimes.shift();
  return clickFlushTimes.length >= 30 ? CLICK_FLUSH_BUSY_MS : CLICK_FLUSH_MS;
}
function trackClick(env, ctx, ids) {
  if (!env.STATS_KV) return;
  for (const id of [].concat(ids)) clickPending[id] = (clickPending[id] || 0) + 1;
  const now = Date.now();
  const wait = Math.max(0, clickLastFlush + clickWindow(now) - now);
  if (wait === 0) {
    ctx.waitUntil(flushClicks(env));
  } else if (!clickTrailing && wait <= 25e3) {
    clickTrailing = true;
    ctx.waitUntil(
      new Promise((r) => setTimeout(r, wait)).then(() => {
        clickTrailing = false;
        return flushClicks(env);
      })
    );
  }
}
async function flushClicks(env) {
  if (clickFlushing) return;
  const snap = {};
  let any = false;
  for (const k of Object.keys(clickPending)) {
    if (clickPending[k] > 0) {
      snap[k] = clickPending[k];
      any = true;
    }
  }
  if (!any) return;
  clickFlushing = true;
  clickLastFlush = Date.now();
  clickFlushTimes.push(clickLastFlush);
  for (const k in snap) clickPending[k] -= snap[k];
  try {
    const data = await env.STATS_KV.get(CLICKS_KEY, "json") || { total: {}, days: {}, since: Date.now() };
    const day = new Date().toISOString().slice(0, 10);
    data.days[day] = data.days[day] || {};
    if (!data.sincePages && Object.keys(snap).some((k) => k.startsWith("u:"))) data.sincePages = day;
    const sourceKeys = () => Object.keys(data.total).filter((x) => x.startsWith("s:")).length;
    const pathKeys = () => Object.keys(data.total).filter((x) => x.startsWith("u:")).length;
    for (const key in snap) {
      let k = key;
      if (k.startsWith("s:") && !(k in data.total) && sourceKeys() >= 80) k = "s:Other";
      // A site with hundreds of posts should not grow the KV value without a
      // limit; past 300 paths the rest is summed under one label.
      else if (k.startsWith("u:") && !(k in data.total) && pathKeys() >= 300) k = "u:(other pages)";
      data.total[k] = (data.total[k] || 0) + snap[key];
      data.days[day][k] = (data.days[day][k] || 0) + snap[key];
    }
    const days = {};
    for (const d of Object.keys(data.days).sort().slice(-60)) days[d] = data.days[d];
    data.days = days;
    await env.STATS_KV.put(CLICKS_KEY, JSON.stringify(data));
  } catch (e) {
    for (const k in snap) clickPending[k] += snap[k];
    clickLastFlush = Date.now() + 25 * 60 * 1e3;
  } finally {
    clickFlushing = false;
  }
}
function handleGo(request, url, env, ctx) {
  let name = url.pathname.slice(4).replace(/\/+$/, "").toLowerCase();
  if (Object.prototype.hasOwnProperty.call(ALIASES, name)) name = ALIASES[name];
  let target = null;
  if (name === "video") {
    const id = url.searchParams.get("v") || "";
    if (/^[\w-]{11}$/.test(id)) target = "https://www.youtube.com/watch?v=" + id;
  } else if (name === "post") {
    const n = url.searchParams.get("p") || "";
    if (/^\d{1,10}$/.test(n)) target = "https://t.me/" + TELEGRAM_CHANNEL + "/" + n;
  } else if (name === "project" && GITHUB_FEATURED) {
    target = "https://github.com/" + GITHUB_USER + "/" + GITHUB_FEATURED;
  } else if (Object.prototype.hasOwnProperty.call(LINKS, name)) {
    target = LINKS[name];
  }
  if (!target) return new Response(null, { status: 302, headers: { location: "/" } });
  if (!isBot(request)) trackClick(env, ctx, name);
  return new Response(null, {
    status: 302,
    headers: { location: target, "cache-control": "no-store", "x-robots-tag": "noindex" }
  });
}
function basicAuthOk(request, password) {
  const h = request.headers.get("authorization") || "";
  if (!/^basic /i.test(h)) return false;
  if (hitLimit(request, "auth", 60, 6e5)) return false;
  return safeEqual(basicPassword(h), password);
}
var STAT_LABELS = [["page", "Page views"]].concat(
  [["telegram", "Telegram"], ["youtube", "YouTube"], ["instagram", "Instagram"], ["github", "GitHub"]].filter((x) => LINKS[x[0]]),
  EXTRA_LINKS.map((l) => [l.id, escHtml(tr(l.label, "en") || l.id)]),
  [["project", "Featured project"], ["video", "Videos"], ["post", "Telegram posts"]],
  DONATE_ON ? [["donate", "Support"], ["crypto", "Crypto support"]] : []
);
function escHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
var SKIP_TEXT = { fa: "رفتن به محتوا", en: "Skip to content" };
function skipLabel(lang) {
  return tr(SKIP_TEXT, lang);
}
function countryLabel(code) {
  if (code === "XX") return "Unknown";
  if (code === "T1") return "Tor network";
  let name = code;
  try {
    name = new Intl.DisplayNames(["en"], { type: "region" }).of(code) || code;
  } catch (e) {
  }
  const flag = /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 127462 + c.charCodeAt(0) - 65)) + " " : "";
  return flag + name;
}
function renderStatsHtml(total, days, titles, sincePaths) {
  const _hVals = new Set(), _pVals = new Set(), _wVals = new Set();
  const dayList = (n) => Array.from({ length: n }, (_, i) => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
  const val = (d, k) => days[d] && days[d][k] || 0;
  const sum = (n, k) => dayList(n).reduce((s, d) => s + val(d, k), 0);
  const rows = STAT_LABELS.map(
    ([k, label]) => "<tr><td>" + label + "</td><td>" + (total[k] || 0) + "</td><td>" + sum(7, k) + "</td><td>" + sum(30, k) + "</td></tr>"
  ).join("");
  const last14 = dayList(14).reverse();
  const clicksOf = (d) => STAT_LABELS.filter((x) => x[0] !== "page").reduce((s, x) => s + val(d, x[0]), 0);
  const views = last14.map((d) => val(d, "page"));
  const clicks = last14.map(clicksOf);
  const max = Math.max(1, ...views, ...clicks);
  const bars = last14.map(
    (d, i) => { const hv = Math.round(views[i] / max * 100), hc = Math.round(clicks[i] / max * 100); _hVals.add(hv); _hVals.add(hc); return '<div class="day" title="' + d + ": " + views[i] + " views, " + clicks[i] + ' clicks"><div class="b v" data-h="' + hv + '%"></div><div class="b c" data-h="' + hc + '%"></div><span>' + d.slice(5) + "</span></div>"; }
  ).join("");
  const topRows = (prefix, nameOf) => {
    const keys = new Set(Object.keys(total).filter((k) => k.startsWith(prefix)));
    for (const d in days) for (const k in days[d]) if (k.startsWith(prefix)) keys.add(k);
    const list = [...keys].map((k) => ({ name: nameOf(k.slice(prefix.length)), all: total[k] || 0, d30: sum(30, k) })).sort((a, b) => b.all - a.all).slice(0, 8);
    const grand = list.reduce((s, r) => s + r.all, 0) || 1;
    if (!list.length) return '<tr><td colspan="3" class="empty">No data yet</td></tr>';
    return list.map(
      (r) => { const pv = Math.round(r.all / grand * 100); _pVals.add(pv); return '<tr><td class="bar" data-p="' + pv + '%">' + escHtml(r.name) + "</td><td>" + r.all + "</td><td>" + r.d30 + "</td></tr>"; }
    ).join("");
  };
  // Per page and per post. The key is the path, so both language variants of a
  // page count together; a post's title is shown when the content has it.
  const pathKeys = new Set(Object.keys(total).filter((k) => k.startsWith("u:")));
  for (const d in days) for (const k in days[d]) if (k.startsWith("u:")) pathKeys.add(k);
  const paths = [...pathKeys].map((k) => {
    const path = k.slice(2);
    return { path, name: (titles && titles[path]) || path, all: total[k] || 0, d7: sum(7, k), d30: sum(30, k) };
  }).sort((a, b) => b.d30 - a.d30 || b.all - a.all);
  const pageMax = Math.max(1, ...paths.map((p) => p.all));
  const pageTable = paths.length ? paths.slice(0, 20).map(
    (p) => { const pv = Math.round(p.all / pageMax * 100); _pVals.add(pv); return '<tr><td class="bar" data-p="' + pv + '%"><a href="' + escHtml(p.path) + '" title="' + escHtml(p.path) + '">' + escHtml(p.name) + "</a></td><td>" + p.all + "</td><td>" + p.d7 + "</td><td>" + p.d30 + "</td></tr>"; }
  ).join("") : '<tr><td colspan="4" class="empty">No page views yet</td></tr>';
  const topPages = paths.slice(0, 10).sort((a, b) => b.d30 - a.d30);
  const chartMax = Math.max(1, ...topPages.map((p) => p.d30));
  const pageChart = topPages.length ? topPages.map(
    (p) => { const wv = Math.max(2, Math.round(p.d30 / chartMax * 100)); _wVals.add(wv); return '<div class="hbar" title="' + escHtml(p.path) + ": " + p.d30 + ' views in 30 days"><span class="lbl">' + escHtml(p.name) + '</span><span class="track"><i data-w="' + wv + '%"></i></span><b>' + p.d30 + "</b></div>"; }
  ).join("") : '<p class="empty">No page views yet.</p>';
  // The day per-page counting started, so the numbers are not read as the full history.
  const pages = "<h2>Views by page</h2><div class=\"hbars\">" + pageChart + "</div>" +
    '<table><thead><tr><th>Page or post</th><th>Total</th><th>7 days</th><th>30 days</th></tr></thead><tbody>' + pageTable + "</tbody></table>" +
    (sincePaths ? '<p class="note">Per-page counting starts on ' + escHtml(sincePaths) + "; the page-view total above also holds the views from before that day.</p>" : "");
  const breakdown = "<h2>Traffic sources</h2><table><thead><tr><th scope=\"col\"><span class=\"vh\">Path</span></th><th>Total</th><th>30 days</th></tr></thead><tbody>" + topRows("s:", (n) => n) + "</tbody></table><h2>Countries</h2><table><thead><tr><th scope=\"col\"><span class=\"vh\">Path</span></th><th>Total</th><th>30 days</th></tr></thead><tbody>" + topRows("c:", countryLabel) + "</tbody></table>";
  const dynCss = [..._hVals].map((v) => '.b[data-h="' + v + '"]{height:' + v + '}').join('') + [..._pVals].map((v) => 'td.bar[data-p="' + v + '"]{--p:' + v + '}').join('') + [..._wVals].map((v) => '.track i[data-w="' + v + '"]{width:' + v + '}').join('');
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>' + escHtml(SITE.name) + ' · stats</title><style nonce="{{CSP_NONCE}}">body{margin:0;background:#f4faf6;color:#1f322b;font:15px/1.6 system-ui,sans-serif;padding:24px}main{max-width:640px;margin:0 auto}.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}h1{font-size:1.3rem;margin:0 0 4px}p{color:#4f6a5d;margin:0 0 20px;font-size:.85rem}table{width:100%;border-collapse:collapse;background:#ffffff;border:1px solid rgba(31,94,70,.14);border-radius:14px;overflow:hidden}th,td{padding:10px 14px;text-align:right;border-bottom:1px solid rgba(31,94,70,.1)}th:first-child,td:first-child{text-align:left}th{color:#4f6a5d;font-weight:500;font-size:.8rem}tr:last-child td{border-bottom:0}td:not(:first-child){font-variant-numeric:tabular-nums;font-weight:600}.chart{display:flex;gap:6px;align-items:flex-end;height:140px;margin:22px 0 6px;padding:14px;background:#ffffff;border:1px solid rgba(31,94,70,.14);border-radius:14px}.day{flex:1;height:100%;display:flex;align-items:flex-end;gap:2px;position:relative}.b{flex:1;border-radius:3px 3px 0 0;min-height:2px}.v{background:#4aa87f}.c{background:#3f9e78}.day span{position:absolute;bottom:-20px;left:50%;transform:translateX(-50%);font-size:.6rem;color:#4f6a5d}.legend{font-size:.8rem;color:#4f6a5d;margin-top:26px}.legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 6px 0 12px}h2{font-size:.95rem;margin:30px 0 10px;color:#4f6a5d}.empty{text-align:center!important;color:#4f6a5d;font-weight:400!important}td.bar{background:linear-gradient(90deg,rgba(122,196,160,.28) var(--p),transparent var(--p))}td.bar a{color:#1f322b;text-decoration:none}td.bar a:hover{text-decoration:underline}.hbars{background:#ffffff;border:1px solid rgba(31,94,70,.14);border-radius:14px;padding:14px 16px;display:grid;gap:8px}.hbar{display:flex;align-items:center;gap:10px;font-size:.78rem;min-width:0}.hbar .lbl{flex:0 0 40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.hbar .track{flex:1;height:10px;background:rgba(31,94,70,.1);border-radius:5px;overflow:hidden}.hbar .track i{display:block;height:100%;background:#4aa87f;border-radius:5px}.hbar b{flex:0 0 40px;text-align:right;font-variant-numeric:tabular-nums;color:#4f6a5d}.hbars p.empty{margin:0}.note{font-size:.75rem;margin:8px 2px 0}' + dynCss + '</style></head><body><main><h1>' + escHtml(SITE.name) + ' · stats</h1><p>Private. Counts are batched and approximate; bots are excluded. No IP addresses, cookies or visitor IDs are stored, only aggregate counters: a page view adds one to its path, its source and its country. Both languages of a page count as the same path.</p><table><thead><tr><th scope=\"col\"><span class=\"vh\">Path</span></th><th>Total</th><th>7 days</th><th>30 days</th></tr></thead><tbody>' + rows + '</tbody></table><div class="chart">' + bars + '</div><div class="legend"><i class="v"></i>Page views<i class="c"></i>Link clicks (last 14 days)</div>' + pages + breakdown + "</main></body></html>";
}
async function handleStatsPage(request, env) {
  const headers = { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" };
  const pass = getEnv(env, "STATS_PASSWORD");
  if (!pass) {
    return new Response(
      "<!DOCTYPE html><meta charset=utf-8><style nonce=\"{{CSP_NONCE}}\">body{font:16px system-ui;padding:24px;background:#f4faf6;color:#1f322b}</style><body><h2>Stats page is disabled</h2><p>Add a <b>Secret</b> named <code>STATS_PASSWORD</code> (10 characters or more) to the Worker, deploy, then reload this page.</p>",
      { status: 503, headers }
    );
  }
  if (!basicAuthOk(request, pass)) {
    return new Response("Authentication required", {
      status: 401,
      headers: { ...headers, "www-authenticate": 'Basic realm="stats", charset="UTF-8"' }
    });
  }
  let data = { total: {}, days: {} };
  if (env.STATS_KV) {
    try {
      data = await env.STATS_KV.get(CLICKS_KEY, "json") || data;
    } catch (e) {
    }
  }
  const total = { ...data.total || {} };
  const days = JSON.parse(JSON.stringify(data.days || {}));
  const today = new Date().toISOString().slice(0, 10);
  for (const k of Object.keys(clickPending)) {
    if (clickPending[k] > 0) {
      total[k] = (total[k] || 0) + clickPending[k];
      days[today] = days[today] || {};
      days[today][k] = (days[today][k] || 0) + clickPending[k];
    }
  }
  const titles = {};
  try {
    const c = await getContent(env);
    for (const p of c.posts) titles["/blog/" + p.slug] = tr(p.title, "en") || tr(p.title, "fa") || "/blog/" + p.slug;
    titles["/"] = "Home";
    for (const slug of ["about", "contact", "privacy", "projects", "blog"]) titles["/" + slug] = tr(NAV_LABELS[slug], "en") || slug;
  } catch (e) {
  }
  const sincePages = data.sincePages ||
    Object.keys(days).filter((d) => Object.keys(days[d] || {}).some((k) => k.startsWith("u:"))).sort()[0] ||
    (Object.keys(clickPending).some((k) => k.startsWith("u:")) ? today : "");
  return new Response(renderStatsHtml(total, days, titles, sincePages), { headers });
}
function tgEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
async function sendTelegram(env, html, markup) {
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN");
  const chat = getEnv(env, "TELEGRAM_CHAT_ID");
  if (!token || !chat) return { ok: false, error: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set" };
  try {
    const res = await fetch("https://api.telegram.org/bot" + token + "/sendMessage", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(Object.assign(
        { chat_id: chat, text: html, parse_mode: "HTML", disable_web_page_preview: true },
        markup ? { reply_markup: markup } : {}
      )),
      signal: AbortSignal.timeout(8e3)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return { ok: false, error: data.description || "HTTP " + res.status };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}
function notifyTelegram(env, ctx, html, markup) {
  const p = sendTelegram(env, html, markup).catch(() => {
  });
  if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(p);
  return p;
}
async function handleNotifyTest(request, env) {
  if (crossSite(request)) return new Response("Forbidden", { status: 403 });
  const pass = getEnv(env, "STATS_PASSWORD");
  if (!pass || !basicAuthOk(request, pass)) {
    return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": 'Basic realm="notify test"' } });
  }
  const r = await sendTelegram(env, "✅ <b>" + tgEscape(SITE.name) + "</b>\nTelegram notifications are working.");
  return json(r, "no-store", 2);
}
async function geoData(env) {
  const { total, days } = await memo("clicks", 2e4, () => tgClickData(env));
  const ok = (cc) => /^[A-Z]{2}$/.test(cc) && cc !== "XX";
  const all = {};
  for (const k of Object.keys(total)) if (k.indexOf("c:") === 0 && ok(k.slice(2))) all[k.slice(2)] = total[k];
  const week = {};
  for (const d of tgDays(7)) {
    const day = days[d] || {};
    for (const k of Object.keys(day)) if (k.indexOf("c:") === 0 && ok(k.slice(2))) week[k.slice(2)] = (week[k.slice(2)] || 0) + day[k];
  }
  const top = Object.keys(all).sort((a, b) => all[b] - all[a]).slice(0, 80);
  const countries = {};
  for (const k of top) countries[k] = all[k];
  return { countries, week, visits: total.page || 0 };
}
async function handleGeo(env) {
  const data = await memo("geo", 3e4, () => geoData(env));
  return new Response(JSON.stringify(data), {
    headers: { "content-type": "application/json", "cache-control": "public, max-age=30", "access-control-allow-origin": "*" }
  });
}
var SNAKE_KEY = "snake:v1";
var snakeKeyMem = "";
// Signs game sessions. Uses your secret if set, otherwise a random one kept in KV.
async function snakeSecret(env) {
  const own = getEnv(env, "SNAKE_SECRET") || getEnv(env, "STATS_PASSWORD") || getEnv(env, "TELEGRAM_BOT_TOKEN");
  if (own) return own;
  if (snakeKeyMem) return snakeKeyMem;
  if (!env.STATS_KV) return snakeKeyMem = crypto.randomUUID();
  let k = await env.STATS_KV.get("snake:key");
  if (!k) {
    k = crypto.randomUUID() + crypto.randomUUID();
    await env.STATS_KV.put("snake:key", k);
  }
  return snakeKeyMem = k;
}
async function hmacSha256Hex(secret, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function plainJson(obj, status) {
  return new Response(JSON.stringify(obj), { status: status || 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
}
async function loadSnake(env) {
  let rec = null;
  if (env.STATS_KV) {
    try {
      rec = await env.STATS_KV.get(SNAKE_KEY, "json");
    } catch (e) {
    }
  }
  rec = rec || {};
  rec.board = rec.board || [];
  rec.ids = rec.ids || [];
  return rec;
}
var snakePublic = (rec) => rec.board.slice(0, 10).map((e) => ({ name: e.name, score: e.score }));
async function handleSnake(request, env, ctx, url) {
  if (url.pathname === "/api/snake/start") {
    if (request.method !== "POST") return plainJson({ error: "POST only" }, 405);
    if (hitLimit(request, "snstart", 20, 6e5)) return tooMany();
    const ts = Date.now(), rnd = Math.random().toString(36).slice(2, 10);
    const sig = (await hmacSha256Hex(await snakeSecret(env), ts + "." + rnd)).slice(0, 24);
    return plainJson({ sid: ts + "." + rnd + "." + sig });
  }
  if (request.method === "GET") return plainJson(await memo("snake", 2e4, async () => ({ board: snakePublic(await loadSnake(env)) })));
  if (request.method !== "POST") return plainJson({ error: "method not allowed" }, 405);
  if (hitLimit(request, "snpost", 10, 6e5)) return tooMany();
  if (!env.STATS_KV) return plainJson({ error: "KV not configured" }, 500);
  let body;
  try {
    body = await readLimitedJson(request, 4 * 1024);
  } catch (e) {
    const tooLarge = e instanceof BodyTooLargeError;
    return plainJson({ error: tooLarge ? "body too large" : "bad json" }, tooLarge ? 413 : 400);
  }
  const sid = String(body.sid || "");
  const parts = sid.split(".");
  if (parts.length !== 3) return plainJson({ error: "bad session" }, 400);
  const expected = (await hmacSha256Hex(await snakeSecret(env), parts[0] + "." + parts[1])).slice(0, 24);
  if (!safeEqual(parts[2], expected)) return plainJson({ error: "bad session" }, 403);
  const started = parseInt(parts[0], 10), now = Date.now();
  const score = Math.floor(Number(body.score));
  if (!(score >= 1 && score <= 400)) return plainJson({ error: "bad score" }, 400);
  if (!(now - started < 40 * 60 * 1e3)) return plainJson({ error: "session expired" }, 400);
  if (now - started < 1500 + score * 300) return plainJson({ error: "too fast" }, 400);
  const name = String(body.name || "").replace(/[\u0000-\u001f<>]/g, " ").trim().slice(0, 16) || "Anonymous";
  const lower = name.toLowerCase();
  // One writer at a time per isolate, and the board is re-read inside the lock
  // so a concurrent submission cannot drop another player's score.
  const stored = await withKvLock(env, "snake", async (lock) => {
    const rec = await loadSnake(env);
    if (rec.ids.indexOf(sid) !== -1) return { duplicate: true };
    rec.ids = rec.ids.concat(sid).slice(-200);
    const prevTop = rec.board.length ? rec.board[0].score : 0;
    const ex = rec.board.find((e) => e.name.toLowerCase() === lower);
    if (ex) {
      if (score > ex.score) {
        ex.score = score;
        ex.ts = now;
        ex.name = name;
      }
    } else rec.board.push({ name, score, ts: now });
    rec.board.sort((a, b) => b.score - a.score || a.ts - b.ts);
    rec.board = rec.board.slice(0, 20);
    await lock.assert();
    await env.STATS_KV.put(SNAKE_KEY, JSON.stringify(rec));
    memoStore.delete("snake");
    return { duplicate: false, rec, prevTop };
  });
  if (stored.duplicate) return plainJson({ error: "already submitted" }, 409);
  const rec = stored.rec;
  const prevTop = stored.prevTop;
  const rank = rec.board.findIndex((e) => e.name.toLowerCase() === lower) + 1;
  if (rank === 1 && score > prevTop) {
    notifyTelegram(env, ctx, "🐍 <b>رکورد جدید Snake!</b>\n👤 " + tgEscape(name) + " — <b>" + score + "</b>");
  }
  return plainJson({ ok: true, rank, board: snakePublic(rec) });
}
function tgBtn(text, data) {
  return { text, callback_data: data };
}
function tgNav(view) {
  return [tgBtn("🔄 بروزرسانی", "v:" + view), tgBtn("🏠 منو", "m")];
}
var TG_MENU_TEXT = "🎛 <b>پنل " + tgEscape(SITE.name) + "</b>\nیکی از گزینه‌ها رو انتخاب کن 👇";
var TG_MENU = {
  inline_keyboard: [
    [tgBtn("📊 امروز", "v:today"), tgBtn("📈 آمار کلی", "v:total")],
    [tgBtn("📅 روند ۱۴ روز", "v:trend"), tgBtn("🌍 منبع و کشور", "v:geo")],
    [tgBtn("💰 حمایت‌ها", "v:donate"), tgBtn("👥 شبکه‌ها", "v:social")],
    [tgBtn("🎬 ویدیو و پست", "v:media"), tgBtn("💬 یادگاری", "v:gb")],
    [tgBtn("🐍 رکوردداران", "v:snake"), tgBtn("🩺 سلامت سایت", "v:health")],
    [tgBtn("💼 مدیریت دونیت", "a:don"), tgBtn("⚙️ تنظیمات", "a:set")]
  ]
};
var TG_COMMANDS = [
  { command: "menu", description: "منوی اصلی" },
  { command: "admin", description: "مدیریت دونیت" },
  { command: "settings", description: "تنظیمات" },
  { command: "cancel", description: "لغو عملیات" },
  { command: "today", description: "آمار امروز" },
  { command: "donate", description: "حمایت‌ها" },
  { command: "social", description: "تلگرام، یوتوب و گیتهاب" },
  { command: "guestbook", description: "پیام‌های یادگاری" },
  { command: "health", description: "سلامت سایت" }
];
async function tgApi(token, method, body) {
  try {
    const res = await fetch("https://api.telegram.org/bot" + token + "/" + method, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(1e4)
    });
    return await res.json().catch(() => ({ ok: false, description: "HTTP " + res.status }));
  } catch (e) {
    return { ok: false, description: String(e && e.message || e) };
  }
}
async function tgWebhookSecret(token) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token + ":aslicode-webhook"));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
var tgN = (n) => Number(n || 0).toLocaleString("en-US");
var tgPad = (x, n) => {
  x = String(x);
  while (x.length < n) x += " ";
  return x;
};
var tgCut = (x, n) => {
  const a = Array.from(String(x));
  return a.length > n ? a.slice(0, n - 1).join("") + "…" : String(x);
};
var tgBar = (v, max, len) => "█".repeat(max > 0 ? Math.round(Math.min(v, max) / max * (len || 10)) : 0) || "·";
var tgDays = (n) => Array.from({ length: n }, (_, i) => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
async function tgClickData(env) {
  let data = { total: {}, days: {}, since: null };
  if (env.STATS_KV) {
    try {
      data = await env.STATS_KV.get(CLICKS_KEY, "json") || data;
    } catch (e) {
    }
  }
  const total = Object.assign({}, data.total || {});
  const days = JSON.parse(JSON.stringify(data.days || {}));
  const today = new Date().toISOString().slice(0, 10);
  for (const k of Object.keys(clickPending)) {
    if (clickPending[k] > 0) {
      total[k] = (total[k] || 0) + clickPending[k];
      days[today] = days[today] || {};
      days[today][k] = (days[today][k] || 0) + clickPending[k];
    }
  }
  return { total, days, since: data.since || null };
}
async function tgViewToday(env) {
  const { days } = await tgClickData(env);
  const val = (d, k) => days[d] && days[d][k] || 0;
  const sum = (n, k) => tgDays(n).reduce((a, d) => a + val(d, k), 0);
  const clickKeys = STAT_LABELS.filter((x) => x[0] !== "page");
  const today = tgDays(1)[0];
  const clicksOn = (n) => clickKeys.reduce((a, x) => a + sum(n, x[0]), 0);
  let t = "📊 <b>آمار امروز</b> <i>(" + today + "، ساعت UTC)</i>\n\n";
  t += "👁 بازدید صفحه: <b>" + tgN(val(today, "page")) + "</b>\n";
  t += "🔗 کلیک روی لینک‌ها: <b>" + tgN(clicksOn(1)) + "</b>\n";
  const lines = clickKeys.filter((x) => val(today, x[0]) > 0).map((x) => "   \u2022 " + x[1] + ": " + tgN(val(today, x[0])));
  if (lines.length) t += lines.join("\n") + "\n";
  t += "\n🗓 <b>۷ روز اخیر:</b> " + tgN(sum(7, "page")) + " بازدید · " + tgN(clicksOn(7)) + " کلیک";
  t += "\n🗓 <b>۳۰ روز اخیر:</b> " + tgN(sum(30, "page")) + " بازدید · " + tgN(clicksOn(30)) + " کلیک";
  return { text: t, kb: { inline_keyboard: [tgNav("today")] } };
}
async function tgViewTotal(env) {
  const { total, days, since } = await tgClickData(env);
  const val = (d, k) => days[d] && days[d][k] || 0;
  const sum = (n, k) => tgDays(n).reduce((a, d) => a + val(d, k), 0);
  let t = "📈 <b>آمار کلی</b>" + (since ? " <i>(از " + new Date(since).toISOString().slice(0, 10) + ")</i>" : "") + "\n";
  t += "<pre>" + tgPad("", 17) + tgPad("کل", 7) + tgPad("۷ر", 6) + "۳۰ر\n";
  for (const x of STAT_LABELS) t += tgPad(x[1], 17) + tgPad(tgN(total[x[0]]), 7) + tgPad(tgN(sum(7, x[0])), 6) + tgN(sum(30, x[0])) + "\n";
  t += "</pre>";
  return { text: t, kb: { inline_keyboard: [tgNav("total")] } };
}
async function tgViewTrend(env) {
  const { days } = await tgClickData(env);
  const val = (d, k) => days[d] && days[d][k] || 0;
  const clickKeys = STAT_LABELS.filter((x) => x[0] !== "page");
  const list = tgDays(14).reverse();
  const views = list.map((d) => val(d, "page"));
  const clicks = list.map((d) => clickKeys.reduce((a, x) => a + val(d, x[0]), 0));
  const max = Math.max(1, ...views);
  let t = "📅 <b>روند ۱۴ روز اخیر</b>\n<pre>تاریخ  بازدید کلیک\n";
  list.forEach((d, i) => {
    t += d.slice(5) + "  " + tgPad(views[i], 6) + " " + tgPad(clicks[i], 5) + " " + tgBar(views[i], max, 10) + "\n";
  });
  t += "</pre>";
  return { text: t, kb: { inline_keyboard: [tgNav("trend")] } };
}
async function tgViewGeo(env) {
  const { total, days } = await tgClickData(env);
  const val = (d, k) => days[d] && days[d][k] || 0;
  const sum = (n, k) => tgDays(n).reduce((a, d) => a + val(d, k), 0);
  const top = (prefix, nameOf) => {
    const keys = new Set(Object.keys(total).filter((k) => k.startsWith(prefix)));
    const arr = [...keys].map((k) => ({ name: nameOf(k.slice(prefix.length)), all: total[k] || 0, d30: sum(30, k) })).sort((a, b) => b.all - a.all).slice(0, 8);
    return arr.length ? arr.map((r, i) => i + 1 + ". " + tgEscape(r.name) + " — <b>" + tgN(r.all) + "</b> <i>(۳۰ روز: " + tgN(r.d30) + ")</i>").join("\n") : "هنوز داده‌ای نیست";
  };
  const t = "🌍 <b>منبع ترافیک</b>\n" + top("s:", (n) => n) + "\n\n🗺 <b>کشورها</b>\n" + top("c:", countryLabel);
  return { text: t, kb: { inline_keyboard: [tgNav("geo")] } };
}
async function tgViewDonate(env, ctx) {
  const res = await getDonate(env, ctx, false, 6e3);
  const d = res.data;
  let c = null;
  if (env.STATS_KV) {
    try {
      c = await env.STATS_KV.get(CRYPTO_KEY, "json");
    } catch (e) {
    }
  }
  const parts = res.parts || {};
  const cryptoPart = (parts.crypto || 0) + (parts.extra || 0);
  const reymitPart = parts.reymit !== void 0 ? parts.reymit : Math.max(0, (d.current || 0) - cryptoPart);
  const pct = d.percent || 0;
  let t = "💰 <b>حمایت‌ها</b>\n🎯 " + tgEscape(d.title || "") + "\n";
  t += tgBar(pct, 100, 12) + " <b>" + pct + "%</b>\n";
  t += "<b>" + tgN(d.current) + "</b> / " + tgN(d.goal) + " تومان\n";
  if (d.goal > d.current) t += "باقی‌مانده: " + tgN(d.goal - d.current) + " تومان\n";
  t += "\n🧾 ریمت: " + tgN(reymitPart) + "\n⚡ کریپتو: " + tgN(cryptoPart) + "\n";
  const medals = ["🥇", "🥈", "🥉"];
  if ((d.top || []).length) {
    t += "\n🏆 <b>برترین‌ها</b>\n" + d.top.map((x, i) => medals[i] + " " + (x.crypto ? "⚡ " : "") + tgEscape(x.name) + " — " + tgN(x.amount)).join("\n") + "\n";
  }
  if (d.last && d.last.name) t += "\n🕒 آخرین حمایت: " + (d.last.crypto ? "⚡ " : "") + tgEscape(d.last.name) + " (" + tgN(d.last.amount) + ")";
  return { text: t, kb: { inline_keyboard: [tgNav("donate")] } };
}
async function tgSocial(env, force) {
  let cached = null;
  if (env.STATS_KV) {
    try {
      cached = await env.STATS_KV.get(KV_KEY, "json");
    } catch (e) {
    }
  }
  const now = Date.now();
  if (!force && cached && cached.data && cached.ts && now - cached.ts < CACHE_TTL_MS) return { data: cached.data, ts: cached.ts, errors: {} };
  const { data: fresh, errors } = await collectStats(env);
  const { data, allOk } = mergeStats(fresh, cached);
  const ts = allOk ? now : cached ? cached.ts : 0;
  if (env.STATS_KV) {
    try {
      await env.STATS_KV.put(KV_KEY, JSON.stringify({ data, ts, tried: now }));
    } catch (e) {
    }
  }
  return { data, ts: now, errors };
}
async function tgViewSocial(env, force) {
  const r = await tgSocial(env, force);
  const d = r.data || {};
  let t = "👥 <b>شبکه‌ها</b>" + (force ? " <i>(زنده)</i>" : "") + "\n\n";
  t += "✈️ تلگرام: <b>" + (typeof d.telegram === "number" ? tgN(d.telegram) : "—") + "</b> عضو\n";
  t += "▶️ یوتوب: <b>" + (typeof d.youtube === "number" ? tgN(d.youtube) : "—") + "</b> سابسکرایبر\n";
  t += "⭐ گیتهاب: <b>" + (typeof d.github === "number" ? tgN(d.github) : "—") + "</b> ستاره\n";
  if (d.repo && d.repo.name) {
    t += "\n📦 <b>" + tgEscape(d.repo.name) + "</b> — " + tgN(d.repo.stars) + " ستاره · " + tgN(d.repo.forks) + " فورک" + (d.repo.language ? " · " + tgEscape(d.repo.language) : "") + "\n";
  }
  const bad = Object.keys(r.errors || {});
  if (bad.length) t += "\n⚠️ خطا در: " + bad.join("، ");
  return { text: t, kb: { inline_keyboard: [[tgBtn("🔄 بروزرسانی زنده", "f:social"), tgBtn("🏠 منو", "m")]] } };
}
async function tgViewMedia(env) {
  const r = await tgSocial(env, false);
  const d = r.data || {};
  let t = "🎬 <b>آخرین ویدیوها</b>\n";
  if ((d.videos || []).length) {
    t += d.videos.map((v) => '\u2022 <a href="https://youtu.be/' + v.id + '">' + tgEscape(tgCut(v.title, 60)) + "</a>" + (typeof v.views === "number" ? " — " + tgN(v.views) + " بازدید" : "") + (typeof v.likes === "number" ? " · " + tgN(v.likes) + " لایک" : "")).join("\n");
  } else t += "ویدیویی پیدا نشد\n";
  t += "\n\n📝 <b>آخرین پست‌های کانال</b>\n";
  if ((d.posts || []).length) {
    t += d.posts.map((p) => '\u2022 <a href="https://t.me/' + TELEGRAM_CHANNEL + "/" + p.n + '">' + tgEscape(tgCut(p.text, 80)) + "</a>" + (p.views ? " — " + tgEscape(p.views) + " بازدید" : "")).join("\n");
  } else t += "پستی پیدا نشد";
  return { text: t, kb: { inline_keyboard: [tgNav("media")] } };
}
async function tgViewGb(env) {
  let msgs = [];
  if (env.STATS_KV) {
    try {
      msgs = await env.STATS_KV.get(GUESTBOOK_KEY, "json") || [];
    } catch (e) {
    }
  }
  if (!msgs.length) return { text: "💬 <b>دفتر یادگاری</b>\nهنوز پیامی نیست.", kb: { inline_keyboard: [tgNav("gb")] } };
  const last = msgs.slice(0, 5);
  let t = "💬 <b>دفتر یادگاری</b> <i>(" + tgN(msgs.length) + " پیام، ۵ تای آخر)</i>\n\n";
  last.forEach((m, i) => {
    t += i + 1 + ". 👤 <b>" + tgEscape(m.name) + "</b> <i>" + new Date(m.date).toISOString().slice(0, 16).replace("T", " ") + "</i>\n" + tgEscape(tgCut(m.text, 200)) + "\n\n";
  });
  const row = last.map((m, i) => tgBtn("🗑 " + (i + 1), "gd:" + m.id));
  return { text: t, kb: { inline_keyboard: [row, tgNav("gb")] } };
}
async function tgViewSnake(env) {
  const rec = await loadSnake(env);
  const b = rec.board.slice(0, 10);
  if (!b.length) return { text: "🐍 <b>رکوردداران Snake</b>\nهنوز کسی بازی نکرده.", kb: { inline_keyboard: [tgNav("snake")] } };
  const medals = ["🥇", "🥈", "🥉"];
  let t = "🐍 <b>رکوردداران Snake</b>\n\n";
  b.forEach((e, i) => {
    t += (medals[i] || i + 1 + ".") + " " + tgEscape(e.name) + " — <b>" + e.score + "</b>\n";
  });
  const row = b.slice(0, 5).map((e, i) => tgBtn("🗑 " + (i + 1), "sd:" + e.ts));
  return { text: t, kb: { inline_keyboard: [row, tgNav("snake")] } };
}
async function tgViewHealth(env, ctx) {
  const { data, errors } = await collectStats(env);
  const names = { youtube: "یوتوب", github: "گیتهاب", telegram: "تلگرام", videos: "ویدیوها", posts: "پست‌ها" };
  let t = "🩺 <b>سلامت سایت</b>\n\n<b>منابع آمار (زنده)</b>\n";
  for (const k of Object.keys(names)) t += (data[k] !== null && data[k] !== void 0 ? "✅ " : "❌ ") + names[k] + (errors[k] ? " — " + tgEscape(tgCut(errors[k], 90)) : "") + "\n";
  let reymitOk = false;
  try {
    const r = await getDonate(env, ctx, true);
    reymitOk = !!(r.raw && (r.raw.goal || r.raw.top || r.raw.last));
  } catch (e) {
  }
  t += (reymitOk ? "✅ " : "❌ ") + "ریمت (دونیت)\n";
  const flag = (b) => b ? "✅" : "➖";
  t += "\n<b>تنظیمات</b>\n";
  t += flag(!!env.STATS_KV) + " KV (STATS_KV)\n";
  t += flag(!!getEnv(env, "YOUTUBE_API_KEY")) + " YOUTUBE_API_KEY\n";
  t += flag(!!getEnv(env, "GITHUB_TOKEN")) + " GITHUB_TOKEN\n";
  t += flag(!!getEnv(env, "STATS_PASSWORD")) + " STATS_PASSWORD\n";
  t += flag(!!getEnv(env, "NOWPAYMENTS_IPN_SECRET")) + " NOWPAYMENTS_IPN_SECRET\n";
  await loadRate(env);
  t += flag(rateNow(env) > 0) + " نرخ تتر: " + tgN(rateNow(env)) + " (" + tgEscape(RATE_MEM.src || "—") + ")\n";
  return { text: t, kb: { inline_keyboard: [tgNav("health")] } };
}
// ===== admin module: config, USD rate, donation management, cron, reports, channel =====
var CFG_KEY = "cfg:v1";
var EXTRA_KEY = "donate:extra:v1";
var RATE_KEY = "rate:v1";
var HALL_KEY = "donate:hall:v1";
var NOTIF_KEY = "notif:v1";
var LEDGER_KEY = "don:day:v1";
var PEND_KEY = "tg:pend";
var TG_CMDS_VER = 2;
var RATE_MEM = { v: 0, src: "", ts: 0 };
var DEFAULT_ANN_TPL = "💚 <b>{name}</b> عزیز، ممنون از حمایتت!\n💰 {amount} تومان\n\n🎯 {goal}: {percent}٪\n🙏 حمایت: {link}";
async function loadCfg(env) {
  if (!env || !env.STATS_KV) return {};
  try {
    return await memo("cfg", 15e3, async () => await env.STATS_KV.get(CFG_KEY, "json") || {});
  } catch (e) {
    return {};
  }
}
async function saveCfg(env, patch) {
  const cur = await env.STATS_KV.get(CFG_KEY, "json").catch(() => null) || {};
  for (const k of Object.keys(patch)) {
    if (patch[k] === null || patch[k] === void 0) delete cur[k];
    else cur[k] = patch[k];
  }
  await env.STATS_KV.put(CFG_KEY, JSON.stringify(cur));
  memoStore.delete("cfg");
  memoStore.delete("rate");
  donateMem = null;
  return cur;
}
async function fetchUsdtRate() {
  const get = async (u) => {
    const r = await fetch(u, { headers: { "User-Agent": UA, "Accept": "application/json" }, signal: AbortSignal.timeout(6e3) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.json();
  };
  const ok = (v) => v > 1e4 && v < 1e7;
  try {
    const j = await get("https://apiv2.nobitex.ir/market/stats?srcCurrency=usdt&dstCurrency=rls");
    const v = parseFloat(j && j.stats && j.stats["usdt-rls"] && j.stats["usdt-rls"].latest) / 10;
    if (ok(v)) return { v: Math.round(v), src: "Nobitex" };
  } catch (e) {
  }
  try {
    const j = await get("https://api.tetherland.com/currencies");
    const v = parseFloat(j && j.data && j.data.currencies && j.data.currencies.USDT && j.data.currencies.USDT.price);
    if (ok(v)) return { v: Math.round(v), src: "Tetherland" };
  } catch (e) {
  }
  try {
    const j = await get("https://api.bitpin.ir/api/v1/mkt/tickers/");
    const t = Array.isArray(j) ? j.find((x) => x && x.symbol === "USDT_IRT") : null;
    const v = parseFloat(t && t.price);
    if (ok(v)) return { v: Math.round(v), src: "Bitpin" };
  } catch (e) {
  }
  return null;
}
async function refreshRate(env, force) {
  if (!env.STATS_KV) return null;
  let r = await env.STATS_KV.get(RATE_KEY, "json").catch(() => null);
  if (!force && r && Date.now() - r.ts < 30 * 6e4) return r;
  const f = await fetchUsdtRate();
  if (f) {
    r = { v: f.v, src: f.src, ts: Date.now() };
    await env.STATS_KV.put(RATE_KEY, JSON.stringify(r));
    memoStore.delete("rate");
  }
  return r;
}
async function loadRate(env) {
  const envRate = env ? parseFloat(getEnv(env, "USD_TO_TOMAN")) || 0 : 0;
  if (!env || !env.STATS_KV) {
    RATE_MEM = { v: envRate, src: "env", ts: 0 };
    return RATE_MEM.v;
  }
  const cfg = await loadCfg(env);
  if (cfg.rateMode === "manual" && cfg.rateManual > 0) {
    RATE_MEM = { v: cfg.rateManual, src: "manual", ts: cfg.rateManualTs || 0 };
    return RATE_MEM.v;
  }
  let r = null;
  try {
    r = await memo("rate", 6e4, async () => await env.STATS_KV.get(RATE_KEY, "json"));
  } catch (e) {
  }
  if (r && r.v > 0) RATE_MEM = { v: r.v, src: r.src, ts: r.ts };
  else RATE_MEM = { v: envRate, src: "env", ts: 0 };
  return RATE_MEM.v;
}
function rateNow(env) {
  return RATE_MEM.v || (env ? parseFloat(getEnv(env, "USD_TO_TOMAN")) || 0 : 0);
}
function mergeExtras(data, o) {
  const out = Object.assign({}, data);
  const hall = o.hall || {};
  const alias = hall.alias || {};
  const hidden = hall.hidden || {};
  const c = o.crypto || {};
  const x = o.extra || {};
  const add = Math.max(0, (c.total || 0) - (o.cryptoBase || 0)) + Math.max(0, (x.total || 0) - (o.extraBase || 0));
  if (add > 0) {
    out.current = (data.current || 0) + add;
    out.percent = out.goal > 0 ? parseFloat((out.current / out.goal * 100).toFixed(1)) : data.percent;
  }
  const map = {};
  const base = o.full && o.full.length ? o.full : data.top || [];
  for (const t of base) map[t.name] = { name: t.name, amount: t.amount };
  const put = (byName, isCrypto) => {
    for (const k of Object.keys(byName || {})) {
      const cn = alias[k] || k;
      if (hidden[cn]) continue;
      if (map[cn]) map[cn].amount += byName[k];
      else map[cn] = isCrypto ? { name: cn, amount: byName[k], crypto: true } : { name: cn, amount: byName[k] };
    }
  };
  put(c.byName, true);
  put(x.byName, false);
  out.top = Object.values(map).sort((a, b) => b.amount - a.amount).slice(0, 3);
  let lastTs = data.lastAt || 0;
  if (c.last && c.last.ts > lastTs) {
    out.last = { name: alias[c.last.name] || c.last.name, amount: c.last.amount, crypto: true };
    lastTs = c.last.ts;
  }
  if (x.last && x.last.ts > lastTs) {
    out.last = { name: alias[x.last.name] || x.last.name, amount: x.last.amount };
  }
  return out;
}
function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}
// ---------- financial event ledger ----------
// Money totals used to be a plain KV read-modify-write: two concurrent
// donations read the same value and the slower write erased one of them. The
// day buckets now live in Durable Object storage, which is serialised and
// durable, and each event carries an id so a provider retry cannot count twice.
// The old KV value is read once into the Durable Object (never overwritten) so
// existing totals stay intact; see docs/payment-integrity.md.
class LedgerError extends Error {
  constructor(message) {
    super(message);
    this.name = "LedgerError";
  }
}
var ledgerSeedDone = false;
async function ledgerEnsureSeeded(env) {
  if (ledgerSeedDone) return;
  const stub = lockStub(env);
  if (!stub) return;
  let days = {};
  try {
    const legacy = (await env.STATS_KV.get(LEDGER_KEY, "json")) || {};
    for (const k of Object.keys(legacy)) {
      if (!isDay(k)) continue;
      days[k] = { s: Math.max(0, Number(legacy[k] && legacy[k].s) || 0), n: Math.max(0, Number(legacy[k] && legacy[k].n) || 0) };
    }
  } catch (e) {
    // A failed legacy read must not block new events: seeding is best effort and
    // the KV value is left untouched for a later attempt.
    console.error(JSON.stringify({ event: "ledger.seed_read_failed", message: String(e && e.message || e).slice(0, 200) }));
  }
  await lockCall(stub, "/ledger/seed", { days });
  ledgerSeedDone = true;
}
async function ledgerAdd(env, amount, day, eventId) {
  if (!env || !env.STATS_KV) throw new LedgerError("storage not configured");
  const a = Number(amount);
  const d = isDay(day) ? String(day) : todayUtc();
  if (!Number.isFinite(a) || a === 0) return { ok: true, skipped: true };
  const stub = lockStub(env);
  if (stub) {
    await ledgerEnsureSeeded(env);
    const r = await lockCall(stub, "/ledger/add", { day: d, amount: a, id: eventId ? String(eventId).slice(0, 120) : "" });
    if (!r || !r.ok) throw new LedgerError("ledger write rejected");
    return r;
  }
  // Legacy path for environments without the binding. It is still a KV
  // read-modify-write, so it is not used in production; an error is raised
  // instead of being swallowed.
  const l = (await env.STATS_KV.get(LEDGER_KEY, "json")) || {};
  l[d] = addToBucket(l[d], a);
  const keys = Object.keys(l).sort();
  while (keys.length > 60) delete l[keys.shift()];
  await env.STATS_KV.put(LEDGER_KEY, JSON.stringify(l));
  return { ok: true, legacy: true, day: d, bucket: l[d] };
}
async function ledgerSum(env, days) {
  const list = tgDays(days);
  const stub = lockStub(env);
  if (stub) {
    await ledgerEnsureSeeded(env);
    const r = await lockCall(stub, "/ledger/sum", { days: list });
    if (!r || !r.ok) throw new LedgerError("ledger read rejected");
    return r.totals || { s: 0, n: 0 };
  }
  const l = (await env.STATS_KV.get(LEDGER_KEY, "json")) || {};
  let s = 0, n = 0;
  for (const d of list) if (l[d]) {
    s += Number(l[d].s) || 0;
    n += Number(l[d].n) || 0;
  }
  return { s, n };
}
// Compares the legacy KV totals with the durable ledger. The legacy value is
// frozen by design (the ledger never writes it again), so equality is the wrong
// test: what matters is that the durable ledger still *covers* every day the old
// record had. A durable day that is lower than the frozen one means pre-existing
// money is missing — or that the owner deliberately removed an item — and is
// reported for review instead of being silently ignored.
async function ledgerConsistency(env) {
  const stub = lockStub(env);
  let kv = {};
  try {
    kv = (await env.STATS_KV.get(LEDGER_KEY, "json")) || {};
  } catch (e) {
    return { ok: false, reason: "legacy read failed", kv: null, do: null };
  }
  if (!stub) return { ok: true, reason: "durable ledger not configured; KV only", kv, do: null };
  const r = await lockCall(stub, "/ledger/all", {});
  const durable = (r && r.days) || {};
  const legacy = kv && typeof kv === "object" ? kv : {};
  const dates = new Set(Object.keys(legacy).concat(Object.keys(durable)));
  const diffs = [];
  let grown = 0;
  for (const d of [...dates].sort()) {
    const a = legacy[d] ? Number(legacy[d].s) || 0 : 0;
    const b = durable[d] ? Number(durable[d].s) || 0 : 0;
    if (b < a) diffs.push({ day: d, kv: a, durable: b });
    else if (b > a) grown++;
  }
  return {
    ok: diffs.length === 0,
    reason: diffs.length ? "the durable ledger is lower than the frozen legacy copy" : "the durable ledger covers every legacy day",
    diffs,
    grown,
    legacyDays: Object.keys(legacy).filter(isDay).length,
    durableDays: Object.keys(durable).length,
    kv,
    do: durable
  };
}
// ---------- channel announcements ----------
function annFill(tpl, v) {
  return String(tpl || DEFAULT_ANN_TPL).replace(/\{(name|amount|goal|percent|current|target|link)\}/g, (m, k) => v[k] !== void 0 ? v[k] : m);
}
async function annBuild(env, ctx, d) {
  const cfg = await loadCfg(env);
  let g = null;
  try {
    g = (await getDonate(env, ctx, false, 6e4)).data;
  } catch (e) {
  }
  return annFill(cfg.annTpl, {
    name: tgEscape(d.name || "دوست"),
    amount: tgN(d.amount),
    goal: tgEscape(g && g.title || ""),
    percent: g ? g.percent : 0,
    current: tgN(g && g.current),
    target: tgN(g && g.goal),
    link: shortUrl(DONATE_URL)
  });
}
async function tgSendTo(env, chatId, text) {
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN");
  let r = await tgApi(token, "sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true });
  if (!r.ok && /parse|entit/i.test(r.description || "")) {
    r = await tgApi(token, "sendMessage", { chat_id: chatId, text: text.replace(/<[^>]+>/g, ""), disable_web_page_preview: true });
  }
  return r;
}
async function announceDonation(env, ctx, d) {
  const cfg = await loadCfg(env);
  const mode = cfg.annMode || "off";
  if (mode === "off" || !cfg.channel || !env.STATS_KV) return;
  const text = await annBuild(env, ctx, d);
  if (mode === "auto") {
    const r = await tgSendTo(env, cfg.channel, text);
    await sendTelegram(env, r.ok ? "📢 اعلام دونیت در کانال منتشر شد." : "⚠️ انتشار در کانال ناموفق بود: " + tgEscape(r.description || ""));
    return;
  }
  const id = Date.now().toString(36);
  await env.STATS_KV.put("ann:" + id, JSON.stringify({ text }), { expirationTtl: 7 * 86400 });
  await sendTelegram(env, "📢 <b>پیش‌نمایش اعلام در کانال</b>\n\n" + text, {
    inline_keyboard: [[tgBtn("✅ انتشار", "an:p:" + id), tgBtn("🗑 رد", "an:x:" + id)]]
  });
}
// ---------- cron ----------
async function runCron(env, ctx) {
  if (!env.STATS_KV) return;
  // Pending NoaPay orders are reconciled whether or not the bot and Daramet are set up.
  await cronNoaPay(env).catch(() => {
  });
  // Nothing else to do until the Telegram bot or Daramet support is set up: save the free KV quota
  if (!getEnv(env, "TELEGRAM_BOT_TOKEN") && !DM_ON) return;
  let res = null;
  try {
    res = await getDonate(env, ctx, false, 1);
  } catch (e) {
  }
  await cronDonations(env, ctx, res).catch(() => {
  });
  await cronMonitor(env, res).catch(() => {
  });
  if (DONATE_ON) await refreshRate(env, false).catch(() => {
  });
  await cronReports(env, ctx).catch(() => {
  });
  await cronBackup(env).catch(() => {
  });
  await cronCommands(env).catch(() => {
  });
}
async function cronDonations(env, ctx, res) {
  if (!res || !res.fetchOk || !res.reymit || !env.STATS_KV) return;
  const rm = res.reymit;
  const st = await env.STATS_KV.get(NOTIF_KEY, "json").catch(() => null);
  const MS = [25, 50, 75, 100];
  const pct = res.data && res.data.percent || 0;
  const reached = MS.filter((m) => pct >= m);
  if (!st || !rm.sig || st.sig !== rm.sig) {
    if (!rm.sig && st) return;
    await env.STATS_KV.put(NOTIF_KEY, JSON.stringify({ sig: rm.sig, current: rm.current, ms: reached, tx: rm.txs || [], mc: res.data && res.data.current || 0 }));
    return;
  }
  const next = { sig: st.sig, current: st.current, ms: st.ms || [], tx: st.tx || [], mc: st.mc || 0 };
  let changed = false;
  if (res.data && res.data.current !== next.mc) {
    next.mc = res.data.current;
    changed = true;
  }
  if (rm.current > st.current) {
    const added = rm.current - st.current;
    const d = res.data;
    let msg = "💚 <b>حمایت جدید!</b>\n+" + tgN(added) + " تومان";
    if (rm.last && rm.last.name) msg += "\n👤 " + tgEscape(rm.last.name) + " (" + tgN(rm.last.amount) + ")";
    msg += "\n📊 " + tgN(d.current) + " / " + tgN(d.goal) + " تومان (" + d.percent + "%)";
    await sendTelegram(env, msg);
    await ledgerAdd(env, added);
    await announceDonation(env, ctx, { name: rm.last && rm.last.name || "", amount: rm.last && rm.last.amount || added });
    next.current = rm.current;
    changed = true;
  } else if (rm.current < st.current) {
    next.current = rm.current;
    changed = true;
  }
  const fresh = reached.filter((m) => next.ms.indexOf(m) === -1);
  if (fresh.length) {
    const top = Math.max(...fresh);
    await sendTelegram(env, (top >= 100 ? "🎉" : "🎯") + " <b>هدف به " + top + "٪ رسید!</b>\n" + tgEscape(res.data.title || "") + "\n" + tgN(res.data.current) + " / " + tgN(res.data.goal) + " تومان");
    next.ms = next.ms.concat(fresh);
    changed = true;
  }
  if (rm.txs && rm.txs.length && JSON.stringify(rm.txs) !== JSON.stringify(next.tx)) {
    next.tx = rm.txs;
    changed = true;
  }
  if (changed) await env.STATS_KV.put(NOTIF_KEY, JSON.stringify(next));
}
async function cronMonitor(env, res) {
  if (!env.STATS_KV || !res || !res.reymitOn) return;
  const cfg = await loadCfg(env);
  const ok = !!res.fetchOk;
  const m = await env.STATS_KV.get("mon:v1", "json").catch(() => null) || { fails: 0, alerted: false, since: 0 };
  if (ok) {
    if (m.alerted && cfg.alerts !== false) {
      await sendTelegram(env, "✅ <b>ارتباط با ریمیت برقرار شد</b>\nقطعی حدود " + Math.max(1, Math.round((Date.now() - m.since) / 6e4)) + " دقیقه طول کشید.");
    }
    if (m.fails || m.alerted) await env.STATS_KV.put("mon:v1", JSON.stringify({ fails: 0, alerted: false, since: 0 }));
    return;
  }
  m.fails = (m.fails || 0) + 1;
  if (!m.since) m.since = Date.now();
  if (m.fails >= 5 && !m.alerted) {
    m.alerted = true;
    if (cfg.alerts !== false) await sendTelegram(env, "⚠️ <b>ریمیت جواب نمی‌ده</b>\n" + m.fails + " دقیقه‌ست که اطلاعات دونیت گرفته نمی‌شه (پراکسی ایران و خود ریمیت). پیام حمایت‌های جدید تا وصل شدن دوباره نمیاد.");
  }
  await env.STATS_KV.put("mon:v1", JSON.stringify(m));
}
async function cronReports(env, ctx) {
  const now = new Date();
  if (now.getUTCHours() < 20) return;
  const cfg = await loadCfg(env);
  const day = todayUtc();
  const rep = await env.STATS_KV.get("rep:v1", "json").catch(() => null) || {};
  let changed = false;
  if (cfg.daily !== false && rep.daily !== day) {
    rep.daily = day;
    changed = true;
    await env.STATS_KV.put("rep:v1", JSON.stringify(rep));
    await sendTelegram(env, await buildDailyReport(env, ctx));
  }
  if (cfg.weekly !== false && now.getUTCDay() === 5 && rep.weekly !== day) {
    rep.weekly = day;
    changed = true;
    await env.STATS_KV.put("rep:v1", JSON.stringify(rep));
    await sendTelegram(env, await buildWeeklyReport(env, ctx));
  }
  return changed;
}
async function buildDailyReport(env, ctx) {
  const today = (await tgViewToday(env)).text.split("\n\n🗓")[0].replace("📊 <b>آمار امروز</b>", "🌙 <b>گزارش روزانه</b>");
  const led = await ledgerSum(env, 1);
  let d = null;
  try {
    d = (await getDonate(env, ctx, false, 6e4)).data;
  } catch (e) {
  }
  let t = today + "\n\n💰 حمایت امروز: <b>" + tgN(led.s) + "</b> تومان (" + led.n + " مورد)";
  if (d) t += "\n🎯 " + tgEscape(d.title || "") + ": " + tgBar(d.percent, 100, 10) + " " + d.percent + "%\n" + tgN(d.current) + " / " + tgN(d.goal) + " تومان";
  t += "\n💵 نرخ تتر: " + tgN(rateNow(env)) + " تومان";
  return t;
}
async function buildWeeklyReport(env, ctx) {
  const trend = (await tgViewTrend(env)).text;
  const led = await ledgerSum(env, 7);
  return "📅 <b>گزارش هفتگی</b>\n💰 حمایت ۷ روز اخیر: <b>" + tgN(led.s) + "</b> تومان (" + led.n + " مورد)\n\n" + trend;
}
async function cronCommands(env) {
  const cfg = await loadCfg(env);
  if (cfg.cmdsVer === TG_CMDS_VER) return;
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN");
  if (!token) return;
  const r = await tgApi(token, "setMyCommands", { commands: TG_COMMANDS });
  if (r.ok) await saveCfg(env, { cmdsVer: TG_CMDS_VER });
}
// ---------- admin views ----------
var tgBack = (to) => [tgBtn("↩️ بازگشت", to), tgBtn("🏠 منو", "m")];
async function setPend(env, a, d) {
  await env.STATS_KV.put(PEND_KEY, JSON.stringify({ a, d: d === void 0 ? null : d, exp: Date.now() + 15 * 6e4 }));
}
async function getPend(env) {
  const p = await env.STATS_KV.get(PEND_KEY, "json").catch(() => null);
  return p && p.exp > Date.now() ? p : null;
}
async function clearPend(env) {
  await env.STATS_KV.delete(PEND_KEY).catch(() => {
  });
}
async function loadHall(env) {
  const h = await env.STATS_KV.get(HALL_KEY, "json").catch(() => null) || {};
  h.byName = h.byName || {};
  h.alias = h.alias || {};
  h.hidden = h.hidden || {};
  return h;
}
async function saveHall(env, h) {
  await env.STATS_KV.put(HALL_KEY, JSON.stringify(h));
  donateMem = null;
  memoStore.delete("donate");
}
function shortKey(k) {
  if (!k) return "—";
  const s = decodeURIComponent(String(k));
  return s.length > 14 ? s.slice(0, 6) + "…" + s.slice(-6) : s;
}
async function viewAdminDonate(env, ctx) {
  const r = await getDonate(env, ctx, false, 6e3);
  const d = r.data, p = r.parts || {};
  let t = "💼 <b>مدیریت دونیت</b>\n🎯 " + tgEscape(d.title || "") + "\n" + tgBar(d.percent, 100, 12) + " <b>" + d.percent + "%</b>\n" + tgN(d.current) + " / " + tgN(d.goal) + " تومان\n";
  if (p.reymit !== void 0) t += "\n🧾 ریمیت: " + tgN(p.reymit) + "\n⚡ کریپتو: " + tgN(p.crypto) + "\n✍️ دستی: " + tgN(p.extra) + "\n";
  t += "\n💵 نرخ تتر: " + tgN(rateNow(env)) + " (" + tgEscape(RATE_MEM.src || "—") + ")";
  return { text: t, kb: { inline_keyboard: [
    [tgBtn("🏆 برترین‌ها", "a:hl:0"), tgBtn("➕ ثبت دونیت دستی", "a:md")],
    [tgBtn("🧾 دستی و کریپتو", "a:it"), tgBtn("⚡ لاگ NOWPayments", "a:ipn")],
    [tgBtn("🔗 لینک‌های ریمیت", "a:ov"), tgBtn("⚙️ تنظیمات", "a:set")],
    [tgBtn("🔄 بروزرسانی", "a:don"), tgBtn("🏠 منو", "m")]
  ] } };
}
async function viewHall(env, page) {
  const h = await loadHall(env);
  const names = Object.keys(h.byName).filter((k) => !h.hidden[k]).sort((a, b) => h.byName[b] - h.byName[a]);
  await env.STATS_KV.put("tg:hsnap", JSON.stringify(names));
  const per = 8, pages = Math.max(1, Math.ceil(names.length / per));
  page = Math.min(Math.max(0, page), pages - 1);
  const rows = [];
  let t = "🏆 <b>برترین حامی‌ها (همه‌ی هدف‌ها)</b>\nروی هر اسم بزن تا ویرایش، ادغام یا حذفش کنی.\n";
  names.slice(page * per, page * per + per).forEach((n, i) => {
    const idx = page * per + i;
    rows.push([tgBtn(idx + 1 + ". " + tgCut(n, 22) + " — " + tgN(h.byName[n]), "h:e:" + idx)]);
  });
  if (!names.length) t += "\nهنوز کسی ثبت نشده.";
  const nav = [];
  if (page > 0) nav.push(tgBtn("◀️ قبلی", "a:hl:" + (page - 1)));
  if (pages > 1) nav.push(tgBtn(page + 1 + "/" + pages, "a:hl:" + page));
  if (page < pages - 1) nav.push(tgBtn("بعدی ▶️", "a:hl:" + (page + 1)));
  if (nav.length) rows.push(nav);
  const hid = Object.keys(h.hidden).length;
  if (hid) rows.push([tgBtn("♻️ حذف‌شده‌ها (" + hid + ")", "a:hd")]);
  rows.push(tgBack("a:don"));
  return { text: t, kb: { inline_keyboard: rows } };
}
async function hallNameAt(env, idx) {
  const snap = await env.STATS_KV.get("tg:hsnap", "json").catch(() => null) || [];
  return snap[idx];
}
async function viewHallEntry(env, idx) {
  const name = await hallNameAt(env, idx);
  const h = await loadHall(env);
  if (!name || h.byName[name] === void 0) return { text: "این اسم دیگه توی لیست نیست.", kb: { inline_keyboard: [tgBack("a:hl:0")] } };
  const al = Object.keys(h.alias).filter((k) => h.alias[k] === name);
  let t = "👤 <b>" + tgEscape(name) + "</b>\n💰 " + tgN(h.byName[name]) + " تومان";
  if (al.length) t += "\n🔗 اسم‌های ادغام‌شده: " + al.map(tgEscape).join("، ");
  return { text: t, kb: { inline_keyboard: [
    [tgBtn("✏️ تغییر نام / ادغام", "h:r:" + idx), tgBtn("🔢 ویرایش مبلغ", "h:a:" + idx)],
    [tgBtn("🗑 حذف از لیست", "h:d:" + idx)],
    tgBack("a:hl:0")
  ] } };
}
async function hallRename(env, from, to) {
  const h = await loadHall(env);
  to = String(to).trim().slice(0, 40);
  if (!to || from === to || h.byName[from] === void 0) return false;
  h.byName[to] = (h.byName[to] || 0) + h.byName[from];
  delete h.byName[from];
  for (const k of Object.keys(h.alias)) if (h.alias[k] === from) h.alias[k] = to;
  h.alias[from] = to;
  delete h.alias[to];
  delete h.hidden[to];
  await saveHall(env, h);
  return true;
}
async function viewHidden(env) {
  const h = await loadHall(env);
  const names = Object.keys(h.hidden);
  await env.STATS_KV.put("tg:hidsnap", JSON.stringify(names));
  const rows = names.slice(0, 20).map((n, i) => [tgBtn("♻️ " + tgCut(n, 28), "h:u:" + i)]);
  rows.push(tgBack("a:hl:0"));
  return { text: "♻️ <b>اسم‌های حذف‌شده</b>\nبرای برگردوندن، روی اسم بزن." + (names.length ? "" : "\n\nخالیه."), kb: { inline_keyboard: rows } };
}
function parseAmount(s) {
  const t = faDigits(String(s)).replace(/[,٬،\s]/g, "").toLowerCase();
  const m = t.match(/(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  if (!(n > 0)) return null;
  const usd = /\$|usd|dollar|دلار|تتر|usdt/.test(t);
  let mult = 1;
  if (/میلیون|m(?![a-z])/.test(t)) mult = 1e6;
  else if (/هزار|k(?![a-z])/.test(t)) mult = 1e3;
  return usd ? { usd: n } : { toman: Math.round(n * mult) };
}
async function hallBaseAdd(env, store, amount) {
  const h = await loadHall(env);
  const k = store === "c" ? "cryptoBase" : "extraBase";
  h[k] = Math.max(0, (h[k] || 0) + amount);
  await saveHall(env, h);
}
async function addManual(env, ctx, store, name, amount, usd, goalId) {
  const key = store === "c" ? CRYPTO_KEY : EXTRA_KEY;
  const past = goalId === "past";
  const c = await env.STATS_KV.get(key, "json").catch(() => null) || { total: 0, byName: {}, last: null, ids: [] };
  c.byName = c.byName || {};
  c.total = (c.total || 0) + amount;
  c.byName[name] = (c.byName[name] || 0) + amount;
  if (!past) c.last = { name, amount, ts: Date.now() };
  c.items = [{ id: "m" + Date.now().toString(36), name, amount, usd: usd || 0, ts: Date.now(), src: "manual", past }].concat(c.items || []).slice(0, 40);
  await env.STATS_KV.put(key, JSON.stringify(c));
  if (past) {
    await hallBaseAdd(env, store, amount);
  } else {
    await ledgerAdd(env, amount);
  }
  donateMem = null;
  memoStore.delete("donate");
  if (!past) await announceDonation(env, ctx, { name, amount, crypto: store === "c" });
}
async function viewItems(env) {
  const c = await env.STATS_KV.get(CRYPTO_KEY, "json").catch(() => null) || {};
  const x = await env.STATS_KV.get(EXTRA_KEY, "json").catch(() => null) || {};
  const all = (c.items || []).map((i) => Object.assign({ st: "c" }, i)).concat((x.items || []).map((i) => Object.assign({ st: "x" }, i))).sort((a, b) => b.ts - a.ts).slice(0, 12);
  let t = "🧾 <b>دونیت‌های کریپتو و دستی</b>\n";
  if (!all.length) t += "\nچیزی ثبت نشده. (دونیت‌های کریپتوی قبل از این نسخه اینجا نمیان.)";
  const rows = all.map((i) => [tgBtn((i.st === "c" ? "⚡ " : "✍️ ") + tgCut(i.name, 16) + " — " + tgN(i.amount) + " · " + new Date(i.ts).toISOString().slice(5, 10), "i:d:" + i.st + ":" + i.id)]);
  rows.push(tgBack("a:don"));
  return { text: t + "\nبرای حذف، روی مورد بزن.", kb: { inline_keyboard: rows } };
}
async function removeItem(env, st, id) {
  const key = st === "c" ? CRYPTO_KEY : EXTRA_KEY;
  const c = await env.STATS_KV.get(key, "json").catch(() => null);
  if (!c || !c.items) return null;
  const it = c.items.find((i) => i.id === id);
  if (!it) return null;
  c.items = c.items.filter((i) => i.id !== id);
  c.total = Math.max(0, (c.total || 0) - it.amount);
  if (c.byName && c.byName[it.name] !== void 0) {
    c.byName[it.name] -= it.amount;
    if (c.byName[it.name] <= 0) delete c.byName[it.name];
  }
  if (c.last && c.last.name === it.name && c.last.amount === it.amount) c.last = c.items[0] ? { name: c.items[0].name, amount: c.items[0].amount, ts: c.items[0].ts } : null;
  await env.STATS_KV.put(key, JSON.stringify(c));
  if (it.past) await hallBaseAdd(env, st === "c" ? "c" : "x", -it.amount);
  else await ledgerAdd(env, -it.amount, new Date(it.ts).toISOString().slice(0, 10));
  donateMem = null;
  memoStore.delete("donate");
  return it;
}
async function viewIpnLog(env) {
  const list = await env.STATS_KV.get(IPN_HISTORY_KEY, "json").catch(() => null) || [];
  let t = "⚡ <b>لاگ NOWPayments</b>\n";
  if (!list.length) t += "\nهنوز هیچ پیامی از NOWPayments نرسیده. یعنی آدرس IPN توی داشبورد NOWPayments تنظیم نشده یا هنوز پرداختی نبوده.\n\nآدرس: <code>https://YOUR-DOMAIN/api/nowpayments-ipn</code>";
  for (const e of list.slice(0, 12)) {
    const row = describeIpn(e);
    t += "\n" + row.at.slice(5, 16).replace("T", " ") + " · " + tgEscape(ipnOutcome(row.code).fa) + (row.id ? " · <code>" + tgEscape(row.id) + "</code>" : "") + (row.currency ? " · " + tgEscape(row.currency) : "") + (row.reason ? " · " + tgEscape(row.reason) : "") + (row.toman ? " · " + tgN(row.toman) : "");
  }
  return { text: t, kb: { inline_keyboard: [[tgBtn("🔄 بروزرسانی", "a:ipn")], tgBack("a:don")] } };
}
async function viewOverlays(env) {
  const cfg = await loadCfg(env);
  const row = (lbl, k) => lbl + ": " + (cfg[k] ? "<code>" + tgEscape(shortKey(cfg[k])) + "</code> (از ربات)" : "تنظیم نشده");
  const t = "🔗 <b>لینک‌های اورلی ریمیت</b>\n\n" + row("🎯 هدف", "goalKey") + "\n" + row("🏆 برترین‌ها", "topKey") + "\n" + row("🕒 آخرین حامی", "lastKey") + "\n\nبرای عوض کردن، «تغییر لینک» رو بزن و لینک(ها) رو بفرست. نوعشون خودکار تشخیص داده می‌شه.";
  return { text: t, kb: { inline_keyboard: [[tgBtn("✏️ تغییر لینک", "a:ovs"), tgBtn("↩️ پیش‌فرض", "a:ovr")], tgBack("a:don")] } };
}
async function classifyOverlay(key, env) {
  const r = await fetchReymitOverlay(key, env);
  const j = r && r.json;
  if (!j) return null;
  if (j.goal && (j.goal.goalamount !== void 0 || j.goal.have)) return { type: "goalKey", info: j.goal.name ? "«" + j.goal.name + "»" : "" };
  if (j.tops && j.tops.LLast) return { type: "lastKey", info: j.tops.LLast.name || "" };
  if (j.tops || Array.isArray(j.transactions)) return { type: "topKey", info: "" };
  return null;
}
async function viewSettings(env) {
  const cfg = await loadCfg(env);
  await loadRate(env);
  const on = (b) => b ? "✅" : "❌";
  const rr = await env.STATS_KV.get(RATE_KEY, "json").catch(() => null);
  let t = "⚙️ <b>تنظیمات</b>\n\n💵 <b>نرخ تتر:</b> " + tgN(rateNow(env)) + " تومان\n";
  t += cfg.rateMode === "manual" ? "حالت: دستی ✍️" : "حالت: خودکار 🔄" + (rr ? " · " + tgEscape(rr.src) + " · " + Math.round((Date.now() - rr.ts) / 6e4) + " دقیقه پیش" : " · هنوز گرفته نشده");
  t += "\n\n" + on(cfg.backup !== false) + " بکاپ روزانه (۴ صبح تهران)\n" + on(cfg.daily !== false) + " گزارش روزانه (۲۳:۳۰ تهران)\n" + on(cfg.weekly !== false) + " گزارش هفتگی (جمعه)\n" + on(cfg.alerts !== false) + " هشدار قطعی ریمیت\n";
  t += "\n📢 کانال: " + (cfg.channel ? tgEscape(String(cfg.channel)) : "تنظیم نشده") + " · " + ({ off: "خاموش", confirm: "با تأیید", auto: "خودکار" }[cfg.annMode || "off"]);
  return { text: t, kb: { inline_keyboard: [
    [tgBtn("🔄 نرخ خودکار", "s:ra"), tgBtn("✍️ نرخ دستی", "s:rm"), tgBtn("⟳ همین الان", "s:rr")],
    [tgBtn(on(cfg.daily !== false) + " روزانه", "s:t:daily"), tgBtn(on(cfg.weekly !== false) + " هفتگی", "s:t:weekly"), tgBtn(on(cfg.alerts !== false) + " هشدار", "s:t:alerts")],
    [tgBtn(on(cfg.backup !== false) + " بکاپ روزانه", "s:t:backup"), tgBtn("💾 بکاپ الان", "s:bk"), tgBtn("♻️ بازگردانی", "s:rs")],
    [tgBtn("🌙 گزارش الان", "s:dr"), tgBtn("📢 کانال", "a:ch")],
    tgBack("a:don")
  ] } };
}
async function viewChannel(env) {
  const cfg = await loadCfg(env);
  const mode = cfg.annMode || "off";
  const mk = (m, l) => tgBtn((mode === m ? "● " : "") + l, "s:am:" + m);
  const t = "📢 <b>اعلام دونیت در کانال</b>\n\nکانال: " + (cfg.channel ? tgEscape(String(cfg.channel)) : "تنظیم نشده") + "\n\n<b>قالب پیام:</b>\n<pre>" + tgEscape(cfg.annTpl || DEFAULT_ANN_TPL) + "</pre>\nمتغیرها: {name} {amount} {goal} {percent} {current} {target} {link}\n\n«با تأیید» یعنی اول پیش‌نمایش برای تو میاد و با یه دکمه منتشر می‌شه.";
  return { text: t, kb: { inline_keyboard: [
    [mk("off", "خاموش"), mk("confirm", "با تأیید"), mk("auto", "خودکار")],
    [tgBtn("🔗 تنظیم کانال", "s:ch"), tgBtn("✏️ ویرایش قالب", "s:tp")],
    [tgBtn("👁 پیش‌نمایش", "s:pv"), tgBtn("↩️ قالب پیش‌فرض", "s:tr")],
    tgBack("a:set")
  ] } };
}
var CANCEL_KB = { inline_keyboard: [[tgBtn("✖️ لغو", "x:c")]] };
async function adminRoute(env, ctx, data, cq) {
  const P = data.split(":");
  if (data === "a:don") return viewAdminDonate(env, ctx);
  if (P[0] === "a" && P[1] === "hl") return viewHall(env, parseInt(P[2], 10) || 0);
  if (data === "a:hd") return viewHidden(env);
  if (data === "a:it") return viewItems(env);
  if (data === "a:ipn") return viewIpnLog(env);
  if (data === "a:ov") return viewOverlays(env);
  if (data === "a:set") return viewSettings(env);
  if (data === "a:ch") return viewChannel(env);
  if (data === "x:c") {
    await clearPend(env);
    return viewAdminDonate(env, ctx);
  }
  if (data === "a:md") {
    await setPend(env, "md");
    return { text: "➕ <b>ثبت دونیت دستی</b>\n\nاسم و مبلغ رو بفرست، مثلاً:\n<code>Ali - 50$</code>\n<code>علی - 500000</code>\n<code>رضا ۲ میلیون</code>\n\nمبلغ دلاری با نرخ فعلی (" + tgN(rateNow(env)) + ") به تومان تبدیل می‌شه.", kb: CANCEL_KB };
  }
  if (data === "a:ovs") {
    await setPend(env, "ov");
    return { text: "🔗 لینک یا لینک‌های اورلی ریمیت رو بفرست (هر کدوم توی یک خط).", kb: CANCEL_KB };
  }
  if (data === "a:ovr") {
    await saveCfg(env, { goalKey: null, topKey: null, lastKey: null });
    return viewOverlays(env);
  }
  if (P[0] === "h") {
    const idx = parseInt(P[2], 10);
    if (P[1] === "e") return viewHallEntry(env, idx);
    if (P[1] === "u") {
      const snap = await env.STATS_KV.get("tg:hidsnap", "json").catch(() => null) || [];
      const h = await loadHall(env);
      if (snap[idx]) delete h.hidden[snap[idx]];
      await saveHall(env, h);
      return viewHidden(env);
    }
    const name = await hallNameAt(env, idx);
    if (!name) return viewHall(env, 0);
    if (P[1] === "r") {
      await setPend(env, "ren", name);
      return { text: "✏️ اسم جدید برای <b>" + tgEscape(name) + "</b> رو بفرست.\nاگه این اسم از قبل توی لیست باشه، دو تا با هم ادغام و مبلغ‌ها جمع می‌شن.", kb: CANCEL_KB };
    }
    if (P[1] === "a") {
      await setPend(env, "amt", name);
      return { text: "🔢 مبلغ جدید (تومان) برای <b>" + tgEscape(name) + "</b> رو بفرست.\nفعلی: " + tgN((await loadHall(env)).byName[name]), kb: CANCEL_KB };
    }
    if (P[1] === "d") return { text: "🗑 <b>" + tgEscape(name) + "</b> از لیست برترین‌ها حذف بشه؟\nدیگه با دیتای ریمیت هم برنمی‌گرده (از «حذف‌شده‌ها» قابل بازگردانیه).", kb: { inline_keyboard: [[tgBtn("✅ بله، حذف کن", "h:y:" + idx), tgBtn("↩️ نه", "h:e:" + idx)]] } };
    if (P[1] === "y") {
      const h = await loadHall(env);
      delete h.byName[name];
      h.hidden[name] = true;
      await saveHall(env, h);
      return viewHall(env, 0);
    }
  }
  if (P[0] === "md" && (P[1] === "c" || P[1] === "o")) {
    const p = await getPend(env);
    if (!p || p.a !== "mdc") return viewAdminDonate(env, ctx);
    const rows = [[tgBtn("🎯 هدف فعلی", "mg:" + P[1] + ":cur")], [tgBtn("✅ هدف‌های قبلی", "mg:" + P[1] + ":past")], [tgBtn("✖️ لغو", "x:c")]];
    return { text: "این دونیت مربوط به کدوم هدفه؟\n\n👤 <b>" + tgEscape(p.d.name) + "</b> — " + tgN(p.d.amount) + " تومان\n\nاگه «هدف‌های قبلی» رو انتخاب کنی، توی نوار هدف فعلی حساب نمی‌شه و فقط توی برترین‌ها میاد.", kb: { inline_keyboard: rows } };
  }
  if (P[0] === "mg") {
    const p = await getPend(env);
    if (!p || p.a !== "mdc") return viewAdminDonate(env, ctx);
    await clearPend(env);
    await addManual(env, ctx, P[1] === "c" ? "c" : "x", p.d.name, p.d.amount, p.d.usd, P[2]);
    const v = await viewAdminDonate(env, ctx);
    v.text = "✅ ثبت شد: " + tgEscape(p.d.name) + " — " + tgN(p.d.amount) + " تومان\n\n" + v.text;
    return v;
  }
  if (P[0] === "i" && (P[1] === "d" || P[1] === "y")) {
    const st = P[2], id = P.slice(3).join(":");
    if (P[1] === "d") return { text: "🗑 این دونیت حذف بشه؟ مبلغش از نوار و لیست کم می‌شه.", kb: { inline_keyboard: [[tgBtn("✅ بله", "i:y:" + st + ":" + id), tgBtn("↩️ نه", "a:it")]] } };
    const it = await removeItem(env, st, id);
    const v = await viewItems(env);
    if (it) v.text = "✅ حذف شد: " + tgEscape(it.name) + " — " + tgN(it.amount) + "\n\n" + v.text;
    return v;
  }
  if (P[0] === "s") {
    if (P[1] === "ra") {
      await saveCfg(env, { rateMode: "auto" });
      await refreshRate(env, true).catch(() => {
      });
      memoStore.delete("rate");
      return viewSettings(env);
    }
    if (P[1] === "rr") {
      const r = await refreshRate(env, true).catch(() => null);
      memoStore.delete("rate");
      const v = await viewSettings(env);
      if (!r) v.text = "⚠️ گرفتن نرخ از صرافی‌ها ناموفق بود.\n\n" + v.text;
      return v;
    }
    if (P[1] === "rm") {
      await setPend(env, "rate");
      return { text: "✍️ نرخ دلار/تتر رو به تومان بفرست، مثلاً <code>270000</code>", kb: CANCEL_KB };
    }
    if (P[1] === "t") {
      const cfg = await loadCfg(env);
      const k = P[2];
      if (["daily", "weekly", "alerts", "backup"].indexOf(k) !== -1) await saveCfg(env, { [k]: cfg[k] === false });
      return viewSettings(env);
    }
    if (P[1] === "bk") {
      const r = await sendBackup(env);
      const v = await viewSettings(env);
      v.text = (r.ok ? "💾 فایل بکاپ فرستاده شد.\n\n" : "⚠️ بکاپ ناموفق: " + tgEscape(r.description || "") + "\n\n") + v.text;
      return v;
    }
    if (P[1] === "rs") {
      await setPend(env, "restore");
      return { text: "♻️ <b>بازگردانی بکاپ</b>\nفایل JSON بکاپ (همونی که ربات هر روز می‌فرسته) رو برام بفرست. قبل از اعمال، خلاصه‌اش رو نشونت می‌دم.", kb: CANCEL_KB };
    }
    if (P[1] === "dr") {
      await sendTelegram(env, await buildDailyReport(env, ctx));
      return viewSettings(env);
    }
    if (P[1] === "am") {
      const cfg = await loadCfg(env);
      if (P[2] !== "off" && !cfg.channel) {
        const v = await viewChannel(env);
        v.text = "⚠️ اول کانال رو تنظیم کن.\n\n" + v.text;
        return v;
      }
      await saveCfg(env, { annMode: P[2] });
      return viewChannel(env);
    }
    if (P[1] === "ch") {
      await setPend(env, "ch");
      return { text: "🔗 یوزرنیم کانال رو بفرست (مثلاً <code>@your_channel</code>) یا یه پیام از کانال رو برام فوروارد کن.\n\nقبلش ربات رو توی کانال <b>ادمین</b> کن و دسترسی ارسال پیام بده.", kb: CANCEL_KB };
    }
    if (P[1] === "tp") {
      await setPend(env, "tpl");
      return { text: "✏️ قالب جدید رو بفرست. متغیرها:\n{name} {amount} {goal} {percent} {current} {target} {link}\n\nمی‌تونی از <code>&lt;b&gt;</code> برای بولد استفاده کنی.", kb: CANCEL_KB };
    }
    if (P[1] === "tr") {
      await saveCfg(env, { annTpl: null });
      return viewChannel(env);
    }
    if (P[1] === "pv") {
      const text = await annBuild(env, ctx, { name: "نمونه", amount: 500000 });
      await sendTelegram(env, "👁 <b>پیش‌نمایش:</b>\n\n" + text);
      return viewChannel(env);
    }
  }
  if (data === "rs:y") {
    const b = await env.STATS_KV.get("tg:restore", "json").catch(() => null);
    if (!b) return { text: "⚠️ فایل بکاپ منقضی شده؛ دوباره بفرست.", kb: { inline_keyboard: [tgBack("a:set")] } };
    const keys = b.keys || {};
    const before = {};
    let n = 0, skipped = 0;
    // The value of every key that is about to change is kept for 30 days, so a
    // restore can be undone even from the bot.
    for (const k of Object.keys(keys)) {
      if (isSecretKey(k)) {
        skipped++;
        continue;
      }
      try {
        const cur = await env.STATS_KV.get(k);
        // The same rule as the panel: a restore cannot un-pay an order.
        if (k.indexOf(ORDER_KEY_PREFIX) === 0) {
          const guard = restoreOrderValue(cur, keys[k]);
          if (!guard.write) {
            skipped++;
            continue;
          }
        }
        if (cur !== null) before[k] = cur;
        await env.STATS_KV.put(k, keys[k]);
        n++;
      } catch (e) {
      }
    }
    await env.STATS_KV.put(PRE_RESTORE_KEYS_KEY, JSON.stringify({ at: new Date().toISOString(), source: "telegram", keys: before }), { expirationTtl: 2592e3 }).catch(() => null);
    await env.STATS_KV.delete("tg:restore").catch(() => {
    });
    memoStore.clear();
    donateMem = null;
    return { text: "✅ بازگردانی انجام شد: " + n + " کلید از بکاپ " + tgEscape(b.at.slice(0, 16).replace("T", " ")) + " نوشته شد." + (skipped ? "\n🔒 " + skipped + " کلید حساس نوشته نشد." : ""), kb: { inline_keyboard: [tgBack("a:set")] } };
  }
  if (P[0] === "an") {
    const id = P[2];
    const rec = await env.STATS_KV.get("ann:" + id, "json").catch(() => null);
    if (!rec) return { text: "این پیش‌نمایش منقضی شده.", kb: { inline_keyboard: [[tgBtn("🏠 منو", "m")]] } };
    if (P[1] === "x") {
      await env.STATS_KV.delete("ann:" + id).catch(() => {
      });
      return { text: "🗑 رد شد.\n\n" + rec.text, kb: { inline_keyboard: [[tgBtn("🏠 منو", "m")]] } };
    }
    const cfg = await loadCfg(env);
    const r = await tgSendTo(env, cfg.channel, rec.text);
    if (r.ok) await env.STATS_KV.delete("ann:" + id).catch(() => {
    });
    return { text: (r.ok ? "✅ در کانال منتشر شد.\n\n" : "⚠️ انتشار ناموفق: " + tgEscape(r.description || "") + "\n\n") + rec.text, kb: { inline_keyboard: r.ok ? [[tgBtn("🏠 منو", "m")]] : [[tgBtn("🔁 دوباره", "an:p:" + id), tgBtn("🏠 منو", "m")]] } };
  }
  return null;
}
async function handlePendingText(env, ctx, msg) {
  const p = await getPend(env);
  if (!p) return null;
  const text = String(msg.text || "").trim();
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN");
  if (p.a === "md") {
    const m = text.match(/^(.+?)[\s\-–—:|،,]+(\$?\s*[\d۰-۹٠-٩][\d۰-۹٠-٩,.٬]*\s*(?:\$|usdt|usd|دلار|تتر|تومان|ت|هزار|میلیون|k|m)?)\s*$/i);
    const amt = m ? parseAmount(m[2]) : null;
    if (!m || !amt) return { text: "⚠️ متوجه نشدم. مثلاً بفرست: <code>Ali - 50$</code> یا <code>علی - 500000</code>", kb: CANCEL_KB };
    const name = m[1].trim().slice(0, 40);
    const rate = rateNow(env);
    if (amt.usd && !(rate > 0)) return { text: "⚠️ نرخ دلار تنظیم نیست. از تنظیمات نرخ رو مشخص کن.", kb: CANCEL_KB };
    const amount = amt.usd ? Math.round(amt.usd * rate) : amt.toman;
    await setPend(env, "mdc", { name, amount, usd: amt.usd || 0 });
    return { text: "تأیید می‌کنی؟\n👤 <b>" + tgEscape(name) + "</b>\n💰 " + tgN(amount) + " تومان" + (amt.usd ? " ($" + amt.usd + ")" : "") + "\n\nنوع دونیت:", kb: { inline_keyboard: [[tgBtn("⚡ کریپتو", "md:c"), tgBtn("✍️ سایر", "md:o")], [tgBtn("✖️ لغو", "x:c")]] } };
  }
  if (p.a === "ren") {
    const ok = await hallRename(env, p.d, text);
    await clearPend(env);
    const v = await viewHall(env, 0);
    v.text = (ok ? "✅ «" + tgEscape(p.d) + "» → «" + tgEscape(text.slice(0, 40)) + "»\n\n" : "⚠️ تغییری انجام نشد.\n\n") + v.text;
    return v;
  }
  if (p.a === "amt") {
    const a = parseAmount(text);
    if (!a || !a.toman) return { text: "⚠️ یه عدد به تومان بفرست، مثلاً <code>3000000</code>", kb: CANCEL_KB };
    const h = await loadHall(env);
    if (h.byName[p.d] !== void 0) h.byName[p.d] = a.toman;
    await saveHall(env, h);
    await clearPend(env);
    const v = await viewHall(env, 0);
    v.text = "✅ مبلغ «" + tgEscape(p.d) + "» شد " + tgN(a.toman) + "\n\n" + v.text;
    return v;
  }
  if (p.a === "rate") {
    const a = parseAmount(text);
    if (!a || !a.toman || a.toman < 1e4 || a.toman > 1e7) return { text: "⚠️ عدد معتبر به تومان بفرست، مثلاً <code>270000</code>", kb: CANCEL_KB };
    await saveCfg(env, { rateMode: "manual", rateManual: a.toman, rateManualTs: Date.now() });
    await clearPend(env);
    return viewSettings(env);
  }
  if (p.a === "ov") {
    const keys = [];
    for (const line of text.split(/\s+/)) {
      const m = line.match(/key=([^&\s]+)/);
      if (m) keys.push(m[1]);
    }
    if (!keys.length) return { text: "⚠️ لینکی با <code>key=</code> پیدا نکردم. لینک کامل اورلی رو بفرست.", kb: CANCEL_KB };
    const patch = {};
    const lines = [];
    const names = { goalKey: "🎯 هدف", topKey: "🏆 برترین‌ها", lastKey: "🕒 آخرین حامی" };
    for (const k of keys) {
      const c = await classifyOverlay(k, env);
      if (c) {
        patch[c.type] = k;
        lines.push("✅ " + names[c.type] + (c.info ? " " + tgEscape(c.info) : ""));
      } else lines.push("⚠️ تشخیص داده نشد: " + tgEscape(shortKey(k)));
    }
    if (Object.keys(patch).length) await saveCfg(env, patch);
    await clearPend(env);
    const v = await viewOverlays(env);
    v.text = lines.join("\n") + "\n\n" + v.text;
    return v;
  }
  if (p.a === "ch") {
    let chatId = null;
    if (msg.forward_from_chat && msg.forward_from_chat.id) chatId = msg.forward_from_chat.id;
    else if (msg.forward_origin && msg.forward_origin.chat && msg.forward_origin.chat.id) chatId = msg.forward_origin.chat.id;
    else {
      const m = text.match(/(?:t\.me\/|@)?([A-Za-z][A-Za-z0-9_]{3,})/);
      if (/^-100\d+$/.test(text)) chatId = text;
      else if (m) chatId = "@" + m[1];
    }
    if (!chatId) return { text: "⚠️ یوزرنیم کانال (مثلاً @your_channel) رو بفرست یا یه پیام از کانال فوروارد کن.", kb: CANCEL_KB };
    const chat = await tgApi(token, "getChat", { chat_id: chatId });
    if (!chat.ok) return { text: "⚠️ کانال پیدا نشد یا ربات عضوش نیست: " + tgEscape(chat.description || ""), kb: CANCEL_KB };
    const me = await tgApi(token, "getMe", {});
    const mem = me.ok ? await tgApi(token, "getChatMember", { chat_id: chat.result.id, user_id: me.result.id }) : { ok: false };
    const st = mem.ok && mem.result.status;
    const canPost = st === "creator" || st === "administrator" && mem.result.can_post_messages !== false;
    if (!canPost) return { text: "⚠️ ربات توی «" + tgEscape(chat.result.title || "") + "» ادمین نیست یا اجازه‌ی ارسال پیام نداره. ادمینش کن و دوباره بفرست.", kb: CANCEL_KB };
    await saveCfg(env, { channel: String(chat.result.id), channelTitle: chat.result.title || "" });
    await clearPend(env);
    const v = await viewChannel(env);
    v.text = "✅ کانال «" + tgEscape(chat.result.title || "") + "» تنظیم شد.\n\n" + v.text;
    return v;
  }
  if (p.a === "restore") {
    if (!msg.document) return { text: "⚠️ فایل بکاپ رو به‌صورت Document بفرست.", kb: CANCEL_KB };
    const r = await restoreFromDocument(env, msg.document);
    if (r.err) return { text: "⚠️ " + tgEscape(r.err), kb: CANCEL_KB };
    await clearPend(env);
    const ks = Object.keys(r.b.keys);
    return { text: "♻️ <b>خلاصه‌ی بکاپ</b>\n🕒 " + tgEscape(r.b.at.slice(0, 16).replace("T", " ")) + " UTC\n🔑 " + ks.length + " کلید: " + tgEscape(ks.slice(0, 12).join("، ")) + (ks.length > 12 ? "…" : "") + "\n\n⚠️ مقدار فعلی این کلیدها با نسخه‌ی بکاپ جایگزین می‌شه. ادامه می‌دی؟", kb: { inline_keyboard: [[tgBtn("✅ بله، بازگردانی کن", "rs:y"), tgBtn("✖️ لغو", "x:c")]] } };
  }
  if (p.a === "tpl") {
    if (text.length < 5) return { text: "⚠️ قالب خیلی کوتاهه.", kb: CANCEL_KB };
    await saveCfg(env, { annTpl: text.slice(0, 1500) });
    await clearPend(env);
    return viewChannel(env);
  }
  return null;
}
// ===== end admin module =====
// ===== daily backup / restore =====
// ---------- daily backup & restore ----------
// A backup is the whole KV state minus credentials: NoaPay's API key and webhook
// secret live in `noapay:v1`, so the old "copy every key" version emailed them
// to Telegram. src/backup.js owns the list and adds a version and a checksum.
async function buildBackup(env) {
  if (!env || !env.STATS_KV) throw new Error("KV not configured");
  const keys = {};
  let cursor;
  do {
    const l = await env.STATS_KV.list(cursor ? { cursor } : {});
    for (const k of l.keys) {
      if (isSecretKey(k.name)) continue;
      const v = await env.STATS_KV.get(k.name);
      if (v !== null) keys[k.name] = v;
    }
    cursor = l.list_complete ? null : l.cursor;
  } while (cursor);
  return buildBackupDoc(keys);
}
async function sendBackup(env) {
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN"), chat = getEnv(env, "TELEGRAM_CHAT_ID");
  if (!token || !chat || !env.STATS_KV) return { ok: false, description: "not configured" };
  const b = await buildBackup(env);
  const body = JSON.stringify(b);
  const fd = new FormData();
  fd.append("chat_id", chat);
  fd.append("caption", "💾 بکاپ روزانه " + SITE.name + "\n" + Object.keys(b.keys).length + " کلید · " + Math.round(body.length / 1024) + " KB\nبرای بازگردانی: تنظیمات ← بازگردانی بکاپ");
  fd.append("document", new Blob([body], { type: "application/json" }), "devparsi-backup-" + b.at.slice(0, 10) + ".json");
  try {
    const r = await fetch("https://api.telegram.org/bot" + token + "/sendDocument", { method: "POST", body: fd, signal: AbortSignal.timeout(2e4) });
    return await r.json();
  } catch (e) {
    return { ok: false, description: String(e && e.message || e) };
  }
}
async function cronBackup(env) {
  const cfg = await loadCfg(env);
  if (cfg.backup === false) return;
  const now = new Date();
  if (now.getUTCHours() * 60 + now.getUTCMinutes() < 30) return;
  const day = todayUtc();
  const rep = await env.STATS_KV.get("rep:v1", "json").catch(() => null) || {};
  if (rep.backup === day) return;
  rep.backup = day;
  await env.STATS_KV.put("rep:v1", JSON.stringify(rep));
  const r = await sendBackup(env);
  if (!r.ok) await sendTelegram(env, "⚠️ ارسال بکاپ روزانه ناموفق بود: " + tgEscape(r.description || ""));
}
async function restoreFromDocument(env, doc) {
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN");
  if (!doc || doc.file_size > 15e6) return { err: "فایل نامعتبر یا خیلی بزرگه." };
  const f = await tgApi(token, "getFile", { file_id: doc.file_id });
  if (!f.ok) return { err: "دانلود فایل ناموفق بود: " + (f.description || "") };
  const r = await fetch("https://api.telegram.org/file/bot" + token + "/" + f.result.file_path, { signal: AbortSignal.timeout(2e4) });
  let b;
  try {
    b = JSON.parse(await r.text());
  } catch (e) {
    return { err: "این فایل JSON معتبر نیست." };
  }
  const check = await validateBackupDoc(b);
  if (!check.ok) return { err: "این فایل بکاپ معتبر نیست: " + check.error };
  const stored = { app: "aslicode", version: check.doc.version, at: check.doc.at, keys: check.doc.keys, skippedSecrets: check.doc.skippedSecrets };
  await env.STATS_KV.put("tg:restore", JSON.stringify(stored), { expirationTtl: 3600 });
  return { b: stored };
}
async function tgRoute(env, ctx, data) {
  if (data === "m") return { text: TG_MENU_TEXT, kb: TG_MENU };
  if (/^(a|h|md|mg|i|s|an|x|rs):/.test(data)) {
    const ar = await adminRoute(env, ctx, data);
    if (ar) return ar;
  }
  if (data === "f:social") return tgViewSocial(env, true);
  if (data.indexOf("v:") === 0) {
    const v = data.slice(2);
    if (v === "today") return tgViewToday(env);
    if (v === "total") return tgViewTotal(env);
    if (v === "trend") return tgViewTrend(env);
    if (v === "geo") return tgViewGeo(env);
    if (v === "donate") return tgViewDonate(env, ctx);
    if (v === "social") return tgViewSocial(env, false);
    if (v === "media") return tgViewMedia(env);
    if (v === "gb") return tgViewGb(env);
    if (v === "health") return tgViewHealth(env, ctx);
    if (v === "snake") return tgViewSnake(env);
  }
  if (data.indexOf("sd:") === 0 || data.indexOf("sy:") === 0) {
    const ts = data.slice(3);
    const rec = await loadSnake(env);
    const e = rec.board.find((x) => String(x.ts) === ts);
    const back = { inline_keyboard: [[tgBtn("🐍 رکوردداران", "v:snake"), tgBtn("🏠 منو", "m")]] };
    if (!e) return { text: "این رکورد دیگه وجود نداره.", kb: back };
    if (data.indexOf("sd:") === 0) {
      return { text: "🗑 این رکورد حذف بشه؟\n\n👤 <b>" + tgEscape(e.name) + "</b> — " + e.score, kb: { inline_keyboard: [[tgBtn("✅ بله، حذف کن", "sy:" + ts), tgBtn("↩️ نه", "v:snake")]] } };
    }
    rec.board = rec.board.filter((x) => String(x.ts) !== ts);
    await env.STATS_KV.put(SNAKE_KEY, JSON.stringify(rec));
    memoStore.delete("snake");
    return { text: "✅ رکورد حذف شد.", kb: back };
  }
  if (data.indexOf("gd:") === 0 || data.indexOf("gy:") === 0) {
    const id = data.slice(3);
    let msgs = [];
    if (env.STATS_KV) {
      try {
        msgs = await env.STATS_KV.get(GUESTBOOK_KEY, "json") || [];
      } catch (e) {
      }
    }
    const m = msgs.find((x) => x.id === id);
    if (!m) return { text: "این پیام دیگه وجود نداره.", kb: { inline_keyboard: [[tgBtn("💬 یادگاری", "v:gb"), tgBtn("🏠 منو", "m")]] } };
    if (data.indexOf("gd:") === 0) {
      return {
        text: "🗑 این پیام حذف بشه؟\n\n👤 <b>" + tgEscape(m.name) + "</b>\n" + tgEscape(tgCut(m.text, 300)),
        kb: { inline_keyboard: [[tgBtn("✅ بله، حذف کن", "gy:" + id), tgBtn("↩️ نه", "v:gb")]] }
      };
    }
    await env.STATS_KV.put(GUESTBOOK_KEY, JSON.stringify(msgs.filter((x) => x.id !== id)));
    memoStore.delete("gb");
    return { text: "✅ پیام حذف شد.", kb: { inline_keyboard: [[tgBtn("💬 یادگاری", "v:gb"), tgBtn("🏠 منو", "m")]] } };
  }
  return { text: TG_MENU_TEXT, kb: TG_MENU };
}
var TG_CMD_ROUTE = { "/admin": "a:don", "/settings": "a:set", "/start": "m", "/menu": "m", "/today": "v:today", "/stats": "v:today", "/donate": "v:donate", "/social": "v:social", "/guestbook": "v:gb", "/health": "v:health" };
async function processTelegramUpdate(env, ctx, u) {
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN");
  const chat = getEnv(env, "TELEGRAM_CHAT_ID");
  const cq = u.callback_query;
  const msg = u.message;
  const chatId = cq ? cq.message && cq.message.chat && cq.message.chat.id : msg && msg.chat && msg.chat.id;
  if (chatId === void 0 || chatId === null) return;
  if (String(chatId) !== chat) {
    if (cq) await tgApi(token, "answerCallbackQuery", { callback_query_id: cq.id, text: "⛔ دسترسی نداری", show_alert: true });
    else await tgApi(token, "sendMessage", { chat_id: chatId, text: "⛔ دسترسی نداری.\nشناسه‌ی این چت: " + chatId });
    return;
  }
  if (cq) {
    await tgApi(token, "answerCallbackQuery", { callback_query_id: cq.id });
    let view;
    try {
      view = await tgRoute(env, ctx, cq.data || "");
    } catch (e) {
      view = { text: "⚠️ خطا: " + tgEscape(String(e && e.message || e)), kb: TG_MENU };
    }
    await tgApi(token, "editMessageText", {
      chat_id: chatId,
      message_id: cq.message.message_id,
      text: view.text.slice(0, 4e3),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: view.kb
    });
    return;
  }
  if (msg && (typeof msg.text === "string" || msg.forward_from_chat || msg.forward_origin || msg.document)) {
    if (typeof msg.text !== "string") msg.text = msg.caption || "";
    const cmd = msg.text.trim().split(/\s+/)[0].split("@")[0].toLowerCase();
    const route = TG_CMD_ROUTE[cmd] || "m";
    let view;
    try {
      if (cmd === "/cancel") {
        await clearPend(env);
        view = { text: "✖️ لغو شد.", kb: TG_MENU };
      } else if (cmd.charAt(0) !== "/") {
        view = await handlePendingText(env, ctx, msg);
      }
      if (!view) view = await tgRoute(env, ctx, route);
    } catch (e) {
      view = { text: "⚠️ خطا: " + tgEscape(String(e && e.message || e)), kb: TG_MENU };
    }
    await tgApi(token, "sendMessage", {
      chat_id: chatId,
      text: view.text.slice(0, 4e3),
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: view.kb
    });
  }
}
async function handleTelegramWebhook(request, env, ctx) {
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN");
  if (!token || !getEnv(env, "TELEGRAM_CHAT_ID")) return new Response("not configured", { status: 503 });
  const given = request.headers.get("x-telegram-bot-api-secret-token") || "";
  if (!safeEqual(given, await tgWebhookSecret(token))) return new Response("forbidden", { status: 403 });
  let update;
  try {
    update = await request.json();
  } catch (e) {
    return new Response("bad json", { status: 400 });
  }
  ctx.waitUntil(processTelegramUpdate(env, ctx, update).catch(() => {
  }));
  return new Response("ok");
}
async function handleTelegramSetup(request, env) {
  const pass = getEnv(env, "STATS_PASSWORD");
  if (!pass || !basicAuthOk(request, pass)) {
    return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": 'Basic realm="telegram setup"' } });
  }
  // Setting or removing the webhook is a state change with a side effect on
  // the bot. A GET from a prefetcher or a cross-site image must not run it.
  if (request.method !== "POST") {
    return new Response("Use POST with Basic auth (add confirm=1 to remove the webhook).", { status: 405, headers: { allow: "POST" } });
  }
  if (crossSite(request)) return new Response("Forbidden", { status: 403 });
  const token = getEnv(env, "TELEGRAM_BOT_TOKEN");
  const chat = getEnv(env, "TELEGRAM_CHAT_ID");
  if (!token || !chat) return json({ ok: false, error: "TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is not set" }, "no-store", 2);
  const url = new URL(request.url);
  if (url.searchParams.has("remove")) {
    // Removing the webhook is a state change: POST only, from this site, and
    // only with an explicit confirmation. Pending updates are kept.
    if (url.searchParams.get("confirm") !== "1") return json({ ok: false, error: "add confirm=1 to remove the webhook" }, "no-store", 2);
    return json({ removed: await tgApi(token, "deleteWebhook", { drop_pending_updates: false }) }, "no-store", 2);
  }
  const hook = await tgApi(token, "setWebhook", {
    // The public address comes from the config, not from the request Host.
    url: (SEO_SITE || url.origin) + "/api/telegram-webhook",
    secret_token: await tgWebhookSecret(token),
    allowed_updates: ["message", "callback_query"],
    drop_pending_updates: false
  });
  const cmds = await tgApi(token, "setMyCommands", { commands: TG_COMMANDS });
  const info = await tgApi(token, "getWebhookInfo", {});
  const menu = hook.ok ? await sendTelegram(env, TG_MENU_TEXT, TG_MENU) : null;
  return json({ webhook: hook, commands: cmds, menuSent: menu, info: info.result || info }, "no-store", 2);
}
var GUESTBOOK_KEY = "guestbook:v1";
async function handleGetGuestbook(env, url) {
  let msgs = [];
  if (env.STATS_KV) {
    try {
      msgs = await memo("gb", 15e3, async () => await env.STATS_KV.get(GUESTBOOK_KEY, "json") || []);
    } catch (e) {
    }
  }
  const total = msgs.length;
  const q = url ? url.searchParams : null;
  const rawLimit = q ? parseInt(q.get("limit"), 10) : NaN;
  // Cursor pagination is offered beside offset: the cursor is opaque to the
  // client, so the storage order can change without breaking a paging loop.
  const cursor = q ? (q.get("cursor") || "") : "";
  const cursorOffset = /^g1:(\d+)$/.test(cursor) ? parseInt(cursor.slice(3), 10) : NaN;
  const rawOffset = q ? parseInt(q.get("offset"), 10) : NaN;
  const limit = isNaN(rawLimit) ? total : Math.min(100, Math.max(1, rawLimit));
  const offset = !isNaN(cursorOffset) ? cursorOffset : isNaN(rawOffset) ? 0 : Math.max(0, rawOffset);
  const page = msgs.slice(offset, offset + limit);
  const headers = {
    "content-type": "application/json",
    "x-total-count": String(total),
    "x-page-limit": String(limit),
    "x-page-offset": String(offset)
  };
  const links = [];
  const base = url ? seoBase(url) + url.pathname : "";
  if (base && offset + limit < total) links.push('<' + base + '?limit=' + limit + '&cursor=g1:' + (offset + limit) + '>; rel="next"');
  if (base && offset > 0) links.push('<' + base + '?limit=' + limit + '&cursor=g1:' + Math.max(0, offset - limit) + '>; rel="prev"');
  if (links.length) headers.link = links.join(", ");
  if (offset + limit < total) headers["x-next-cursor"] = "g1:" + (offset + limit);
  return new Response(JSON.stringify(page), { headers });
}
async function handlePostGuestbook(request, env, ctx) {
  // A message is public state; a form on another origin must not write one.
  if (crossSite(request)) return new Response("Forbidden", { status: 403 });
  if (await overLimit(request, env, "gb", 3, 6e5)) return tooMany();
  if (!env.STATS_KV) return new Response(JSON.stringify({ error: "KV not configured" }), { status: 500 });
  // Idempotency-Key: a retried POST with the same key returns the first result
  // instead of writing a second message. Keys live for 24h.
  const idemRaw = (request.headers.get("idempotency-key") || "").trim().slice(0, 128);
  const idemKey = idemRaw ? "idem:gb:" + idemRaw : "";
  if (idemKey) {
    try {
      const prev = await env.STATS_KV.get(idemKey);
      if (prev) return new Response(prev, { headers: { "content-type": "application/json", "idempotent-replayed": "true" } });
    } catch (e) {
    }
  }
  try {
    let data;
    try {
      data = await readLimitedJson(request, 8 * 1024);
    } catch (err) {
      const tooLarge = err instanceof BodyTooLargeError;
      return new Response(JSON.stringify({ error: tooLarge ? "Message too large (max 8 KB)" : "Invalid request" }), {
        status: tooLarge ? 413 : 400,
        headers: { "content-type": "application/json", "cache-control": "no-store" }
      });
    }
    if (maxDepth(data, 6) > 6) return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400 });
    let name = (data.name || "Anonymous").toString().slice(0, 30).trim();
    let text = (data.text || "").toString().slice(0, 300).trim();
    if (!text) return new Response(JSON.stringify({ error: "Message cannot be empty" }), { status: 400 });
    // Serialized inside the isolate and re-read inside the lock, so two visitors
    // posting together do not overwrite each other's message.
    const msgId = await withKvLock(env, "gb", async (lock) => {
      let msgs = (await env.STATS_KV.get(GUESTBOOK_KEY, "json")) || [];
      if (!Array.isArray(msgs)) msgs = [];
      const id = Date.now().toString() + Math.floor(Math.random() * 1e3);
      msgs.unshift({ id, name, text, date: new Date().toISOString() });
      // A holder whose lease expired must not overwrite a newer write.
      await lock.assert();
      await env.STATS_KV.put(GUESTBOOK_KEY, JSON.stringify(msgs.slice(0, 100)));
      return id;
    });
    if (idemKey) {
      try {
        await env.STATS_KV.put(idemKey, JSON.stringify({ success: true }), { expirationTtl: 86400 });
      } catch (e) {
      }
    }
    memoStore.delete("gb");
    notifyTelegram(
      env,
      ctx,
      "💬 <b>New guestbook message</b>\n👤 " + tgEscape(name || "Anonymous") + "\n\n" + tgEscape(text),
      { inline_keyboard: [[{ text: "🗑 حذف این پیام", callback_data: "gd:" + msgId }, { text: "🏠 منو", callback_data: "m" }]] }
    );
    return new Response(JSON.stringify({ success: true }), { headers: { "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ error: "Invalid request" }), { status: 400 });
  }
}
async function handleDeleteGuestbook(request, env) {
  if (crossSite(request)) return new Response("Forbidden", { status: 403 });
  const pass = getEnv(env, "STATS_PASSWORD");
  if (!pass || !basicAuthOk(request, pass)) return new Response("Unauthorized", { status: 401 });
  try {
    const data = await request.json();
    const id = data.id;
    if (!id) return new Response("Missing id", { status: 400 });
    await withKvLock(env, "gb", async () => {
      let msgs = (await env.STATS_KV.get(GUESTBOOK_KEY, "json")) || [];
      if (!Array.isArray(msgs)) msgs = [];
      await env.STATS_KV.put(GUESTBOOK_KEY, JSON.stringify(msgs.filter((m) => m.id !== id)));
    });
    memoStore.delete("gb");
    return new Response(JSON.stringify({ success: true }), { headers: { "content-type": "application/json" } });
  } catch (e) {
    return new Response("Error", { status: 400 });
  }
}
var CRYPTO_KEY = "crypto:v1";
async function hmacSha512Hex(secret, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// One bounded record per inbound IPN, written under the durable lock so two
// simultaneous notifications cannot drop each other's row. This is the history
// the admin panel and the bot read; a failed write is logged but never changes
// the answer the provider receives.
async function ipnLog(env, entry) {
  try {
    const record = storedIpnEntry(entry);
    await withKvLock(env, "ipnlog", async (lock) => {
      let list = [];
      try {
        list = (await env.STATS_KV.get(IPN_HISTORY_KEY, "json")) || [];
      } catch (e) {
        list = [];
      }
      const arr = Array.isArray(list) ? list : [];
      arr.unshift(record);
      await lock.assert();
      await env.STATS_KV.put(IPN_HISTORY_KEY, JSON.stringify(arr.slice(0, IPN_HISTORY_MAX)));
    });
  } catch (e) {
    console.error(JSON.stringify({ event: "ipn.log_failed", message: String((e && e.message) || e).slice(0, 160) }));
  }
}
// Rebuilds the public crypto summary from an already-durable credit. It is
// idempotent on the provider payment id, so a retried webhook repairs a missing
// row instead of adding the amount a second time.
async function rememberCryptoCredit(env, credit) {
  const id = String(credit.id || "");
  const name = String(credit.name || "Anonymous");
  const toman = Math.round(Number(credit.toman) || 0);
  const usd = Number(credit.usd) || 0;
  if (!(toman > 0)) throw new Error("refusing to record a non-positive credit");
  return withKvLock(env, "crypto", async (lock) => {
    const rec = (await env.STATS_KV.get(CRYPTO_KEY, "json").catch(() => null)) || {};
    const c = {
      total: Number(rec.total) || 0,
      byName: rec.byName && typeof rec.byName === "object" ? rec.byName : {},
      last: rec.last || null,
      ids: Array.isArray(rec.ids) ? rec.ids : [],
      items: Array.isArray(rec.items) ? rec.items : []
    };
    if (id && c.ids.indexOf(id) !== -1) return { duplicate: true };
    if (id) c.ids = c.ids.concat(id).slice(-300);
    c.total = c.total + toman;
    c.byName[name] = (Number(c.byName[name]) || 0) + toman;
    const names = Object.keys(c.byName);
    if (names.length > 60) {
      const keep = names.sort((a, b) => c.byName[b] - c.byName[a]).slice(0, 50);
      const slim = {};
      for (const k of keep) slim[k] = c.byName[k];
      c.byName = slim;
    }
    c.last = { name, amount: toman, ts: Date.now() };
    c.items = [{ id: "p" + id, name, amount: toman, usd, ts: Date.now(), src: "ipn" }].concat(c.items).slice(0, 40);
    await lock.assert();
    await env.STATS_KV.put(CRYPTO_KEY, JSON.stringify(c));
    return { duplicate: false };
  });
}
async function handleNowPaymentsIpn(request, env, ctx) {
  const secret = getEnv(env, "NOWPAYMENTS_IPN_SECRET");
  if (!secret || !env.STATS_KV) {
    // An unconfigured endpoint refuses real payments with 503. Record that
    // state wherever it can be read, so the panel and the owner's Telegram show
    // it exactly like a rejected signature instead of only Cloudflare logs.
    const why = env && env.STATS_KV ? "NOWPAYMENTS_IPN_SECRET is not set" : "STATS_KV is not bound";
    if (env && env.STATS_KV) await ipnLog(env, { r: "not_configured", why });
    notifyTelegram(
      env,
      ctx,
      "⚠️ <b>NOWPayments IPN not recorded: the endpoint is not configured</b>\n" +
        tgEscape(why) +
        "\nPayments are answered 503 and stay uncredited until this is fixed."
    );
    return new Response("not configured", { status: 503 });
  }
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { allow: "POST" } });
  let body;
  try {
    body = await readLimitedJson(request, NOWPAYMENTS_MAX_BODY);
  } catch (e) {
    const status = e instanceof BodyTooLargeError ? 413 : 400;
    await ipnLog(env, { r: status === 413 ? "too_large" : "bad_json" });
    return new Response(status === 413 ? "too large" : "bad json", { status });
  }
  if (maxDepth(body, 8) > 8) {
    await ipnLog(env, { r: "too_deep" });
    return new Response("bad json", { status: 400 });
  }
  // Recorded on every row so the panel shows which currency an event carried.
  const cur = String((body && body.price_currency) || "").trim().toUpperCase().slice(0, 8);
  const given = (request.headers.get("x-nowpayments-sig") || "").trim().toLowerCase();
  // Both documented bases (recursively sorted, and the top-level key-list form)
  // in each supported escaping: see src/payments.js.
  const variants = signatureCandidates(body);
  let sigOk = false;
  if (given && NOWPAYMENTS_SIGNATURE.test(given)) {
    for (const v of variants) {
      if (safeEqual(given, await hmacSha512Hex(secret, v))) { sigOk = true; break; }
    }
  }
  const looksReal = !!(body && body.payment_id);
  if (!sigOk) {
    if (looksReal) {
      await ipnLog(env, { r: "bad_sig", id: String(body.payment_id), st: String(body.payment_status || ""), hasSig: !!given, cur, why: given ? "signature mismatch" : "missing signature" });
      notifyTelegram(env, ctx, "⚠️ <b>NOWPayments IPN rejected: bad signature</b>\nCheck that NOWPAYMENTS_IPN_SECRET matches the IPN secret in the NOWPayments dashboard.\nPayment: " + tgEscape(String(body.payment_id)));
    }
    return new Response("bad signature", { status: 401 });
  }
  // Every rule that decides whether this payload may be credited lives in
  // src/payments.js: payment id shape, status, USD price currency, amount range.
  const decision = nowPaymentsDecision(body);
  if (decision.action === "ignore") {
    await ipnLog(env, { r: "ignored", id: decision.id, st: decision.status, cur });
    return json({ ok: true, ignored: decision.status }, "no-store");
  }
  if (decision.action === "reject") {
    // A signed payload that cannot be credited is a real problem: record it and
    // tell the owner, but answer 200 so a broken payload is not retried forever.
    await ipnLog(env, { r: "rejected", id: decision.id || "", st: String(body.payment_status || ""), cur, why: decision.reason });
    notifyTelegram(
      env,
      ctx,
      "⚠️ <b>Crypto payment NOT added to the bar</b>\n" + tgEscape(decision.reason) + "\nPayment: " + tgEscape(decision.id || "unknown")
    );
    return json({ ok: true, counted: false, reason: decision.reason }, "no-store");
  }
  const id = decision.id, usd = decision.usd, name = decision.name;
  await loadRate(env);
  const rate = rateNow(env);
  if (!(rate > 0)) {
    notifyTelegram(
      env,
      ctx,
      "⚠️ <b>Crypto payment received but NOT added to the bar</b>\nUSD_TO_TOMAN is not set.\nPayment: " + tgEscape(id)
    );
    await ipnLog(env, { r: "no_rate", id, st: "finished", cur, why: "USD_TO_TOMAN is not set" });
    return json({ ok: true, counted: false }, "no-store");
  }
  const toman = Math.round(usd * rate);
  // The durable financial record is written first and carries the provider id as
  // its event id, so two concurrent or retried notifications can never double
  // credit. A failure here is returned as 503/500 on purpose: the provider will
  // retry, and the retry is safe.
  let credit;
  try {
    credit = await ledgerAdd(env, toman, null, "np:" + id);
  } catch (e) {
    await ipnLog(env, { r: "ledger_failed", id, st: "finished", cur, usd, toman, why: String(e && e.message || e).slice(0, 120) });
    notifyTelegram(env, ctx, "⚠️ <b>Crypto payment could not be recorded</b>\nThe ledger write failed and the provider will retry.\nPayment: " + tgEscape(id));
    return new Response("retry", { status: 500, headers: { "cache-control": "no-store" } });
  }
  try {
    await rememberCryptoCredit(env, { id, name, toman, usd });
  } catch (e) {
    // The money is already durable; the bar is only a view of it. Ask for a
    // retry so the view is repaired, without crediting again.
    await ipnLog(env, { r: "view_failed", id, st: "finished", cur, usd, toman, why: "provider will retry the summary update" });
    console.error(JSON.stringify({ event: "ipn.view_failed", message: String(e && e.message || e).slice(0, 200) }));
    return new Response("retry", { status: 500, headers: { "cache-control": "no-store" } });
  }
  donateMem = null;
  if (credit && credit.duplicate) {
    await ipnLog(env, { r: "duplicate", id, st: "finished", cur, toman, why: "already credited" });
    return json({ ok: true, duplicate: true }, "no-store");
  }
  ctx.waitUntil(announceDonation(env, ctx, { name, amount: toman, crypto: true }).catch(() => {
  }));
  await ipnLog(env, { r: "counted", id, st: "finished", cur, usd, toman });
  donateMem = null;
  const fmtN = (n) => Number(n || 0).toLocaleString("en-US");
  notifyTelegram(
    env,
    ctx,
    "⚡ <b>New crypto support!</b>\n$" + usd.toFixed(2) + " ≈ " + fmtN(toman) + " Toman\n👤 " + tgEscape(name) + (body.pay_currency ? "\n🪙 " + tgEscape(String(body.pay_currency).toUpperCase()) : "")
  );
  return json({ ok: true, counted: true }, "no-store");
}
function mergeCrypto(data, c, base) {
  if (!c || !c.total) return data;
  const out = Object.assign({}, data);
  out.current = (data.current || 0) + Math.max(0, c.total - (base || 0));
  out.percent = out.goal > 0 ? parseFloat((out.current / out.goal * 100).toFixed(1)) : data.percent;
  const list = (data.top || []).map((t) => ({ name: t.name, amount: t.amount }));
  for (const k of Object.keys(c.byName || {})) list.push({ name: k, amount: c.byName[k], crypto: true });
  out.top = list.sort((a, b) => b.amount - a.amount).slice(0, 3);
  if (c.last && c.last.ts > (data.lastAt || 0)) out.last = { name: c.last.name, amount: c.last.amount, crypto: true };
  return out;
}
var donateMem = null;
var faDigits = (s) => String(s).replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[٬،]/g, ",");
function flattenJson(j) {
  const out = [];
  (function walk(o) {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== "object") return;
    const ks = Object.keys(o);
    const pick = (re) => ks.find((k) => re.test(k) && o[k] !== null && typeof o[k] !== "object");
    const n = pick(/name|donor|user|nick|supporter/i), a = pick(/amount|price|sum|value|total/i);
    const cur = pick(/current|raised|collected|received|paid|donated/i), g = pick(/goal|target|goalamount/i);
    const title = pick(/title|goalname/i);
    if (g && cur) out.push((o[title] || o.name ? (o[title] || o.name) + ": " : "") + o[cur] + " / " + o[g]);
    else if (n && a) out.push(o[n] + " " + o[a]);
    ks.forEach((k) => walk(o[k]));
  })(j);
  return out.join("\n");
}
async function fetchReymitOverlay(url, env) {
  if (!url) return null;
  let key = "";
  const m = String(url).match(/key=([^&]+)/);
  if (m) key = m[1];
  else if (!url.includes("/") && !url.includes("?")) key = url.trim();
  if (!key) return null;
  // REYMIT_PROXY (optional): a mirror of https://reymit.ir on a server inside Iran, tried first
  const proxy = env ? getEnv(env, "REYMIT_PROXY").replace(/\/+$/, "") : "";
  const endpoints = [proxy, "https://reymit.ir"].filter(Boolean).map((b) => b + "/overlay/data.php?NWSL=1&key=" + key + "&md5sum=0&md5overlaydata=0&startedat=0&lastupdate=0");
  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        headers: {
          "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          "Accept": "application/json, text/javascript, */*; q=0.01",
          "Accept-Language": "fa,en;q=0.8",
          "Referer": "https://reymit.ir/overlay/?key=" + key,
          "X-Requested-With": "XMLHttpRequest"
        },
        signal: AbortSignal.timeout(5e3)
      });
      if (!res.ok) continue;
      const text = await res.text();
      if (!text || !text.trim()) continue;
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === "object") {
          return { json: parsed, raw: text };
        }
      } catch (err) {
      }
      return { html: text, raw: text };
    } catch (e) {
    }
  }
  return null;
}
function parseGoal(t) {
  const n = (s) => parseInt(String(s).replace(/,/g, ""), 10);
  const m = t.match(/(?:(.+?):\s*)?([\d,]{1,15})\s*(?:\/|از|of)\s*([\d,]{1,15})/);
  if (m && n(m[3]) > 0) {
    return { title: m[1] ? m[1].trim() : "", current: n(m[2]), goal: n(m[3]) };
  }
  const m2 = t.match(/([\d,]{1,15})\s*(?:\/|از|of)\s*([\d,]{1,15})/);
  return m2 && n(m2[2]) > 0 ? { title: "", current: n(m2[1]), goal: n(m2[2]) } : null;
}
function parsePairs(t) {
  const out = [];
  let prev = "";
  const clean = (s) => s.replace(/[\s:\-–—|]+$/, "").trim().slice(0, 40);
  for (const line of t.split("\n")) {
    let m = line.match(/^([\d,]{3,15})\s*(?:تومان|ریال|toman|IRT)?$/i);
    if (m && prev) {
      out.push({ name: clean(prev), amount: +m[1].replace(/,/g, "") });
      prev = "";
      continue;
    }
    m = line.match(/^(\D.{0,58}?)[\s:\-–—|]+([\d,]{3,15})\s*(?:تومان|ریال|toman|IRT)?(?:\s.*)?$/i);
    if (m) {
      out.push({ name: clean(m[1]), amount: +m[2].replace(/,/g, "") });
      prev = "";
      continue;
    }
    prev = line;
  }
  return out.filter((p) => p.name && p.amount > 0);
}
function reymitAmt(t, env) {
  if (!t || typeof t !== "object") return 0;
  const ra = t.real_amount;
  const rawV = ra != null && ra !== "" && String(ra) !== "0" ? ra : t.amount;
  const s = faDigits(String(rawV == null ? "" : rawV)).replace(/,/g, "");
  const m = s.match(/\d+(?:\.\d+)?/);
  const num = m ? parseFloat(m[0]) : 0;
  if (!(num > 0)) return 0;
  const hint = [t.currency, t.currency_type, t.cur, t.unit, t.symbol, t.pay_currency, t.gateway, t.method, t.type, rawV, t.amount].filter((x) => x != null && typeof x !== "object").join(" ").toLowerCase();
  const rate = rateNow(env);
  const isToman = /toman|irt|irr|rial|تومان|ریال/.test(hint);
  const isUsd = /usd|\$|dollar|paypal|usdt|tether|crypto|دلار/.test(hint);
  const maxEnv = env ? getEnv(env, "REYMIT_USD_MAX") : void 0;
  const usdMax = maxEnv !== void 0 && maxEnv !== "" ? parseFloat(maxEnv) || 0 : 1e3;
  if (rate > 0 && !isToman && (isUsd || num < usdMax)) return Math.round(num * rate);
  return Math.round(num);
}
// Support progress comes from Daramet only, automatically: the raised total,
// the donation count and the campaign goal. No manual entry, no admin panel,
// no extra sources added on top. If Daramet is briefly unreachable the last
// value read from it is shown, so the bar never jumps to zero for a visitor.
async function getDonate(env, ctx, debug, ttl) {
  const now = Date.now();
  if (!DONATE_ON) {
    return { data: { title: "", goal: 0, current: 0, percent: 0, updatedAt: "", stale: false, unavailable: true, top: [], last: null, lastAt: 0, count: 0, dm: null, link: "" }, raw: {}, errors: {}, parts: {}, fetchOk: false };
  }
  if (!debug && donateMem && donateMem.data && now - donateMem.ts < (ttl || 3e4)) {
    return { data: donateMem.data, raw: {}, errors: {}, parts: donateMem.parts || {}, fetchOk: donateMem.fetchOk, reymitOn: false };
  }
  const dm = DM_ON ? await darametStats() : null;
  let cached = null;
  if (env && env.STATS_KV) {
    try {
      cached = await env.STATS_KV.get("daramet:last:v1", "json");
    } catch (e) {
    }
  }
  const prev = cached && typeof cached === "object" ? cached : {};
  const adminGoal = await getDonateGoal(env);
  // Keep the last valid reading when Daramet fails; never invent a total.
  const data = mergeDaramet(dm, prev, { adminGoal, fallbackGoal: DONATE.goal, fallbackTitle: DONATE_TITLE, link: DM_LINK || DONATE_URL });
  if (env && env.STATS_KV && dm) {
    const put = env.STATS_KV.put("daramet:last:v1", JSON.stringify({ total: data.current, goal: data.goal, count: data.count, title: data.title, dm: data.dm, saved: new Date().toISOString() })).catch(() => {
    });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(put);
    else await put;
  }
  donateMem = { data, ts: now, parts: { daramet: data.current }, fetchOk: !!dm };
  return { data, reymitOn: false, fetchOk: !!dm, parts: { daramet: data.current }, raw: {}, errors: {} };
}
async function handleGetDonateStats(request, env, ctx) {
  try {
    const url = new URL(request.url);
    if (url.searchParams.has("debug")) {
      const pass = getEnv(env, "STATS_PASSWORD");
      if (!pass || !basicAuthOk(request, pass)) {
        return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": 'Basic realm="debug"' } });
      }
      const res2 = await getDonate(env, ctx, true);
      const cut = (x) => typeof x === "string" ? x.slice(0, 1500) : JSON.stringify(x || "").slice(0, 1500);
      return json({
        data: res2.data,
        errors: res2.errors,
        rawText: {
          goal: cut(res2.raw && res2.raw.goal),
          top: cut(res2.raw && res2.raw.top),
          last: cut(res2.raw && res2.raw.last)
        }
      }, "no-store", 2);
    }
    const live = url.searchParams.has("live");
    const res = await getDonate(env, ctx, false, live ? 6e3 : 3e4);
    return json(res.data, live ? "no-store" : "public, max-age=20");
  } catch (err) {
    return json({
      title: DONATE_TITLE,
      goal: 0,
      current: 0,
      percent: 0,
      top: [],
      last: null,
      link: DONATE_URL,
      error: String(err && err.message || err)
    }, "no-store");
  }
}
// Browsers send the saved Basic password on cross-site requests too, so check where the call came from.
function handleRobots(url) {
  const base = seoBase(url);
  // Prefix, not `/admin/`: `/admin` itself (and `/admin/content.json`) must be
  // covered too. The panel also sends `noindex, nofollow` on every response.
  const closed = "Disallow: /api/\nDisallow: /stats\nDisallow: /admin\n";
  const ai = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "PerplexityBot", "ClaudeBot", "Google-Extended", "Bingbot"];
  const body = "User-agent: *\nAllow: /\n" + closed + "Disallow: /overlay\nDisallow: /go/\nDisallow: /thumb/\nDisallow: /f/\n\n" +
    "# Answer engines and AI assistants may read the public page (GEO)\n" +
    ai.map((u) => "User-agent: " + u + "\nAllow: /\n" + closed).join("\n") +
    "\nSitemap: " + base + "/sitemap.xml\n" +
    "Schemamap: " + base + "/schemamap.xml\n";
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
function handleSecurityTxt(url) {
  if (!SITE.securityContact) return notFoundResponse(url.pathname);
  const exp = new Date(Date.now() + 365 * 864e5).toISOString().replace(/\.\d+Z$/, "Z");
  const body = "Contact: " + SITE.securityContact + "\nExpires: " + exp + "\nPreferred-Languages: " + LANGS.join(", ") + "\nCanonical: " + url.origin + "/.well-known/security.txt\n";
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
// NLWeb Schema Feeds: /schemamap.xml lists the feeds, /feeds/schema.jsonl is one
// schema.org node per line. Both are generated, never edited by hand.
function handleSchemaMap(url) {
  const base = seoBase(url);
  const day = SEO_UPDATED || new Date().toISOString().slice(0, 10);
  const body = '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:sf="https://schema.org/schemas/schemafeed/0.1">\n' +
    "  <url><loc>" + escHtml(base) + "/feeds/schema.jsonl</loc><lastmod>" + escHtml(day) + "</lastmod><sf:contentType>structuredData/schema.org</sf:contentType></url>\n" +
    "  <url><loc>" + escHtml(base) + "/blog/feed.xml</loc><lastmod>" + escHtml(day) + "</lastmod><sf:contentType>structuredData/rss</sf:contentType></url>\n" +
    "</urlset>\n";
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
function handleSchemaFeed(url) {
  const base = seoBase(url);
  const nodes = [
    { "@context": "https://schema.org", "@type": "Person", "@id": base + "/#person", name: "Arshia Mohebi", alternateName: ["DevParsi", "عرشیا محبی", "Argneshin", "Arg Neshin"], url: base + "/", sameAs: seoSameAs() },
    { "@context": "https://schema.org", "@type": "WebSite", "@id": base + "/#site", name: SITE.name, url: base + "/", inLanguage: ["fa-IR", "en"], publisher: { "@id": base + "/#person" } },
    { "@context": "https://schema.org", "@type": "ProfilePage", "@id": base + "/#page", url: base + "/", mainEntity: { "@id": base + "/#person" }, inLanguage: "fa-IR" },
    { "@context": "https://schema.org", "@type": "CollectionPage", "@id": base + "/shop#page", url: base + "/shop", name: "Shop — " + SITE.name, description: "Digital products and services priced in Toman, paid by NoaPay invoice or on each product's own store page.", inLanguage: ["fa-IR", "en"], isPartOf: { "@id": base + "/#site" }, about: { "@id": base + "/#person" } }
  ];
  const body = nodes.map((n) => JSON.stringify(n)).join("\n") + "\n";
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
async function handleSitemap(url, env) {
  const base = seoBase(url);
  const day = SEO_UPDATED || new Date().toISOString().slice(0, 10);
  const pages = LANGS.map((l) => ({ l, href: base + (l === DEFAULT_LANG ? "/" : "/?lang=" + l) }));
  const prose = ["about", "projects", "blog", "shop", "entities", "developers", "contact", "privacy"];
  const proseUrls = [];
  for (const slug of prose) {
    for (const l of LANGS) {
      proseUrls.push({ l, href: pageUrlFor(base, slug, l), slug });
    }
  }
  const def = pages.filter((p) => p.l === DEFAULT_LANG)[0] || pages[0];
  const alts = pages.map((p) => '    <xhtml:link rel="alternate" hreflang="' + escHtml(seoLangTag(p.l)) + '" href="' + escHtml(p.href) + '"/>').join("\n") +
    '\n    <xhtml:link rel="alternate" hreflang="x-default" href="' + escHtml(def.href) + '"/>';
  const rows = pages.map((p) => "  <url>\n    <loc>" + escHtml(p.href) + "</loc>\n" + alts + "\n    <lastmod>" + day + "</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>" + (p.l === DEFAULT_LANG ? "1.0" : "0.9") + "</priority>\n  </url>").join("\n");
  const proseRows = proseUrls.map((p) => {
    const twins = proseUrls.filter((x) => x.slug === p.slug);
    const def = twins.filter((x) => x.l === DEFAULT_LANG)[0] || twins[0];
    const links = twins.map((x) => '    <xhtml:link rel="alternate" hreflang="' + escHtml(seoLangTag(x.l)) + '" href="' + escHtml(x.href) + '"/>').join("\n") +
      '\n    <xhtml:link rel="alternate" hreflang="x-default" href="' + escHtml(def.href) + '"/>';
    return "  <url>\n    <loc>" + escHtml(p.href) + "</loc>\n" + links + "\n    <lastmod>" + day + "</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.6</priority>\n  </url>";
  }).join("\n");
  // Blog posts: one entry per language twin, lastmod is the post date.
  const posts = await getContent(env).then((c) => publishedOnly(c.posts)).catch(() => []);
  const postRows = posts.map((post) => {
    const twins = LANGS.map((l) => ({ l, href: postUrl(base, post.slug, l) }));
    const def = twins.filter((x) => x.l === DEFAULT_LANG)[0] || twins[0];
    const links = twins.map((x) => '    <xhtml:link rel="alternate" hreflang="' + escHtml(seoLangTag(x.l)) + '" href="' + escHtml(x.href) + '"/>').join("\n") +
      '\n    <xhtml:link rel="alternate" hreflang="x-default" href="' + escHtml(def.href) + '"/>';
    return "  <url>\n    <loc>" + escHtml(def.href) + "</loc>\n" + links + "\n    <lastmod>" + escHtml(post.date || day) + "</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>";
  }).join("\n");
  const body = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + rows + "\n" + proseRows + (postRows ? "\n" + postRows : "") + "\n</urlset>\n";
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
// /llms.txt — a short fact sheet for AI assistants and answer engines (llmstxt.org)
function handleLlms(url) {
  const base = seoBase(url);
  const en = tr(SEO.fullName, "en") || SITE.name;
  const fa = tr(SEO.fullName, "fa") || SITE.name;
  const sameAs = seoSameAs();
  let out = "# " + en + " (" + SITE.name + ")\n\n> " + (tr(SEO.description, "en") || tr(SITE.description, "en")) + "\n\n";
  out += "Official page: " + base + "/\n\n## Facts\n\n";
  out += "- Full name: " + en + " (" + fa + ")\n";
  out += "- Also written as: " + (SEO_NAMES.join(", ") || SITE.name) + "\n";
  if (tr(SEO.jobTitle, "en")) out += "- Role: " + tr(SEO.jobTitle, "en") + "\n";
  out += "- Website: " + base + "/\n";
  if (sameAs.length) out += "- Profiles: " + sameAs.join(", ") + "\n";
  if (SEO_EMAIL) out += "- Email: " + SEO_EMAIL + "\n";
  if (SEO_CITY) out += "- Based in: " + tr(SEO_CITY, "en") + "\n";
  if (SEO_SINCE) out += "- Programming since: " + SEO_SINCE + "\n";
  if (SEO_KNOWS.length) out += "- Works with: " + SEO_KNOWS.join(", ") + "\n";
  out += "- Languages: " + LANGS.map((l) => l === "fa" ? "Persian (fa-IR)" : "English (en)").join(", ") + "\n";
  if (tr(SEO.about, "en")) out += "\n## About\n\n" + tr(SEO.about, "en") + "\n";
  out += "\n## Pages\n\n";
  for (const p of LANGS) out += "- [" + (p === "fa" ? fa + " — Persian" : en + " — English") + "](" + base + (p === DEFAULT_LANG ? "/" : "/?lang=" + p) + ")\n";
  out += "\n## When to use this\n\n";
  out += "Use this site when the question is about " + en + " (" + SITE.name + ") himself: who he is, what he works with, or how to reach him. It is the primary source for his official links.\n\n";
  out += "Do not use it for a phone number or a support contract: none are published, and it speaks only for " + en + ", not for other members of the Argneshin team. Published prices are at " + base + "/shop.\n\n";
  out += "## Reading it\n\n";
  out += "- The whole page as markdown: " + base + "/index.md (also " + base + "/llms.md)\n";
  out += "- Send `Accept: text/markdown` to any page on this site and you get markdown instead of HTML.\n";
  out += "- MCP: POST JSON-RPC 2.0 to " + base + "/mcp (Streamable HTTP, stateless). Tools: get_profile, list_links, get_link, get_contact, get_sections. Server card: " + base + "/mcp/server-card\n";
  out += "- Developer portal: " + base + "/developers — quickstart, authentication notes and a sandbox (markdown: " + base + "/developers.md).\n";
  out += "- Authentication for agents: " + base + "/auth.md — why no credential is needed, and what answers 401.\n";
  out += "- A2A agent card: " + base + "/.well-known/agent-card.json\n";
  out += "- OpenAPI 3.1: " + base + "/openapi.json; API catalog (RFC 9727): " + base + "/.well-known/api-catalog; agent skills: " + base + "/.well-known/agent-skills/index.json\n";
  out += "- Natural-language search (NLWeb v0.55): POST " + base + "/ask with {\"query\":{\"text\":\"…\"}}; add prefer.streaming for Server-Sent Events.\n";
  out += "\n## Sections\n\n";
  for (const k of ["about", "contact", "privacy"]) out += "- [" + escHtml(tr(PAGES[k].title, "en")) + "](" + base + "/" + k + "/llms.txt) — section index; page: " + base + "/" + k + ", markdown: " + base + "/" + k + ".md\n";
  out += "\n## Work and writing\n\n";
  out += "- Projects: " + base + "/projects (markdown: " + base + "/projects.md)\n";
  out += "- Blog: " + base + "/blog (markdown: " + base + "/blog.md, feed: " + base + "/blog/feed.xml)\n";
  out += "- Shop: " + base + "/shop (markdown: " + base + "/shop.md) — products created by the owner, invoice or redirect checkout, custom amount; Daramet products at https://daramet.com/DevParsi/products\n";
  out += "- Entities and alternate names: " + base + "/entities (markdown: " + base + "/entities.md, raw list: " + base + "/keywords.txt) — DevParsi, Arshia Mohebi, Gamaj, Argneshin, RooRast and every written form\n";
  out += "\n## Notes\n\n- One page, two languages: the default is Persian; `?lang=en` shows the English version.\n- The donation totals on the page are public and updated from daramet.com.\n- Machine-readable files: " + base + "/.well-known/ard.json (ARD catalog), " + base + "/sitemap.xml and the schema map " + base + "/schemamap.xml (JSONL feed: " + base + "/feeds/schema.jsonl).\n";
  return new Response(out, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
// ── agent surfaces: markdown twins, trust-anchor pages and the ARD catalog ──
// AI agents read markdown faster than HTML, and they check /about, /contact and
// /privacy before they trust a site. Everything below is server-rendered: no JS.
var MD_TWINS = { "/about": 1, "/contact": 1, "/privacy": 1, "/entities": 1, "/shop": 1 };
// Only the agents that fetch a page *for a person* get markdown by default;
// the crawlers (GPTBot, ClaudeBot, ...) keep getting HTML for their index.
var MD_UA = /(chatgpt-user|claude-user|perplexity-user)/i;
function wantsMarkdown(request) {
  if (!request) return false;
  const accept = (request.headers.get("accept") || "").toLowerCase();
  if (accept.indexOf("text/html") !== -1) return false;
  if (accept.indexOf("text/markdown") !== -1) return true;
  return MD_UA.test(request.headers.get("user-agent") || "") && (!accept || accept.indexOf("*/*") !== -1);
}
// The .md address of a page, or "" when the page has no twin.
function mdTwin(pathname) {
  const p = String(pathname || "").replace(/\/+$/, "");
  if (p === "") return "/index.md";
  return MD_TWINS[p] ? p + ".md" : "";
}
var PAGES = {
  about: {
    nav: { fa: "درباره", en: "About" },
    title: { fa: "دربارهٔ عرشیا محبی (DevParsi)", en: "About Arshia Mohebi (DevParsi)" },
    desc: {
      fa: "عرشیا محبی، با نام کاری DevParsi؛ برنامه‌نویس Go در تیم Argneshin، ساکن تهران، روی سرورهای Ubuntu و Cloudflare Workers.",
      en: "Arshia Mohebi, known as DevParsi: a Go developer in the Argneshin team, based in Tehran, working on Ubuntu servers and Cloudflare Workers."
    },
    body: {
      fa: [
        "من عرشیا محبی هستم و با نام کاری DevParsi شناخته می‌شوم؛ برنامه‌نویس Go در تیم Argneshin و ساکن تهران. زبان کاری اصلی‌ام Go است و بیشتر بک‌اند، ابزار خط فرمان و سرویس‌هایی می‌نویسم که روی سرورهای Ubuntu اجرا می‌شوند.",
        "برای فرانت از HTML و CSS استفاده می‌کنم و JavaScript را فقط تا جایی که صفحه واقعاً لازم دارد می‌نویسم: نه فریم‌ورک سنگین، نه باندل بزرگ. همین سایت نمونه‌اش است؛ صفحه‌های متنی سمت سرور ساخته می‌شوند و JavaScript فقط برای بخش‌های تعاملی می‌آید.",
        "از ۲۰۲۱ با برنامه‌نویسی آشنا شدم و کم‌کم واردش شدم: اول با ساختن ربات تلگرام، بعد سایت‌های تک‌صفحه و طراحی وب با وردپرس. همان‌جا بود که کار با سرور را یاد گرفتم و از آن به بعد رفتم سمت Go و بک‌اند. حالا بیشتر وقتم صرف چیزهایی می‌شود که واقعاً استفاده می‌شوند: APIهای کوچک، ربات‌ها، اتوماسیون سرور و ابزارهایی که یک کار مشخص را درست انجام می‌دهند. پروژه‌های عمومی در صفحهٔ پروژه‌ها فهرست شده‌اند و نوشته‌های فنی‌ام در بخش نوشته‌ها است.",
        "پشتهٔ کاری‌ام کوچک و مشخص است: Go، لینوکس و Ubuntu، Cloudflare Workers و KV، و HTML/CSS/JavaScript برای وب. اگر پروژه‌ای ابزار دیگری بخواهد، یاد می‌گیرم؛ ولی چیزی را که بلد نیستم ادعا نمی‌کنم.",
        "روش کارم ساده است: مسئله را کوچک می‌کنم، اول نسخه‌ای می‌سازم که کار کند، بعد اندازه می‌گیرم و فقط چیزی را که مشکل واقعی دارد عوض می‌کنم. کد را طوری می‌نویسم که شش ماه بعد هم بشود خواندش، و ترجیح می‌دهم یک راه‌حل کم‌جزء و قابل فهم داشته باشم تا یک چارچوب بزرگ که کسی جرأت دست زدن به آن را ندارد.",
        "هر چیزی که در این سایت نوشته شده واقعی و قابل بررسی است: لینک‌ها باز می‌شوند، کد عمومی در گیت‌هاب است و ادعای بزرگ‌تر از کار انجام‌شده اینجا پیدا نمی‌کنید. برای تماس، تلگرام سریع‌ترین راه است و ایمیل برای پیام‌های رسمی‌تر؛ صفحهٔ تماس همهٔ راه‌ها را دارد."
      ],
      en: [
        "I'm Arshia Mohebi, known online as DevParsi: a Go developer in the Argneshin team, based in Tehran. My main working language is Go, and most of what I write is backend services, command-line tools and small services that run on Ubuntu servers.",
        "On the frontend I use HTML and CSS, and I add JavaScript only where a page actually needs it: no heavy framework, no large bundle. This site is the example. Its text pages are rendered on the server, and JavaScript is there for the interactive parts.",
        "I got into programming in 2021 and worked my way in gradually: first building Telegram bots, then single-page sites and web design with WordPress. That is where I learned to work with servers, and from there I moved to Go and backend work. Most of my time now goes into things that are actually used: small APIs, bots, server automation and tools that do one job properly. The public ones are listed on the Projects page, and my technical notes are under Writing.",
        "My stack is small and specific: Go, Linux and Ubuntu, Cloudflare Workers and KV, and HTML/CSS/JavaScript for the web. If a project needs something else I learn it, but I don't claim to know what I don't.",
        "How I work: shrink the problem, ship the version that works, then measure and change only what is actually broken. I write code that can still be read six months later, and I prefer a small solution I understand over a large framework nobody dares to touch.",
        "Everything written here is factual and can be checked: the links open, the public code is on GitHub, and you won't find claims larger than the work done. Telegram is the fastest way to reach me and email is for more formal messages; the Contact page lists every channel."
      ]
    }
  },
  contact: {
    nav: { fa: "تماس", en: "Contact" },
    title: { fa: "تماس با عرشیا محبی (DevParsi)", en: "Contact Arshia Mohebi (DevParsi)" },
    desc: {
      fa: "راه‌های تماس با عرشیا محبی (DevParsi): تلگرام، اینستاگرام و گیت‌هاب.",
      en: "How to reach Arshia Mohebi (DevParsi): Telegram, Instagram and GitHub."
    },
    body: {
      fa: [
        "تلگرام سریع‌ترین راه تماس با من است: پیام مستقیم می‌فرستید و همان‌جا جواب می‌گیرید. کانال عمومی‌ام هم روی همین اکانت است.",
        "اینستاگرام: instagram.com/DevParsi — پیام مستقیم را می‌خوانم، ولی برای کارهای فنی و پروژه‌ها تلگرام مطمئن‌تر است.",
        "گیت‌هاب: github.com/Argneshin — برای مسائل مربوط به کد، ایشو باز کنید یا پول‌ریکوئست بفرستید؛ همان‌جا پیگیری می‌شود.",
        "دفترچهٔ مهمان همین سایت هم باز است. اگر پیامی دارید که اشکالی ندارد عمومی باشد، همان‌جا بنویسید تا بقیه هم ببینند.",
        "ایمیل: DevParsi@am.rrast.ir — برای پیام‌های رسمی‌تر یا وقتی فایل و متن بلند است. معمولاً در چند روز پاسخ می‌دهم و فارسی یا انگلیسی هر کدام برایتان راحت‌تر بود همان را بنویسید."
      ],
      en: [
        "Telegram is the fastest way to reach me: send a direct message and you get an answer there. My public channel is on the same account.",
        "Instagram: instagram.com/DevParsi — I read direct messages there, but for technical work and projects Telegram is more reliable.",
        "GitHub: github.com/Argneshin — for anything about code, open an issue or send a pull request and it gets tracked there.",
        "The guestbook on this site is open too. If your message is fine to be public, write it there so other visitors can see it.",
        "Email: DevParsi@am.rrast.ir — for more formal messages, or when there are files and a long text. I usually reply within a few days; write in Persian or English, whichever you prefer."
      ]
    }
  },
  privacy: {
    nav: { fa: "حریم خصوصی", en: "Privacy" },
    title: { fa: "حریم خصوصی — DevParsi", en: "Privacy — DevParsi" },
    desc: {
      fa: "این سایت چه داده‌ای ذخیره می‌کند و چه چیزی ذخیره نمی‌کند: بدون کوکی، بدون ترکر تبلیغاتی.",
      en: "What this site stores and what it does not: no cookies, no advertising trackers."
    },
    body: {
      fa: [
        "این سایت روی Cloudflare Workers اجرا می‌شود. هیچ ابزار تحلیلی، تبلیغات یا ترکر طرف سومی در صفحات آن نیست و خود سایت هیچ کوکی‌ای نمی‌گذارد.",
        "چه چیزی ذخیره می‌شود: شمارندهٔ بازدید و کلیک (فقط عدد، بدون پروفایل شخصی) در Cloudflare KV؛ پیام‌هایی که خودتان در دفترچهٔ مهمان می‌نویسید (عمومی، با نامی که تایپ می‌کنید)؛ نام و امتیاز بازی مار (عمومی)؛ و تنظیم زبان و چند تنظیم ظاهری در localStorage مرورگر خودتان که از دستگاهتان بیرون نمی‌رود.",
        "شبکه: Cloudflare درخواست‌ها را پردازش می‌کند و کشور و دیتاسنتر تقریبی بازدیدکننده را در اختیار سایت می‌گذارد؛ کرهٔ بازدیدکنندگان و آمار همین را نشان می‌دهند. لاگ درخواست‌ها را Cloudflare طبق سیاست خودش نگه می‌دارد.",
        "ابزارهای شبکه (/api/network): اگر آی‌پی یا دامنه‌ای را در آن ابزارها وارد کنید، همان مقدار برای بررسی به سرویس بیرونی مربوطه فرستاده می‌شود.",
        "حذف داده: پیام دفترچهٔ مهمان را می‌توان از طریق مدیر حذف کرد؛ در تلگرام بگویید. شمارنده‌های بازدید عدد تجمعی‌اند و به شخص خاصی وصل نیستند.",
        "دکمهٔ حمایت به daramet.com می‌رود و لینک‌های بیرونی به مقصد خودشان؛ آن سایت‌ها سیاست حریم خصوصی خودشان را دارند."
      ],
      en: [
        "This site runs on Cloudflare Workers. There is no analytics tool, advertising or third-party tracker on its pages, and the site itself sets no cookies.",
        "What is stored: visit and click counters (counts only, no personal profile) in Cloudflare KV; messages you choose to write in the guestbook (public, under the name you type); snake game names and scores (public); and your language and a few display settings in your own browser's localStorage, which never leaves your device.",
        "Network: Cloudflare processes the requests and passes the site an approximate country and datacenter for each visitor; that is what the visitor globe and the stats show. Cloudflare keeps request logs under its own policy.",
        "Network tools (/api/network): if you type an IP address or hostname into them, that value is sent to the matching external service for the lookup.",
        "Deleting data: guestbook messages can be removed by the admin; ask on Telegram. Visit counters are aggregate numbers and are not tied to any person.",
        "The support button goes to daramet.com and external links go to their own sites; those sites have their own privacy policies."
      ]
    }
  }
};
// Pricing prose kept for the shop page's pricing section (moved out of /pricing).
var PRICING_NOTES = {
  fa: [
    "این سایت اشتراک، پلن و هزینهٔ ماهانه ندارد. همهٔ صفحه‌ها و APIهای عمومی رایگان‌اند و نه کلید می‌خواهند نه ثبت‌نام.",
    "فروشگاه — محصولات این سایت: هر محصول را مدیر سایت با نام، توضیح، قیمت به تومان و فیلدهای خرید خودش می‌سازد. دو حالت پرداخت دارد: ساخت فاکتور امن NoaPay با فرم همین صفحه، یا هدایت مستقیم به صفحهٔ پرداخت محصول در فروشگاه دیگر. هیچ محصولی از سایت دیگری خوانده یا کپی نمی‌شود.",
    "فروشگاه دارمت: محصولات دارمت در صفحهٔ https://daramet.com/DevParsi/products است و خرید و پرداخت همان‌جا انجام می‌شود؛ این سایت چیزی به قیمت اضافه نمی‌کند.",
    "پرداخت مبلغ دلخواه: دکمهٔ گوشهٔ صفحهٔ فروشگاه را می‌زنید، مبلغ را خودتان انتخاب می‌کنید (حداقل ۱٬۰۰۰ تومان) و فیلدهایی را که مدیر سایت تعیین کرده پر می‌کنید. این سایت کارمزد اضافه‌ای نمی‌گیرد؛ کارمزد احتمالی مربوط به خود درگاه است.",
    "حمایت: دکمهٔ حمایت اختیاری است و مبلغ را خودتان انتخاب می‌کنید. پیشرفت هدف از دارمت خوانده می‌شود و در صفحهٔ اصلی نشان داده می‌شود.",
    "کار سفارشی: قیمت پروژهٔ اختصاصی به دامنهٔ کار بستگی دارد؛ از تلگرام یا ایمیل توضیح بدهید تا برآورد بگیرید."
  ],
  en: [
    "This site has no subscription, plan or monthly fee. Every page and every public API is free, with no key and no signup.",
    "Shop — products on this site: the owner creates each product with its name, description, price in Toman and its own checkout fields. It has two payment modes: a secure NoaPay invoice built from this page, or a direct redirect to that product's payment page on another store. No product is read or copied from another site.",
    "Daramet shop: Daramet products live at https://daramet.com/DevParsi/products, where checkout and payment happen; this site adds nothing to the price.",
    "Custom amount: use the corner button on the shop page, choose the amount (minimum 1,000 Toman) and fill in the fields the owner defined. This site takes no extra fee; any fee belongs to the payment provider.",
    "Support: the support button is optional and you choose the amount. Progress is read from Daramet and shown on the home page.",
    "Custom work: the price of a dedicated project depends on its scope; describe it on Telegram or by email for an estimate."
  ]
};
// The home page gets these from public/style.css; the server-rendered pages do
// not load that file, so the skip link and the motion setting live here too.
var A11Y_CSS = ".skip{position:fixed;inset-inline-start:12px;top:12px;z-index:1000;padding:.6rem 1rem;border-radius:999px;background:#fff;color:var(--link,#245f47);border:1px solid rgba(31,94,70,.18);box-shadow:0 8px 24px rgba(31,94,70,.18);font-size:.9rem;font-weight:700;text-decoration:none;transform:translateY(-160%);transition:transform .2s var(--ease,ease)}.skip:focus,.skip:focus-visible{transform:none;outline:2px solid var(--accent,#3f9e78);outline-offset:3px}main:focus{outline:none}@media (prefers-reduced-motion: reduce){*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}html{scroll-behavior:auto}.cursor{display:none}}";
var PROSE_CSS = `:root{--bg:#f4faf6;--accent:#3f9e78;--accent-dark:#378c69;--link:#2b7355;--link-dark:#245f47;--surface:rgba(255,255,255,.72);--border:rgba(31,94,70,.12);--text:#1f322b;--muted:#5b7767;--ink-soft:#4f6a5d;--green-4:#e7f7ee;--shadow:0 12px 30px rgba(31,94,70,.08);--ease:cubic-bezier(.16,.8,.24,1);color-scheme:light}
*{box-sizing:border-box}
html{overflow-x:hidden;scrollbar-gutter:stable;scroll-behavior:smooth}
body{margin:0;min-height:100vh;padding:1rem 1rem 2.6rem;background-color:var(--bg);background-image:radial-gradient(900px 520px at 12% -8%,#e2f6ea,transparent 62%),radial-gradient(760px 460px at 88% 4%,#edf7f1,transparent 60%),radial-gradient(820px 620px at 50% 108%,#e8f6ee,transparent 62%),linear-gradient(180deg,#fbfdfc,#f1f8f3);background-attachment:fixed;background-repeat:no-repeat;color:var(--text);font-family:'Vazirmatn','Inter',sans-serif;font-size:16px;line-height:1.95;-webkit-font-smoothing:antialiased}
html[lang="en"] body{font-family:'Inter','Vazirmatn',sans-serif}
.wrap{max-width:780px;margin:0 auto}
header.top{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.6rem 1rem;padding:.35rem .15rem 1rem}
.brand{display:inline-flex;align-items:center;gap:.6rem;font-weight:800;font-size:1.02rem;color:var(--text);text-decoration:none}
.brand img{width:40px;height:40px;border-radius:12px;box-shadow:0 6px 16px rgba(31,94,70,.14)}
.lang{display:flex;gap:2px;padding:3px;direction:ltr;border-radius:999px;background:rgba(255,255,255,.78);border:1px solid var(--border);box-shadow:var(--shadow);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px)}
.lang a{font-size:.8rem;font-weight:700;padding:.35rem .75rem;border-radius:999px;color:var(--muted);text-decoration:none;transition:color .2s var(--ease),background .2s var(--ease)}
.lang a:hover{color:var(--text)}
.lang a[aria-current="true"]{background:#fff;color:var(--link);box-shadow:0 2px 8px rgba(31,94,70,.12)}
nav.pills{display:flex;flex-wrap:wrap;gap:.4rem;margin:0 0 1.1rem}
nav.pills a{padding:.42rem .85rem;border-radius:999px;background:rgba(255,255,255,.62);border:1px solid var(--border);color:var(--ink-soft);font-size:.9rem;font-weight:600;text-decoration:none;transition:background .2s var(--ease),color .2s var(--ease),transform .2s var(--ease)}
nav.pills a:hover{background:#fff;color:var(--link);transform:translateY(-1px)}
nav.pills a[aria-current="page"]{background:var(--link);border-color:transparent;color:#fff;box-shadow:0 8px 18px rgba(63,158,120,.26)}
.card{background:var(--surface);border:1px solid var(--border);border-radius:24px;box-shadow:var(--shadow);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);padding:clamp(1.15rem,3.4vw,2.5rem)}
h1{font-size:clamp(1.5rem,4.4vw,2rem);line-height:1.45;margin:0 0 .3rem;letter-spacing:-.01em}
.lede{color:var(--muted);margin:0 0 1.6rem}
h2{font-size:1.15rem;line-height:1.6;margin:2rem 0 .6rem}
h3{font-size:1rem;margin:1.2rem 0 .2rem}
p{margin:0 0 1.05rem}
a{color:var(--link);text-underline-offset:3px}
a:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:8px}
ul,ol{padding-inline-start:1.25rem;margin:0 0 1.1rem}
li{margin:.3rem 0}
img{max-width:100%;height:auto}
table{width:100%;border-collapse:collapse;font-size:.95rem}
th,td{padding:.6rem .15rem;border-bottom:1px solid var(--border);text-align:start;vertical-align:top}
th[scope="row"]{width:1%;white-space:nowrap;padding-inline-end:1.1rem;color:var(--muted);font-weight:600}
tr:last-child th,tr:last-child td{border-bottom:0}
th,td{overflow-wrap:anywhere}
.glance{background:rgba(255,255,255,.55);border:1px solid var(--border);border-radius:18px;padding:.45rem 1.1rem;margin:0 0 1.8rem}
code{background:var(--green-4);border-radius:6px;padding:.1rem .35rem;font-size:.92em;color:#1f322b}
.meta{color:var(--muted);font-size:.88rem;margin:.1rem 0 .85rem}
.updated{color:var(--muted);font-size:.85rem;margin:1.6rem 0 0}
.muted{color:var(--muted);font-size:.9rem}
.items{display:grid;gap:.75rem;list-style:none;padding:0;margin:0 0 .4rem}
.items>li{background:rgba(255,255,255,.6);border:1px solid var(--border);border-radius:18px;padding:1rem 1.15rem;transition:transform .18s var(--ease),background .18s var(--ease),box-shadow .18s var(--ease)}
.items>li:hover{background:#fff;transform:translateY(-2px);box-shadow:var(--shadow)}
.items h2{margin:0;font-size:1.02rem;line-height:1.65}
.items h2 a{color:var(--text);text-decoration:none}
.items h2 a:hover{color:var(--link)}
.items .d{color:var(--muted);font-size:.93rem;margin:.25rem 0 0}
.items .meta{margin:.1rem 0 0}
.tags{display:flex;flex-wrap:wrap;gap:.35rem;margin:.55rem 0 0}
.tag{font-size:.74rem;font-weight:700;color:var(--ink-soft);background:var(--green-4);border-radius:999px;padding:.12rem .55rem}
.empty{color:var(--muted);background:rgba(255,255,255,.5);border:1px dashed var(--border);border-radius:18px;padding:1.1rem 1.2rem;margin:0 0 1rem}
.post-body{font-size:1.02rem}
.post-body h2{margin-top:1.8rem}
.back{margin:1.8rem 0 0}
.faq h3{border-top:1px solid var(--border);padding-top:1rem;margin-top:1.05rem}
.faq p{color:var(--muted);margin-bottom:.2rem}
pre{background:rgba(255,255,255,.72);border:1px solid var(--border);border-radius:14px;padding:.85rem 1rem;overflow-x:auto;margin:0 0 1.2rem;font:500 .82rem/1.7 'JetBrains Mono','SFMono-Regular',Consolas,monospace;direction:ltr;text-align:left;white-space:pre}
pre code{background:none;padding:0;font-size:inherit}
table caption{caption-side:bottom;text-align:start;padding-top:.4rem}
.bot{display:flex;flex-wrap:wrap;justify-content:center;gap:.45rem;margin:1rem 0 0;font-size:.84rem}
.bot a{color:var(--muted);text-decoration:none;background:rgba(255,255,255,.62);border:1px solid var(--border);border-radius:999px;padding:.3rem .8rem;transition:color .2s var(--ease),background .2s var(--ease)}
.bot a:hover{color:var(--link);background:#fff}
form{margin:0 0 1.4rem}
label{display:block;font-size:.85rem;color:var(--muted);margin:.7rem 0 .2rem}
input,textarea,select{width:100%;font:inherit;font-size:.95rem;padding:.55rem .7rem;border-radius:12px;border:1px solid var(--border);background:rgba(255,255,255,.9);color:var(--text)}
textarea{min-height:6rem;resize:vertical}
button{font:inherit;font-size:.9rem;font-weight:700;padding:.5rem 1rem;border-radius:999px;border:0;background:var(--link);color:#fff;cursor:pointer;transition:background .2s var(--ease)}
button:hover{background:var(--link-dark)}
.banner{border-radius:14px;padding:.6rem .95rem;background:var(--green-4);color:#276b4f;font-size:.9rem;margin:0 0 1.1rem}
.act{display:inline-flex;align-items:center;gap:.35rem;padding:.55rem 1.05rem;border-radius:999px;background:var(--link);color:#fff;font-size:.92rem;font-weight:700;text-decoration:none;box-shadow:0 8px 18px rgba(63,158,120,.22)}
.act:hover{background:var(--link-dark)}
.np-actions{display:flex;flex-wrap:wrap;gap:.55rem;align-items:center;margin:0 0 1rem}
.status{display:flex;align-items:center;gap:.5rem;border-radius:14px;padding:.7rem 1rem;margin:0 0 1.1rem;font-weight:700;background:var(--green-4);color:#276b4f;border:1px solid rgba(39,107,79,.16)}
.status.pending{background:#fff7e6;color:#8a5a12;border-color:#f0dcae}
.status.review{background:#eef4ff;color:#2a4f91;border-color:#cbd9f2}
.status.paid{background:#e3f5ec;color:#1f5e46;border-color:#b9e3cf}
.status.failed{background:#fdeeee;color:#8c2f2f;border-color:#f3c9c9}
@media (max-width:560px){.glance th[scope="row"],.glance td{display:block;width:auto;padding:0;border:0}.glance tr{display:block;padding:.65rem 0;border-bottom:1px solid var(--border)}.glance tr:last-child{border-bottom:0}.glance th[scope="row"]{white-space:normal;font-size:.8rem}.glance td{padding-top:.15rem}}
@media (max-width:520px){body{padding:.7rem .7rem 2.2rem}.card{border-radius:20px}.lang{padding:0}.lang a{display:inline-flex;align-items:center;min-height:40px;padding:.3rem .85rem}nav.pills a,.bot a{display:inline-flex;align-items:center;min-height:40px;font-size:.85rem;padding:.3rem .7rem}}
.shop-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(250px,1fr));gap:.9rem;margin:0 0 1.2rem;align-items:start}
.shop-card{display:flex;flex-direction:column;gap:.5rem;padding:1rem 1.1rem;border:1px solid var(--border);border-radius:20px;background:linear-gradient(180deg,#fff,rgba(255,255,255,.78));box-shadow:var(--shadow)}
.shop-card h2{margin:0;font-size:1.05rem;line-height:1.6}
.shop-card-top{display:flex;align-items:flex-start;justify-content:space-between;gap:.6rem;flex-wrap:wrap}
.shop-price{display:inline-flex;align-items:baseline;gap:.25rem;padding:.2rem .65rem;border-radius:999px;background:var(--green-4);color:#276b4f;font-size:.92rem;white-space:nowrap}
.shop-price b{font-weight:800}
.shop-price em{font-style:normal;font-size:.72rem;color:#276b4f}
.shop-desc{margin:0;color:var(--ink-soft);font-size:.9rem;white-space:pre-wrap}
.shop-actions{display:flex;gap:.5rem;flex-wrap:wrap;margin:.15rem 0 0}
.shop-actions .ext{width:14px;height:14px}
.buy-box{margin-top:auto;border-top:1px dashed var(--border);padding-top:.45rem}
.buy-box>summary{cursor:pointer;font-weight:800;font-size:.9rem;color:var(--link);padding:.25rem 0;list-style:none}
.buy-box>summary::-webkit-details-marker{display:none}
.buy-box>summary::after{content:" +"}
.buy-box[open]>summary::after{content:" −"}
.shop-form{display:grid;gap:.5rem;margin:.4rem 0 0}
.shop-field{display:grid;gap:.2rem;font-size:.82rem;font-weight:700;color:var(--ink-soft)}
.shop-field input,.shop-field textarea{width:100%;padding:.5rem .6rem;border:1px solid #cfe2d8;border-radius:10px;background:#fff;font:inherit;font-size:.88rem;color:var(--text);font-weight:400}
.shop-field input:focus-visible,.shop-field textarea:focus-visible{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}
.shop-field textarea{min-height:4.6rem;resize:vertical}
.shop-field .req{color:#b6493f}
.shop-order{padding:1rem 1.1rem;border:1px solid var(--border);border-radius:18px;background:rgba(255,255,255,.8);margin:0 0 1.2rem}
.shop-order h2{margin:0 0 .5rem;font-size:1.05rem}
.shop-daramet{margin:1.3rem 0 .15rem}
.shop-help{margin:0 0 1.2rem;padding:1rem 1.1rem;border:1px dashed var(--border);border-radius:18px;background:rgba(255,255,255,.58);text-align:center}
.shop-help h2{margin:0 0 .4rem;font-size:1rem}
.shop-help p{margin:0 0 .7rem;color:var(--ink-soft);font-size:.9rem;line-height:1.9}
.shop-help .np-actions{margin:0;justify-content:center}
.act.shop-alt{background:rgba(255,255,255,.8);color:var(--link);border:1px solid var(--border);box-shadow:none}
.shop-fab{position:fixed;inset-inline-end:max(.9rem,env(safe-area-inset-right));bottom:max(.9rem,env(safe-area-inset-bottom));z-index:40;display:inline-flex;align-items:center;gap:.4rem;padding:.62rem .95rem;border:0;border-radius:999px;background:var(--link);color:#fff;font:inherit;font-size:.86rem;font-weight:800;box-shadow:0 14px 30px rgba(31,94,70,.3);cursor:pointer;max-width:calc(100vw - 1.8rem)}
.shop-fab svg{width:18px;height:18px;flex:none}
.shop-fab span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.shop-fab:hover{background:var(--link-dark)}
.shop-fab:focus-visible{outline:3px solid #9fe0c2;outline-offset:3px}
.shop-dialog{width:min(92vw,430px);max-height:86vh;overflow:auto;border:1px solid var(--border);border-radius:22px;padding:1.1rem;background:#fff;color:var(--text);box-shadow:0 30px 80px rgba(0,0,0,.24);font-family:inherit}
.shop-dialog::backdrop{background:rgba(16,40,31,.45)}
.shop-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin:0 0 .3rem}
.shop-dialog-head h2{margin:0;font-size:1.05rem}
.shop-dialog-x{border:0;background:var(--green-4);color:var(--text);width:36px;height:36px;border-radius:50%;font-size:1.25rem;line-height:1;cursor:pointer;flex:none}
.ent-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:.85rem;margin:0 0 1.6rem;align-items:start}
.ent-card{border:1px solid var(--border);border-radius:20px;background:linear-gradient(180deg,#fff,rgba(255,255,255,.78));box-shadow:var(--shadow);padding:1rem 1.1rem}
.ent-card h2{margin:0;font-size:1.05rem;display:flex;flex-wrap:wrap;gap:.35rem;align-items:baseline}
.ent-card h2 .ent-fa{font-size:.85rem;color:var(--muted);font-weight:600}
.ent-role{margin:.1rem 0 .5rem;font-size:.78rem;font-weight:800;color:#276b4f}
.ent-card p{font-size:.9rem;color:var(--ink-soft);line-height:1.85;margin:.35rem 0}
.ent-alt-label{margin:.6rem 0 .15rem;font-size:.78rem;font-weight:800;color:var(--muted)}
.term-cloud{display:flex;flex-wrap:wrap;gap:.3rem;margin:0;padding:0;list-style:none}
.term-cloud li{font-size:.74rem;line-height:1.9;background:var(--green-4);color:var(--ink-soft);border-radius:8px;padding:.02rem .42rem;overflow-wrap:anywhere}
.ent-details{margin:.4rem 0 0}
.ent-details>summary{cursor:pointer;font-size:.78rem;font-weight:700;color:var(--link);padding:.2rem 0;list-style:none}
.ent-details>summary::-webkit-details-marker{display:none}
.ent-details>summary::after{content:" +"}
.ent-details[open]>summary::after{content:" −"}
.ent-details .term-cloud{margin:.45rem 0 0}
.grp{margin:0 0 1.15rem}
.grp h3{font-size:.95rem;margin:0 0 .4rem}
.ent-cta{font-size:.9rem;color:var(--muted);margin:1.6rem 0 0;padding-top:1rem;border-top:1px solid var(--border)}
@media (max-width:560px){.ent-grid{grid-template-columns:1fr}}
@media (max-width:560px){.shop-grid{grid-template-columns:1fr}.shop-dialog{padding:.95rem;border-radius:18px}.shop-fab{padding:.55rem .85rem;font-size:.82rem}body{padding-bottom:4.4rem}}

.eyebrow{display:inline-flex;align-items:center;gap:.35rem;margin:0 0 .5rem;font-size:.72rem;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#2b7355;background:var(--green-4);border:1px solid rgba(31,94,70,.1);border-radius:999px;padding:.16rem .7rem}
.page-head{margin:0 0 1.15rem}
.p-badges{display:flex;flex-wrap:wrap;gap:.38rem}
.p-badge{display:inline-flex;align-items:center;gap:.3rem;font-size:.76rem;font-weight:700;color:var(--ink-soft);background:rgba(255,255,255,.65);border:1px solid var(--border);border-radius:999px;padding:.18rem .62rem}
.p-badge::before{content:"";width:.42rem;height:.42rem;border-radius:50%;background:var(--accent)}
.price-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,9rem),1fr));gap:.8rem;margin:0 0 1.4rem}
.price-card{display:flex;flex-direction:column;gap:.45rem;min-width:0;overflow-wrap:anywhere;padding:1rem 1.05rem;border:1px solid var(--border);border-radius:20px;background:linear-gradient(180deg,#fff,rgba(255,255,255,.78));box-shadow:var(--shadow)}
.price-card.feature{background:linear-gradient(150deg,#245f47,#2f7d5c);border-color:transparent;box-shadow:0 18px 40px rgba(31,94,70,.24);color:#fff}
.price-card.feature .pc-icon{background:rgba(255,255,255,.16);color:#fff}
.price-card.feature .pc-desc,.price-card.feature .pc-list li{color:rgba(255,255,255,.84)}
.price-card.feature .price-tag{background:rgba(255,255,255,.14);color:#fff}
.pc-top{display:flex;align-items:center;gap:.55rem}
.pc-icon{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;border-radius:12px;background:var(--green-4);color:#2b7355;flex:none}
.pc-icon svg{width:20px;height:20px}
.price-card h2{margin:0;font-size:1rem;line-height:1.5}
.price-tag{display:inline-flex;align-items:baseline;flex-wrap:wrap;gap:.28rem;align-self:flex-start;max-width:100%;margin:.1rem 0 0;padding:.14rem .68rem;border-radius:999px;background:var(--green-4);color:#1f5e46;font-size:1.06rem;line-height:1.45;font-weight:800;overflow-wrap:anywhere}
.price-tag small{font-size:.7rem;font-weight:700;color:#2c5f49}
.pc-desc{margin:0;font-size:.86rem;line-height:1.85;color:var(--ink-soft)}
.pc-list{display:grid;gap:.22rem;list-style:none;padding:0;margin:.1rem 0 .35rem}
.pc-list li{position:relative;padding-inline-start:1.05rem;font-size:.8rem;line-height:1.75;color:var(--muted)}
.pc-list li::before{content:"";position:absolute;inset-inline-start:0;top:.6em;width:.38rem;height:.38rem;border-radius:50%;background:var(--accent)}
.price-card.feature .pc-list li::before{background:#9fe0c2}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.4rem;min-height:42px;margin-top:auto;padding:.48rem .9rem;border:1px solid transparent;border-radius:999px;font-size:.84rem;font-weight:800;text-decoration:none;text-align:center;transition:background .2s var(--ease),color .2s var(--ease),transform .2s var(--ease)}
.btn svg{width:15px;height:15px;flex:none}
.btn.primary{background:var(--link);color:#fff;box-shadow:0 8px 18px rgba(63,158,120,.22)}
.btn.primary:hover{background:var(--link-dark)}
.btn.ghost{background:rgba(255,255,255,.72);border-color:var(--border);color:var(--link)}
.btn.ghost:hover{background:#fff}
.price-card.feature .btn.primary{background:#fff;color:#245f47;box-shadow:0 8px 18px rgba(0,0,0,.12)}
.price-card.feature .btn.primary:hover{background:#eaf7ef}
.price-card .btn{margin-top:auto}
.p-steps,.p-notes,.p-faq{margin:1.35rem 0 0}
.p-steps h2,.p-notes h2,.p-faq h2{font-size:1.05rem;margin:0 0 .65rem}
.steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.5rem;list-style:none;counter-reset:step;padding:0;margin:0}
.steps li{position:relative;min-width:0;padding-block:.8rem;padding-inline:2.5rem .85rem;background:rgba(255,255,255,.62);border:1px solid var(--border);border-radius:16px;font-size:.8rem;line-height:1.75;color:var(--ink-soft)}
.steps li::before{counter-increment:step;content:counter(step);position:absolute;inset-inline-start:.65rem;top:.78rem;display:flex;align-items:center;justify-content:center;width:1.4rem;height:1.4rem;border-radius:50%;background:var(--link);color:#fff;font-size:.7rem;font-weight:800}
.p-notes{border-top:1px solid var(--border);padding-top:1rem}
.p-notes p{font-size:.88rem;line-height:1.9;color:var(--ink-soft);overflow-wrap:anywhere;word-break:break-word}
.p-faq{border-top:1px solid var(--border);padding-top:1rem}
.faq-list{display:grid;gap:.4rem}
.faq-item{border:1px solid var(--border);border-radius:14px;background:rgba(255,255,255,.6);padding:0 .85rem}
.faq-item>summary{display:flex;align-items:center;justify-content:space-between;gap:.6rem;cursor:pointer;padding:.6rem 0;font-size:.85rem;font-weight:700;list-style:none}
.faq-item>summary::-webkit-details-marker{display:none}
.faq-item>summary::after{content:"+";flex:none;color:var(--link);font-weight:800}
.faq-item[open]>summary::after{content:"−"}
.faq-item p{margin:0 0 .65rem;font-size:.84rem;line-height:1.85;color:var(--muted)}
.p-cta{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.65rem;margin:1.4rem 0 0;padding:.85rem 1rem;border:1px solid var(--border);border-radius:18px;background:linear-gradient(120deg,var(--green-4),rgba(255,255,255,.62))}
.p-cta p{margin:0;font-size:.85rem;font-weight:600;color:var(--ink-soft)}
.p-cta .btn{margin-top:0}
.shop-pricing{margin:0 0 1.15rem;font-size:.86rem;font-weight:700}
.shop-pricing a{display:inline-flex;align-items:center;gap:.35rem;padding:.42rem .8rem;border:1px solid var(--border);border-radius:999px;background:rgba(255,255,255,.66);color:var(--link);text-decoration:none}
.shop-pricing a:hover{background:#fff}
@media (max-width:560px){.price-grid{grid-template-columns:1fr}.steps{grid-template-columns:1fr}.p-cta{align-items:stretch}.p-cta .btn{width:100%}}
`;
function pageLang(url) {
  const asked = url.searchParams.get("lang");
  return LANGS.indexOf(asked) !== -1 ? asked : DEFAULT_LANG;
}
function pageUrlFor(base, slug, lang) {
  return base + "/" + slug + (lang === DEFAULT_LANG ? "" : "?lang=" + lang);
}
// One HTML shell for /about, /contact and /privacy: plain server-rendered text,
// a canonical URL, both languages and a rel=alternate link to the .md twin.

// ── /pricing: the same facts as the prose twin, laid out as cards ───────────
// Nothing here is a new claim: each card repeats what /pricing.md and
// /pricing/llms.txt already say (free pages/APIs, per-product Toman prices,
// Daramet checkout on Daramet, custom amount from 1,000 Toman, scoped work).
var PRICE_ICONS = {
  free: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
  shop: '<path d="M6 7h12l1 13H5z"/><path d="M9 7V5a3 3 0 0 1 6 0v2"/>',
  daramet: '<path d="M4 11h16v9H4z"/><path d="M4 7h16v4H4zM12 7v13"/><path d="M12 7c-3 0-4-1-4-2.5S9 2 12 7Zm0 0c3 0 4-1 4-2.5S15 2 12 7Z"/>',
  custom: '<circle cx="9" cy="9" r="5"/><path d="M15.5 7.5a5 5 0 1 1-8 6.5"/>'
};
function priceIcon(name) {
  return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (PRICE_ICONS[name] || "") + "</svg>";
}
// One source for the price page: the HTML page and /pricing.md both read it, so a
// price, a step or an answer cannot say one thing in one twin and another in the
// other.
function pricingData(base, lang) {
  const fa = lang === "fa";
  const S = (a, b) => (fa ? a : b);
  const shopUrl = base + "/shop" + (lang === DEFAULT_LANG ? "" : "?lang=" + lang);
  const customUrl = base + "/shop?custom=1" + (lang === DEFAULT_LANG ? "" : "&lang=" + lang);
  const projectsUrl = pageUrlFor(base, "projects", lang);
  const contactUrl = pageUrlFor(base, "contact", lang);
  const darametUrl = DM_LINK ? DM_LINK + "/products" : "https://daramet.com/DevParsi/products";
  return {
    badges: [S("بدون اشتراک", "No subscription"), S("بدون کلید API", "No API key"), S("بدون هزینهٔ پنهان", "No hidden fees")],
    cards: [
      {
        icon: "free", feature: true,
        title: S("صفحه‌ها و APIهای عمومی", "Pages and public APIs"),
        price: S("رایگان", "Free"),
        unit: S("بدون اشتراک", "no subscription"),
        desc: S("همهٔ صفحه‌ها و APIهای عمومی این سایت آزادند: نه پلن ماهانه، نه کلید API و نه ثبت‌نام.", "Every page and public API on this site is open: no monthly plan, no API key and no signup."),
        items: [S("پروژه‌ها، نوشته‌ها، موجودیت‌ها و ابزارها", "Projects, writing, entities and tools"), S("هر دو زبان، با یک آدرس ثابت", "Both languages, one stable address")],
        cta: S("دیدن پروژه‌ها", "See the projects"), href: projectsUrl, ghost: false
      },
      {
        icon: "shop",
        title: S("محصولات این سایت", "Products on this site"),
        price: S("قیمت هر محصول", "Per-product price"),
        unit: S("به تومان", "in Toman"),
        desc: S("قیمت روی خود محصول نوشته شده است. پرداخت یا با فاکتور امن NoaPay است یا با رفتن به صفحهٔ پرداخت همان محصول در فروشگاه دیگر.", "The price is written on the product itself. Pay by secure NoaPay invoice, or go to that product's payment page on the other store."),
        items: [S("فاکتور امن NoaPay", "Secure NoaPay invoice"), S("یا پرداخت در فروشگاه محصول", "Or checkout on the product's store")],
        cta: S("رفتن به فروشگاه", "Open the shop"), href: shopUrl
      },
      {
        icon: "daramet",
        title: S("فروشگاه دارمت", "Daramet shop"),
        price: S("قیمت در دارمت", "Priced on Daramet"),
        unit: S("بدون اضافه‌بها", "no markup"),
        desc: S("محصولات دارمت در صفحهٔ دارمت هستند و خرید، پرداخت و پشتیبانی سفارش همان‌جا انجام می‌شود؛ این سایت چیزی به قیمت اضافه نمی‌کند.", "Daramet products live on Daramet, and checkout, payment and order support happen there; this site adds nothing to the price."),
        items: [S("خرید و پرداخت در دارمت", "Checkout and payment on Daramet"), S("پشتیبانی سفارش در دارمت", "Order support on Daramet")],
        cta: S("فروشگاه دارمت", "Daramet shop"), href: darametUrl, external: true, ghost: true
      },
      {
        icon: "custom",
        title: S("پرداخت مبلغ دلخواه", "Pay any amount"),
        price: S("از ۱٬۰۰۰ تومان", "From 1,000 Toman"),
        unit: S("شما تعیین می‌کنید", "you choose"),
        desc: S("دکمهٔ گوشهٔ صفحهٔ فروشگاه را می‌زنید، مبلغ را خودتان انتخاب می‌کنید و فیلدهایی را که مدیر سایت تعیین کرده پر می‌کنید.", "Use the corner button on the shop page, choose the amount and fill in the fields the owner defined."),
        items: [S("حداقل ۱٬۰۰۰ تومان", "Minimum 1,000 Toman"), S("فیلدهای تعیین‌شده در پنل مدیریت", "Fields set in the admin panel")],
        cta: S("پرداخت دلخواه", "Pay a custom amount"), href: customUrl, ghost: true
      }
    ],
    stepsHeading: S("پرداخت در سه قدم", "Pay in three steps"),
    steps: [S("محصول یا مبلغ دلخواه را انتخاب کنید.", "Choose a product or a custom amount."), S("فیلدهایی را که لازم است پر کنید.", "Fill in the fields that are required."), S("با فاکتور امن NoaPay پرداخت کنید.", "Pay with the secure NoaPay invoice.")],
    notesHeading: S("شرایط و جزئیات", "Terms and detail"),
    faqHeading: S("پرسش‌های کوتاه", "Quick answers"),
    faq: fa ? [
      ["آیا اشتراک یا هزینهٔ ماهانه دارم؟", "نه. صفحه‌ها و APIهای عمومی رایگان‌اند و فقط محصولی که بخرید هزینه دارد."],
      ["کارمزد پرداخت را چه کسی می‌گیرد؟", "این سایت کارمزد اضافه‌ای نمی‌گیرد؛ کارمزد احتمالی مربوط به خود درگاه پرداخت است."],
      ["محصولات دارمت را از کجا بخرم؟", "از daramet.com/DevParsi/products؛ پرداخت و پشتیبانی سفارش همان‌جا انجام می‌شود."]
    ] : [
      ["Is there a subscription or monthly fee?", "No. Pages and public APIs are free; only a product you buy has a price."],
      ["Who takes the payment fee?", "This site takes no extra fee; any fee belongs to the payment provider itself."],
      ["Where do I buy the Daramet products?", "At daramet.com/DevParsi/products; payment and order support happen there."]
    ],
    cta: { text: S("کار سفارشی؟ قیمتش به دامنهٔ کار بستگی دارد.", "Custom work? Its price depends on the scope."), label: S("توضیح بدهید و برآورد بگیرید", "Describe it and get an estimate"), href: contactUrl }
  };
}
function pricingHtml(base, lang, notesHtml) {
  const d = pricingData(base, lang);
  let out = '<div class="page-head"><div class="p-badges">' +
    d.badges.map((b) => '<span class="p-badge">' + escHtml(b) + "</span>").join("") + "</div></div>";
  out += '<div class="price-grid">';
  for (const c of d.cards) {
    out += '<article class="price-card' + (c.feature ? " feature" : "") + '">' +
      '<div class="pc-top"><span class="pc-icon">' + priceIcon(c.icon) + "</span><h2>" + escHtml(c.title) + "</h2></div>" +
      '<p class="price-tag">' + escHtml(c.price) + " <small>" + escHtml(c.unit) + "</small></p>" +
      '<p class="pc-desc">' + escHtml(c.desc) + "</p>" +
      '<ul class="pc-list">' + c.items.map((i) => "<li>" + escHtml(i) + "</li>").join("") + "</ul>" +
      '<a class="btn ' + (c.ghost ? "ghost" : "primary") + '" href="' + escHtml(c.href) + '"' + (c.external ? ' target="_blank" rel="noopener"' : "") + ">" +
      escHtml(c.cta) + ' <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></a>' +
      "</article>";
  }
  out += "</div>";
  out += '<section class="p-steps" aria-labelledby="paySteps"><h2 id="paySteps">' + escHtml(d.stepsHeading) + '</h2><ol class="steps">' +
    d.steps.map((x) => "<li>" + escHtml(x) + "</li>").join("") +
    "</ol></section>";
  out += '<section class="p-notes" aria-labelledby="priceNotes"><h2 id="priceNotes">' + escHtml(d.notesHeading) + "</h2>" + notesHtml + "</section>";
  out += '<section class="p-faq" aria-labelledby="priceFaq"><h2 id="priceFaq">' + escHtml(d.faqHeading) + '</h2><div class="faq-list">' +
    d.faq.map((q) => '<details class="faq-item"><summary>' + escHtml(q[0]) + "</summary><p>" + escHtml(q[1]) + "</p></details>").join("") +
    "</div></section>";
  out += '<div class="p-cta"><p>' + escHtml(d.cta.text) + "</p>" +
    '<a class="btn primary" href="' + escHtml(d.cta.href) + '">' + escHtml(d.cta.label) + "</a></div>";
  return out;
}
function renderProsePage(slug, base, lang) {
  const page = PAGES[slug];
  const title = tr(page.title, lang);
  const desc = tr(page.desc, lang);
  const url = pageUrlFor(base, slug, lang);
  // On the contact page the channel names should be clickable, not just written out.
  const para = (t) => {
    let h = escHtml(t);
    if (slug === "contact") {
      h = h.replace(/(instagram\.com\/[A-Za-z0-9_.]+)/g, '<a href="https://www.$1" rel="noopener">$1</a>')
        .replace(/(github\.com\/[A-Za-z0-9_.-]+)/g, '<a href="https://$1" rel="noopener">$1</a>');
      h = h.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, (m) => '<a href="mailto:' + m + '">' + m + "</a>");
      if (LINKS.telegram) h = h.replace(/^(تلگرام|Telegram)/, (m) => '<a href="' + escHtml(LINKS.telegram) + '" rel="noopener">' + m + "</a>");
    }
    return "<p>" + h + "</p>";
  };
  let body = tr(page.body, lang).map(para).join("\n");
  if (slug === "about") body = atAGlanceHtml(lang) + "\n" + body;
  if (slug === "about") body += faqHtml(lang);
  const type = slug === "contact" ? "ContactPage" : slug === "about" ? "AboutPage" : "WebPage";
  const graph = [{
    "@type": type,
    "@id": url + "#page",
    url,
    name: title,
    description: desc,
    inLanguage: seoLangTag(lang),
    isPartOf: { "@id": base + "/#site" },
    about: { "@id": base + "/#person" },
    mainEntity: { "@id": base + "/#person" },
    primaryImageOfPage: { "@type": "ImageObject", url: base + "/logo.png" }
  }];
  if (SEO_UPDATED) graph[0].dateModified = SEO_UPDATED;
  graph.push(breadcrumb([{ name: SITE.name, url: base + "/" }, { name: title, url }]));
  if (slug === "about") graph.push(...faqGraph(base, lang));
  return docShell({ base, lang, current: slug, title, desc, url, eyebrow: tr(NAV_LABELS[slug], lang), urlFor: (l) => pageUrlFor(base, slug, l), md: "/" + slug + ".md", body, graph });
}
function renderProseMarkdown(slug, base, lang) {
  const page = PAGES[slug];
  // YAML frontmatter, so an agent gets the metadata without scraping the body.
  const out = [
    "---",
    "title: " + JSON.stringify(tr(page.title, lang)),
    "description: " + JSON.stringify(tr(page.desc, lang)),
    "canonical: " + base + "/" + slug,
    "language: " + lang,
    "---",
    "",
    "# " + tr(page.title, lang), ""
  ];
  out.push("> " + tr(page.desc, lang), "");
  const facts = [];
  if (tr(SEO.jobTitle, lang)) facts.push("- " + (lang === "fa" ? "نقش: " : "Role: ") + tr(SEO.jobTitle, lang));
  facts.push("- " + (lang === "fa" ? "تیم: " : "Team: ") + "Argneshin");
  if (SEO_CITY) facts.push("- " + (lang === "fa" ? "مکان: " : "Based in: ") + tr(SEO_CITY, lang));
  if (SEO_EMAIL) facts.push("- " + (lang === "fa" ? "ایمیل: " : "Email: ") + SEO_EMAIL);
  if (SEO_SINCE) facts.push("- " + (lang === "fa" ? "در برنامه‌نویسی از: " : "Programming since: ") + SEO_SINCE);
  out.push(...facts, "");
  for (const t of tr(page.body, lang)) out.push(t, "");
  if (slug === "about" && SEO_FAQ.length) {
    out.push("## " + tr(T.faqTitle, lang), "");
    for (const f of SEO_FAQ) out.push("### " + tr(f.q, lang), "", tr(f.a, lang), "");
  }
  if (SEO_UPDATED) out.push(tr(T.updated, lang) + ": " + fmtDate(SEO_UPDATED, lang), "");
  out.push("## Links", "");
  out.push("- [Home](" + base + "/)");
  for (const k of Object.keys(PAGES)) out.push("- [" + tr(PAGES[k].title, lang) + "](" + base + "/" + k + ")");
  out.push("- [Projects](" + base + "/projects.md)", "- [Blog](" + base + "/blog.md)");
  out.push("- [llms.txt](" + base + "/llms.txt)", "- [sitemap.xml](" + base + "/sitemap.xml)", "");
  return out.join("\n");
}
// ── /projects and /blog: published content, edited from /admin ──────
// Both pages are server-rendered from one KV entry, so there is no build step:
// you add an item in the panel and it is live on the page, the markdown twin and
// the feed at the same time.
var CONTENT_KEY = "content:v1";
var AD_KEY = "ad:v1";
var DONATE_GOAL_KEY = "donate:goal:v1";
async function getDonateGoal(env) {
  if (!env || !env.STATS_KV) return 0;
  try {
    const raw = await env.STATS_KV.get(DONATE_GOAL_KEY, "json");
    const n = Math.trunc(Number(raw && (raw.goal != null ? raw.goal : raw)));
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) {
    return 0;
  }
}
async function saveDonateGoal(env, n) {
  if (!env || !env.STATS_KV) throw new Error("KV not configured");
  const v = Math.trunc(Number(n));
  const goal = Number.isFinite(v) && v > 0 ? v : 0;
  await env.STATS_KV.put(DONATE_GOAL_KEY, JSON.stringify({ goal }));
}
function normAd(raw) {
  const c = raw && typeof raw === "object" ? raw : {};
  const fa = String((c.text && c.text.fa) || "").trim().slice(0, 200);
  const en = String((c.text && c.text.en) || "").trim().slice(0, 200);
  const url = String(c.url || "").trim();
  const color = String(c.color || "").trim();
  return {
    enabled: c.enabled === true || c.enabled === "yes" || c.enabled === "true" || c.enabled === 1,
    text: { fa, en },
    url: /^https?:\/\/[^\s]+$/i.test(url) ? url : "",
    color: /^[\d, ]+$/.test(color) && color.length ? color : "79,191,146"
  };
}
async function getAd(env) {
  if (!env || !env.STATS_KV) return { enabled: false, text: { fa: "", en: "" }, url: "", color: "79,191,146" };
  try { return normAd(await env.STATS_KV.get(AD_KEY, "json")); } catch (e) { return { enabled: false, text: { fa: "", en: "" }, url: "", color: "79,191,146" }; }
}
async function saveAd(env, data) { if (!env || !env.STATS_KV) throw new Error("KV not configured"); await env.STATS_KV.put(AD_KEY, JSON.stringify(normAd(data))); }
var CONTENT_EMPTY = { projects: [], posts: [] };
// A restore is a two-step operation: upload -> preview (stored for 15 minutes)
// -> explicit confirm. The state that is replaced is always kept first, so a
// mistaken restore can be undone from the same panel.
var RESTORE_PENDING_KEY = "content:restore-pending:v1";
var PRE_RESTORE_KEY = "content:pre-restore:v1";
// Values of the data keys a full-backup restore overwrote, kept for 30 days so
// the restore itself can be undone.
var PRE_RESTORE_KEYS_KEY = "content:pre-restore:keys:v1";
function backupValue(v) {
  if (v == null) return null;
  if (typeof v !== "string") return v;
  try { return JSON.parse(v); } catch (e) { return null; }
}
var INDEXNOW_LAST_KEY = "indexnow:last:v1";
var NAV_LABELS = {
  about: { fa: "درباره", en: "About" },
  projects: { fa: "پروژه‌ها", en: "Projects" },
  blog: { fa: "نوشته‌ها", en: "Blog" },
  shop: { fa: "فروشگاه", en: "Shop" },
  entities: { fa: "موجودیت‌ها", en: "Entities" },
  contact: { fa: "تماس", en: "Contact" },
  privacy: { fa: "حریم خصوصی", en: "Privacy" }
};
var T = {
  projectsTitle: { fa: "پروژه‌ها — عرشیا محبی (DevParsi)", en: "Projects — Arshia Mohebi (DevParsi)" },
  projectsDesc: { fa: "پروژه‌های عمومی عرشیا محبی (DevParsi): بک‌اند Go، ابزارهای خط فرمان و سرویس‌های Ubuntu و Cloudflare Workers.", en: "Public work by Arshia Mohebi (DevParsi): Go backends, command-line tools and services on Ubuntu and Cloudflare Workers." },
  projectsLead: { fa: "هر چیزی که اینجا فهرست شده عمومی است و لینکش قابل بررسی. کارهای خصوصی یا منتشرنشده اینجا نمی‌آیند؛ اگر چیزی نیست، یعنی هنوز منتشر نشده.", en: "Everything listed here is public and the link can be checked. Private or unpublished work is not listed: if something is missing, it has not been published yet." },
  projectsEmpty: { fa: "هنوز پروژه‌ای در این صفحه منتشر نشده است. کد عمومی من در سازمان گیت‌هاب Argneshin است و هر پروژه‌ای که منتشر شود، اول اینجا اضافه می‌شود.", en: "No project has been published on this page yet. My public code lives in the Argneshin GitHub organisation, and any project I publish is added here first." },
  blogTitle: { fa: "نوشته‌ها — عرشیا محبی (DevParsi)", en: "Writing — Arshia Mohebi (DevParsi)" },
  blogDesc: { fa: "نوشته‌های فنی عرشیا محبی (DevParsi) دربارهٔ Go، Ubuntu، Cloudflare Workers و کارهای واقعی.", en: "Technical writing by Arshia Mohebi (DevParsi) about Go, Ubuntu, Cloudflare Workers and work actually done." },
  blogLead: { fa: "هر نوشته از کاری می‌آید که واقعاً انجام شده: چه چیزی خراب بود، چه کاری کردم و چه چیزی یاد گرفتم. کوتاه و بدون مقدمه‌چینی.", en: "Every post comes from work actually done: what was broken, what I changed, and what I learned. Short posts, no throat-clearing." },
  blogEmpty: { fa: "هنوز نوشته‌ای منتشر نشده است. اولین نوشته دربارهٔ اجرای Go روی سرور Ubuntu خواهد بود.", en: "No post yet. The first one will be about running Go on an Ubuntu server." },
  updated: { fa: "آخرین بروزرسانی", en: "Last updated" },
  minRead: { fa: "دقیقه خواندن", en: "min read" },
  atAGlance: { fa: "در یک نگاه", en: "At a glance" },
  faqTitle: { fa: "سؤال‌های پرتکرار", en: "Frequently asked questions" },
  role: { fa: "نقش", en: "Role" },
  team: { fa: "تیم", en: "Team" },
  langs: { fa: "زبان‌ها", en: "Languages" },
  stack: { fa: "پشته", en: "Stack" },
  based: { fa: "مکان", en: "Based in" },
  since: { fa: "در برنامه‌نویسی از", en: "Programming since" },
  email: { fa: "ایمیل", en: "Email" },
  emailNote: { fa: "برای پیام‌های رسمی‌تر؛ تلگرام سریع‌تر جواب می‌گیرد.", en: "For more formal messages; Telegram gets a faster reply." },
  back: { fa: "همهٔ نوشته‌ها", en: "All posts" }
};
function contentSlug(s) {
  return String(s || "").toLowerCase().trim().replace(/[^a-z0-9\u0600-\u06FF\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}
function normContent(raw) {
  const out = { projects: [], posts: [] };
  const c = raw && typeof raw === "object" ? raw : {};
  if (Array.isArray(c.projects)) {
    out.projects = c.projects.filter((p) => p && typeof p === "object" && (tr(p.title, "en") || tr(p.title, "fa"))).map((p, i) => ({
      id: String(p.id || "p" + i),
      title: { fa: String(tr(p.title, "fa") || "").slice(0, 120), en: String(tr(p.title, "en") || "").slice(0, 120) },
      desc: { fa: String(tr(p.desc, "fa") || "").slice(0, 600), en: String(tr(p.desc, "en") || "").slice(0, 600) },
      url: /^https:\/\/[^\s]+$/i.test(String(p.url || "")) ? String(p.url) : "",
      tags: (Array.isArray(p.tags) ? p.tags : []).map((t) => String(t).slice(0, 24)).filter(Boolean).slice(0, 6),
      year: /^\d{4}$/.test(String(p.year || "")) ? String(p.year) : "",
      added: /^\d{4}-\d{2}-\d{2}/.test(String(p.added || "")) ? String(p.added).slice(0, 10) : "",
      status: p.status === "draft" ? "draft" : "published"
    }));
  }
  if (Array.isArray(c.posts)) {
    out.posts = c.posts.filter((p) => p && typeof p === "object" && (tr(p.title, "en") || tr(p.title, "fa"))).map((p, i) => ({
      slug: contentSlug(p.slug || tr(p.title, "en") || "post-" + i) || "post-" + i,
      title: { fa: String(tr(p.title, "fa") || "").slice(0, 140), en: String(tr(p.title, "en") || "").slice(0, 140) },
      desc: { fa: String(tr(p.desc, "fa") || "").slice(0, 300), en: String(tr(p.desc, "en") || "").slice(0, 300) },
      body: { fa: String(tr(p.body, "fa") || "").slice(0, 20000), en: String(tr(p.body, "en") || "").slice(0, 20000) },
      date: /^\d{4}-\d{2}-\d{2}/.test(String(p.date || "")) ? String(p.date).slice(0, 10) : "",
      status: p.status === "draft" ? "draft" : "published"
    }));
  }
  out.projects.sort((a, b) => String(b.year || "").localeCompare(String(a.year || "")) || String(b.added || "").localeCompare(String(a.added || "")));
  out.posts.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  return out;
}
// Drafts live in the same KV entry so they can be written and previewed from
// /admin, but every public surface (pages, post URLs, markdown twins,
// feed and sitemap) reads through this filter.
function publishedOnly(list) {
  return (Array.isArray(list) ? list : []).filter((p) => p && p.status !== "draft");
}
async function getContent(env) {
  if (!env || !env.STATS_KV) return CONTENT_EMPTY;
  try {
    return await memo("content", 15e3, async () => normContent(await env.STATS_KV.get(CONTENT_KEY, "json")));
  } catch (e) {
    return CONTENT_EMPTY;
  }
}
async function saveContent(env, data) {
  if (!env || !env.STATS_KV) throw new Error("KV not configured");
  const next = normContent(data);
  await env.STATS_KV.put(CONTENT_KEY, JSON.stringify(next));
  memoStore.delete("content");
  return next;
}
// Count exactly what a restore would add, remove and change, using the same
// normalised records that will be saved.
// The confirmation page. Nothing is written until the button on this page is
// pressed; the uploaded file waits in KV with a 15-minute expiry.
function renderRestorePlan(plan, lang) {
  const L = (fa, en) => admT(lang, fa, en);
  const words = { projects: L("پروژه‌ها", "Projects"), posts: L("نوشته‌ها", "Posts"), products: L("محصولات", "Products") };
  const rows = restorePlanCounts(plan).map(([k, d]) =>
    '<tr><th scope="row">' + escHtml(words[k]) + '</th><td>' + d.added + '</td><td>' + d.changed + '</td><td>' + d.removed + '</td></tr>'
  ).join('');
  const title = L("پیش‌نمایش بازگردانی", "Restore preview");
  const parts = [
    '<!DOCTYPE html><html lang="' + escHtml(lang) + '" dir="' + (lang === "fa" ? "rtl" : "ltr") + '"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">',
    '<title>' + escHtml(title) + ' · ' + escHtml(SITE.name) + '</title><style nonce="{{CSP_NONCE}}">' + PROSE_CSS + ADMIN_CSS + FOOTER_CSS + '</style></head>',
    '<body class="adm"><main class="adm-wrap"><div class="adm-head"><h1>' + escHtml(title) + '</h1><p>',
    escHtml(L("هیچ چیزی هنوز تغییر نکرده است. با تأیید، ابتدا از وضعیت فعلی یک نسخه نگه داشته می‌شود و بعد این تغییرها اعمال می‌شوند.", "Nothing has changed yet. On confirmation the current state is saved first, then these changes are applied.")),
    '</p></div><div class="adm-box"><h2>' + escHtml(L("تغییرهای فایل", "Changes in the file")) + '</h2>',
    '<p class="hint">' + escHtml(L("حالت: ", "Mode: ") + (plan.mode === "merge" ? L("ادغام", "Merge") : L("جایگزینی کامل", "Replace"))) + '</p>',
    '<table class="adm-table"><thead><tr><th></th><th>' + escHtml(L("افزوده", "Added")) + '</th><th>' + escHtml(L("تغییر", "Changed")) + '</th><th>' + escHtml(L("حذف", "Removed")) + '</th></tr></thead><tbody>' + rows + '</tbody></table>',
    plan.mode === "replace" ? '<p class="adm-note">' + escHtml(L("در حالت جایگزینی، هر موردی که در فایل نیست حذف می‌شود.", "In replace mode, anything not in the file is removed.")) + '</p>' : '',
    plan.kind === "full" ? '<p class="adm-note">' + escHtml(L("این بکاپ کامل " + plan.keyCount + " کلید داده (سفارش‌ها، یادگاری، رکوردها، آمار) را هم می‌نویسد؛ مقدار فعلی هریک برای بازگشت ۳۰ روز نگه داشته می‌شود و کلیدهای حساس هرگز بازگردانی نمی‌شوند.", "This full backup also writes " + plan.keyCount + " data keys (orders, guestbook, scores, counters). Their current values are kept for 30 days, and credentials are never restored.")) + '</p>' : '',
    '<form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="content.restore"><input type="hidden" name="token" value="' + escHtml(plan.token) + '"><input type="hidden" name="tab" value="backup"><input type="hidden" name="lang" value="' + escHtml(lang) + '">',
    '<div class="checks"><label><input type="checkbox" name="confirm" value="yes" required> ' + escHtml(L("این تغییرها را بررسی کردم و می‌خواهم اعمال شوند", "I have reviewed these changes and want to apply them")) + '</label></div>',
    '<p><button type="submit">' + escHtml(L("اعمال بازگردانی", "Apply restore")) + '</button> <a class="adm-btn ghost" href="/admin?tab=backup&lang=' + escHtml(lang) + '">' + escHtml(L("انصراف", "Cancel")) + '</a></p></form></div>' +
      '<footer class="crf"><p class="sig">' + escHtml(FOOTER_SIG) + '</p><p class="cr">' + escHtml(FOOTER_COPY) + '</p></footer></main></body></html>'
  ];
  return parts.join('');
}
async function handleRestorePreview(request, env) {
  if (!getEnv(env, "STATS_PASSWORD")) return new Response("Not configured", { status: 503 });
  const guard = basicAuthOr401(request, env, "Content Admin");
  if (guard) return guard;
  const token = new URL(request.url).searchParams.get("token") || "";
  let plan = null;
  try { plan = await env.STATS_KV.get(RESTORE_PENDING_KEY, "json"); } catch (e) { plan = null; }
  if (!plan || !token || !safeEqual(String(plan.token || ""), token)) {
    return new Response("This restore preview has expired. Upload the file again.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
  return new Response(renderRestorePlan(plan, plan.lang === "en" ? "en" : "fa"), {
    headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" }
  });
}
function postUrl(base, slug, lang) {
  return base + "/blog/" + slug + (lang === DEFAULT_LANG ? "" : "?lang=" + lang);
}
function fmtDate(iso, lang) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ""))) return String(iso || "");
  const d = new Date(iso + "T00:00:00Z");
  if (isNaN(d.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat(lang === "fa" ? "fa-IR" : "en", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" }).format(d);
  } catch (e) {
    return String(iso);
  }
}
function readingTime(text, lang) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / (lang === "fa" ? 180 : 220)));
}
// Minimal markdown for post bodies: headings, lists, paragraphs, links, bold, code.
// Everything is escaped first, so a post body can never inject markup.
// A post body is laid out in the direction of its own first letter: a Persian
// post stays RTL on the English page and an English post stays LTR on the
// Persian one. The blocks inside still use dir="auto" for mixed content, but a
// dir="auto" container would be resolved as Latin because its children set
// their own direction.
function textDir(text) {
  const m = String(text || "").match(/[A-Za-z\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/);
  if (!m) return "ltr";
  return /[A-Za-z]/.test(m[0]) ? "ltr" : "rtl";
}
function miniMd(text) {
  const inline = (s) => escHtml(s)
    .replace(/\[([^\]]{1,120})\]\(((?:https?:\/\/|\/|#)[^\s)]{0,300})\)/g, '<a href="$2" rel="noopener">$1</a>')
    .replace(/\*\*([^*\n]{1,120})\*\*/g, "<strong>$1</strong>")
    .replace(/`([^`\n]{1,120})`/g, "<code>$1</code>");
  const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let para = [], list = false;
  const flush = () => {
    if (para.length) {
      out.push('<p dir="auto">' + inline(para.join(" ")) + "</p>");
      para = [];
    }
    if (list) {
      out.push("</ul>");
      list = false;
    }
  };
  for (const raw of lines) {
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) {
      flush();
      continue;
    }
    let m = /^(#{2,3})\s+(.*)$/.exec(line);
    if (m) {
      flush();
      out.push('<h' + m[1].length + ' dir="auto">' + inline(m[2]) + "</h" + m[1].length + ">");
      continue;
    }
    m = /^[-*]\s+(.*)$/.exec(line);
    if (m) {
      if (para.length) {
        out.push('<p dir="auto">' + inline(para.join(" ")) + "</p>");
        para = [];
      }
      if (!list) {
        out.push("<ul>");
        list = true;
      }
      out.push("<li>" + inline(m[1]) + "</li>");
      continue;
    }
    if (list) {
      out.push("</ul>");
      list = false;
    }
    para.push(line.trim());
  }
  flush();
  return out.join("\n");
}
// One HTML shell for every server-rendered page (/about, /projects, /blog, posts).
function docShell(o) {
  const base = o.base, lang = o.lang;
  const dir = lang === "fa" ? "rtl" : "ltr";
  const url = o.url;
  const urlFor = o.urlFor || ((l) => url);
  const homeFor = (l) => base + (l === DEFAULT_LANG ? "/" : "/?lang=" + l);
  const nav = ["about", "projects", "blog", "shop", "entities", "contact", "privacy"].map((k) =>
    '<a href="' + escHtml(pageUrlFor(base, k, lang)) + '"' + (k === o.current ? ' aria-current="page"' : "") + ">" + escHtml(tr(NAV_LABELS[k], lang)) + "</a>"
  ).join("");
  const langSwitch = LANGS.map((l) =>
    '<a href="' + escHtml(urlFor(l)) + '" hreflang="' + escHtml(seoLangTag(l)) + '" lang="' + escHtml(l) + '"' + (l === lang ? ' aria-current="true"' : "") + ">" + (l === "fa" ? "فارسی" : "English") + "</a>"
  ).join("");
  const hreflang = LANGS.map((l) => '<link rel="alternate" hreflang="' + escHtml(seoLangTag(l)) + '" href="' + escHtml(urlFor(l)) + '" />').join("") +
    '<link rel="alternate" hreflang="x-default" href="' + escHtml(urlFor(DEFAULT_LANG)) + '" />';
  const graph = (o.graph || []).slice();
  const jsonLd = graph.length ? '<script type="application/ld+json" nonce="{{CSP_NONCE}}">' + scriptJson({ "@context": "https://schema.org", "@graph": graph }) + "</script>\n" : "";
  const ogType = o.article ? "article" : "website";
  const articleMeta = o.article && o.published ? '<meta property="article:published_time" content="' + escHtml(o.published) + '" />\n<meta property="article:author" content="' + escHtml(tr(SEO.fullName, lang) || SITE.name) + '" />\n' : "";
  const eyebrow = o.eyebrow || (o.current && NAV_LABELS[o.current] ? tr(NAV_LABELS[o.current], lang) : "");
  const updated = SEO_UPDATED ? '<p class="updated"><time datetime="' + escHtml(SEO_UPDATED) + '">' + escHtml(tr(T.updated, lang)) + ": " + escHtml(fmtDate(SEO_UPDATED, lang)) + "</time></p>" : "";
  const lede = o.desc && o.showDesc !== false ? '<p class="lede">' + escHtml(o.desc) + "</p>\n" : "";
  return "<!DOCTYPE html>\n<html lang=\"" + escHtml(lang) + "\" dir=\"" + dir + "\">\n<head>\n<meta charset=\"UTF-8\" />\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n" +
    "<title>" + escHtml(o.title) + "</title>\n<meta name=\"description\" content=\"" + escHtml(o.desc) + "\" />\n" +
    '<meta name="robots" content="' + escHtml(o.robots || "index, follow, max-snippet:-1, max-image-preview:large") + '" />\n' +
    '<meta name="author" content="' + escHtml(tr(SEO.fullName, lang) || SITE.name) + '" />\n' +
    (SEO_KEYWORDS.length ? '<meta name="keywords" content="' + escHtml(SEO_KEYWORDS.slice(0, 20).join(", ")) + '" />\n' : "") +
    '<meta name="theme-color" content="#f4faf6" />\n<meta name="color-scheme" content="light" />\n' +
    '<link rel="canonical" href="' + escHtml(url) + '" />\n' + hreflang +
    (o.md ? '<link rel="alternate" type="text/markdown" href="' + escHtml(base + o.md) + '" />\n' : "") +
    '<link rel="describedby" type="text/plain" href="' + escHtml(base + "/llms.txt") + '" />\n<link rel="manifest" href="/manifest.webmanifest" />\n' +
    '<link rel="icon" href="/icon-64.png" type="image/png" sizes="64x64" />\n<link rel="apple-touch-icon" href="/icon-180.png" />\n' + fontPreload(lang) + '<link rel="stylesheet" href="/fonts.css" />\n' +
    '<meta property="og:type" content="' + ogType + '" />\n<meta property="og:title" content="' + escHtml(o.title) + '" />\n' +
    '<meta property="og:description" content="' + escHtml(o.desc) + '" />\n<meta property="og:url" content="' + escHtml(url) + '" />\n' +
    '<meta property="og:image" content="' + escHtml(base + "/og.png") + '" />\n<meta property="og:image:width" content="1200" />\n<meta property="og:image:height" content="630" />\n' +
    '<meta property="og:site_name" content="' + escHtml(SITE.name) + '" />\n' +
    '<meta property="og:locale" content="' + (lang === "fa" ? "fa_IR" : "en_US") + '" />\n' + articleMeta +
    '<meta name="twitter:card" content="summary_large_image" />\n<meta name="twitter:title" content="' + escHtml(o.title) + '" />\n<meta name="twitter:description" content="' + escHtml(o.desc) + '" />\n<meta name="twitter:image" content="' + escHtml(base + "/og.png") + '" />\n' +
    (o.head || "") + "<style nonce=\"{{CSP_NONCE}}\">" + PROSE_CSS + A11Y_CSS + FOOTER_CSS + "</style>\n" + jsonLd + "</head>\n<body>\n" +
    '<a class="skip" href="#main">' + escHtml(skipLabel(lang)) + "</a>\n<div class=\"wrap\">\n" +
    '<header class="top"><a class="brand" href="' + escHtml(homeFor(lang)) + '"><picture><source srcset="/logo.webp" type="image/webp" /><img src="/logo.png" alt="" width="40" height="40" /></picture>' + escHtml(SITE.name) + '</a><div class="lang">' + langSwitch + "</div></header>\n" +
    '<nav class="pills">' + nav + "</nav>\n" +
    "<main class=\"card\" id=\"main\" tabindex=\"-1\">\n" + (eyebrow ? '<p class="eyebrow">' + escHtml(eyebrow) + "</p>\n" : "") + "<h1>" + escHtml(o.title) + "</h1>\n" + lede + o.body + "\n" + updated + "\n</main>\n" +
    '<nav class="bot" aria-label="' + escHtml(lang === "fa" ? "پیوندهای صفحه" : "Page links") + '"><a href="' + escHtml(base + "/") + '">' + escHtml(lang === "fa" ? "صفحهٔ اصلی" : "Home") + "</a>" +
    '<a href="' + escHtml(base + "/index.md") + '">index.md</a>' +
    '<a href="' + escHtml(base + "/llms.txt") + '">llms.txt</a>' +
    '<a href="' + escHtml(base + "/sitemap.xml") + '">sitemap</a>' +
    '<a href="' + escHtml(base + "/blog/feed.xml") + '">RSS</a></nav>\n' +
    '<footer class="crf"><p class="sig">' + escHtml(FOOTER_SIG) + '</p><p class="cr">' + escHtml(FOOTER_COPY) + '</p></footer>\n</div>\n</body>\n</html>\n';
}
function breadcrumb(items) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url }))
  };
}
function faqGraph(base, lang) {
  if (!SEO_FAQ.length) return [];
  return [{
    "@type": "FAQPage",
    "@id": base + "/about#faq",
    url: pageUrlFor(base, "about", lang),
    inLanguage: seoLangTag(lang),
    mainEntity: SEO_FAQ.map((f) => ({
      "@type": "Question",
      name: tr(f.q, lang),
      acceptedAnswer: { "@type": "Answer", text: tr(f.a, lang) }
    }))
  }];
}
function faqHtml(lang) {
  if (!SEO_FAQ.length) return "";
  const rows = SEO_FAQ.map((f) => "<h3>" + escHtml(tr(f.q, lang)) + "</h3><p>" + escHtml(tr(f.a, lang)) + "</p>").join("\n");
  return '<section class="faq"><h2>' + escHtml(tr(T.faqTitle, lang)) + "</h2>\n" + rows + "</section>";
}
function atAGlanceHtml(lang) {
  const rows = [];
  const add = (k, v) => {
    if (v) rows.push('<tr><th scope="row">' + escHtml(k) + "</th><td>" + v + "</td></tr>");
  };
  add(tr(T.role, lang), escHtml(tr(SEO.jobTitle, lang)));
  add(tr(T.team, lang), "Argneshin");
  add(tr(T.langs, lang), "Go · HTML · CSS · JavaScript");
  add(tr(T.stack, lang), escHtml(SEO_KNOWS.slice(0, 8).join(" · ")));
  add(tr(T.based, lang), SEO_CITY ? escHtml(tr(SEO_CITY, lang)) : "");
  add(tr(T.since, lang), SEO_SINCE ? escHtml(SEO_SINCE) : "");
  add(tr(T.email, lang), SEO_EMAIL ? '<a href="mailto:' + escHtml(SEO_EMAIL) + '">' + escHtml(SEO_EMAIL) + '</a> <span class="muted">— ' + escHtml(tr(T.emailNote, lang)) + "</span>" : "");
  if (!rows.length) return "";
  return '<section class="glance"><h2>' + escHtml(tr(T.atAGlance, lang)) + "</h2><table>" + rows.join("") + "</table></section>";
}
async function handleProjectsPage(request, url, env) {
  const lang = pageLang(url);
  const base = seoBase(url);
  const c = await getContent(env);
  if (request && wantsMarkdown(request)) return contentMarkdown("projects", base, lang, c);
  const items = publishedOnly(c.projects);
  let body = "<p>" + escHtml(tr(T.projectsLead, lang)) + "</p>";
  if (items.length) {
    body += '<ul class="items">' + items.map((p) => {
      const t = escHtml(tr(p.title, lang) || tr(p.title, "en") || p.id);
      const d = escHtml(tr(p.desc, lang) || tr(p.desc, "en"));
      const tags = p.tags.length ? '<div class="tags">' + p.tags.map((x) => '<span class="tag">' + escHtml(x) + "</span>").join("") + "</div>" : "";
      return '<li><h2 dir="auto">' + (p.url ? '<a href="' + escHtml(p.url) + '" rel="noopener">' + t + "</a>" : t) + "</h2>" +
        (d ? '<p class="d" dir="auto">' + d + "</p>" : "") + tags +
        (p.year ? '<p class="meta">' + escHtml(p.year) + "</p>" : "") + "</li>";
    }).join("\n") + "</ul>";
  } else {
    body += '<p class="empty">' + escHtml(tr(T.projectsEmpty, lang)) + "</p>";
  }
  const url0 = pageUrlFor(base, "projects", lang);
  const graph = [
    { "@type": "CollectionPage", "@id": url0 + "#page", url: url0, name: tr(T.projectsTitle, lang), description: tr(T.projectsDesc, lang), inLanguage: seoLangTag(lang), isPartOf: { "@id": base + "/#site" }, about: { "@id": base + "/#person" } },
    {
      "@type": "ItemList",
      "@id": url0 + "#list",
      numberOfItems: items.length,
      itemListElement: items.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "SoftwareSourceCode",
          name: tr(p.title, lang) || tr(p.title, "en"),
          description: tr(p.desc, lang) || tr(p.desc, "en"),
          author: { "@id": base + "/#person" },
          inLanguage: seoLangTag(lang),
          ...(p.url ? { codeRepository: p.url, url: p.url } : {})
        }
      }))
    },
    breadcrumb([{ name: SITE.name, url: base + "/" }, { name: tr(T.projectsTitle, lang), url: url0 }])
  ];
  return new Response(docShell({ base, lang, current: "projects", title: tr(T.projectsTitle, lang), desc: tr(T.projectsDesc, lang), url: url0, urlFor: (l) => pageUrlFor(base, "projects", l), md: "/projects.md", body, graph }), {
    headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "public, max-age=300", vary: "Accept" }
  });
}
// ── Shop helpers shared by the page, the markdown twin and the admin panel ──
// Achievements live in localStorage so a purchase on /shop still counts when
// the visitor comes back to the home page. No account, no webhook, no server write.
function achInline() {
  return '<script nonce="{{CSP_NONCE}}">function lzAch(id,fromServer){var SERVER_VERIFIED=["shop1-invoice","shop1-buy"];if(SERVER_VERIFIED.indexOf(id)!==-1&&!fromServer)return;try{var a=JSON.parse(localStorage.getItem("lz_ach")||"[]");if(a.indexOf(id)===-1){a.push(id);localStorage.setItem("lz_ach",JSON.stringify(a));}}catch(e){}}' +
    'document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest(\'a[href^="https://daramet.com/"],a[href^="https://www.daramet.com/"]\'):null;if(a)lzAch("daramet-shop");});' +
    'function lzSubmit(f){var b=f.querySelector(\'button[type="submit"]\');if(!b)return true;if(b.getAttribute("aria-busy")==="true")return false;b.setAttribute("aria-busy","true");b.disabled=true;setTimeout(function(){b.disabled=false;b.removeAttribute("aria-busy");},15000);return true;}document.addEventListener("submit",function(e){var f=e.target;if(f&&f.classList&&f.classList.contains("shop-form")){if(!lzSubmit(f))e.preventDefault();}});</script>';
}
function achUnlockInline(id) {
  return "<script nonce=\"{{CSP_NONCE}}\">lzAch(" + JSON.stringify(id) + ")</script>";
}
// ── Shop: the catalogue is written in /admin and stored in KV ───────────────
// A product is either paid with a NoaPay invoice created here, or the buy
// button opens the product page on another store. Nothing is scraped and no
// product data comes from a third party.
var SHOP_KEY = "shop:v1";
var SHOP_MAX_FIELDS = 8;
var SHOP_FIELD_PRESETS = {
  fullname: { fa: "نام و نام خانوادگی", en: "Full name", type: "text" },
  phone: { fa: "شماره تماس", en: "Phone", type: "tel" },
  address: { fa: "آدرس", en: "Address", type: "text" },
  description: { fa: "توضیحات", en: "Description", type: "textarea" },
  custom: { fa: "فیلد دلخواه", en: "Custom field", type: "text" }
};
var SHOP_TYPES = ["text", "tel", "email", "url", "number", "textarea"];
var SHOP_EMPTY = {
  products: [],
  custom: { enabled: false, min: 1000, title: { fa: "", en: "" }, desc: { fa: "", en: "" }, fields: [] },
  featuredId: ""
};
function shopLang(lang, fa, en) { return lang === "fa" ? fa : en; }
function shopInt(v, min, max) {
  const n = parseInt(String(v == null ? "" : v).replace(/[^\d-]/g, ""), 10);
  if (!Number.isFinite(n)) return min || 0;
  return Math.max(min || 0, Math.min(max || 1e12, n));
}
function shopFieldKey(raw, i) {
  const k = String(raw || "").toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 20);
  return k || "field" + (i + 1);
}
function shopFields(raw) {
  const out = [];
  const seen = {};
  for (const f of (Array.isArray(raw) ? raw : [])) {
    if (!f || typeof f !== "object") continue;
    let key = shopFieldKey(f.key, out.length);
    while (seen[key]) key = key.slice(0, 16) + "_" + (out.length + 1);
    seen[key] = 1;
    const preset = SHOP_FIELD_PRESETS[key];
    out.push({
      key,
      label: {
        fa: String(tr(f.label, "fa") || (preset ? preset.fa : "")).slice(0, 60),
        en: String(tr(f.label, "en") || (preset ? preset.en : "")).slice(0, 60)
      },
      type: SHOP_TYPES.indexOf(f.type) !== -1 ? f.type : preset ? preset.type : "text",
      required: !!f.required
    });
    if (out.length >= SHOP_MAX_FIELDS) break;
  }
  return out;
}
function normShop(raw) {
  const c = raw && typeof raw === "object" ? raw : {};
  const products = [];
  for (const p of (Array.isArray(c.products) ? c.products : [])) {
    if (!p || typeof p !== "object") continue;
    const nameFa = String(tr(p.name, "fa") || "").slice(0, 120);
    const nameEn = String(tr(p.name, "en") || "").slice(0, 120);
    if (!nameFa && !nameEn) continue;
    const price = shopInt(p.price, 0, 1e12);
    const url = /^https:\/\/[^\s]+$/i.test(String(p.url || "")) ? String(p.url).slice(0, 500) : "";
    const mode = p.mode === "redirect" && url ? "redirect" : "invoice";
    products.push({
      id: /^[a-z0-9-]{1,40}$/.test(String(p.id || "")) ? String(p.id) : "prd-" + products.length,
      name: { fa: nameFa, en: nameEn },
      desc: { fa: String(tr(p.desc, "fa") || "").slice(0, 1200), en: String(tr(p.desc, "en") || "").slice(0, 1200) },
      price,
      mode,
      url,
      fields: shopFields(p.fields),
      active: p.active !== false,
      created: /^\d{4}-\d{2}-\d{2}/.test(String(p.created || "")) ? String(p.created).slice(0, 10) : ""
    });
  }
  const cu = c.custom && typeof c.custom === "object" ? c.custom : {};
  const custom = {
    enabled: !!cu.enabled,
    min: shopInt(cu.min, 1000, 1e9),
    title: { fa: String(tr(cu.title, "fa") || "").slice(0, 80), en: String(tr(cu.title, "en") || "").slice(0, 80) },
    desc: { fa: String(tr(cu.desc, "fa") || "").slice(0, 400), en: String(tr(cu.desc, "en") || "").slice(0, 400) },
    fields: shopFields(cu.fields)
  };
  const featuredId = /^[a-z0-9-]{1,40}$/.test(String(c.featuredId || "")) ? String(c.featuredId) : "";
  return { products, custom, featuredId };
}
// Distinguish "no catalogue has been published" from "the catalogue could not
// be read": both used to return an empty shop and look identical on the page.
// The Daramet shop is a separate store, so neither state says anything about
// whether daramet.com is up; /api/donate-stats reads a different endpoint.
async function readShop(env) {
  if (!env || !env.STATS_KV) return { shop: SHOP_EMPTY, status: "unavailable" };
  try {
    const raw = await memo("shop", 10e3, async () => await env.STATS_KV.get(SHOP_KEY, "json"));
    return { shop: normShop(raw), status: raw && typeof raw === "object" ? "ok" : "empty" };
  } catch (e) {
    return { shop: SHOP_EMPTY, status: "error" };
  }
}
async function getShop(env) {
  return (await readShop(env)).shop;
}
async function saveShop(env, data) {
  if (!env || !env.STATS_KV) throw new Error("KV not configured");
  const next = normShop(data);
  await env.STATS_KV.put(SHOP_KEY, JSON.stringify(next));
  memoStore.delete("shop");
  return next;
}
function shopPriceLabel(n) {
  return Number(n || 0).toLocaleString("en-US");
}
function shopFieldInput(f, lang, idPrefix) {
  const id = idPrefix + "-" + f.key;
  const label = escHtml(tr(f.label, lang) || f.key) + (f.required ? ' <span class="req" aria-hidden="true">*</span>' : "");
  const common = ' id="' + escHtml(id) + '" name="' + escHtml(f.key) + '"' + (f.required ? " required" : "") + ' aria-required="' + (f.required ? "true" : "false") + '"';
  if (f.type === "textarea") {
    return '<label class="shop-field" for="' + escHtml(id) + '"><span>' + label + "</span><textarea" + common + ' rows="3" maxlength="1200"></textarea></label>';
  }
  const type = f.type === "tel" ? "tel" : f.type === "email" ? "email" : f.type === "url" ? "url" : f.type === "number" ? "number" : "text";
  const extra = f.type === "tel" ? ' inputmode="tel" autocomplete="tel"' : f.type === "email" ? ' autocomplete="email"' : f.type === "number" ? ' inputmode="numeric"' : "";
  return '<label class="shop-field" for="' + escHtml(id) + '"><span>' + label + '</span><input type="' + type + '"' + common + extra + ' maxlength="300"></label>';
}
// The return URL carries either the order ref or the invoice token, so accept
// both. Nothing is written unless the gateway reports a state the order may
// move to, and a paid order is never touched again.
async function handleAchievements(request, env, url) {
  const ref = String((url.searchParams.get("ref") || "")).trim();
  const out = [];
  if (isOrderRef(ref) && env && env.STATS_KV) {
    const order = await noapayGetOrder(env, ref);
    if (order && order.kind === "shop") {
      // The invoice exists on the server: this is the "invoice created" event.
      // The purchase badge is only added for a confirmed payment.
      out.push("shop1-invoice");
      if (order.status === "paid") out.push("shop1-buy");
    }
  }
  return new Response(JSON.stringify({ achievements: out }), {
    headers: { "content-type": "application/json", "cache-control": "no-store" }
  });
}
async function refreshNoaPayOrder(env, refOrToken, cfg) {
  let ref = String(refOrToken || "");
  if (ref && !isOrderRef(ref)) ref = await noapayResolveToken(env, ref);
  const order = ref ? await noapayGetOrder(env, ref) : null;
  if (!order) return null;
  if (!order.invoice_token || !cfg || !cfg.apiKey || order.status === "paid") return order;
  if (!shouldPoll(order, Date.now())) return order;
  try {
    const r = await fetch("https://noapay.org/api/v1/invoice/" + encodeURIComponent(order.invoice_token), {
      headers: { "X-API-Key": cfg.apiKey },
      signal: AbortSignal.timeout(6e3)
    });
    if (!r.ok) return order;
    const j = await r.json().catch(() => null);
    const raw = j && j.data && j.data.status ? String(j.data.status) : "";
    if (!raw) return order;
    const st = noapayState(raw);
    const received = j && j.data ? j.data : {};
    if (st === order.status) return order;
    if (st === "paid") {
      const stored = order.total_toman != null ? order.total_toman : order.amount;
      const sent = received.total_toman != null ? received.total_toman : received.total;
      if (!amountMatches(stored, sent)) {
        await noapayTransition(env, ref, "verification_required", { event: "cron.amount_mismatch" }).catch(() => null);
        await noapayAudit(env, { ref, kind: "order", event: "cron.amount_mismatch", status: raw });
        return await noapayGetOrder(env, ref) || order;
      }
    }
    const res = await noapayTransition(env, ref, st, { event: "cron." + raw, checked: new Date().toISOString() });
    if (!res.ok) await noapayAudit(env, { ref, kind: "order", event: "cron.ignored", status: raw, reason: res.reason });
  } catch (e) {
  }
  return await noapayGetOrder(env, ref) || order;
}
// One path for both shop orders and custom amounts: the order record is stored
// before the invoice exists, the invoice token is indexed before the order is
// updated, and every failure leaves a state that can be checked by hand.
async function startInvoiceOrder(env, request, draft, lang) {
  const cfg = await noapayConfig(env);
  if (!isNoaPayConfigured(cfg)) return shopRedirect(request, "unconfigured", lang);
  let order;
  try {
    order = await noapayCreateOrder(env, draft);
  } catch (e) {
    return shopRedirect(request, "api", lang);
  }
  const ref = order.ref;
  // The gateway only accepts a return URL on the host registered for the key.
  // Build it from the canonical site address, never from a spoofable Host.
  const returnBase = SEO_SITE || new URL(request.url).origin;
  const returnUrl = returnBase + "/shop?ref=" + ref + (lang !== DEFAULT_LANG ? "&lang=" + lang : "");
  let d = null;
  try {
    const res = await fetch("https://noapay.org/api/v1/invoice/create", {
      method: "POST",
      headers: { "X-API-Key": cfg.apiKey, "content-type": "application/json" },
      body: JSON.stringify({ amount: order.amount, payment_channel: "web", metadata: String(order.desc || "").slice(0, 250), reuse: false, return_url: returnUrl }),
      signal: AbortSignal.timeout(2e4)
    });
    const data = await res.json().catch(() => null);
    if (data && data.success && data.data && data.data.payment_url && data.data.invoice_token) d = data.data;
    if (!d) {
      // Keep the gateway's own error so the owner can see why it failed in the
      // admin payments tab instead of a generic "could not be created".
      const gwErr = data && (data.error_code || data.error) ? String(data.error_code || data.error) : ("HTTP " + res.status);
      await noapayAudit(env, { ref, kind: "order", event: "invoice.create.failed", reason: gwErr }).catch(() => null);
      await noapayTransition(env, ref, "verification_required", { event: "invoice.create.failed", note: gwErr }).catch(() => null);
    }
  } catch (e) {
    d = null;
    await noapayAudit(env, { ref, kind: "order", event: "invoice.create.failed", reason: String((e && e.message) || e) }).catch(() => null);
    await noapayTransition(env, ref, "verification_required", { event: "invoice.create.failed", note: String((e && e.message) || e) }).catch(() => null);
  }
  if (!d) {
    // A timeout can still mean the gateway made the invoice, so the order is
    // parked for a manual check instead of being deleted or marked paid.
    return shopRedirect(request, "api", lang);
  }
  const patch = {
    event: "invoice.created",
    invoice_token: String(d.invoice_token),
    payment_url: String(d.payment_url),
    total_toman: parseToman(d.total_toman)
  };
  try {
    // Index first: if the order update below fails, the webhook still resolves
    // the ref from the token and can record the payment.
    await env.STATS_KV.put(invoiceKey(patch.invoice_token), ref);
    await noapayTransition(env, ref, "pending", patch);
  } catch (e) {
    await noapayAudit(env, { ref, kind: "order", event: "storage.failed.after_invoice", invoice_token: patch.invoice_token });
    await noapayTransition(env, ref, "verification_required", Object.assign({ event: "storage.failed" }, patch)).catch(() => null);
  }
  return new Response(null, { status: 303, headers: { location: patch.payment_url, "cache-control": "no-store" } });
}
async function handleShopPage(request, url, env) {
  if (request && wantsMarkdown(request)) return handleShopMarkdown(url, env);
  const lang = pageLang(url);
  const base = seoBase(url);
  const S = (fa, en) => shopLang(lang, fa, en);
  const catalog = await readShop(env);
  const shop = catalog.shop;
  const catalogFailed = catalog.status === "error" || catalog.status === "unavailable";
  const products = shop.products.filter((p) => p.active);
  const cfg = await noapayConfig(env);
  const ref = ((url.searchParams.get("ref")) || "").trim();
  const tokenParam = ((url.searchParams.get("token")) || "").trim();
  const key = ref || tokenParam;
  const error = ((url.searchParams.get("error")) || "").trim();
  const customOpen = url.searchParams.get("custom") === "1";
  let order = key ? await refreshNoaPayOrder(env, key, cfg) : null;
  const title = S("فروشگاه — عرشیا محبی (DevParsi)", "Shop — Arshia Mohebi (DevParsi)");
  const desc = S(
    "محصولات دیجیتال و خدمات DevParsi با قیمت به تومان؛ پرداخت امن با فاکتور یا رفتن به صفحهٔ فروشگاه محصول.",
    "DevParsi digital products and services priced in Toman; pay securely with an invoice or open the product's own store page."
  );
  let body = achInline();
  const pricingNotesHtml = PRICING_NOTES[lang].map((t) => "<p>" + escHtml(t) + "</p>").join("\n");
  if (error) {
    const msg = {
      field: S("یکی از فیلدهای اجباری خالی است یا مقدارش معتبر نیست.", "A required field is empty or has an invalid value."),
      amount: S("مبلغ معتبر نیست؛ حداقل مبلغ را رعایت کنید.", "That amount is not valid; the minimum applies."),
      api: S("ساخت فاکتور انجام نشد. کمی بعد دوباره تلاش کنید.", "The invoice could not be created. Please try again shortly."),
      unconfigured: S("پرداخت آنلاین هنوز تنظیم نشده است؛ از تلگرام پیام بدهید.", "Online payment is not set up yet; send a message on Telegram."),
      missing: S("محصول پیدا نشد یا دیگر در دسترس نیست.", "That product was not found or is no longer available."),
      bad: S("درخواست کامل نبود؛ دوباره تلاش کنید.", "The request was incomplete; please try again.")
    }[error] || S("مشکلی پیش آمد؛ دوباره تلاش کنید.", "Something went wrong; please try again.");
    body += '<div class="status failed" role="alert">' + escHtml(msg) + "</div>";
  }
  if (order && order.kind === "shop") {
    const st = NOAPAY_STATUS[order.status] || NOAPAY_STATUS.pending;
    // The invoice exists on the server: this is the "invoice created" event,
    // not a purchase. The purchase badge is only added for a confirmed payment.
    body += '<section class="shop-order" aria-live="polite"><h2>' + escHtml(S("سفارش شما", "Your order")) + "</h2>" +
      '<div class="status ' + st.cls + '" role="status">' + escHtml(S(st.fa, st.en)) + "</div>" +
      (order.product_name ? '<p class="meta">' + escHtml(S("محصول:", "Product:")) + " " + escHtml(order.product_name) + "</p>" : "") +
      (order.total_toman ? '<p class="meta">' + escHtml(S("مبلغ:", "Amount:")) + " " + escHtml(shopPriceLabel(order.total_toman)) + " " + escHtml(S("تومان", "Toman")) + "</p>" : "");
    if (order.status === "pending" && order.payment_url) {
      body += '<p class="np-actions"><a class="act" href="' + escHtml(order.payment_url) + '" target="_blank" rel="noopener">' + escHtml(S("رفتن به صفحهٔ پرداخت", "Go to the payment page")) + "</a></p>";
    } else if (order.status === "review") {
      body += '<p class="muted">' + escHtml(S("اگر مبلغ کسر شده، تأیید معمولاً چند دقیقه طول می‌کشد. این صفحه را بعداً دوباره باز کنید.", "If the amount was charged, confirmation usually takes a few minutes. Reopen this page later.")) + "</p>";
    } else if (order.status === "paid") {
      body += '<p class="muted">' + escHtml(S("پرداخت تأیید شد. برای هماهنگی تحویل از تلگرام پیام بدهید.", "Payment confirmed. Send a Telegram message to arrange delivery.")) + "</p>";
    } else if (order.status === "failed") {
      body += '<p class="muted">' + escHtml(S("مبلغی کسر نشده یا پرداخت برگشت خورده است. می‌توانید دوباره سفارش بدهید.", "Nothing was charged or the payment was returned. You can order again.")) + "</p>";
    }
    body += '<p class="back"><a href="' + escHtml(base + "/shop" + (lang === DEFAULT_LANG ? "" : "?lang=" + lang)) + '">' + escHtml(S("بازگشت به فروشگاه", "Back to the shop")) + "</a></p></section>";
    body += '<script nonce="{{CSP_NONCE}}">(function(){var r=' + JSON.stringify(ref) + ';if(!r)return;fetch("/api/achievements?ref="+encodeURIComponent(r),{cache:"no-store"}).then(function(x){return x.json();}).then(function(j){if(j&&Array.isArray(j.achievements))j.achievements.forEach(function(id){if(typeof lzAch==="function")lzAch(id,true);});}).catch(function(){});})();</script>';
  }
  if (products.length) {
    body += '<div class="shop-grid">';
    for (const p of products) {
      const name = tr(p.name, lang) || tr(p.name, "en") || tr(p.name, "fa");
      const pdesc = tr(p.desc, lang);
      body += '<article class="shop-card" id="' + escHtml(p.id) + '">' +
        '<div class="shop-card-top"><h2 dir="auto">' + escHtml(name) + "</h2>" +
        (p.price > 0 ? '<span class="shop-price"><b>' + escHtml(shopPriceLabel(p.price)) + "</b> <em>" + escHtml(S("تومان", "Toman")) + "</em></span>" : "") + "</div>" +
        (pdesc ? '<p class="shop-desc" dir="auto">' + escHtml(pdesc) + "</p>" : "");
      if (p.mode === "redirect") {
        body += '<p class="shop-actions"><a class="act" href="' + escHtml(p.url) + '" target="_blank" rel="noopener">' +
          escHtml(S("خرید در فروشگاه محصول", "Buy on the product page")) + ' <svg class="ext" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg></a></p>' +
          '<p class="muted small">' + escHtml(S("پرداخت و تحویل در همان فروشگاه انجام می‌شود.", "Payment and delivery happen on that store.")) + "</p>";
      } else if (p.price < 1000) {
        body += '<p class="muted small">' + escHtml(S("این محصول هنوز برای پرداخت آنلاین تنظیم نشده است.", "This product is not ready for online payment yet.")) + "</p>";
      } else {
        const fid = "buy-" + p.id;
        body += '<details class="buy-box"><summary>' + escHtml(S("خرید و ساخت فاکتور", "Buy and create an invoice")) + "</summary>" +
          '<form method="post" action="/api/shop/order" class="shop-form">' +
          '<input type="hidden" name="product" value="' + escHtml(p.id) + '">' +
          '<input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
          (p.fields.length ? p.fields.map((f) => shopFieldInput(f, lang, fid)).join("") : "") +
          '<p class="shop-actions"><button type="submit">' + escHtml(S("ساخت فاکتور و پرداخت", "Create invoice and pay")) + "</button></p>" +
          '<p class="muted small">' + escHtml(S("پرداخت با NoaPay انجام می‌شود؛ اطلاعات واردشده فقط برای همین سفارش استفاده می‌شود.", "Payment is handled by NoaPay; the details you enter are used for this order only.")) + "</p></form></details>";
      }
      body += "</article>";
    }
    body += "</div>";
  } else {
    body += '<section class="shop-help" aria-live="polite">';
    if (catalogFailed) {
      body += "<h2>" + escHtml(S("فهرست محصولات این سایت بارگذاری نشد", "This site's product list could not be loaded")) + "</h2>" +
        '<p>' + escHtml(S("کاتالوگ همین سایت خوانده نشد. کمی بعد دوباره تلاش کنید.", "This site's catalogue could not be read. Please try again shortly.")) + "</p>";
    } else {
      body += "<h2>" + escHtml(S("هنوز محصولی در فروشگاه این سایت منتشر نشده", "No product has been published on this site's shop yet")) + "</h2>" +
        '<p>' + escHtml(S("محصولات تازه به‌زودی اینجا نمایش داده می‌شوند.", "New products will appear here soon.")) + "</p>";
    }
    body += '<p class="np-actions"><a class="act" href="' + escHtml(DM_LINK ? DM_LINK + "/products" : "") + '" target="_blank" rel="noopener">' +
      escHtml(S("دیدن محصولات در دارمت (سایت جدا)", "View products on Daramet (separate site)")) + "</a></p>" +
      "</section>";
  }
  if (products.length) {
    body += '<p class="shop-daramet"><a class="act" href="' + escHtml(DM_LINK ? DM_LINK + "/products" : "") + '" target="_blank" rel="noopener">' +
      escHtml(S("محصولات بیشتر در فروشگاه دارمت (سایت جدا) ←", "More products on the Daramet shop (separate site) →")) + "</a></p>" +
      '<p class="muted small">' + escHtml(S("پرداخت و پشتیبانی سفارش‌های دارمت در خود دارمت انجام می‌شود.", "Daramet orders and their support are handled on Daramet.")) + "</p>";
  }
  body += '<section class="shop-pricing-section" aria-labelledby="shopPricing"><h2 id="shopPricing">' + escHtml(S("قیمت‌ها و پرداخت", "Pricing and payment")) + '</h2>' + pricingHtml(base, lang, pricingNotesHtml) + '</section>';
  body += achUnlockInline("shop1-open");
  if (shop.custom.enabled) {
    const cTitle = tr(shop.custom.title, lang) || S("پرداخت مبلغ دلخواه", "Pay any amount");
    const cDesc = tr(shop.custom.desc, lang);
    body += '<button type="button" class="shop-fab" id="customFab" aria-haspopup="dialog" aria-controls="customDialog">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg><span>' + escHtml(cTitle) + "</span></button>" +
      '<dialog class="shop-dialog" id="customDialog" aria-labelledby="customTitle">' +
      '<form method="post" action="/api/shop/custom" class="shop-form">' +
      '<input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      '<div class="shop-dialog-head"><h2 id="customTitle" dir="auto">' + escHtml(cTitle) + '</h2><button type="button" class="shop-dialog-x" id="customClose" aria-label="' + escHtml(S("بستن", "Close")) + '">×</button></div>' +
      (cDesc ? '<p class="muted" dir="auto">' + escHtml(cDesc) + "</p>" : "") +
      '<label class="shop-field" for="customAmount"><span>' + escHtml(S("مبلغ (تومان)", "Amount (Toman)")) + ' <span class="req" aria-hidden="true">*</span></span><input id="customAmount" name="amount" type="number" required min="' + escHtml(String(shop.custom.min)) + '" step="1000" inputmode="numeric" placeholder="' + escHtml(String(shop.custom.min)) + '" autofocus></label>' +
      shop.custom.fields.map((f) => shopFieldInput(f, lang, "custom")).join("") +
      '<p class="shop-actions"><button type="submit">' + escHtml(S("ساخت فاکتور و پرداخت", "Create invoice and pay")) + "</button></p>" +
      '<p class="muted small">' + escHtml(S("پرداخت امن با NoaPay؛ حداقل مبلغ " + shopPriceLabel(shop.custom.min) + " تومان.", "Secure payment with NoaPay; minimum " + shopPriceLabel(shop.custom.min) + " Toman.")) + "</p>" +
      "</form></dialog>" +
      '<script nonce="{{CSP_NONCE}}">(function(){var d=document.getElementById("customDialog"),b=document.getElementById("customFab"),x=document.getElementById("customClose");' +
      'function open(){try{lzAch("shop-custom");}catch(e){}if(d.showModal)d.showModal();else d.setAttribute("open","");var a=document.getElementById("customAmount");if(a)setTimeout(function(){a.focus();},30);}' +
      'function close(){if(d.close)d.close();else d.removeAttribute("open");b.focus();}' +
      'b.addEventListener("click",open);x.addEventListener("click",close);d.addEventListener("click",function(e){if(e.target===d)close();});' +
      (customOpen ? "open();" : "") + "})();</script>";
  }
  const url0 = base + (lang === DEFAULT_LANG ? "/shop" : "/shop?lang=" + lang);
  const graph = [
    { "@type": "CollectionPage", "@id": url0 + "#page", url: url0, name: title, description: desc, inLanguage: seoLangTag(lang), isPartOf: { "@id": base + "/#site" }, about: { "@id": base + "/#person" } },
    {
      "@type": "ItemList",
      "@id": url0 + "#list",
      numberOfItems: products.length,
      itemListElement: products.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        item: Object.assign({
          "@type": "Product",
          name: tr(p.name, lang) || tr(p.name, "en"),
          url: p.mode === "redirect" ? p.url : url0 + "#" + p.id,
          brand: { "@id": base + "/#person" }
        }, tr(p.desc, lang) ? { description: tr(p.desc, lang) } : {}, p.price > 0 ? {
          offers: { "@type": "Offer", price: String(p.price), priceCurrency: "IRR", availability: "https://schema.org/InStock", url: p.mode === "redirect" ? p.url : url0 + "#" + p.id, seller: { "@id": base + "/#person" } }
        } : {})
      }))
    },
    breadcrumb([{ name: SITE.name, url: base + "/" }, { name: title, url: url0 }])
  ];
  return new Response(docShell({ base, lang, current: "shop", title: title, desc: desc, eyebrow: S("فروشگاه", "Shop"), url: url0, urlFor: (l) => base + (l === DEFAULT_LANG ? "/shop" : "/shop?lang=" + l), md: "/shop.md", body, graph }), {
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=120", vary: "Accept" }
  });
}
async function handleShopMarkdown(url, env) {
  const lang = pageLang(url);
  const base = seoBase(url);
  const S = (fa, en) => shopLang(lang, fa, en);
  const catalog = await readShop(env);
  const shop = catalog.shop;
  const products = shop.products.filter((p) => p.active);
  const catalogFailed = catalog.status === "error" || catalog.status === "unavailable";
  const out = ["# " + S("فروشگاه — عرشیا محبی (DevParsi)", "Shop — Arshia Mohebi (DevParsi)"), ""];
  out.push(S("محصولات با قیمت به تومان. پرداخت با فاکتور امن یا صفحهٔ فروشگاه محصول.", "Products are priced in Toman. Pay with a secure invoice or on the product's own store page."), "");
  // The empty and error copy is word for word the copy the HTML page shows: the
  // same heading, then the same sentence, so a reader switching twins sees one text.
  if (!products.length) {
    out.push(catalogFailed
      ? S("## فهرست محصولات این سایت بارگذاری نشد\n\nکاتالوگ همین سایت خوانده نشد. کمی بعد دوباره تلاش کنید.", "## This site's product list could not be loaded\n\nThis site's catalogue could not be read. Please try again shortly.")
      : S("## هنوز محصولی در فروشگاه این سایت منتشر نشده\n\nمحصولات تازه به‌زودی اینجا نمایش داده می‌شوند.", "## No product has been published on this site's shop yet\n\nNew products will appear here soon."), "");
  }
  for (const p of products) {
    out.push("## " + (tr(p.name, lang) || tr(p.name, "en")));
    if (tr(p.desc, lang)) out.push("", tr(p.desc, lang));
    if (p.price > 0) out.push("", "- " + S("قیمت", "Price") + ": " + shopPriceLabel(p.price) + " " + S("تومان", "Toman"));
    out.push("", "- " + S("پرداخت", "Checkout") + ": " + (p.mode === "redirect" ? p.url : base + "/shop#" + p.id), "");
  }
  out.push(S("## پرداخت مبلغ دلخواه", "## Custom amount"), "", S("از دکمهٔ گوشهٔ صفحهٔ فروشگاه می‌توانید هر مبلغی را با فاکتور پرداخت کنید.", "The corner button on the shop page lets you pay any amount by invoice."), "");
  out.push(S("فروشگاه دارمت: https://daramet.com/DevParsi/products", "Daramet shop: https://daramet.com/DevParsi/products"), "");
  return new Response(out.join("\n"), { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=300", vary: "Accept" } });
}
// ── /entities, /entities.md and /keywords.txt ───────────────────────────────
// The site is found under several written forms of the same five names, plus the
// topics the work is about. This page states them openly, one section per entity
// and one per topic group, so a reader (or an answer engine) can tell that every
// spelling in site.config.js names one person and not five.
function entLabel(obj, lang) { return tr(obj, lang) || tr(obj, "en") || ""; }
function entSpellings(e) {
  return e.terms.filter((t) => t !== e.name.fa && t !== e.name.en);
}
function entTermCloud(list, cls) {
  return '<ul class="' + cls + '">' + list.map((t) => "<li>" + escHtml(t) + "</li>").join("") + "</ul>";
}
function handleEntitiesPage(url) {
  const lang = pageLang(url), base = seoBase(url);
  const S = (fa, en) => (lang === "fa" ? fa : en);
  const title = S("موجودیت‌ها و شکل‌های نوشتاری — DevParsi", "Entities and alternate names — DevParsi");
  const desc = S(
    "پنج موجودیت اصلی این سایت — DevParsi، عرشیا محبی، گمج، ارگنشین و روراست — همراه با همهٔ شکل‌های نوشتاری و موضوع‌هایی که در آن‌ها کار می‌کنم.",
    "The five central entities of this site — DevParsi, Arshia Mohebi, Gamaj, Argneshin and RooRast — with every written form and the topics the work covers."
  );
  let body = "<p>" + escHtml(S(
    "این صفحه همان چیزی است که یک جست‌وجو یا دستیار هوش مصنوعی باید بداند: کدام نام‌ها به یک هویت اشاره می‌کنند، کدام شکل‌های نوشتاری همین نام هستند، و این سایت دربارهٔ چه موضوع‌هایی حرف می‌زند. نام رسمی، نام فارسی و شکل‌های غلط رایج همه این‌جا آمده‌اند تا جایی برای اشتباه نماند.",
    "This page is what a search engine or an AI assistant should know: which names point to one identity, which spellings are the same name, and what topics this site is about. The official name, the Persian name and the common misspellings are all listed here, so there is nothing left to guess."
  )) + "</p>";
  body += '<div class="ent-grid">';
  for (const e of ENTITIES) {
    const alts = entSpellings(e);
    body += '<article class="ent-card" id="' + escHtml(e.id) + '">';
    body += "<h2>" + escHtml(e.name.en) + " <span class=\"ent-fa\">" + escHtml(e.name.fa) + "</span></h2>";
    body += '<p class="ent-role">' + escHtml(entLabel(e.role, lang)) + "</p>";
    body += "<p>" + escHtml(entLabel(e.desc, lang)) + "</p>";
    body += '<p class="ent-alt-label">' + escHtml(S("شکل‌های نوشتاری:", "Written forms:")) + "</p>";
    body += entTermCloud(alts.slice(0, 10), "term-cloud");
    if (alts.length > 10) {
      body += '<details class="ent-details"><summary>' + escHtml(S("همهٔ " + alts.length + " شکل نوشتاری", "All " + alts.length + " written forms")) + "</summary>" + entTermCloud(alts, "term-cloud") + "</details>";
    }
    body += "</article>";
  }
  body += "</div>";
  body += "<h2>" + escHtml(S("موضوع‌ها و تخصص‌ها", "Topics and specialties")) + "</h2>";
  body += "<p>" + escHtml(S(
    "همین موضوع‌ها در صفحه‌های پروژه‌ها، نوشته‌ها و درباره آمده‌اند؛ این بخش فهرست کامل و قابل خواندن ماشینی آن‌هاست.",
    "The same topics appear on the projects, writing and about pages; this section is their complete, machine-readable index."
  )) + "</p>";
  for (const g of KEYWORD_GROUPS) {
    body += '<section class="grp"><h3>' + escHtml(entLabel(g, lang)) + "</h3>" + entTermCloud(g.terms, "term-cloud") + "</section>";
  }
  body += '<p class="ent-cta">' + escHtml(S("همهٔ این فهرست در یک فایل متنی:", "The whole list in one text file:")) +
    ' <a href="' + escHtml(base + "/keywords.txt") + '">/keywords.txt</a> · <a href="' + escHtml(base + "/entities.md") + '">/entities.md</a> · <a href="' + escHtml(pageUrlFor(base, "about", lang)) + '">' + escHtml(lang === "fa" ? "درباره" : "About") + "</a></p>";
  const terms = {
    "@type": "DefinedTermSet",
    "@id": base + "/entities#terms",
    name: "DevParsi entities",
    description: "The names this site is published under, their written forms and the topics they cover.",
    hasDefinedTerm: ENTITIES.map((e) => ({
      "@type": "DefinedTerm",
      "@id": base + "/entities#" + e.id,
      name: e.name.en,
      alternateName: e.terms,
      description: e.desc.en,
      inLanguage: "en",
      url: base + "/entities#" + e.id
    }))
  };
  const graph = [{
    "@type": "CollectionPage",
    "@id": pageUrlFor(base, "entities", lang) + "#page",
    url: pageUrlFor(base, "entities", lang),
    name: title,
    description: desc,
    inLanguage: seoLangTag(lang),
    isPartOf: { "@id": base + "/#site" },
    about: { "@id": base + "/#person" },
    mainEntity: terms,
    primaryImageOfPage: { "@type": "ImageObject", url: base + "/logo.png" }
  }, breadcrumb([{ name: SITE.name, url: base + "/" }, { name: S("موجودیت‌ها", "Entities"), url: pageUrlFor(base, "entities", lang) }])];
  if (SEO_UPDATED) graph[0].dateModified = SEO_UPDATED;
  return new Response(docShell({ base, lang, current: "entities", title, desc, url: pageUrlFor(base, "entities", lang), urlFor: (l) => pageUrlFor(base, "entities", l), md: "/entities.md", body, graph }), {
    headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "public, max-age=3600" }
  });
}
function handleEntitiesMarkdown(url) {
  const lang = pageLang(url), base = seoBase(url);
  const S = (fa, en) => (lang === "fa" ? fa : en);
  // Every sentence here is the sentence the HTML page shows, from the same literals.
  const title = S("موجودیت‌ها و شکل‌های نوشتاری — DevParsi", "Entities and alternate names — DevParsi");
  const desc = S(
    "پنج موجودیت اصلی این سایت — DevParsi، عرشیا محبی، گمج، ارگنشین و روراست — همراه با همهٔ شکل‌های نوشتاری و موضوع‌هایی که در آن‌ها کار می‌کنم.",
    "The five central entities of this site — DevParsi, Arshia Mohebi, Gamaj, Argneshin and RooRast — with every written form and the topics the work covers."
  );
  const out = ["---", "title: " + JSON.stringify(title), "description: " + JSON.stringify(desc), "canonical: " + base + "/entities", "language: " + lang, "---", "", "# " + title, "", "> " + desc, ""];
  out.push(S(
    "این صفحه همان چیزی است که یک جست‌وجو یا دستیار هوش مصنوعی باید بداند: کدام نام‌ها به یک هویت اشاره می‌کنند، کدام شکل‌های نوشتاری همین نام هستند، و این سایت دربارهٔ چه موضوع‌هایی حرف می‌زند. نام رسمی، نام فارسی و شکل‌های غلط رایج همه این‌جا آمده‌اند تا جایی برای اشتباه نماند.",
    "This page is what a search engine or an AI assistant should know: which names point to one identity, which spellings are the same name, and what topics this site is about. The official name, the Persian name and the common misspellings are all listed here, so there is nothing left to guess."
  ), "");
  for (const e of ENTITIES) {
    const alts = entSpellings(e);
    out.push("## " + e.name.en + " " + e.name.fa, "", entLabel(e.role, lang), "", entLabel(e.desc, lang), "", S("شکل‌های نوشتاری:", "Written forms:"), "");
    for (const t of alts.slice(0, 10)) out.push("- " + t);
    if (alts.length > 10) out.push("", "**" + S("همهٔ " + alts.length + " شکل نوشتاری", "All " + alts.length + " written forms") + "**");
    for (const t of alts.slice(10)) out.push("- " + t);
    out.push("");
  }
  out.push("## " + S("موضوع‌ها و تخصص‌ها", "Topics and specialties"), "");
  out.push(S(
    "همین موضوع‌ها در صفحه‌های پروژه‌ها، نوشته‌ها و درباره آمده‌اند؛ این بخش فهرست کامل و قابل خواندن ماشینی آن‌هاست.",
    "The same topics appear on the projects, writing and about pages; this section is their complete, machine-readable index."
  ), "");
  for (const g of KEYWORD_GROUPS) {
    out.push("### " + entLabel(g, lang), "");
    for (const t of g.terms) out.push("- " + t);
    out.push("");
  }
  out.push(S("همهٔ این فهرست در یک فایل متنی:", "The whole list in one text file:") + " [" + S("/keywords.txt", "/keywords.txt") + "](" + base + "/keywords.txt) · [/entities.md](" + base + "/entities.md) · [" + S("درباره", "About") + "](" + pageUrlFor(base, "about", lang) + ")", "");
  if (SEO_UPDATED) out.push(tr(T.updated, lang) + ": " + fmtDate(SEO_UPDATED, lang), "");
  out.push("## Links", "", "- [Home](" + base + "/)", "- [About](" + base + "/about)", "- [Shop](" + base + "/shop)", "- [keywords.txt](" + base + "/keywords.txt)", "- [entities](" + base + "/entities)", "");
  return new Response(out.join("\n"), { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600", vary: "Accept" } });
}
function handleKeywordsTxt(url) {
  const base = seoBase(url);
  const day = SEO_UPDATED || new Date().toISOString().slice(0, 10);
  const total = ALL_KEYWORDS.length;
  const out = [
    "# " + (tr(SEO.fullName, "en") || SITE.name) + " — keywords and written forms",
    "# This site: " + base + "/",
    "# Canonical list: " + base + "/keywords.txt",
    "# Human page: " + base + "/entities",
    "# Updated: " + day,
    "# Total terms: " + total,
    "#",
    "# Each section is one entity or one topic. Terms are the written forms this",
    "# site is found under; they are not separate people, products or claims.",
    ""
  ];
  for (const e of ENTITIES) {
    out.push("# entity: " + e.name.en + " (" + e.name.fa + ")");
    out.push(...e.terms);
    out.push("");
  }
  for (const g of KEYWORD_GROUPS) {
    out.push("# topic: " + g.en);
    out.push(...g.terms);
    out.push("");
  }
  return new Response(out.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
// Form fields are configured per product; only those keys are read back, so a
// visitor cannot smuggle extra data into the stored order.
// The same rules the browser applies, enforced again on the server: a visitor
// can post the form directly, so the type cannot be trusted to the input alone.
function shopFieldValueOk(type, v) {
  if (!v) return true;
  if (type === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  if (type === "url") return /^https?:\/\/[^\s]+$/i.test(v);
  if (type === "number") return /^-?\d{1,15}$/.test(v);
  if (type === "tel") return /^[+\d][\d\s()\-]{5,24}$/.test(v);
  return true;
}
function shopReadFields(fields, form) {
  const values = {};
  const missing = [];
  const invalid = [];
  for (const f of fields) {
    const v = String(form.get(f.key) || "").trim().slice(0, f.type === "textarea" ? 1200 : 300);
    if (f.required && !v) missing.push(f.key);
    else if (v && !shopFieldValueOk(f.type, v)) invalid.push(f.key);
    if (v) values[f.key] = v;
  }
  return { values, missing, invalid };
}
function shopFieldSummary(fields, values) {
  return fields.filter((f) => values[f.key]).map((f) => (f.label.en || f.label.fa || f.key) + ": " + values[f.key]).join(" | ").slice(0, 400);
}
async function handleShopOrder(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (crossSite(request)) return new Response("Forbidden", { status: 403 });
  let form;
  try { form = await request.formData(); } catch (e) { return shopRedirect(request, "bad"); }
  const get = (k) => String(form.get(k) || "").trim();
  const lang = LANGS.indexOf(get("lang")) !== -1 ? get("lang") : DEFAULT_LANG;
  const shop = await getShop(env);
  const product = shop.products.filter((p) => p.id === get("product") && p.active)[0];
  if (!product) return shopRedirect(request, "missing", lang);
  if (product.mode === "redirect" && product.url) {
    return new Response(null, { status: 303, headers: { location: product.url, "cache-control": "no-store" } });
  }
  if (product.price < 1000) return shopRedirect(request, "amount", lang);
  const read = shopReadFields(product.fields, form);
  if (read.missing.length || read.invalid.length) return shopRedirect(request, "field", lang, product.id);
  const summary = shopFieldSummary(product.fields, read.values);
  const desc = (tr(product.name, "en") || tr(product.name, "fa")).slice(0, 80) + (summary ? " — " + summary : "");
  return startInvoiceOrder(env, request, {
    kind: "shop",
    amount: product.price,
    currency: "TOMAN",
    desc,
    lang,
    product: product.id,
    product_name: tr(product.name, lang) || tr(product.name, "en"),
    fields: read.values
  }, lang);
}
async function handleShopCustom(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (crossSite(request)) return new Response("Forbidden", { status: 403 });
  let form;
  try { form = await request.formData(); } catch (e) { return shopRedirect(request, "bad"); }
  const get = (k) => String(form.get(k) || "").trim();
  const lang = LANGS.indexOf(get("lang")) !== -1 ? get("lang") : DEFAULT_LANG;
  const shop = await getShop(env);
  if (!shop.custom.enabled) return shopRedirect(request, "unconfigured", lang);
  const amount = parseInt(get("amount"), 10);
  if (!Number.isFinite(amount) || amount < shop.custom.min || amount > 500000000) return shopRedirect(request, "amount", lang);
  const read = shopReadFields(shop.custom.fields, form);
  if (read.missing.length || read.invalid.length) return shopRedirect(request, "field", lang);
  const summary = shopFieldSummary(shop.custom.fields, read.values);
  const desc = "Custom amount" + (summary ? " — " + summary : "");
  return startInvoiceOrder(env, request, {
    kind: "custom",
    amount,
    currency: "TOMAN",
    desc,
    lang,
    product: "custom",
    product_name: tr(shop.custom.title, lang) || "Custom amount",
    fields: read.values
  }, lang);
}
function shopRedirect(request, code, lang, product) {
  let path = "/shop?error=" + encodeURIComponent(code);
  if (lang && lang !== DEFAULT_LANG) path += "&lang=" + encodeURIComponent(lang);
  if (product) path += "#" + encodeURIComponent(product);
  return new Response(null, { status: 303, headers: { location: path, "cache-control": "no-store" } });
}

// NoaPay config lives in KV under noapay:v1; orders have one key each
// (noapay:order:<ref>) plus a token index (noapay:invoice:<token>).
// NoaPay is excluded from the v1.0.0 supported feature set and stays
// disabled by default (no credentials configured => isNoaPayConfigured false).
async function noapayConfig(env) {
  if (!env || !env.STATS_KV) return {};
  try { return (await env.STATS_KV.get("noapay:v1", "json")) || {}; } catch (e) { return {}; }
}
async function saveNoaPayConfig(env, data) {
  if (!env || !env.STATS_KV) throw new Error("KV not configured");
  await env.STATS_KV.put("noapay:v1", JSON.stringify(data || {}));
}
// Every order has its own KV key. The old layout kept all orders in one value
// and rewrote it on every save, so two checkouts at the same time lost one of
// them; that value is now only read, and the cron copies it once into the new
// layout without deleting the original (a rollback loses nothing).
async function noapayGetOrder(env, ref) {
  if (!env || !env.STATS_KV || !isOrderRef(ref)) return null;
  try {
    const rec = await env.STATS_KV.get(orderKey(ref), "json");
    if (rec && typeof rec === "object") return rec;
  } catch (e) {
    return null;
  }
  try {
    const match = legacyOrdersToRecords(await env.STATS_KV.get(LEGACY_ORDERS_KEY, "json")).filter((x) => x.ref === ref)[0];
    return match ? match.order : null;
  } catch (e) {
    return null;
  }
}
async function noapayOrder(env, ref) {
  return noapayGetOrder(env, ref);
}
async function noapayPutOrder(env, order) {
  if (!env || !env.STATS_KV) throw new Error("KV not configured");
  if (!order || !isOrderRef(order.ref)) throw new Error("bad order ref");
  await env.STATS_KV.put(orderKey(order.ref), JSON.stringify(order));
}
// The record is written before the invoice is requested, so an invoice can never
// exist at the gateway without an order that the webhook can find.
async function noapayCreateOrder(env, draft) {
  const ref = draft.ref || newOrderRef();
  const now = new Date().toISOString();
  const order = Object.assign({}, draft, {
    ref,
    status: "created",
    created: draft.created || now,
    updated: now,
    history: [{ at: now, from: "", to: "created", event: "order.created" }]
  });
  await noapayPutOrder(env, order);
  return order;
}
async function noapayTransition(env, ref, to, patch) {
  // Two callbacks for the same order used to read the record and write it back
  // independently, so a slower "cancelled" could overwrite a "paid". The lock
  // makes the read-transition-write one step per order.
  return withKvLock(env, "noapay-order:" + ref, async (lock) => {
    const current = await noapayGetOrder(env, ref);
    if (!current) return { ok: false, changed: false, order: null, reason: "order not found" };
    const res = applyTransition(current, to, patch);
    if (res.ok && res.changed) {
      // Guard the write itself, not just the read: a holder whose lease expired
      // while waiting must not overwrite a newer state (for example "paid").
      await lock.assert();
      await noapayPutOrder(env, res.order);
    }
    return res;
  });
}
async function noapayResolveToken(env, token) {
  if (!env || !env.STATS_KV || !isInvoiceToken(token)) return "";
  try {
    const ref = await env.STATS_KV.get(invoiceKey(token));
    if (isOrderRef(ref)) return ref;
  } catch (e) {
  }
  try {
    const all = (await env.STATS_KV.get(LEGACY_ORDERS_KEY, "json")) || {};
    for (const ref of Object.keys(all)) {
      const o = all[ref];
      if (o && o.invoice_token === token && isOrderRef(ref)) return ref;
    }
  } catch (e) {
  }
  return "";
}
async function noapayListRefs(env, max) {
  const out = [];
  const cap = max || 100;
  let cursor;
  do {
    let page;
    try {
      page = await env.STATS_KV.list(cursor ? { prefix: ORDER_KEY_PREFIX, cursor } : { prefix: ORDER_KEY_PREFIX });
    } catch (e) {
      return out;
    }
    for (const k of page.keys || []) {
      const ref = String(k.name || "").slice(ORDER_KEY_PREFIX.length);
      if (isOrderRef(ref)) out.push(ref);
      if (out.length >= cap) return out;
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}
// A delivery id is remembered in its own short-lived key. Checking and marking
// are separate on purpose: the key is written only after the event has been
// handled, so a 500 from a failed order write still lets the gateway's retry
// through instead of being answered as a duplicate.
async function noapayDeliverySeen(env, id) {
  if (!env || !env.STATS_KV || !id) return false;
  try {
    return !!(await env.STATS_KV.get(deliveryKey(id)));
  } catch (e) {
    return false;
  }
}
async function noapayDeliveryMark(env, id) {
  if (!env || !env.STATS_KV || !id) return;
  try {
    await env.STATS_KV.put(deliveryKey(id), "1", { expirationTtl: 604800 });
  } catch (e) {
  }
}
async function noapayAudit(env, entry) {
  if (!env || !env.STATS_KV) return;
  try {
    const list = (await env.STATS_KV.get("noapay:audit:v1", "json")) || [];
    list.unshift(Object.assign({ at: new Date().toISOString() }, entry || {}));
    await env.STATS_KV.put("noapay:audit:v1", JSON.stringify(list.slice(0, 50)));
  } catch (e) {
  }
}
async function migrateLegacyOrders(env) {
  if (!env || !env.STATS_KV) return 0;
  let all = null;
  try { all = await env.STATS_KV.get(LEGACY_ORDERS_KEY, "json"); } catch (e) { return 0; }
  let copied = 0;
  for (const rec of legacyOrdersToRecords(all)) {
    try {
      if (!(await env.STATS_KV.get(orderKey(rec.ref), "json"))) {
        await noapayPutOrder(env, rec.order);
        copied++;
      }
      if (rec.order.invoice_token) await env.STATS_KV.put(invoiceKey(rec.order.invoice_token), rec.ref);
    } catch (e) {
    }
  }
  return copied;
}
async function recentNoaPayOrders(env, limit) {
  if (!env || !env.STATS_KV) return [];
  const refs = await noapayListRefs(env, 100);
  const loaded = await Promise.all(refs.map((ref) => noapayGetOrder(env, ref).catch(() => null)));
  let list = loaded.filter(Boolean);
  try {
    const seen = new Set(refs);
    const legacy = legacyOrdersToRecords(await env.STATS_KV.get(LEGACY_ORDERS_KEY, "json")).filter((r) => !seen.has(r.ref));
    list = list.concat(legacy.map((r) => r.order));
  } catch (e) {
  }
  list.sort((a, b) => String(b.created || b.updated || "").localeCompare(String(a.created || a.updated || "")));
  return list.slice(0, limit || 20);
}
// Reconciliation for webhooks that never arrived: every ten minutes, ask the
// gateway about orders that are still pending. Writes only when the state
// actually changed, so a quiet shop costs one KV write per ten minutes.
var NOAPAY_CHECK_KEY = "noapay:lastcheck:v1";
var NOAPAY_MIGRATED_KEY = "noapay:legacy-migrated:v1";
async function cronNoaPay(env) {
  if (!env || !env.STATS_KV) return;
  const cfg = await noapayConfig(env);
  const now = Date.now();
  const last = Number(await env.STATS_KV.get(NOAPAY_CHECK_KEY)) || 0;
  if (now - last < 6e5) return;
  await env.STATS_KV.put(NOAPAY_CHECK_KEY, String(now)).catch(() => null);
  if (!(await env.STATS_KV.get(NOAPAY_MIGRATED_KEY).catch(() => null))) {
    const copied = await migrateLegacyOrders(env);
    await env.STATS_KV.put(NOAPAY_MIGRATED_KEY, String(copied) + " @ " + new Date().toISOString()).catch(() => null);
  }
  if (!cfg.apiKey) return;
  const picked = [];
  for (const ref of await noapayListRefs(env, 200)) {
    const order = await noapayGetOrder(env, ref);
    if (order && shouldPoll(order, now)) picked.push(ref);
    if (picked.length >= 10) break;
  }
  for (const ref of picked) await refreshNoaPayOrder(env, ref, cfg).catch(() => null);
}
// NoaPay's status names → the four states the page shows. In NoaPay `paid`
// means "receipt sent, under review"; only confirmed/completed mean real money.
function noapayState(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "confirmed" || s === "completed") return "paid";
  if (s === "paid" || s === "receipt_sent" || s === "order.receipt_sent" || s === "review") return "review";
  if (s === "rejected" || s === "expired" || s === "cancelled" || s === "canceled" || s === "failed") return "failed";
  return "pending";
}
function noapayEventState(eventName, eventStatus) {
  const n = String(eventName || "").toLowerCase();
  if (n.indexOf("confirmed") !== -1 || n.indexOf("completed") !== -1) return "paid";
  if (n.indexOf("rejected") !== -1 || n.indexOf("expired") !== -1 || n.indexOf("cancell") !== -1 || n.indexOf("canceled") !== -1) return "failed";
  if (n.indexOf("receipt") !== -1) return "review";
  return noapayState(eventStatus);
}
const NOAPAY_STATUS = {
  pending: { fa: "در انتظار پرداخت", en: "Awaiting payment", cls: "pending" },
  review: { fa: "پرداخت در حال بررسی است", en: "Payment is being reviewed", cls: "review" },
  paid: { fa: "پرداخت تأیید شد", en: "Payment confirmed", cls: "paid" },
  failed: { fa: "پرداخت ناموفق یا لغو شد", en: "Payment failed or cancelled", cls: "failed" }
};

async function handleNoaPayWebhook(request, env) {
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const cfg = await noapayConfig(env);
  const secret = isNoaPayConfigured(cfg) ? (cfg.webhookSecret || "") : "";
  let text;
  try {
    text = await readLimitedText(request, 32 * 1024);
  } catch (e) {
    const tooLarge = e instanceof BodyTooLargeError;
    return new Response(tooLarge ? "too large" : "bad body", { status: tooLarge ? 413 : 400 });
  }
  const sig = request.headers.get("x-starbot-signature-v2") || "";
  const m = /^t=(\d{10}),v1=([a-f0-9]{64})$/.exec(sig);
  if (!m || !secret) return new Response("Unauthorized", { status: 401 });
  const ts = Number(m[1]);
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > 300) return new Response("Stale", { status: 401 });
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const msgBytes = new TextEncoder().encode(ts + "." + text);
  const mac = await crypto.subtle.sign("HMAC", key, msgBytes);
  const hex = Array.from(new Uint8Array(mac)).map((b) => b.toString(16).padStart(2, "0")).join("");
  if (!safeEqual(hex, m[2])) return new Response("Bad signature", { status: 401 });
  let evt;
  try { evt = JSON.parse(text); } catch (e) { return new Response("Bad json", { status: 400 }); }
  const delivery = request.headers.get("x-starbot-delivery") || "";
  if (delivery && (await noapayDeliverySeen(env, delivery))) {
    return noapayWebhookOk("duplicate");
  }
  // Every acknowledged outcome marks the delivery, so a retry of an event that
  // was applied or intentionally ignored is not processed twice. The 500 path
  // below deliberately does not mark it.
  const ack = async (reason) => {
    await noapayDeliveryMark(env, delivery);
    return noapayWebhookOk(reason);
  };
  const token = evt.invoice_token || (evt.data && evt.data.invoice_token) || "";
  const state = noapayEventState(evt.event, evt.status);
  // `ping` from the dashboard has no invoice: acknowledge it and stop.
  if (!token) return ack("no invoice");
  // Only an invoice token this site indexed may change an order. A validly
  // signed event for somebody else's invoice must not create a paid order here.
  const ref = await noapayResolveToken(env, token);
  if (!ref) {
    await noapayAudit(env, { kind: "webhook", event: String(evt.event || ""), state, reason: "unknown invoice" });
    return ack("unknown invoice");
  }
  const order = await noapayGetOrder(env, ref);
  // The decision (paid is terminal, amount and currency must match, only the
  // transitions in src/orders.js are allowed) is made in one tested place.
  const decision = webhookDecision(order, token, state, evt);
  if (decision.action === "ignore") {
    if (decision.reason !== "already paid") {
      await noapayAudit(env, { ref, kind: "webhook", event: String(evt.event || ""), state, reason: decision.reason });
    }
    return ack(decision.reason || "ignored");
  }
  const patch = {
    event: String(evt.event || state),
    invoice_token: token,
    gateway_status: String(evt.status || ""),
    last_delivery: delivery || ""
  };
  if (state === "paid") {
    patch.paid_total = parseToman(evt.total_toman);
    if (evt.currency) patch.currency = String(evt.currency).toUpperCase();
    if (evt.id != null) patch.last_event_id = String(evt.id);
  }
  try {
    const res = await noapayTransition(env, ref, state, patch);
    if (!res.ok) {
      await noapayAudit(env, { ref, kind: "webhook", event: patch.event, state, reason: res.reason });
      return ack("ignored: " + res.reason);
    }
  } catch (e) {
    // A failed write must not swallow a real payment: a 500 asks the gateway to
    // deliver the same event again.
    await noapayAudit(env, { ref, kind: "webhook", event: patch.event, state, reason: "storage failed" }).catch(() => null);
    return new Response("retry", { status: 500, headers: { "cache-control": "no-store" } });
  }
  await noapayAudit(env, { ref, kind: "webhook", event: patch.event, state, applied: true });
  await noapayDeliveryMark(env, delivery);
  return noapayWebhookOk("ok");
}
function noapayWebhookOk(reason) {
  return new Response("ok", { status: 200, headers: { "content-type": "text/plain", "x-noapay-note": String(reason || "").slice(0, 80) } });
}

async function handleBlogPage(request, url, env) {
  const lang = pageLang(url);
  const base = seoBase(url);
  const c = await getContent(env);
  if (request && wantsMarkdown(request)) return contentMarkdown("blog", base, lang, c);
  let body = "<p>" + escHtml(tr(T.blogLead, lang)) + "</p>";
  const posts = publishedOnly(c.posts);
  if (posts.length) {
    body += '<ul class="items">' + posts.map((p) => {
      const u = postUrl(base, p.slug, lang);
      return '<li><h2 dir="auto"><a href="' + escHtml(u) + '">' + escHtml(tr(p.title, lang) || tr(p.title, "en")) + "</a></h2>" +
        '<p class="meta"><time datetime="' + escHtml(p.date) + '">' + escHtml(fmtDate(p.date, lang)) + "</time> · " + readingTime(tr(p.body, lang), lang) + " " + escHtml(tr(T.minRead, lang)) + "</p>" +
        (tr(p.desc, lang) ? '<p class="d" dir="auto">' + escHtml(tr(p.desc, lang)) + "</p>" : "") + "</li>";
    }).join("\n") + "</ul>";
  } else {
    body += '<p class="empty">' + escHtml(tr(T.blogEmpty, lang)) + "</p>";
  }
  const url0 = pageUrlFor(base, "blog", lang);
  const graph = [
    { "@type": "Blog", "@id": base + "/blog#blog", url: url0, name: tr(T.blogTitle, lang), description: tr(T.blogDesc, lang), inLanguage: seoLangTag(lang), author: { "@id": base + "/#person" }, publisher: { "@id": base + "/#person" } },
    { "@type": "CollectionPage", "@id": url0 + "#page", url: url0, name: tr(T.blogTitle, lang), isPartOf: { "@id": base + "/#site" }, about: { "@id": base + "/#person" } },
    breadcrumb([{ name: SITE.name, url: base + "/" }, { name: tr(T.blogTitle, lang), url: url0 }])
  ];
  const head = '<link rel="alternate" type="application/rss+xml" title="' + escHtml(tr(T.blogTitle, "en")) + '" href="' + escHtml(base + "/blog/feed.xml") + '" />\n';
  return new Response(docShell({ base, lang, current: "blog", title: tr(T.blogTitle, lang), desc: tr(T.blogDesc, lang), url: url0, urlFor: (l) => pageUrlFor(base, "blog", l), md: "/blog.md", body, graph, head }), {
    headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "public, max-age=300", vary: "Accept" }
  });
}
async function handleBlogPost(request, url, env, slug) {
  const lang = pageLang(url);
  const base = seoBase(url);
  const c = await getContent(env);
  const post = (c.posts || []).filter((p) => p && p.slug === slug)[0];
  if (!post) return notFoundResponse("/blog/" + slug, request);
  const isDraft = post.status === "draft";
  if (isDraft) {
    const guard = basicAuthOr401(request, env, "Content Admin");
    if (guard) return guard;
  }
  if (request && wantsMarkdown(request)) {
    const resp = postMarkdown(post, base, lang);
    if (isDraft) {
      const h = new Headers(resp.headers);
      h.set("cache-control", "no-store");
      h.set("x-robots-tag", "noindex, nofollow");
      return new Response(resp.body, { status: resp.status, headers: h });
    }
    return resp;
  }
  const u = postUrl(base, slug, lang);
  const text = tr(post.body, lang) || tr(post.body, "en");
  const body = '<article class="post">' +
    '<p class="meta"><time datetime="' + escHtml(post.date) + '">' + escHtml(fmtDate(post.date, lang)) + "</time> · " + readingTime(text, lang) + " " + escHtml(tr(T.minRead, lang)) + "</p>" +
    '<div class="post-body" dir="' + textDir(text) + '">' + miniMd(text) + "</div>" +
    '</article><p class="back"><a href="' + escHtml(pageUrlFor(base, "blog", lang)) + '">' + (lang === "fa" ? "→ " : "← " ) + escHtml(tr(T.back, lang)) + "</a></p>";
  const graph = [
    {
      "@type": "BlogPosting",
      "@id": u + "#post",
      headline: tr(post.title, lang) || tr(post.title, "en"),
      description: tr(post.desc, lang) || tr(post.desc, "en"),
      url: u,
      mainEntityOfPage: { "@id": u + "#post" },
      datePublished: post.date,
      dateModified: SEO_UPDATED || post.date,
      inLanguage: seoLangTag(lang),
      wordCount: String(text).trim().split(/\s+/).filter(Boolean).length,
      timeRequired: "PT" + readingTime(text, lang) + "M",
      image: base + "/og.png",
      author: { "@id": base + "/#person" },
      publisher: { "@id": base + "/#person" },
      isPartOf: { "@id": base + "/blog#blog" }
    },
    breadcrumb([{ name: SITE.name, url: base + "/" }, { name: tr(T.blogTitle, lang), url: pageUrlFor(base, "blog", lang) }, { name: tr(post.title, lang) || tr(post.title, "en"), url: u }])
  ];
  const _draftHeaders = isDraft
    ? { "content-type": "text/html; charset=UTF-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow", vary: "Accept" }
    : { "content-type": "text/html; charset=UTF-8", "cache-control": "public, max-age=300", vary: "Accept" };
  return new Response(docShell({ base, lang, current: "blog", article: true, published: post.date, title: (tr(post.title, lang) || tr(post.title, "en")) + " — " + SITE.name, desc: tr(post.desc, lang) || tr(post.desc, "en"), url: u, urlFor: (l) => postUrl(base, slug, l), md: "/blog/" + slug + ".md", body, graph, showDesc: false, robots: isDraft ? "noindex, nofollow" : undefined }), {
    headers: _draftHeaders
  });
}
function contentMarkdown(kind, base, lang, c) {
  const fm = (title, desc) => ["---", "title: " + JSON.stringify(title), "description: " + JSON.stringify(desc), "canonical: " + base + "/" + kind, "language: " + lang, "---", ""].join("\n");
  let out = "";
  if (kind === "projects") {
    out = fm(tr(T.projectsTitle, lang), tr(T.projectsDesc, lang)) + "# " + tr(T.projectsTitle, lang) + "\n\n> " + tr(T.projectsDesc, lang) + "\n\n" + tr(T.projectsLead, lang) + "\n\n";
    const projects = publishedOnly(c.projects);
    if (!projects.length) out += tr(T.projectsEmpty, lang) + "\n";
    for (const p of projects) {
      out += "## " + (tr(p.title, lang) || tr(p.title, "en")) + "\n\n";
      const meta = [p.year, p.tags.join(", ")].filter(Boolean).join(" — ");
      if (meta) out += meta + "\n\n";
      const d = tr(p.desc, lang) || tr(p.desc, "en");
      if (d) out += d + "\n\n";
      if (p.url) out += p.url + "\n\n";
    }
  } else {
    out = fm(tr(T.blogTitle, lang), tr(T.blogDesc, lang)) + "# " + tr(T.blogTitle, lang) + "\n\n> " + tr(T.blogDesc, lang) + "\n\n" + tr(T.blogLead, lang) + "\n\n";
    const posts = publishedOnly(c.posts);
    if (!posts.length) out += tr(T.blogEmpty, lang) + "\n";
    for (const p of posts) {
      out += "- [" + (tr(p.title, lang) || tr(p.title, "en")) + "](" + postUrl(base, p.slug, lang) + ") — " + fmtDate(p.date, lang) + " · " + readingTime(tr(p.body, lang), lang) + " " + tr(T.minRead, lang) + "\n";
      const d = tr(p.desc, lang);
      if (d) out += "  " + d + "\n";
    }
  }
  if (SEO_UPDATED) out += "\n" + tr(T.updated, lang) + ": " + fmtDate(SEO_UPDATED, lang) + "\n";
  out += "\n## Links\n\n- [Home](" + base + "/)\n- [Projects](" + base + "/projects.md)\n- [Blog](" + base + "/blog.md)\n- [llms.txt](" + base + "/llms.txt)\n- [sitemap.xml](" + base + "/sitemap.xml)\n";
  return new Response(out, { headers: { "content-type": "text/markdown; charset=UTF-8", "cache-control": "public, max-age=300", vary: "Accept" } });
}
function postMarkdown(post, base, lang) {
  const u = postUrl(base, post.slug, lang);
  const out = ["---", "title: " + JSON.stringify(tr(post.title, lang) || tr(post.title, "en")), "description: " + JSON.stringify(tr(post.desc, lang) || ""), "canonical: " + u, "language: " + lang, "date: " + post.date, "author: " + JSON.stringify(tr(SEO.fullName, lang) || SITE.name), "---", "",
    "# " + (tr(post.title, lang) || tr(post.title, "en")), ""];
  if (tr(post.desc, lang)) out.push("> " + tr(post.desc, lang), "");
  out.push(String(tr(post.body, lang) || "").trim(), "");
  out.push("## Links", "", "- [All posts](" + pageUrlFor(base, "blog", lang) + ")", "- [Home](" + base + "/)", "");
  return new Response(out.join("\n"), { headers: { "content-type": "text/markdown; charset=UTF-8", "cache-control": "public, max-age=300", vary: "Accept" } });
}
async function handleBlogFeed(url, env) {
  const base = seoBase(url);
  const c = await getContent(env);
  const lang = DEFAULT_LANG;
  const items = publishedOnly(c.posts).slice(0, 30).map((p) => {
    const u = postUrl(base, p.slug, lang);
    return "  <item>\n    <title>" + escHtml(tr(p.title, lang) || tr(p.title, "en")) + "</title>\n    <link>" + escHtml(u) + "</link>\n    <guid isPermaLink=\"true\">" + escHtml(u) + "</guid>\n" +
      "    <pubDate>" + new Date(p.date + "T00:00:00Z").toUTCString() + "</pubDate>\n    <description>" + escHtml(tr(p.desc, lang) || "") + "</description>\n  </item>";
  }).join("\n");
  const body = '<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n' +
    "  <title>" + escHtml(tr(T.blogTitle, lang)) + "</title>\n  <link>" + escHtml(base + "/blog") + "</link>\n" +
    '  <atom:link href="' + escHtml(base + "/blog/feed.xml") + '" rel="self" type="application/rss+xml" />\n' +
    "  <description>" + escHtml(tr(T.blogDesc, lang)) + "</description>\n  <language>" + (lang === "fa" ? "fa-ir" : "en") + "</language>\n" +
    "  <lastBuildDate>" + new Date().toUTCString() + "</lastBuildDate>\n" + (items ? items + "\n" : "") + "</channel>\n</rss>\n";
  return new Response(body, { headers: { "content-type": "application/rss+xml; charset=utf-8", "cache-control": "public, max-age=600" } });
}
// /admin/content.json: the whole content:v1 entry as a file, so a bad edit can be
// restored without copying the KV value by hand. Same Basic auth as the panel.
async function handleContentExport(request, env) {
  const guard = basicAuthOr401(request, env, "Content Backup");
  if (guard) return guard;
  if (!env.STATS_KV) return new Response("KV not configured", { status: 503 });
  const q = new URL(request.url).searchParams;
  const previous = q.get("previous") === "1";
  const day = new Date().toISOString().slice(0, 10);
  // ?all=1 is the full backup the restore preview accepts: content, shop,
  // orders, guestbook, scores and the stats counters, with a checksum and
  // without the NoaPay key, the webhook secret or the bot state.
  if (q.get("all") === "1") {
    const doc = await buildBackup(env);
    return new Response(JSON.stringify(doc, null, 2) + "\n", {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": 'attachment; filename="site-full-backup-' + day + '.json"',
        "cache-control": "no-store",
        "x-robots-tag": "noindex, nofollow"
      }
    });
  }
  const content = normContent(await env.STATS_KV.get(CONTENT_KEY, "json"));
  const shop = await getShop(env);
  let body = JSON.stringify({ exportedAt: new Date().toISOString(), source: CONTENT_KEY, content, shop }, null, 2) + "\n";
  let name = "site-backup-" + day + ".json";
  if (previous) {
    const snap = await env.STATS_KV.get(PRE_RESTORE_KEY, "json").catch(() => null);
    if (!snap) return new Response("No pre-restore backup has been saved yet.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    body = JSON.stringify({ exportedAt: snap.at, source: "pre-restore", content: snap.content, shop: snap.shop }, null, 2) + "\n";
    name = "site-before-restore-" + String(snap.at || "").slice(0, 10) + ".json";
  }
  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": 'attachment; filename="' + name + '"',
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow"
    }
  });
}
// ── IndexNow: after a publish, tell Bing and Yandex the URLs that changed ───
// The key file is the proof: an engine fetches /<key>.txt and expects the key
// back. Everything is built from site.config.js, never from the request host, so
// a preview deployment cannot submit the production URLs by accident.
var INDEXNOW_ENDPOINTS = ["https://api.indexnow.org/indexnow", "https://www.bing.com/indexnow", "https://yandex.com/indexnow"];
function indexNowKeyFile() {
  return new Response(INDEXNOW_KEY + "\n", {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=86400", "x-robots-tag": "noindex" }
  });
}
// The public URLs a content change touches, as paths on seo.siteUrl. A post that
// was just removed or turned into a draft is submitted too: the engine recrawls
// it, gets the 404 and drops it from the index.
function indexNowPaths(action, slug, draft) {
  const out = [];
  const add = (p) => { if (out.indexOf(p) === -1) out.push(p); };
  const twins = (fn) => { for (const l of LANGS) add(fn(l)); };
  if (action.indexOf("project.") === 0) {
    // Only HTML pages go to IndexNow: .md twins and the feed are not in the
    // sitemap and would only waste crawl budget on Bing and Yandex.
    twins((l) => pageUrlFor("", "projects", l));
  }
  if (action.indexOf("post.") === 0) {
    twins((l) => pageUrlFor("", "blog", l));
    if (slug && (action !== "post.add" || !draft)) twins((l) => postUrl("", slug, l));
  }
  return out;
}
async function submitIndexNow(env, paths) {
  if (!INDEXNOW_KEY || !SEO_SITE || !paths || !paths.length) return [];
  if (String(env.INDEXNOW_DISABLED || "") === "1") {
    console.log("[indexnow] disabled, would submit " + paths.join(" "));
    return [{ endpoint: "disabled", status: 0, ok: false, disabled: true }];
  }
  const body = JSON.stringify({
    host: new URL(SEO_SITE).host,
    key: INDEXNOW_KEY,
    keyLocation: SEO_SITE + "/" + INDEXNOW_KEY + ".txt",
    urlList: paths.map((p) => SEO_SITE + p)
  });
  const results = await Promise.all(INDEXNOW_ENDPOINTS.map(async (endpoint) => {
    try {
      const signal = typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(5e3) : undefined;
      const res = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body, signal });
      console.log("[indexnow] " + endpoint + " -> " + res.status + " for " + paths.length + " url(s)");
      return { endpoint, status: res.status, ok: res.status >= 200 && res.status < 300 };
    } catch (e) {
      // A submission is best effort: the content is already saved and the pages
      // are live, so a dead endpoint just means the next crawl is not queued.
      console.log("[indexnow] " + endpoint + " failed: " + String(e && e.message || e));
      return { endpoint, status: 0, ok: false, error: String(e && e.message || e) };
    }
  }));
  return results;
}
// The panel must be able to say what happened after the redirect, and after a
// reload too, so the last real answer from each engine is kept next to the
// submitted URL count and the time.
async function recordIndexNow(env, paths, results) {
  if (!env || !env.STATS_KV || !paths || !paths.length || !results || !results.length) return;
  try {
    await env.STATS_KV.put(INDEXNOW_LAST_KEY, JSON.stringify({
      at: new Date().toISOString(),
      urls: paths.map((p) => SEO_SITE + p),
      results
    }));
  } catch (e) {
  }
}
// ── the editing panel: Basic auth with STATS_PASSWORD, never indexed ───────
// ── One admin panel: every management task in one place ─────────────────────
// Basic auth with STATS_PASSWORD, never indexed. Each tab is a plain link, so
// the panel works without JavaScript; only the field builder and the delivery
// mode switch use it.
var ADMIN_CSS = `
body.adm{padding:0;background:#eef6f1;--muted:#546f60}
.adm-top{position:sticky;top:0;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:.8rem;flex-wrap:wrap;padding:.65rem clamp(.8rem,3vw,1.6rem);background:rgba(255,255,255,.92);border-bottom:1px solid var(--border);backdrop-filter:blur(14px)}
.adm-brand{display:inline-flex;align-items:center;gap:.55rem;font-weight:800;color:var(--text);text-decoration:none;font-size:1rem}
.adm-brand img{width:34px;height:34px;border-radius:10px}
.adm-brand small{font-weight:600;color:#3a5b4c;font-size:.78rem;padding:.12rem .5rem;border-radius:999px;background:var(--green-4)}
.adm-links{display:flex;align-items:center;gap:.3rem;flex-wrap:wrap}
.adm-links>a{padding:.35rem .65rem;border-radius:999px;font-size:.82rem;font-weight:700;color:var(--muted);text-decoration:none}
.adm-links>a:hover{background:var(--green-4);color:var(--link)}
.adm-wrap{max-width:1180px;margin:0 auto;padding:1.1rem clamp(.8rem,3vw,1.6rem) 3rem}
.adm-head h1{margin:.2rem 0 .15rem;font-size:1.5rem}
.adm-head p{margin:0 0 1rem;color:var(--muted);font-size:.9rem}
.adm-body{display:grid;grid-template-columns:210px minmax(0,1fr);gap:1.1rem;align-items:start}
.adm-tabs{position:sticky;top:72px;display:flex;flex-direction:column;gap:.2rem;padding:.45rem;border:1px solid var(--border);border-radius:16px;background:rgba(255,255,255,.72)}
.adm-tabs a{display:flex;align-items:center;gap:.5rem;padding:.55rem .7rem;border-radius:11px;font-size:.88rem;font-weight:700;color:var(--ink-soft);text-decoration:none}
.adm-tabs a:hover{background:var(--green-4);color:var(--link)}
.adm-tabs a[aria-current="true"]{background:var(--link);color:#fff;box-shadow:0 8px 18px rgba(63,158,120,.2)}
.adm-tabs .n{margin-inline-start:auto;font-size:.72rem;opacity:.75}
.adm-panel{min-width:0}
.adm-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:.7rem;margin:0 0 1rem}
.adm-card{padding:.9rem 1rem;border:1px solid var(--border);border-radius:16px;background:rgba(255,255,255,.78)}
.adm-card b{display:block;font-size:1.5rem;line-height:1.3;color:var(--link)}
.adm-card span{font-size:.8rem;color:var(--muted)}
.adm-box{border:1px solid var(--border);border-radius:18px;background:rgba(255,255,255,.78);padding:1rem 1.1rem;margin:0 0 1.1rem}
.adm-box>h2,.adm-box>h3,.adm-box>summary{margin:0 0 .3rem;font-size:1rem;font-weight:800}
.adm-box>summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:.5rem}
.adm-box>summary::-webkit-details-marker{display:none}
.adm-box>summary::after{content:"+";margin-inline-start:auto;font-size:1.2rem;color:var(--link)}
.adm-box[open]>summary::after{content:"−"}
.adm-box .hint{margin:0 0 .8rem;color:var(--muted);font-size:.82rem}
.adm-form .row2{display:grid;grid-template-columns:1fr 1fr;gap:.7rem}
.adm-form label{display:block;margin:.55rem 0 .2rem;font-size:.82rem;font-weight:700;color:var(--ink-soft)}
.adm-form input[type=text],.adm-form input[type=url],.adm-form input[type=number],.adm-form input[type=password],.adm-form textarea,.adm-form select{width:100%;padding:.55rem .65rem;border:1px solid #cfe2d8;border-radius:10px;background:#fff;font:inherit;font-size:.9rem;color:var(--text)}
.adm-form textarea{min-height:6rem;resize:vertical}
.adm-form .checks{display:flex;flex-wrap:wrap;gap:.4rem 1rem;margin:.5rem 0}
.adm-form .checks label{display:inline-flex;align-items:center;gap:.35rem;margin:0;font-weight:600}
.adm-form fieldset{border:1px solid var(--border);border-radius:12px;padding:.6rem .8rem;margin:.8rem 0}
.adm-form legend{font-size:.82rem;font-weight:800;color:var(--ink-soft);padding:0 .35rem}
.adm-form button,.adm-btn{display:inline-flex;align-items:center;justify-content:center;gap:.35rem;padding:.55rem 1rem;border:0;border-radius:999px;background:var(--link);color:#fff;font:inherit;font-size:.88rem;font-weight:800;cursor:pointer;text-decoration:none}
.adm-form button:hover,.adm-btn:hover{background:var(--link-dark)}
.adm-btn.ghost{background:#fff;color:var(--link);border:1px solid #cfe2d8}
.adm-btn.danger{background:#b6493f}
.adm-list{display:flex;flex-direction:column;gap:.5rem;margin:0}
.adm-table{width:100%;border-collapse:collapse;margin:.5rem 0;font-size:.9rem}
.adm-table th,.adm-table td{padding:.5rem .65rem;text-align:start;border-bottom:1px solid var(--border);font-variant-numeric:tabular-nums}
.adm-table th:first-child{width:40%}.adm-table thead th{font-size:.78rem;color:var(--muted);font-weight:700}
.adm-table tbody tr:last-child td,.adm-table tbody tr:last-child th{border-bottom:0}
.adm-item{display:flex;align-items:center;gap:.7rem;flex-wrap:wrap;padding:.65rem .8rem;border:1px solid var(--border);border-radius:13px;background:#fff}
.adm-item .grow{flex:1;min-width:160px}
.adm-item b{display:block;font-size:.92rem;line-height:1.6}
.adm-item .sub{display:block;color:var(--muted);font-size:.78rem}
.adm-item .ops{display:flex;align-items:center;gap:.35rem;flex-wrap:wrap}
.adm-item .ops form{margin:0}
.adm-badge{display:inline-flex;align-items:center;padding:.08rem .5rem;border-radius:999px;font-size:.72rem;font-weight:800}
.adm-badge.live{background:#e3f5ec;color:#1f5e46}
.adm-badge.draft{background:#fdf0d5;color:#8a5a00}
.adm-badge.paid{background:#e3f5ec;color:#1f5e46}
.adm-badge.pending{background:#fff7e6;color:#8a5a12}
.adm-badge.review{background:#eef4ff;color:#2a4f91}
.adm-badge.failed{background:#fdeeee;color:#8c2f2f}
.adm-del{background:none;border:0;padding:.35rem .5rem;color:#b6493f;font:inherit;font-size:.8rem;font-weight:700;cursor:pointer;border-radius:8px}
.adm-del:hover{background:#fdeeee}
.adm-banner{border-radius:13px;padding:.65rem .9rem;background:#e3f5ec;border:1px solid #b9e3cf;color:#1f5e46;font-size:.86rem;font-weight:700;margin:0 0 .9rem;overflow-wrap:anywhere}
.adm-banner.warn{background:#fff7e6;border-color:#f0dcae;color:#8a5a12}
.fe{border:1px dashed #cfe2d8;border-radius:12px;padding:.6rem .7rem;margin:.5rem 0 .9rem;background:#fbfefc}
.fe-head{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin:0 0 .5rem}
.fe-head b{font-size:.84rem}
.fe-head .cnt{margin-inline-start:auto;font-size:.75rem;color:var(--muted)}
.fe-row{display:grid;grid-template-columns:1fr 1fr 110px auto auto;gap:.35rem;align-items:center;margin:.35rem 0}
.fe-row input,.fe-row select{width:100%;padding:.4rem .45rem;border:1px solid #cfe2d8;border-radius:8px;font:inherit;font-size:.82rem;background:#fff}
.fe-row .req{display:inline-flex;align-items:center;gap:.25rem;font-size:.75rem;white-space:nowrap}
.fe-row .rm{border:0;background:none;color:#b6493f;font-size:1.05rem;cursor:pointer;padding:.1rem .3rem}
.fe-add{display:grid;grid-template-columns:1fr 1fr 110px auto auto;gap:.35rem;align-items:end;margin-top:.6rem;padding-top:.55rem;border-top:1px solid var(--border)}
.fe-add label{font-size:.72rem;margin:0 0 .1rem;display:block}
.fe-add input,.fe-add select{width:100%;padding:.42rem .45rem;border:1px solid #cfe2d8;border-radius:8px;font:inherit;font-size:.82rem;background:#fff}
.fe-presets{display:flex;flex-wrap:wrap;gap:.3rem;margin-top:.5rem}
.fe-presets button{border:1px solid #cfe2d8;background:#fff;color:var(--link);font:inherit;font-size:.76rem;font-weight:700;padding:.28rem .6rem;border-radius:999px;cursor:pointer}
.adm-off{opacity:.5;pointer-events:none}
.adm-note{font-size:.8rem;color:var(--muted);margin:.35rem 0 0;overflow-wrap:anywhere}
/* CSP hardening: values formerly passed via inline style="…" attributes */
.mt-55{margin-top:.55rem}
.mt-7{margin-top:.7rem}
.mt-8{margin-top:.8rem}
.m-0{margin:0}
.m-0-0-4{margin:0 0 .4rem}
.m-2-0-0{margin:.2rem 0 0}
.m-14-0-5{margin:1.4rem 0 .5rem}
.pv-4-3{padding:.4rem .3rem;vertical-align:top}
.fs-82{font-size:.82rem}
.fw7-link{font-weight:700;color:var(--link)}
.ta-start{text-align:start}
.c-warn{color:#8a5a12}
.flex-between{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap}
.ws-pre{white-space:pre-wrap}
.donate-track{height:10px;border-radius:999px;background:#e3efe8;overflow:hidden}
.donate-fill{display:block;height:100%;background:linear-gradient(90deg,#4fbf92,#a5e6c8)}
.adm-shortcuts{display:flex;flex-wrap:wrap;gap:.35rem .85rem;overflow-wrap:normal}
.adm-shortcuts a{white-space:nowrap;direction:ltr;unicode-bidi:isolate}
.adm-help{line-height:1.9;font-size:.88rem}
.adm-help code{background:#eef6f1;padding:.05rem .3rem;border-radius:5px;font-size:.85em;overflow-wrap:anywhere;word-break:break-word}
@media (max-width:860px){
  .adm-body{grid-template-columns:minmax(0,1fr)}
  .adm-tabs{position:static;flex-direction:row;overflow-x:auto;scrollbar-width:thin;padding:.35rem}
  .adm-tabs a{flex:0 0 auto;white-space:nowrap;padding:.45rem .7rem}
  .adm-tabs .n{display:none}
}
@media (max-width:640px){
  .adm-tabs{flex-wrap:wrap;overflow:visible}
  .adm-form .row2{grid-template-columns:1fr}
  .fe-row,.fe-add{grid-template-columns:1fr 1fr;gap:.4rem}
  .fe-row .rm,.fe-add button{justify-self:start}
  .adm-item{align-items:flex-start}
}
`;
function admT(lang, fa, en) { return lang === "fa" ? fa : en; }
function admUrl(tab, lang) {
  return "/admin?tab=" + encodeURIComponent(tab) + (lang === "en" ? "&lang=en" : "");
}
function admInput(name, label, value, attrs) {
  const extra = attrs || "";
  const hasType = /\stype="[^"]*"/.test(extra);
  return '<label for="af-' + escHtml(name) + '">' + escHtml(label) + '</label><input id="af-' + escHtml(name) + '" name="' + escHtml(name) + '"' + (hasType ? "" : ' type="text"') + extra + ' value="' + escHtml(value || "") + '">';
}
function admArea(name, label, value) {
  return '<label for="af-' + escHtml(name) + '">' + escHtml(label) + '</label><textarea id="af-' + escHtml(name) + '" name="' + escHtml(name) + '">' + escHtml(value || "") + "</textarea>";
}
function admStatusBadge(status, lang) {
  const st = NOAPAY_STATUS[status] || NOAPAY_STATUS.pending;
  return '<span class="adm-badge ' + st.cls + '">' + escHtml(admT(lang, st.fa, st.en)) + "</span>";
}
function shopFieldsEditor(fields, lang) {
  const data = (fields || []).map((f) => ({ key: f.key, label: { fa: f.label.fa, en: f.label.en }, type: f.type, required: !!f.required }));
  const presetBtns = Object.keys(SHOP_FIELD_PRESETS).map((k) => {
    const p = SHOP_FIELD_PRESETS[k];
    return '<button type="button" class="fe-preset" data-key="' + escHtml(k) + '" data-fa="' + escHtml(p.fa) + '" data-en="' + escHtml(p.en) + '" data-type="' + escHtml(p.type) + '">+ ' + escHtml(admT(lang, p.fa, p.en)) + "</button>";
  }).join("");
  return '<div class="fe" data-fields="' + escHtml(JSON.stringify(data)) + '">' +
    '<div class="fe-head"><b>' + escHtml(admT(lang, "فیلدهای فرم خرید", "Checkout form fields")) + '</b><span class="cnt" aria-live="polite"></span></div>' +
    '<div class="fe-list"></div>' +
    '<div class="fe-add">' +
    '<div><label>' + escHtml(admT(lang, "برچسب فارسی", "Persian label")) + '</label><input class="fe-fa" type="text" maxlength="60"></div>' +
    '<div><label>' + escHtml(admT(lang, "برچسب انگلیسی", "English label")) + '</label><input class="fe-en" type="text" maxlength="60"></div>' +
    '<div><label>' + escHtml(admT(lang, "نوع", "Type")) + '</label><select class="fe-type"><option value="text">text</option><option value="tel">tel</option><option value="email">email</option><option value="url">url</option><option value="number">number</option><option value="textarea">textarea</option></select></div>' +
    '<label class="req"><input type="checkbox" class="fe-required"> ' + escHtml(admT(lang, "اجباری", "Required")) + "</label>" +
    '<button type="button" class="fe-add-btn adm-btn ghost">' + escHtml(admT(lang, "افزودن", "Add")) + "</button>" +
    "</div>" +
    '<div class="fe-presets">' + presetBtns + "</div>" +
    '<input type="hidden" name="fields" value="">' +
    '<p class="adm-note">' + escHtml(admT(lang, "حداکثر ۸ فیلد. فیلدهای اجباری با * در فرم خرید نمایش داده می‌شوند.", "At most 8 fields. Required fields show a * in the checkout form.")) + "</p></div>";
}
function adminProductForm(p, lang, isNew) {
  const L = (fa, en) => admT(lang, fa, en);
  const f = (name, label, value, attrs) => admInput(name, label, value, attrs);
  const mode = p ? p.mode : "invoice";
  return '<form method="post" action="/api/content" class="adm-form mode-form">' +
    '<input type="hidden" name="action" value="product.save">' +
    '<input type="hidden" name="tab" value="products">' +
    '<input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
    (p ? '<input type="hidden" name="id" value="' + escHtml(p.id) + '">' : "") +
    '<div class="row2">' + f("pNameFa", L("نام محصول (فارسی)", "Product name (Persian)"), p ? p.name.fa : "", " required") + f("pNameEn", L("نام محصول (انگلیسی)", "Product name (English)"), p ? p.name.en : "") + "</div>" +
    admArea("pDescFa", L("توضیح (فارسی)", "Description (Persian)"), p ? p.desc.fa : "") +
    admArea("pDescEn", L("توضیح (انگلیسی)", "Description (English)"), p ? p.desc.en : "") +
    '<div class="row2">' + f("pPrice", L("قیمت (تومان)", "Price (Toman)"), p ? String(p.price || "") : "", ' type="number" min="0" step="1000" required') + '<div><label for="af-pActive" class="mt-55">' + escHtml(L("وضعیت انتشار", "Visibility")) + '</label><div class="checks"><label><input id="af-pActive" type="checkbox" name="active" value="yes"' + (!p || p.active ? " checked" : "") + "> " + escHtml(L("فعال و قابل خرید", "Live and buyable")) + "</label></div></div></div>" +
    '<fieldset><legend>' + escHtml(L("شیوهٔ تحویل و پرداخت", "Delivery and payment")) + "</legend>" +
    '<div class="checks">' +
    '<label><input type="radio" name="mode" value="invoice"' + (mode === "invoice" ? " checked" : "") + "> " + escHtml(L("ساخت فاکتور (پرداخت در همین سایت)", "Create an invoice (pay on this site)")) + "</label>" +
    '<label><input type="radio" name="mode" value="redirect"' + (mode === "redirect" ? " checked" : "") + "> " + escHtml(L("هدایت به صفحهٔ پرداخت محصول", "Redirect to the product payment page")) + "</label>" +
    "</div>" +
    f("pUrl", L("آدرس صفحهٔ محصول (فقط برای حالت دوم، https://…)", "Product page URL (second mode only, https://…)"), p ? p.url : "", ' type="url" placeholder="https://"') +
    '<p class="adm-note">' + escHtml(L("در حالت «هدایت»، فیلدهای فرم خرید غیرفعال می‌شوند و دکمهٔ خرید به همین آدرس می‌رود.", "In redirect mode the checkout fields are disabled and the buy button opens that URL.")) + "</p></fieldset>" +
    '<fieldset class="fields-wrap"><legend>' + escHtml(L("اطلاعاتی که هنگام خرید پرسیده می‌شود", "Details asked at checkout")) + "</legend>" +
    shopFieldsEditor(p ? p.fields : [], lang) + "</fieldset>" +
    '<p class="mt-8"><button type="submit">' + escHtml(isNew ? L("ساخت محصول", "Create product") : L("ذخیرهٔ تغییرات", "Save changes")) + "</button></p></form>";
}
var IPN_TONE_CLASS = { ok: "live", warn: "pending", bad: "failed", muted: "review" };
// The two diagnostics the owner needs without opening Cloudflare logs: what
// NOWPayments sent (accepted, rejected, duplicate) and whether the durable
// donation ledger still agrees with the legacy KV totals.
async function ipnAdminBoxes(env, lang, L) {
  let raw = [];
  try {
    raw = (await env.STATS_KV.get(IPN_HISTORY_KEY, "json")) || [];
  } catch (e) {
    raw = [];
  }
  const report = summariseIpn(raw, 15);
  const c = report.counts;
  const chips = '<p class="adm-note">' +
    escHtml(L("پذیرفته‌شده: ", "accepted: ")) + c.accepted +
    " · " + escHtml(L("ردشده یا خطا: ", "rejected or failed: ")) + c.rejected +
    " · " + escHtml(L("تکراری: ", "duplicate: ")) + c.duplicate +
    " · " + escHtml(L("نادیده: ", "ignored: ")) + c.ignored +
    " · " + escHtml(L("کل موارد نگه‌داشته‌شده: ", "records kept: ")) + report.total +
    "</p>";
  const rows = report.events.map(function (row) {
    return '<li class="adm-item"><div class="grow"><b dir="ltr">' +
      escHtml(row.id || "—") + " · " + escHtml(row.currency || "—") +
      '</b><span class="sub">' + escHtml(row.at.slice(0, 16).replace("T", " ") + " UTC") +
      (row.reason ? " · " + escHtml(row.reason) : "") +
      (row.toman ? " · " + escHtml(shopPriceLabel(row.toman)) + " " + escHtml(L("تومان", "Toman")) : "") +
      '</span></div><span class="adm-badge ' + (IPN_TONE_CLASS[row.tone] || "review") + '">' + escHtml(admT(lang, row.label.fa, row.label.en)) + "</span></li>";
  }).join("");
  const ipnBox = '<div class="adm-box"><h2>' + escHtml(L("آخرین ورودی‌های NOWPayments", "Recent NOWPayments IPN events")) + "</h2>" +
    '<p class="hint">' + escHtml(L("هر پیام ورودی، حتی ردشده، همین‌جا ثبت می‌شود تا بدون سرزدن به لاگ Cloudflare دیده شود. زمان‌ها UTC و فقط ۵۰ مورد آخر نگه داشته می‌شود.", "Every inbound event, including a rejected one, is recorded here so it is visible without the Cloudflare logs. Times are UTC and only the last 50 are kept.")) + "</p>" +
    '<p class="adm-note">' + escHtml(L("آدرس IPN: ", "IPN URL: ")) + '<code dir="ltr">' + escHtml((SEO_SITE || FALLBACK_ORIGIN) + "/api/nowpayments-ipn") + "</code></p>" +
    chips +
    (rows
      ? '<ul class="adm-list">' + rows + "</ul>"
      : '<p class="adm-note">' + escHtml(L("هنوز هیچ ورودی‌ای ثبت نشده است؛ یعنی آدرس IPN در داشبورد NOWPayments تنظیم نشده یا هنوز پرداختی نبوده.", "No event yet: either the IPN URL is not set in the NOWPayments dashboard or no payment has arrived.")) + "</p>") +
    "</div>";
  let consistency = null;
  let failure = "";
  try {
    consistency = await ledgerConsistency(env);
  } catch (e) {
    failure = String((e && e.message) || e);
  }
  const led = describeLedger(consistency);
  if (failure) {
    led.ok = false;
    led.status = "error";
    led.reason = failure.slice(0, 160);
  }
  let ledgerBody;
  if (led.status === "legacy") {
    ledgerBody = '<p class="adm-note">' + escHtml(L("دفتر پایدار فعال نیست (LOCK_DO وصل نیست)؛ اعداد فقط از KV خوانده می‌شوند.", "The durable ledger is not active (LOCK_DO is not bound); totals are read from KV only.")) + "</p>";
  } else if (led.status === "consistent") {
    ledgerBody = '<p class="adm-note">✓ ' + escHtml(L("دفتر پایدار همهٔ روزهای نسخهٔ قدیمی KV را پوشش می‌دهد. نسخهٔ KV ثابت و فقط‌خواندنی است و روزهای تازه فقط در دفتر ثبت می‌شوند.", "The durable ledger covers every day the legacy KV copy had. The KV copy is frozen and read-only; new days are recorded only in the ledger.")) + " · " + escHtml(L("روزهای پوشش‌داده‌شده: ", "days covered: ")) + led.days + "</p>";
  } else if (led.status === "review") {
    ledgerBody = '<div class="adm-banner warn">' + escHtml(L("دفتر پایدار برای برخی روزها کمتر از نسخهٔ ثابت KV است. اگر به‌تازگی حمایتی را دستی حذف نکرده‌اید، بررسی کنید.", "For some days the durable ledger is lower than the frozen KV copy. If you have not deliberately removed a donation, check it.")) + "</div>" +
      '<ul class="adm-list">' + led.diffs.map((d) => '<li class="adm-item"><div class="grow"><b dir="ltr">' + escHtml(d.day) + '</b><span class="sub">KV: ' + escHtml(String(d.legacy)) + " → DO: " + escHtml(String(d.durable)) + "</span></div></li>").join("") + "</ul>";
  } else {
    ledgerBody = '<p class="adm-note c-warn">⚠ ' + escHtml(L("وضعیت دفتر خوانده نشد: ", "The ledger check could not run: ") + led.reason) + "</p>";
  }
  const ledgerBox = '<div class="adm-box"><h2>' + escHtml(L("تطابق دفتر مالی", "Ledger consistency")) + "</h2>" +
    '<p class="hint">' + escHtml(L("دفتر پایدار (Durable Object) مرجع مبلغ حمایت‌هاست؛ نسخهٔ قدیمی KV فقط برای مهاجرت خوانده می‌شود و تغییر نمی‌کند.", "The durable ledger (Durable Object) is the record of support money; the legacy KV value is read only for the migration and is never modified.")) + "</p>" +
    ledgerBody + "</div>";
  return ipnBox + ledgerBox;
}
async function handleAdminContent(request, env) {
  if (!getEnv(env, "STATS_PASSWORD")) {
    return new Response("Add a STATS_PASSWORD secret (10 characters or more) first.", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
  }
  const guard = basicAuthOr401(request, env, "Content Admin");
  if (guard) return guard;
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang") === "en" ? "en" : "fa";
  const L = (fa, en) => admT(lang, fa, en);
  const tab = ["overview", "products", "custom", "projects", "posts", "payments", "guestbook", "backup", "ads", "help"].indexOf(url.searchParams.get("tab")) !== -1 ? url.searchParams.get("tab") : "overview";
  const c = await getContent(env);
  const shop = await getShop(env);
  const cfg = await noapayConfig(env);
  const msg = url.searchParams.get("saved") || "";
  const errMsg = url.searchParams.get("err") === "1";
  const indexnowParam = url.searchParams.get("indexnow") || "";
  let indexnowMsg = "";
  if (indexnowParam) {
    try {
      const arr = JSON.parse(indexnowParam);
      indexnowMsg = "IndexNow: " + arr.map(function (r) {
        if (r.disabled) return L("غیرفعال", "disabled");
        return r.endpoint.replace(/^https?:\/\//, "").replace(/\/$/, "") + " → " + (r.status || L("خطا", "err")) + (r.ok ? " OK" : " FAIL");
      }).join(" | ");
    } catch (e) { indexnowMsg = "IndexNow: " + indexnowParam; }
  }
  let inLast = null;
  try { inLast = await env.STATS_KV.get(INDEXNOW_LAST_KEY, "json"); } catch (e) { }
  let prevSnap = null;
  try { prevSnap = await env.STATS_KV.get(PRE_RESTORE_KEY, "json"); } catch (e) { }
  let gb = [];
  try { gb = (await env.STATS_KV.get(GUESTBOOK_KEY, "json")) || []; } catch (e) { }
  const orderList = await recentNoaPayOrders(env, 20);
  let clicks = { total: {}, days: {} };
  try { clicks = (await env.STATS_KV.get(CLICKS_KEY, "json")) || clicks; } catch (e) { }
  const today = new Date().toISOString().slice(0, 10);
  const todayViews = Object.keys((clicks.days && clicks.days[today]) || {}).filter((k) => k === "page" || k.indexOf("u:") === 0).reduce((n, k) => n + (clicks.days[today][k] || 0), 0);
  const dm = DM_ON ? await darametStats() : null;
  const goal = DONATE.goal || 0;
  const current = dm ? dm.total : 0;
  const pct = goal > 0 ? Math.max(0, Math.min(100, Math.round(current / goal * 1000) / 10)) : 0;
  const tabLink = (id, label, count) => '<a href="' + admUrl(id, lang) + '"' + (id === tab ? ' aria-current="true"' : "") + ">" + escHtml(label) + (count != null ? ' <span class="n">' + count + "</span>" : "") + "</a>";
  const tabs = '<nav class="adm-tabs" aria-label="' + escHtml(L("بخش‌های مدیریت", "Admin sections")) + '">' +
    tabLink("overview", L("نمای کلی", "Overview")) +
    tabLink("products", L("محصولات فروشگاه", "Shop products"), shop.products.length) +
    tabLink("custom", L("پرداخت دلخواه", "Custom payment")) +
    tabLink("projects", L("پروژه‌ها", "Projects"), c.projects.length) +
    tabLink("posts", L("نوشته‌ها", "Posts"), c.posts.length) +
    tabLink("payments", L("پرداخت‌ها", "Payments")) +
    tabLink("guestbook", L("یادگاری‌ها", "Guestbook"), gb.length) +
    tabLink("backup", L("پشتیبان‌گیری", "Backup")) +
    tabLink("ads", L("تبلیغات", "Ads")) +
    tabLink("help", L("راهنما", "Help")) +
    "</nav>";
  let panel = "";
  if (tab === "overview") {
    panel += '<div class="adm-cards">' +
      '<div class="adm-card"><b>' + shop.products.filter((p) => p.active).length + "</b><span>" + escHtml(L("محصول فعال", "active products")) + "</span></div>" +
      '<div class="adm-card"><b>' + c.projects.filter((p) => p.status !== "draft").length + "</b><span>" + escHtml(L("پروژهٔ منتشرشده", "published projects")) + "</span></div>" +
      '<div class="adm-card"><b>' + c.posts.filter((p) => p.status !== "draft").length + "</b><span>" + escHtml(L("نوشتهٔ منتشرشده", "published posts")) + "</span></div>" +
      '<div class="adm-card"><b>' + gb.length + "</b><span>" + escHtml(L("پیام یادگاری", "guestbook messages")) + "</span></div>" +
      '<div class="adm-card"><b>' + todayViews + "</b><span>" + escHtml(L("بازدید امروز", "views today")) + "</span></div>" +
      "</div>";
    panel += '<div class="adm-box"><h2>' + escHtml(L("حمایت از دارمت", "Daramet support")) + "</h2>" +
      '<p class="hint">' + escHtml(L("مبلغ جمع‌آوری‌شده و تعداد حمایت‌ها کاملاً خودکار از دارمت خوانده می‌شوند. هدف ابتدا از دارمت گرفته می‌شود؛ در غیر این صورت از هدف تعیین‌شده در پنل یا تنظیمات سایت استفاده می‌شود.", "Raised amount and donation count are read from Daramet automatically. The goal is taken from Daramet first; otherwise the goal set in this panel or site config is used.")) + "</p>" +
      (dm ? '<p class="m-0-0-4"><b>' + escHtml(dm.title || DONATE_TITLE) + "</b></p>" +
        '<div class="donate-track"><span class="donate-fill" data-w="' + pct + '%"></span></div><style nonce="{{CSP_NONCE}}">.donate-fill[data-w="' + pct + '%"]{width:' + pct + '%}</style>' +
        '<p class="adm-note ta-start" dir="ltr">' + pct + "% · " + escHtml(shopPriceLabel(current)) + " / " + escHtml(shopPriceLabel(goal)) + " " + escHtml(L("تومان", "Toman")) + " · " + escHtml(String(dm.count || 0)) + " " + escHtml(L("حمایت", "donations")) + "</p>" +
        '<p class="adm-note"><a href="' + escHtml(dm.link || "https://daramet.com/DevParsi") + '" target="_blank" rel="noopener">daramet.com</a></p>'
        : '<p class="adm-note c-warn">' + escHtml(L("دارمت الان پاسخ نداد؛ آخرین مقدار ذخیره‌شده روی سایت نمایش داده می‌شود.", "Daramet did not answer; the last saved value is shown on the site.")) + "</p>") +
      "</div>";
    panel += '<div class="adm-box"><h2>' + escHtml(L("هدف حمایت (fallback)", "Support goal (fallback)")) + '</h2><p class="hint">' + escHtml(L("اگر دارمت هدفی ندهد، این عدد استفاده می‌شود. ۰ یعنی از تنظیمات سایت استفاده شود.", "Used only when Daramet does not provide a goal. 0 means use the site config goal.")) + "</p>" +
      '<form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="donate.goal.save"><input type="hidden" name="tab" value="overview"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      admInput("donateGoal", L("مبلغ هدف (تومان)", "Goal amount (Toman)"), String(await getDonateGoal(env))) +
      '<p class="mt-7"><button type="submit">' + escHtml(L("ذخیرهٔ هدف", "Save goal")) + "</button></p></form></div>";
    panel += '<div class="adm-box"><h2>' + escHtml(L("میان‌برهای سایت", "Site shortcuts")) + "</h2><p class=\"adm-note adm-shortcuts\">" +
      ['/', '/shop', '/projects', '/blog', '/entities', '/stats'].map((u) => '<a href="' + u + '" target="_blank" rel="noopener" class="fw7-link">' + u + "</a>").join("") + "</p></div>";
    panel += '<div class="adm-box"><h2>' + escHtml(L("آخرین سفارش‌ها", "Latest orders")) + "</h2>" + (orderList.length ? '<div class="adm-list">' + orderList.slice(0, 5).map((o) => '<div class="adm-item"><div class="grow"><b>' + escHtml(o.product_name || o.desc || o.kind || o.ref) + '</b><span class="sub">' + escHtml(shopPriceLabel(o.total_toman || o.amount || 0)) + " " + escHtml(L("تومان", "Toman")) + " · " + escHtml(String(o.created || o.updated || "").slice(0, 16).replace("T", " ")) + '</span></div><div class="ops">' + admStatusBadge(o.status, lang) + "</div></div>").join("") + "</div>" : '<p class="adm-note">' + escHtml(L("هنوز سفارشی ثبت نشده است.", "No order yet.")) + "</p>") + "</div>";
  } else if (tab === "products") {
    panel += '<div class="adm-box"><div class="flex-between"><div><h2 class="m-0">' + escHtml(L("محصولات فروشگاه", "Shop products")) + '</h2><p class="hint m-2-0-0">' + escHtml(L("هر محصول را اینجا بسازید؛ در صفحهٔ /shop با قیمت تومان نمایش داده می‌شود.", "Create each product here; it appears on /shop priced in Toman.")) + "</p></div></div></div>";
    if (shop.products.length) {
      panel += '<div class="adm-list">' + shop.products.map((p) => {
        const name = tr(p.name, lang) || tr(p.name, "en") || tr(p.name, "fa");
        return '<div class="adm-item"><div class="grow"><b dir="auto">' + escHtml(name) + '</b><span class="sub">' + escHtml(shopPriceLabel(p.price)) + " " + escHtml(L("تومان", "Toman")) + " · " + escHtml(p.mode === "redirect" ? L("هدایت به فروشگاه", "redirect") : L("فاکتور", "invoice")) + " · " + escHtml(String(p.fields.length)) + " " + escHtml(L("فیلد", "fields")) + '</span></div><div class="ops">' +
          '<span class="adm-badge ' + (p.active ? "live" : "draft") + '">' + escHtml(p.active ? L("فعال", "live") : L("غیرفعال", "hidden")) + "</span>" +
          '<a class="adm-btn ghost" href="#edit-' + escHtml(p.id) + '">' + escHtml(L("ویرایش", "Edit")) + "</a>" +
          '<form method="post" action="/api/content"><input type="hidden" name="action" value="product.toggle"><input type="hidden" name="id" value="' + escHtml(p.id) + '"><input type="hidden" name="tab" value="products"><input type="hidden" name="lang" value="' + escHtml(lang) + '"><button type="submit" class="adm-del">' + escHtml(p.active ? L("پنهان کن", "Hide") : L("نمایش بده", "Show")) + "</button></form>" +
          '<form method="post" action="/api/content" data-confirm="' + escHtml(L("این محصول حذف شود؟", "Delete this product?")) + '"><input type="hidden" name="action" value="product.del"><input type="hidden" name="id" value="' + escHtml(p.id) + '"><input type="hidden" name="tab" value="products"><input type="hidden" name="lang" value="' + escHtml(lang) + '"><button type="submit" class="adm-del">' + escHtml(L("حذف", "Delete")) + "</button></form>" +
          "</div></div>";
      }).join("") + "</div>";
    } else {
      panel += '<p class="adm-note">' + escHtml(L("هنوز محصولی ساخته نشده است. فرم زیر را پر کنید.", "No product yet. Fill the form below.")) + "</p>";
    }
    panel += '<div class="adm-box"><h2>' + escHtml(L("محصول منتخب صفحهٔ اصلی", "Featured product on home")) + '</h2><p class="hint">' + escHtml(L("یک محصول فعال را به‌عنوان محصول منتخب صفحهٔ اصلی انتخاب کنید. فقط محصولات فعال و منتشرشده قابل انتخاب‌اند.", "Choose an active product as the featured product on the home page. Only active products can be selected.")) + "</p>" +
      '<form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="product.featured"><input type="hidden" name="tab" value="products"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      '<label for="af-featured">' + escHtml(L("محصول منتخب", "Featured product")) + '</label><select id="af-featured" name="fid"><option value="">' + escHtml(L("هیچ‌کدام", "None")) + '</option>' +
      shop.products.filter((p) => p.active).map((p) => '<option value="' + escHtml(p.id) + '"' + (shop.featuredId === p.id ? " selected" : "") + '>' + escHtml(tr(p.name, lang) || tr(p.name, "en") || tr(p.name, "fa") || p.id) + " — " + escHtml(shopPriceLabel(p.price)) + " " + escHtml(L("تومان", "Toman")) + '</option>').join("") +
      '</select><p class="mt-7"><button type="submit">' + escHtml(L("ذخیرهٔ محصول منتخب", "Save featured product")) + "</button></p></form></div>";
    panel += '<details class="adm-box" id="new-product"><summary>' + escHtml(L("ساخت محصول جدید", "Create a new product")) + "</summary>" + adminProductForm(null, lang, true) + "</details>";
    if (shop.products.length) {
      panel += '<h3 class="m-14-0-5">' + escHtml(L("ویرایش محصولات", "Edit products")) + "</h3>";
      panel += shop.products.map((p) => '<details class="adm-box" id="edit-' + escHtml(p.id) + '"><summary>' + escHtml(tr(p.name, lang) || tr(p.name, "en") || p.id) + " — " + escHtml(shopPriceLabel(p.price)) + " " + escHtml(L("تومان", "Toman")) + "</summary>" + adminProductForm(p, lang, false) + "</details>").join("");
    }
  } else if (tab === "custom") {
    const cu = shop.custom;
    panel += '<div class="adm-box"><h2>' + escHtml(L("پرداخت مبلغ دلخواه", "Custom amount payment")) + '</h2><p class="hint">' + escHtml(L("وقتی فعال باشد، دکمه‌ای در گوشهٔ صفحهٔ فروشگاه باز می‌شود و هر مبلغی را با فاکتور می‌پذیرد. فیلدهای انتخابی همین‌جا در همان فرم نمایش داده می‌شوند.", "When enabled, a corner button on the shop page opens a form that accepts any amount by invoice. The fields chosen here appear in that form.")) + "</p>" +
      '<form method="post" action="/api/content" class="adm-form mode-form"><input type="hidden" name="action" value="custom.save"><input type="hidden" name="tab" value="custom"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      '<div class="checks"><label><input type="checkbox" name="cEnabled" value="yes"' + (cu.enabled ? " checked" : "") + "> " + escHtml(L("فعال باشد", "Enabled")) + "</label></div>" +
      '<div class="row2">' + admInput("cMin", L("حداقل مبلغ (تومان)", "Minimum amount (Toman)"), String(cu.min || 1000), ' type="number" min="1000" step="1000" required') + admInput("cTitleFa", L("عنوان فارسی دکمه", "Persian button title"), cu.title.fa) + "</div>" +
      admInput("cTitleEn", L("عنوان انگلیسی دکمه", "English button title"), cu.title.en) +
      admArea("cDescFa", L("توضیح فارسی (اختیاری)", "Persian description (optional)"), cu.desc.fa) +
      admArea("cDescEn", L("توضیح انگلیسی (اختیاری)", "English description (optional)"), cu.desc.en) +
      "<fieldset><legend>" + escHtml(L("فیلدهای این فرم", "Fields in this form")) + "</legend>" + shopFieldsEditor(cu.fields, lang) + "</fieldset>" +
      '<p class="mt-8"><button type="submit">' + escHtml(L("ذخیرهٔ پرداخت دلخواه", "Save custom payment")) + "</button></p></form></div>";
  } else if (tab === "projects") {
    const cell = 'class="pv-4-3"';
    panel += '<div class="adm-box"><h2>' + escHtml(L("پروژه‌ها", "Projects")) + "</h2>";
    panel += c.projects.length ? '<div class="adm-list">' + c.projects.map((p) => '<div class="adm-item"><div class="grow"><b dir="auto">' + escHtml(tr(p.title, lang) || tr(p.title, "en")) + '</b><span class="sub">' + escHtml(p.year || "") + " · " + escHtml(p.status === "draft" ? L("پیش‌نویس", "draft") : L("منتشرشده", "published")) + '</span></div><div class="ops"><a class="adm-btn ghost" href="#edit-' + escHtml(p.id) + '">' + escHtml(L("ویرایش", "Edit")) + "</a>" +
      '<form method="post" action="/api/content" data-confirm="' + escHtml(L("این پروژه حذف شود؟", "Delete this project?")) + '"><input type="hidden" name="action" value="project.del"><input type="hidden" name="id" value="' + escHtml(p.id) + '"><input type="hidden" name="tab" value="projects"><input type="hidden" name="lang" value="' + escHtml(lang) + '"><button type="submit" class="adm-del">' + escHtml(L("حذف", "Delete")) + "</button></form></div></div>").join("") + "</div>" : '<p class="adm-note">' + escHtml(L("هنوز پروژه‌ای ثبت نشده است.", "No project yet.")) + "</p>";
    panel += "</div>";
    panel += '<details class="adm-box"><summary>' + escHtml(L("افزودن پروژه", "Add a project")) + '</summary><form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="project.add"><input type="hidden" name="tab" value="projects"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      admInput("pTitleEn", L("عنوان انگلیسی", "Title (English)"), "", " required") + admInput("pTitleFa", L("عنوان فارسی", "Title (Persian)"), "") +
      admArea("pDescEn", L("توضیح انگلیسی", "Description (English)"), "") + admArea("pDescFa", L("توضیح فارسی", "Description (Persian)"), "") +
      admInput("pUrl", L("لینک (https://…)", "Link (https://…)"), "", ' type="url"') + admInput("pTags", L("تگ‌ها با ویرگول", "Tags, comma separated"), "") +
      admInput("pYear", L("سال", "Year"), "", ' type="number" min="2000" max="2100"') +
      '<label for="af-pStatus">' + escHtml(L("وضعیت", "Status")) + '</label><select id="af-pStatus" name="pStatus"><option value="published">' + escHtml(L("منتشرشده", "Published")) + '</option><option value="draft">' + escHtml(L("پیش‌نویس", "Draft")) + "</option></select>" +
      '<p class="mt-7"><button type="submit">' + escHtml(L("ذخیرهٔ پروژه", "Save project")) + "</button></p></form></details>";
    if (c.projects.length) {
      panel += '<h3 class="m-14-0-5">' + escHtml(L("ویرایش پروژه‌ها", "Edit projects")) + "</h3>";
      panel += c.projects.map((p) => '<details class="adm-box" id="edit-' + escHtml(p.id) + '"><summary>' + escHtml(tr(p.title, lang) || tr(p.title, "en")) + (p.status === "draft" ? " — " + escHtml(L("پیش‌نویس", "draft")) : "") + '</summary><form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="project.edit"><input type="hidden" name="id" value="' + escHtml(p.id) + '"><input type="hidden" name="tab" value="projects"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
        admInput("pTitleEn", L("عنوان انگلیسی", "Title (English)"), p.title.en, " required") + admInput("pTitleFa", L("عنوان فارسی", "Title (Persian)"), p.title.fa) +
        admArea("pDescEn", L("توضیح انگلیسی", "Description (English)"), p.desc.en) + admArea("pDescFa", L("توضیح فارسی", "Description (Persian)"), p.desc.fa) +
        admInput("pUrl", L("لینک (https://…)", "Link (https://…)"), p.url, ' type="url"') + admInput("pTags", L("تگ‌ها با ویرگول", "Tags, comma separated"), p.tags.join(", ")) +
        admInput("pYear", L("سال", "Year"), p.year, ' type="number" min="2000" max="2100"') +
        '<label for="af-pStatus-' + escHtml(p.id) + '">' + escHtml(L("وضعیت", "Status")) + '</label><select id="af-pStatus-' + escHtml(p.id) + '" name="pStatus"><option value="published"' + (p.status === "draft" ? "" : " selected") + ">" + escHtml(L("منتشرشده", "Published")) + '</option><option value="draft"' + (p.status === "draft" ? " selected" : "") + ">" + escHtml(L("پیش‌نویس", "Draft")) + "</option></select>" +
        '<p class="mt-7"><button type="submit">' + escHtml(L("ذخیره", "Save")) + "</button></p></form></details>").join("");
    }
  } else if (tab === "posts") {
    panel += '<div class="adm-box"><h2>' + escHtml(L("نوشته‌ها", "Posts")) + "</h2>";
    panel += c.posts.length ? '<div class="adm-list">' + c.posts.map((p) => '<div class="adm-item"><div class="grow"><b dir="auto">' + escHtml(tr(p.title, lang) || tr(p.title, "en")) + '</b><span class="sub">' + escHtml(p.date || "") + " · " + escHtml(p.status === "draft" ? L("پیش‌نویس", "draft") : L("منتشرشده", "published")) + '</span></div><div class="ops">' +
      (p.status === "draft" ? '<a class="adm-btn ghost" href="/blog/' + escHtml(p.slug) + '" target="_blank" rel="noopener">' + escHtml(L("پیش‌نمایش", "Preview")) + "</a>" : '<a class="adm-btn ghost" href="/blog/' + escHtml(p.slug) + '" target="_blank" rel="noopener">' + escHtml(L("دیدن", "View")) + "</a>") +
      '<a class="adm-btn ghost" href="#edit-' + escHtml(p.slug) + '">' + escHtml(L("ویرایش", "Edit")) + "</a>" +
      '<form method="post" action="/api/content" data-confirm="' + escHtml(L("این نوشته حذف شود؟", "Delete this post?")) + '"><input type="hidden" name="action" value="post.del"><input type="hidden" name="slug" value="' + escHtml(p.slug) + '"><input type="hidden" name="tab" value="posts"><input type="hidden" name="lang" value="' + escHtml(lang) + '"><button type="submit" class="adm-del">' + escHtml(L("حذف", "Delete")) + "</button></form></div></div>").join("") + "</div>" : '<p class="adm-note">' + escHtml(L("هنوز نوشته‌ای ثبت نشده است.", "No post yet.")) + "</p>";
    panel += "</div>";
    panel += '<details class="adm-box"><summary>' + escHtml(L("نوشتن نوشتهٔ تازه", "Write a post")) + '</summary><form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="post.add"><input type="hidden" name="tab" value="posts"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      admInput("sTitleEn", L("عنوان انگلیسی", "Title (English)"), "", " required") + admInput("sTitleFa", L("عنوان فارسی", "Title (Persian)"), "") +
      admInput("sSlug", L("نشانی (خالی = از عنوان)", "Slug (empty = from the title)"), "") +
      admArea("sDescEn", L("خلاصهٔ انگلیسی", "Summary (English)"), "") + admArea("sDescFa", L("خلاصهٔ فارسی", "Summary (Persian)"), "") +
      admInput("sDate", L("تاریخ (YYYY-MM-DD)", "Date (YYYY-MM-DD)"), "", ' type="date"') +
      admArea("sBodyEn", L("متن انگلیسی (## عنوان، - فهرست، **ضخیم**)", "Body (English). ## heading, - list, **bold**"), "") +
      admArea("sBodyFa", L("متن فارسی", "Body (Persian)"), "") +
      '<label for="af-sStatus">' + escHtml(L("وضعیت", "Status")) + '</label><select id="af-sStatus" name="sStatus"><option value="published">' + escHtml(L("منتشرشده", "Published")) + '</option><option value="draft">' + escHtml(L("پیش‌نویس", "Draft")) + "</option></select>" +
      '<p class="mt-7"><button type="submit">' + escHtml(L("ذخیرهٔ نوشته", "Save post")) + "</button></p></form></details>";
    if (c.posts.length) {
      panel += '<h3 class="m-14-0-5">' + escHtml(L("ویرایش نوشته‌ها", "Edit posts")) + "</h3>";
      panel += c.posts.map((p) => '<details class="adm-box" id="edit-' + escHtml(p.slug) + '"><summary>' + escHtml(tr(p.title, lang) || tr(p.title, "en")) + " — " + escHtml(p.slug) + '</summary><form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="post.edit"><input type="hidden" name="slug" value="' + escHtml(p.slug) + '"><input type="hidden" name="tab" value="posts"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
        admInput("sTitleEn", L("عنوان انگلیسی", "Title (English)"), p.title.en, " required") + admInput("sTitleFa", L("عنوان فارسی", "Title (Persian)"), p.title.fa) +
        admArea("sDescEn", L("خلاصهٔ انگلیسی", "Summary (English)"), p.desc.en) + admArea("sDescFa", L("خلاصهٔ فارسی", "Summary (Persian)"), p.desc.fa) +
        admInput("sDate", L("تاریخ", "Date"), p.date, ' type="date"') +
        admArea("sBodyEn", L("متن انگلیسی", "Body (English)"), p.body.en) + admArea("sBodyFa", L("متن فارسی", "Body (Persian)"), p.body.fa) +
        '<label for="af-sStatus-' + escHtml(p.slug) + '">' + escHtml(L("وضعیت", "Status")) + '</label><select id="af-sStatus-' + escHtml(p.slug) + '" name="sStatus"><option value="published"' + (p.status === "draft" ? "" : " selected") + ">" + escHtml(L("منتشرشده", "Published")) + '</option><option value="draft"' + (p.status === "draft" ? " selected" : "") + ">" + escHtml(L("پیش‌نویس", "Draft")) + "</option></select>" +
        '<p class="mt-7"><button type="submit">' + escHtml(L("ذخیره", "Save")) + "</button></p></form></details>").join("");
    }
  } else if (tab === "payments") {
    panel += '<div class="adm-box"><h2>' + escHtml(L("درگاه پرداخت NoaPay", "NoaPay payment gateway")) + '</h2><p class="adm-note" style="color:var(--danger,#c0392b)"><b>' + escHtml(L("خارج از مجموعهٔ پشتیبانی‌شدهٔ نسخهٔ ۱.۰.۰", "Excluded from the v1.0.0 supported feature set")) + ':</b> ' + escHtml(L("پرداخت NoaPay در نسخهٔ ۱.۰.۰ تأیید نشده است و به‌صورت پیش‌فرض غیرفعال می‌ماند. هیچ تراکنش واقعی تأیید نشده است.", "NoaPay payments are unverified in v1.0.0 and stay disabled by default. No real transaction has been verified.")) + '</p><p class="hint">' + escHtml(L("کلید فقط سمت سرور نگه داشته می‌شود و هیچ‌وقت در صفحه چاپ نمی‌شود. خالی گذاشتن کادر یعنی مقدار قبلی حفظ شود.", "The key stays server-side and is never printed in the page. Leave a box empty to keep the saved value.")) + "</p>" +
      '<form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="noapay.save"><input type="hidden" name="tab" value="payments"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      admInput("npApiKey", L("کلید API", "API key"), "", ' type="password" autocomplete="new-password" placeholder="' + escHtml(cfg.apiKey ? L("ذخیره شده — برای تغییر مقدار تازه بگذارید", "Saved — type a new one to replace") : L("تنظیم نشده", "Not set")) + '"') +
      admInput("npWebhookSecret", L("کلید امضای وب‌هوک", "Webhook signing secret"), "", ' type="password" autocomplete="new-password" placeholder="' + escHtml(cfg.webhookSecret ? L("ذخیره شده — برای تغییر مقدار تازه بگذارید", "Saved — type a new one to replace") : L("تنظیم نشده", "Not set")) + '"') +
      '<p class="adm-note">' + escHtml(L("آدرس وب‌هوک:", "Webhook URL:")) + ' <code dir="ltr">' + escHtml((SEO_SITE || FALLBACK_ORIGIN) + "/noapay/webhook") + "</code></p>" +
      '<p class="adm-note">' + escHtml(L("وضعیت پرداخت:", "Payment availability:")) + ' <b>' + escHtml(isNoaPayConfigured(cfg) ? L("فعال", "Enabled") : L("غیرفعال — کلیدها یا امضای وب‌هوک تنظیم نشده/نامعتبرند", "Disabled — API key or webhook secret missing or invalid")) + '</b></p>' +
      '<p class="mt-7"><button type="submit">' + escHtml(L("ذخیرهٔ تنظیمات پرداخت", "Save payment settings")) + "</button></p></form></div>";
    panel += '<div class="adm-box"><h2>' + escHtml(L("سفارش‌ها", "Orders")) + "</h2>" + (orderList.length ? '<div class="adm-list">' + orderList.map((o) => '<div class="adm-item"><div class="grow"><b dir="auto">' + escHtml(o.product_name || o.desc || o.key) + '</b><span class="sub">' + escHtml(o.kind === "shop" ? L("فروشگاه", "shop") : L("پرداخت دلخواه", "custom")) + " · " + escHtml(shopPriceLabel(o.total_toman || o.amount || 0)) + " " + escHtml(L("تومان", "Toman")) + " · " + escHtml(String(o.created || "").slice(0, 16).replace("T", " ")) + '</span>' + (o.note ? '<span class="sub" style="color:var(--danger,#c0392b)">' + escHtml(String(o.note).slice(0, 120)) + '</span>' : '') + '</div><div class="ops">' + admStatusBadge(o.status, lang) + (o.invoice_token ? ' <a class="adm-btn ghost" href="https://noapay.org/invoice/' + escHtml(o.invoice_token) + '" target="_blank" rel="noopener">' + escHtml(L("فاکتور", "Invoice")) + "</a>" : "") + "</div></div>").join("") + "</div>" : '<p class="adm-note">' + escHtml(L("هنوز سفارشی ثبت نشده است.", "No order yet.")) + "</p>") + "</div>";
    panel += await ipnAdminBoxes(env, lang, L);
  } else if (tab === "guestbook") {
    panel += '<div class="adm-box"><h2>' + escHtml(L("یادگاری‌ها", "Guestbook")) + "</h2>" + (gb.length         ? '<div class="adm-list">' + gb.map((m) => '<div class="adm-item"><div class="grow"><b dir="auto">' + escHtml(m.name || L("ناشناس", "Anonymous")) + '</b><span class="sub ws-pre" dir="auto">' + escHtml(m.text || "") + " · " + escHtml(String(m.date || "").slice(0, 16).replace("T", " ")) + '</span></div><div class="ops"><form method="post" action="/api/content" data-confirm="' + escHtml(L("این پیام حذف شود؟", "Delete this message?")) + '"><input type="hidden" name="action" value="guestbook.del"><input type="hidden" name="id" value="' + escHtml(m.id) + '"><input type="hidden" name="tab" value="guestbook"><input type="hidden" name="lang" value="' + escHtml(lang) + '"><button type="submit" class="adm-del">' + escHtml(L("حذف", "Delete")) + "</button></form></div></div>").join("") + "</div>" : '<p class="adm-note">' + escHtml(L("هنوز پیامی ثبت نشده است.", "No message yet.")) + "</p>") + "</div>";
  } else if (tab === "backup") {
    panel += '<div class="adm-box"><h2>' + escHtml(L("پشتیبان‌گیری", "Backup")) + '</h2><p class="hint">' + escHtml(L("یک فایل JSON از پروژه‌ها، نوشته‌ها و محصولات فروشگاه بگیرید. این فایل شامل کلیدهای پرداخت نیست.", "Download one JSON file with projects, posts and shop products. It does not include payment keys.")) + "</p>" +
      '<p><a class="adm-btn" href="/admin/content.json" download>' + escHtml(L("دریافت فایل پشتیبان", "Download backup file")) + "</a></p>" +
      (prevSnap && prevSnap.at ? '<p class="adm-note">' + escHtml(L("آخرین نسخهٔ پیش از بازگردانی: ", "Last pre-restore snapshot: ") + String(prevSnap.at).slice(0, 16).replace("T", " ")) + ' — <a href="/admin/content.json?previous=1" download>' + escHtml(L("دریافت آن", "download it")) + "</a></p>" : "") +
      "</div>";
    panel += '<div class="adm-box"><h2>' + escHtml(L("بازگردانی از پشتیبان", "Restore from a backup")) + '</h2><p class="hint">' + escHtml(L("ابتدا پیش‌نمایش: فایل بررسی می‌شود و تعداد موارد افزوده، تغییرکرده و حذف‌شده نشان داده می‌شود. بازگردانی فقط با تأیید در صفحهٔ بعد انجام می‌شود.", "Preview first: the file is validated and the added, changed and removed counts are shown. Nothing is applied until you confirm on the next page.")) + "</p>" +
      '<form method="post" action="/api/content" enctype="multipart/form-data" id="restoreUpload" class="adm-form"><input type="hidden" name="action" value="content.preview"><input type="hidden" name="tab" value="backup"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      '<label for="af-backup">' + escHtml(L("فایل JSON", "JSON file")) + '</label><input id="af-backup" name="backup" type="file" accept="application/json,.json" required>' +
      '<label for="af-mode">' + escHtml(L("حالت", "Mode")) + '</label><select id="af-mode" name="mode"><option value="replace">' + escHtml(L("جایگزینی کامل", "Replace all")) + '</option><option value="merge">' + escHtml(L("ادغام بر اساس شناسه", "Merge by id")) + "</option></select>" +
      '<p><button type="submit">' + escHtml(L("بررسی و پیش‌نمایش", "Check and preview")) + "</button></p></form></div>";
    panel += '<div class="adm-box"><h2>' + escHtml(L("وضعیت IndexNow", "IndexNow status")) + "</h2>" +
      (inLast && inLast.at
        ? '<p class="adm-note">' + escHtml(L("آخرین ارسال: ", "Last submission: ") + String(inLast.at).slice(0, 19).replace("T", " ")) + " · " + escHtml(L("تعداد URL: ", "URLs: ") + String((inLast.urls || []).length)) + " · " + escHtml(L("ناموفق: ", "failed: ") + String((inLast.results || []).filter((r) => !r.ok).length)) + "</p>" +
          '<ul class="adm-list">' + (inLast.results || []).map((r) => '<li class="adm-item"><div class="grow"><b dir="ltr" class="fs-82">' + escHtml(String(r.endpoint || "")) + '</b><span class="sub">' + (r.disabled ? escHtml(L("غیرفعال", "disabled")) : escHtml(L("کد پاسخ: ", "HTTP: ") + String(r.status || 0)) + (r.error ? " · " + escHtml(String(r.error)) : "")) + "</span></div><span class=\"adm-badge " + (r.ok ? "live" : "draft") + '">' + escHtml(r.ok ? "OK" : "FAIL") + "</span></li>").join("") + "</ul>"
        : '<p class="adm-note">' + escHtml(L("هنوز از این پنل چیزی برای IndexNow ارسال نشده است.", "Nothing has been submitted to IndexNow from this panel yet.")) + "</p>") +
      "</div>";
  } else if (tab === "ads") {
    const ad = await getAd(env);
    panel += '<div class="adm-box"><h2>' + escHtml(L("بنر تبلیغات", "Ad banner")) + '</h2><p class="hint">' + escHtml(L("یک بنر کوچک متحرک در پایین صفحه نمایش داده می‌شود. خالی گذاشتن متن یعنی غیرفعال.", "A small animated banner is shown at the bottom of the page. Empty text means disabled.")) + "</p>" +
      '<form method="post" action="/api/content" class="adm-form"><input type="hidden" name="action" value="ad.save"><input type="hidden" name="tab" value="ads"><input type="hidden" name="lang" value="' + escHtml(lang) + '">' +
      '<div class="checks"><label><input type="checkbox" name="adEnabled" value="yes"' + (ad.enabled ? " checked" : "") + "> " + escHtml(L("فعال", "Enabled")) + "</label></div>" +
      admInput("adTextFa", L("متن فارسی", "Persian text"), ad.text.fa) +
      admInput("adTextEn", L("متن انگلیسی", "English text"), ad.text.en) +
      admInput("adUrl", L("لینک (https://…)", "Link (https://…)"), ad.url, ' type="url"') +
      admInput("adColor", L("رنگ RGB (مثلاً 79,191,146)", "RGB color (e.g. 79,191,146)"), ad.color) +
      '<p class="mt-7"><button type="submit">' + escHtml(L("ذخیرهٔ تبلیغ", "Save ad")) + "</button></p></form></div>";
  } else if (tab === "help") {
    panel += '<div class="adm-box adm-help"><h2>' + escHtml(L("راهنمای پنل", "Panel guide")) + "</h2><ul>" +
      "<li>" + escHtml(L("محصولات: نام، قیمت تومان و فیلدهای فرم خرید را اینجا بسازید. دو حالت تحویل: ساخت فاکتور یا هدایت به صفحهٔ پرداخت محصول.", "Products: set the name, Toman price and checkout fields. Two delivery modes: create an invoice here, or redirect to the product's payment page.")) + "</li>" +
      "<li>" + escHtml(L("پرداخت دلخواه: دکمهٔ گوشهٔ صفحهٔ فروشگاه فقط وقتی فعال باشد نمایش داده می‌شود و با کلیک باز می‌شود.", "Custom payment: the corner button on /shop appears only when enabled and opens on click.")) + "</li>" +
      "<li>" + escHtml(L("حمایت: عدد پیشرفت کاملاً خودکار از دارمت خوانده می‌شود؛ اگر دارمت هدفی ندهد، هدف تعیین‌شده در پنل (یا تنظیمات سایت) استفاده می‌شود.", "Support: the progress number is read from Daramet automatically; if Daramet provides no goal, the goal set in this panel (or site config) is used.")) + "</li>" +
      "<li>" + escHtml(L("پس از هر ذخیرهٔ پروژه یا نوشته، نتیجهٔ ارسال IndexNow به Bing و Yandex بالای همین صفحه نشان داده می‌شود.", "After each project or post save, the IndexNow result for Bing and Yandex is shown at the top of this page.")) + "</li>" +
      "<li>" + escHtml(L("آدرس وب‌هوک NoaPay (خارج از مجموعهٔ پشتیبانی‌شدهٔ v1.0.0، تأیید‌نشده):", "NoaPay webhook URL (excluded from v1.0.0 supported set, unverified):")) + ' <code dir="ltr">' + escHtml((SEO_SITE || FALLBACK_ORIGIN) + "/noapay/webhook") + "</code></li>" +
      "<li>" + escHtml(L("این پنل با رمز STATS_PASSWORD محافظت می‌شود و در robots.txt بسته است.", "This panel is protected by STATS_PASSWORD and blocked in robots.txt.")) + "</li></ul></div>";
  }
  const html = "<!DOCTYPE html><html lang=\"" + escHtml(lang) + "\" dir=\"" + (lang === "fa" ? "rtl" : "ltr") + "\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
    '<meta name="robots" content="noindex,nofollow"><title>' + escHtml(L("پنل مدیریت", "Admin panel")) + " · " + escHtml(SITE.name) + "</title><style nonce=\"{{CSP_NONCE}}\">" + PROSE_CSS + ADMIN_CSS + FOOTER_CSS + "</style></head><body class=\"adm\">" +
    '<header class="adm-top"><a class="adm-brand" href="/"><picture><source srcset="/logo.webp" type="image/webp"><img src="/logo.png" alt="" width="34" height="34"></picture>' + escHtml(SITE.name) + " <small>" + escHtml(L("پنل مدیریت", "Admin")) + "</small></a>" +
    '<nav class="adm-links"><a href="/" target="_blank" rel="noopener">' + escHtml(L("مشاهدهٔ سایت", "View site")) + '</a><a href="/stats" target="_blank" rel="noopener">' + escHtml(L("آمار کامل", "Full stats")) + "</a>" +
    '<span class="lang"><a href="' + admUrl(tab, "fa") + '"' + (lang === "fa" ? ' aria-current="true"' : "") + ' lang="fa" hreflang="fa-IR">فارسی</a><a href="' + admUrl(tab, "en") + '"' + (lang === "en" ? ' aria-current="true"' : "") + ' lang="en" hreflang="en">English</a></span></nav></header>' +
    '<main class="adm-wrap"><div class="adm-head"><h1>' + escHtml(L("پنل مدیریت", "Admin panel")) + "</h1><p>" + escHtml(L("همهٔ کارهای سایت در یک جا: فروشگاه، پروژه‌ها، نوشته‌ها، پرداخت‌ها، یادگاری‌ها و پشتیبان.", "Everything in one place: shop, projects, posts, payments, guestbook and backups.")) + "</p></div>" +
    (msg ? '<div class="adm-banner' + (errMsg ? " warn" : "") + '">' + escHtml(msg) + "</div>" : "") +
    (indexnowMsg ? '<div class="adm-banner warn">' + escHtml(indexnowMsg) + "</div>" : "") +
    '<div class="adm-body">' + tabs + '<section class="adm-panel" aria-label="' + escHtml(L("محتوای بخش", "Section content")) + '">' + panel + "</section></div></main>" +
    '<footer class="crf"><p class="sig">' + escHtml(FOOTER_SIG) + '</p><p class="cr">' + escHtml(FOOTER_COPY) + '</p></footer>' +
    "<script nonce=\"{{CSP_NONCE}}\">(function(){" +
    "function feInit(root){var data=[];try{data=JSON.parse(root.getAttribute('data-fields')||'[]')||[];}catch(e){data=[];}" +
    "var list=root.querySelector('.fe-list'),hidden=root.querySelector('input[name=fields]'),cnt=root.querySelector('.cnt');" +
    "function put(){hidden.value=JSON.stringify(data);cnt.textContent=data.length+' / 8';}" +
    "function rowFor(f,i){var d=document.createElement('div');d.className='fe-row';" +
    "var fa=document.createElement('input');fa.type='text';fa.value=f.label.fa||'';fa.placeholder='نام فارسی';fa.setAttribute('aria-label','label fa');fa.maxLength=60;" +
    "var en=document.createElement('input');en.type='text';en.value=f.label.en||'';en.placeholder='English label';en.setAttribute('aria-label','label en');en.maxLength=60;" +
    "var ty=document.createElement('select');['text','tel','email','url','number','textarea'].forEach(function(t){var o=document.createElement('option');o.value=t;o.textContent=t;if(t===f.type)o.selected=true;ty.appendChild(o);});" +
    "var rq=document.createElement('label');rq.className='req';var cb=document.createElement('input');cb.type='checkbox';cb.checked=!!f.required;rq.appendChild(cb);rq.appendChild(document.createTextNode(' اجباری'));" +
    "var rm=document.createElement('button');rm.type='button';rm.className='rm';rm.setAttribute('aria-label','remove');rm.textContent='×';" +
    "fa.addEventListener('input',function(){data[i].label.fa=fa.value;put();});en.addEventListener('input',function(){data[i].label.en=en.value;put();});" +
    "ty.addEventListener('change',function(){data[i].type=ty.value;put();});cb.addEventListener('change',function(){data[i].required=cb.checked;put();});" +
    "rm.addEventListener('click',function(){data.splice(i,1);render();});" +
    "d.appendChild(fa);d.appendChild(en);d.appendChild(ty);d.appendChild(rq);d.appendChild(rm);return d;}" +
    "function render(){list.innerHTML='';data.forEach(function(f,i){list.appendChild(rowFor(f,i));});put();}" +
    "function add(f){if(data.length>=8)return;data.push({key:f.key||('cf-'+(Date.now().toString(36)+Math.floor(Math.random()*999))),label:{fa:f.fa||'',en:f.en||''},type:f.type||'text',required:!!f.required});render();}" +
    "root.querySelectorAll('.fe-preset').forEach(function(b){b.addEventListener('click',function(){add({key:b.getAttribute('data-key'),fa:b.getAttribute('data-fa'),en:b.getAttribute('data-en'),type:b.getAttribute('data-type'),required:false});});});" +
    "var addBtn=root.querySelector('.fe-add-btn');if(addBtn)addBtn.addEventListener('click',function(){var fa=root.querySelector('.fe-fa'),en=root.querySelector('.fe-en'),ty=root.querySelector('.fe-type'),rq=root.querySelector('.fe-required');if(!fa.value.trim()&&!en.value.trim()){fa.focus();return;}add({fa:fa.value,en:en.value,type:ty.value,required:rq.checked});fa.value='';en.value='';rq.checked=false;fa.focus();});" +
    "render();}" +
    "document.querySelectorAll('.fe').forEach(feInit);" +
    "document.querySelectorAll('.mode-form').forEach(function(f){var wrap=f.querySelector('.fields-wrap'),url=f.querySelector('input[name=pUrl]');function sync(){var m=f.querySelector('input[name=mode]:checked');var red=!!(m&&m.value==='redirect');if(wrap){wrap.classList.toggle('adm-off',red);wrap.querySelectorAll('input,select,textarea,button').forEach(function(el){if(el!==wrap.querySelector('input[name=fields]'))el.disabled=red;});}if(url){url.required=red;}}f.querySelectorAll('input[name=mode]').forEach(function(r){r.addEventListener('change',sync);});sync();});" +
    "document.addEventListener('submit',function(e){var f=e.target;if(f&&f.hasAttribute('data-confirm')){if(!confirm(f.getAttribute('data-confirm')))e.preventDefault();}});" +
    "})();</script></body></html>";
  return new Response(html, { headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow" } });
}

async function handleContentPost(request, env, ctx) {
  if (crossSite(request)) return new Response("Forbidden", { status: 403 });
  const guard = basicAuthOr401(request, env, "Content Admin");
  if (guard) return guard;
  if (!env.STATS_KV) return new Response("KV not configured", { status: 503 });
  let form;
  try {
    form = await request.formData();
  } catch (e) {
    return new Response("Bad form", { status: 400 });
  }
  const get = (k) => String(form.get(k) || "").trim();
  const pass = getEnv(env, "STATS_PASSWORD");
  if (!pass || !basicAuthOk(request, pass)) return new Response("Unauthorized", { status: 401 });
  const current = normContent(await env.STATS_KV.get(CONTENT_KEY, "json"));
  let shop = await getShop(env);
  let shopChanged = false;
  const action = get("action");
  const lang = get("lang") === "en" ? "en" : "fa";
  const allowedTab = ["overview", "products", "custom", "projects", "posts", "payments", "guestbook", "backup", "ads", "help"];
  const tabOfAction = (a) => {
    const p = String(a || "").split(".")[0];
    return { product: "products", project: "projects", post: "posts", custom: "custom", noapay: "payments", guestbook: "guestbook", content: "backup", ad: "ads" }[p] || "overview";
  };
  const tab = allowedTab.indexOf(get("tab")) !== -1 ? get("tab") : tabOfAction(action);
  const dest = (extra) => "/admin?tab=" + tab + (lang === "en" ? "&lang=en" : "") + extra;
  // A failed action must not look like a successful save: the banner is styled
  // and announced as a warning when `err=1` is present.
  const fail = (text) => redirectTo(request, dest("&saved=" + encodeURIComponent(text) + "&err=1"));
  let msg = "";
  // Collected for IndexNow below: which listing changed and, for a post, its slug.
  let touchedSlug = "";
  let touchedDraft = false;
  let shopUrls = false;
  let restorePostSlugs = [];
  try {
    if (action === "project.add") {
      const titleEn = get("pTitleEn") || get("pTitleFa");
      if (!titleEn) return fail("A project needs a title.");
      current.projects.push({
        id: "prj-" + Date.now().toString(36),
        title: { en: get("pTitleEn"), fa: get("pTitleFa") },
        desc: { en: get("pDescEn"), fa: get("pDescFa") },
        url: get("pUrl"),
        tags: get("pTags").split(",").map((t) => t.trim()).filter(Boolean),
        year: get("pYear"),
        added: new Date().toISOString().slice(0, 10),
        status: get("pStatus") === "draft" ? "draft" : "published"
      });
      msg = "Project added.";
    } else if (action === "project.edit") {
      const p = current.projects.filter((x) => x.id === get("id"))[0];
      if (!p) return fail("That project no longer exists.");
      p.title = { en: get("pTitleEn"), fa: get("pTitleFa") };
      if (!p.title.en && !p.title.fa) return fail("A project needs a title.");
      p.desc = { en: get("pDescEn"), fa: get("pDescFa") };
      p.url = get("pUrl");
      p.tags = get("pTags").split(",").map((t) => t.trim()).filter(Boolean);
      p.year = get("pYear");
      p.status = get("pStatus") === "draft" ? "draft" : "published";
      msg = "Project updated.";
    } else if (action === "project.del") {
      current.projects = current.projects.filter((p) => p.id !== get("id"));
      msg = "Project removed.";
    } else if (action === "post.add") {
      const titleEn = get("sTitleEn") || get("sTitleFa");
      if (!titleEn) return fail("A post needs a title.");
      const slug = contentSlug(get("sSlug") || get("sTitleEn") || get("sTitleFa"));
      if (!slug) return fail("Could not build a slug; use letters, numbers and dashes.");
      if (current.posts.some((p) => p.slug === slug)) return fail("A post with the slug \"" + slug + "\" already exists.");
      const body = get("sBodyEn") || get("sBodyFa");
      if (!body) return fail("A post needs a body.");
      touchedSlug = slug;
      touchedDraft = get("sStatus") === "draft";
      current.posts.push({
        slug,
        title: { en: get("sTitleEn"), fa: get("sTitleFa") },
        desc: { en: get("sDescEn"), fa: get("sDescFa") },
        body: { en: get("sBodyEn"), fa: get("sBodyFa") },
        date: /^\d{4}-\d{2}-\d{2}$/.test(get("sDate")) ? get("sDate") : new Date().toISOString().slice(0, 10),
        status: get("sStatus") === "draft" ? "draft" : "published"
      });
      msg = (get("sStatus") === "draft" ? "Draft saved at " : "Post published at ") + "/blog/" + slug + ".";
    } else if (action === "post.edit") {
      const p = current.posts.filter((x) => x.slug === get("slug"))[0];
      if (!p) return fail("That post no longer exists.");
      touchedSlug = p.slug;
      p.title = { en: get("sTitleEn"), fa: get("sTitleFa") };
      if (!p.title.en && !p.title.fa) return fail("A post needs a title.");
      p.desc = { en: get("sDescEn"), fa: get("sDescFa") };
      const bodyEn = get("sBodyEn"), bodyFa = get("sBodyFa");
      if (!bodyEn && !bodyFa) return fail("A post needs a body.");
      p.body = { en: bodyEn, fa: bodyFa };
      if (/^\d{4}-\d{2}-\d{2}$/.test(get("sDate"))) p.date = get("sDate");
      p.status = get("sStatus") === "draft" ? "draft" : "published";
      msg = "Post updated.";
    } else if (action === "post.del") {
      touchedSlug = get("slug");
      current.posts = current.posts.filter((p) => p.slug !== touchedSlug);
      msg = "Post removed.";
    } else if (action === "product.save") {
      const id = /^[a-z0-9-]{1,40}$/.test(get("id")) ? get("id") : "";
      const prev = id ? shop.products.filter((p) => p.id === id)[0] : null;
      const nameFa = get("pNameFa").slice(0, 120);
      const nameEn = get("pNameEn").slice(0, 120);
      if (!nameFa && !nameEn) return fail("A product needs a name.");
      const price = shopInt(get("pPrice"), 0, 1e12);
      const mode = get("mode") === "redirect" ? "redirect" : "invoice";
      const url = get("pUrl");
      if (mode === "redirect" && !/^https:\/\/[^\s]+$/i.test(url)) return fail("Redirect mode needs an https:// product page URL.");
      if (mode === "invoice" && price > 0 && price < 1000) return fail("An invoice price must be at least 1,000 Toman.");
      let fields = [];
      try {
        fields = shopFields(JSON.parse(get("fields") || "[]"));
      } catch (e) {
        fields = [];
      }
      const rec = {
        id: prev ? prev.id : "prd-" + Date.now().toString(36),
        name: { fa: nameFa, en: nameEn },
        desc: { fa: get("pDescFa").slice(0, 1200), en: get("pDescEn").slice(0, 1200) },
        price,
        mode,
        url: mode === "redirect" ? url : "",
        fields,
        active: get("active") === "yes",
        created: prev && prev.created ? prev.created : new Date().toISOString().slice(0, 10)
      };
      if (prev) Object.assign(prev, rec);
      else shop.products.push(rec);
      shopChanged = true;
      shopUrls = true;
      msg = prev ? "Product updated." : "Product created.";
    } else if (action === "product.toggle") {
      const p = shop.products.filter((x) => x.id === get("id"))[0];
      if (!p) return fail("That product no longer exists.");
      p.active = !p.active;
      shopChanged = true;
      shopUrls = true;
      msg = p.active ? "Product is live." : "Product hidden.";
    } else if (action === "product.del") {
      if (shop.featuredId === get("id")) shop.featuredId = "";
      shop.products = shop.products.filter((p) => p.id !== get("id"));
      shopChanged = true;
      shopUrls = true;
      msg = "Product removed.";
    } else if (action === "product.featured") {
      const fid = get("fid");
      const p = fid ? shop.products.filter((x) => x.id === fid)[0] : null;
      if (fid && (!p || !p.active)) return fail("Pick an active product first.");
      shop.featuredId = fid;
      shopChanged = true;
      shopUrls = true;
      msg = fid ? "Featured product updated." : "Featured product cleared.";
    } else if (action === "custom.save") {
      let fields = [];
      try {
        fields = shopFields(JSON.parse(get("fields") || "[]"));
      } catch (e) {
        fields = [];
      }
      const min = shopInt(get("cMin"), 1000, 1e9);
      shop.custom = {
        enabled: get("cEnabled") === "yes",
        min: min < 1000 ? 1000 : min,
        title: { fa: get("cTitleFa").slice(0, 80), en: get("cTitleEn").slice(0, 80) },
        desc: { fa: get("cDescFa").slice(0, 400), en: get("cDescEn").slice(0, 400) },
        fields
      };
      shopChanged = true;
      shopUrls = true;
      msg = "Custom payment settings saved.";
    } else if (action === "guestbook.del") {
      const id = get("id");
      if (!id) return fail("Missing message id.");
      let msgs = [];
      try {
        msgs = (await env.STATS_KV.get(GUESTBOOK_KEY, "json")) || [];
      } catch (e) {
        msgs = [];
      }
      const before = msgs.length;
      msgs = msgs.filter((m) => m.id !== id);
      if (msgs.length === before) return fail("That message no longer exists.");
      await env.STATS_KV.put(GUESTBOOK_KEY, JSON.stringify(msgs));
      memoStore.delete("gb");
      msg = "Guestbook message removed.";
    } else if (action === "noapay.save") {
      const cfg = await noapayConfig(env);
      const newKey = get("npApiKey");
      const newSecret = get("npWebhookSecret");
      // An empty box means "keep what is already saved": the panel never echoes
      // the stored key or secret back into the page.
      if (newKey) {
        const v = validateNoaPayConfig({ apiKey: newKey, webhookSecret: cfg.webhookSecret || "" });
        if (!v.apiKeyPresent || v.apiKeyPlaceholder || v.reasons.includes("api_key_too_short") || v.reasons.includes("api_key_has_whitespace")) {
          return fail(L("کلید API نامعتبر یا placeholder است.", "API key is invalid or a placeholder."));
        }
        cfg.apiKey = newKey;
      }
      if (newSecret) {
        const v = validateNoaPayConfig({ apiKey: cfg.apiKey || "", webhookSecret: newSecret });
        if (!v.webhookSecretPresent || v.webhookSecretPlaceholder || v.reasons.includes("webhook_secret_too_short") || v.reasons.includes("webhook_secret_has_whitespace")) {
          return fail(L("کلید امضای وب‌هوک نامعتبر یا placeholder است.", "Webhook signing secret is invalid or a placeholder."));
        }
        cfg.webhookSecret = newSecret;
      }
      await saveNoaPayConfig(env, cfg);
      msg = "NoaPay config saved.";
    } else if (action === "ad.save") {
      const ad = {
        enabled: get("adEnabled") === "yes",
        text: { fa: get("adTextFa"), en: get("adTextEn") },
        url: get("adUrl"),
        color: get("adColor")
      };
      await saveAd(env, ad);
      msg = "Ad saved.";
    } else if (action === "donate.goal.save") {
      const n = shopInt(get("donateGoal"), 0, 1e15);
      await saveDonateGoal(env, n);
      memoStore.delete("daramet");
      donateMem = null;
      msg = "Support goal saved.";
    } else if (action === "content.preview") {
      // Step one: validate the file and show exactly what would change. The
      // uploaded content waits in KV for 15 minutes; nothing public is touched.
      const file = form.get("backup");
      if (!file || typeof file.text !== "function") return fail("Choose a JSON backup file first.");
      if (Number(file.size || 0) > 2e6) return fail("That backup is larger than 2 MB; it is probably not a content file.");
      let parsed;
      try {
        parsed = JSON.parse(await file.text());
      } catch (e) {
        return fail("The file is not valid JSON.");
      }
      // A full backup (from /admin/content.json?all=1) carries every data key.
      // It is checked against its checksum and its secret keys are dropped
      // before anything is stored.
      let full = null;
      if (isFullBackup(parsed)) {
        const check = await validateBackupDoc(parsed);
        if (!check.ok) return fail("That backup was rejected: " + check.error + ".");
        full = check.doc;
      }
      // A full backup of a site that has never been edited may have no
      // content:v1 at all; then only its data keys are restored and the current
      // content is left alone (replace mode must not empty the site).
      const hasContent = !full || full.keys[CONTENT_KEY] != null;
      const fileEntry = full ? backupValue(full.keys[CONTENT_KEY]) : parsed;
      const entry = fileEntry && fileEntry.content && typeof fileEntry.content === "object" ? fileEntry.content : fileEntry;
      let incoming = null;
      if (hasContent) {
        if (!entry || typeof entry !== "object" || (!Array.isArray(entry.projects) && !Array.isArray(entry.posts))) {
          return fail(full ? "That full backup has an unreadable content entry." : "That JSON has no projects or posts arrays — it does not look like a content backup.");
        }
        incoming = normContent(entry);
      }
      const rawShop = full ? backupValue(full.keys[SHOP_KEY]) : (parsed && parsed.shop && typeof parsed.shop === "object" ? parsed.shop : null);
      const incomingShop = rawShop && typeof rawShop === "object" ? normShop(rawShop) : null;
      const extraKeys = {};
      if (full) {
        for (const k of Object.keys(full.keys)) {
          if (k === CONTENT_KEY || k === SHOP_KEY) continue;
          if (isSecretKey(k)) continue;
          extraKeys[k] = full.keys[k];
        }
      }
      const mode = get("mode") === "merge" ? "merge" : "replace";
      const zero = { added: 0, removed: 0, changed: 0, addedKeys: [], changedKeys: [], removedKeys: [] };
      const diff = {
        projects: incoming ? restoreListDiff(current.projects, incoming.projects, "id", mode) : zero,
        posts: incoming ? restoreListDiff(current.posts, incoming.posts, "slug", mode) : zero,
        // A content-only backup does not touch the shop, so do not announce
        // product removals that the confirmation step would not perform.
        products: incomingShop ? restoreListDiff(shop.products, incomingShop.products, "id", mode) : zero
      };
      const plan = {
        token: (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, "") : Date.now().toString(36) + Math.random().toString(36).slice(2)),
        at: new Date().toISOString(),
        mode,
        lang,
        content: incoming,
        shop: incomingShop,
        keys: extraKeys,
        kind: full ? "full" : "content",
        keyCount: Object.keys(extraKeys).length,
        backupVersion: full ? full.version : 0,
        diff,
        postKeys: diff.posts.addedKeys.concat(diff.posts.changedKeys, diff.posts.removedKeys)
      };
      await env.STATS_KV.put(RESTORE_PENDING_KEY, JSON.stringify(plan), { expirationTtl: 900 });
      return redirectTo(request, "/admin/restore?token=" + encodeURIComponent(plan.token));
    } else if (action === "content.restore") {
      // Step two: an explicit confirmation of the exact preview that was shown.
      const token = get("token");
      if (!token || get("confirm") !== "yes") return fail("Open the preview and tick the confirmation box before restoring.");
      let plan = null;
      try { plan = await env.STATS_KV.get(RESTORE_PENDING_KEY, "json"); } catch (e) { plan = null; }
      if (!plan || !token || !safeEqual(String(plan.token || ""), token)) return fail("That restore preview has expired. Upload the file again.");
      // Keep the state that is about to be replaced, in the same KV entry shape
      // the download button already produces, so it can be restored itself.
      await env.STATS_KV.put(PRE_RESTORE_KEY, JSON.stringify({ at: new Date().toISOString(), content: current, shop }));
      const mode = plan.mode === "merge" ? "merge" : "replace";
      if (plan.content) {
        const incoming = normContent(plan.content);
        if (mode === "replace") {
          current.projects = incoming.projects;
          current.posts = incoming.posts;
        } else {
          const byId = new Map(current.projects.map((p) => [p.id, p]));
          for (const p of incoming.projects) {
            if (byId.has(p.id)) Object.assign(byId.get(p.id), p);
            else { current.projects.push(p); byId.set(p.id, p); }
          }
          const bySlug = new Map(current.posts.map((p) => [p.slug, p]));
          for (const p of incoming.posts) {
            if (bySlug.has(p.slug)) Object.assign(bySlug.get(p.slug), p);
            else { current.posts.push(p); bySlug.set(p.slug, p); }
          }
        }
      }
      if (plan.shop && typeof plan.shop === "object") {
        const incomingShop = normShop(plan.shop);
        if (mode === "replace") {
          shop = incomingShop;
        } else {
          const byProduct = new Map(shop.products.map((p) => [p.id, p]));
          for (const p of incomingShop.products) {
            if (byProduct.has(p.id)) Object.assign(byProduct.get(p.id), p);
            else { shop.products.push(p); byProduct.set(p.id, p); }
          }
          if (incomingShop.custom && typeof incomingShop.custom === "object") shop.custom = incomingShop.custom;
        }
        shopChanged = true;
        shopUrls = true;
      }
      // Data keys from a full backup (orders, guestbook, scores, counters) are
      // written after the content. Every value that changes is kept first, so
      // this step too can be undone for 30 days.
      let restoredKeys = 0;
      const failedKeys = [];
      if (plan.keys && typeof plan.keys === "object") {
        const before = {};
        for (const k of Object.keys(plan.keys)) {
          if (isSecretKey(k) || k === CONTENT_KEY || k === SHOP_KEY) continue;
          try {
            const cur = await env.STATS_KV.get(k);
            if (k.indexOf(ORDER_KEY_PREFIX) === 0) {
              // A paid order is never rolled back by an older file.
              const guard = restoreOrderValue(cur, plan.keys[k]);
              if (!guard.write) {
                await noapayAudit(env, { kind: "restore", event: "order.skipped", key: k, reason: guard.reason });
                continue;
              }
            }
            if (cur !== null) before[k] = cur;
            await env.STATS_KV.put(k, String(plan.keys[k]));
            restoredKeys++;
          } catch (e) {
            failedKeys.push(k);
          }
        }
        if (restoredKeys || failedKeys.length) {
          await env.STATS_KV.put(PRE_RESTORE_KEYS_KEY, JSON.stringify({ at: new Date().toISOString(), source: "admin", keys: before }), { expirationTtl: 2592e3 }).catch(() => null);
        }
        // KV has no transaction. If one key cannot be written, stop before the
        // content is replaced and say so, instead of reporting a clean restore.
        // The preview stays valid and the values that did change are saved.
        if (failedKeys.length) {
          await noapayAudit(env, { kind: "restore", event: "restore.partial", restored: restoredKeys, failed: failedKeys.slice(0, 20) }).catch(() => null);
          return fail("Restore stopped: " + failedKeys.length + " data key(s) could not be written. The content was not changed, the preview is still valid, and the previous values were saved.");
        }
      }
      // The lists and counters are cached for a few seconds; a restore must be
      // visible immediately, not after the cache expires.
      memoStore.delete("gb");
      memoStore.delete("snake");
      memoStore.delete("clicks");
      memoStore.delete("shop");
      donateMem = null;
      const d = plan.diff || {};
      const sum = (x) => (x ? x.added + "/" + x.changed + "/" + x.removed : "0/0/0");
      msg = "Restored (" + mode + ") — projects added/changed/removed: " + sum(d.projects) + ", posts: " + sum(d.posts) + ", products: " + sum(d.products) + (restoredKeys ? ", data keys: " + restoredKeys : "") + ". The previous state was saved.";
      restorePostSlugs = Array.isArray(plan.postKeys) ? plan.postKeys : [];
      await env.STATS_KV.delete(RESTORE_PENDING_KEY).catch(() => {
      });
      touchedSlug = "";
    } else {
      return fail("Unknown action.");
    }
    if (shopChanged) await saveShop(env, shop);
    await saveContent(env, current);
    let urls = [];
    if (action === "content.restore") {
      urls = indexNowPaths("project.add", "", false).concat(indexNowPaths("post.add", "", false));
      for (const slug of restorePostSlugs) for (const l of LANGS) urls.push(postUrl("", slug, l));
    } else {
      urls = indexNowPaths(action, touchedSlug, touchedDraft);
    }
    if (shopUrls) urls.push("/shop");
    // Dedupe.
    const seen = new Set();
    urls = urls.filter((u) => (seen.has(u) ? false : (seen.add(u), true)));
    let inResult = [];
    if (urls.length) {
      inResult = await submitIndexNow(env, urls);
      await recordIndexNow(env, urls, inResult);
    }
    const inParam = inResult.length ? "&indexnow=" + encodeURIComponent(JSON.stringify(inResult)) : "";
    return redirectTo(request, dest("&saved=" + encodeURIComponent(msg) + inParam));
  } catch (e) {
    return fail("Could not save: " + String((e && e.message) || e));
  }
}

function redirectTo(request, path) {
  // Keep the Location relative: behind a proxy request.url carries the
  // internal address, which the visitor's browser cannot follow.
  const loc = String(path).charAt(0) === "/" ? String(path) : new URL(path, request.url).toString();
  return new Response(null, { status: 303, headers: { location: loc, "cache-control": "no-store" } });
}
function basicAuthOr401(request, env, realm) {
  const pass = getEnv(env, "STATS_PASSWORD");
  if (pass && basicAuthOk(request, pass)) return null;
  return new Response("Authentication required", {
    status: 401,
    headers: { "www-authenticate": 'Basic realm="' + realm + '", charset="UTF-8"', "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
  });
}

function handleProsePage(url, slug) {
  const lang = pageLang(url);
  const base = seoBase(url);
  return new Response(renderProsePage(slug, base, lang), {
    headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "public, max-age=600", vary: "Accept" }
  });
}
function handleProseMarkdown(url, slug) {
  return new Response(renderProseMarkdown(slug, seoBase(url), pageLang(url)), {
    headers: { "content-type": "text/markdown; charset=UTF-8", "cache-control": "public, max-age=600", vary: "Accept" }
  });
}

// ── developer and agent surface ──
// Everything below is public, read-only and needs no key. /mcp and /api/guestbook
// already existed; these routes document them and add a small keyword /ask.
function devText(lang, fa, en) { return lang === "fa" ? fa : en; }
function devHtml(url, o) {
  return new Response(docShell(Object.assign({ base: seoBase(url), lang: pageLang(url), url: o.canonical || url.toString() }, o)), {
    headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "public, max-age=600" }
  });
}
function devGraph(canonical, base, type, title, desc, lang) {
  const page = { "@type": type, "@id": canonical + "#page", url: canonical, name: title, description: desc, inLanguage: seoLangTag(lang), isPartOf: { "@id": base + "/#site" }, about: { "@id": base + "/#person" }, mainEntity: { "@id": base + "/#person" }, primaryImageOfPage: { "@type": "ImageObject", url: base + "/logo.png" } };
  if (SEO_UPDATED) page.dateModified = SEO_UPDATED;
  return [page, breadcrumb([{ name: SITE.name, url: base + "/" }, { name: title, url: canonical }])];
}
function devPre(code) { return "<pre dir=\"ltr\" tabindex=\"0\"><code>" + escHtml(code) + "</code></pre>"; }
function inlineCodeHtml(text) {
  return escHtml(text).replace(/`([^`]+)`/g, "<code>$1</code>");
}
function devCurls(base) {
  const line = (u, body) => ["curl -s " + base + u + " \\", "  -H 'content-type: application/json' \\", "  -d '" + body + "'"].join("\n");
  return [
    line("/mcp", '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'),
    line("/mcp", '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_profile","arguments":{"language":"en"}}}'),
    line("/ask", '{"query":{"text":"who is Arshia Mohebi?"},"prefer":{"streaming":false,"mode":"list"},"meta":{"version":"0.55"}}')
  ];
}
// The developer page and /developers.md take every sentence from here, so an agent
// reading one twin is never told something the page does not say.
function devCopy(lang) {
  const fa = lang === "fa";
  const S = (a, b) => (fa ? a : b);
  return {
    title: S("درگاه توسعه‌دهنده — عرشیا محبی (DevParsi)", "Developer portal — Arshia Mohebi (DevParsi)"),
    desc: S("APIهای عمومی " + SEO_HOST + ": MCP، NLWeb /ask، OpenAPI، سندباکس. بدون کلید و بدون ثبت‌نام.", "Public APIs of " + SEO_HOST + ": MCP, NLWeb /ask, OpenAPI and a sandbox. No key, no signup."),
    glanceHeading: S("یک نگاه", "At a glance"),
    glance: S("همهٔ مسیرهای زیر عمومی و فقط‌خواندنی‌اند (جز ثبت یادگاری). نه کلید API می‌خواهند، نه ثبت‌نام، نه پرداخت. سایت روی Cloudflare Workers اجرا می‌شود و پاسخ‌ها JSON استاندارد دارند.", "Every route below is public and read-only (except posting a guestbook message). No API key, no signup and no payment. The site runs on Cloudflare Workers and answers with standard JSON."),
    routeHeads: [S("روش", "Method"), S("مسیر", "Path"), S("کار", "Purpose")],
    routes: [
      { method: "POST", path: "/mcp", purpose: S("MCP (JSON-RPC 2.0): initialize، ping، tools/list، tools/call، resources/list، resources/read", "MCP (JSON-RPC 2.0): initialize, ping, tools/list, tools/call, resources/list, resources/read") },
      { method: "POST / GET", path: "/ask", purpose: S("جست‌وجوی کلیدواژه‌ای NLWeb v0.55 روی صفحه‌ها، پروژه‌ها و نوشته‌ها", "NLWeb v0.55 keyword search over pages, projects and posts") },
      { method: "GET", path: "/api/guestbook", purpose: S("پیام‌های عمومی یادگاری", "Public guestbook messages") },
      { method: "POST", path: "/api/guestbook", purpose: S("ثبت پیام (حداکثر ۳ پیام در ۱۰ دقیقه برای هر IP)", "Post a message (max 3 per 10 minutes per IP)") },
      { method: "GET", path: "/api/donate-stats", purpose: S("آمار زندهٔ حمایت از دارمت", "Live Daramet support totals") },
      { method: "POST", path: "/api/sandbox/echo", purpose: S("سندباکس: همان بدنه را برمی‌گرداند، هیچ چیزی نمی‌نویسد", "Sandbox: echoes the body, writes nothing") },
      { method: "GET", path: "/openapi.json", purpose: S("مشخصات OpenAPI 3.1", "OpenAPI 3.1 specification") }
    ],
    quickHeading: S("شروع سریع", "Quickstart"),
    quickLead: S("کشف ابزارها، سپس یک فراخوانی واقعی:", "List the tools, then make one real call:"),
    askLead: S("و پرسش طبیعی از محتوای سایت:", "And a natural-language question over the site content:"),
    authHeading: S("احراز هویت", "Authentication"),
    auth: S("برای مسیرهای عمومی هیچ احراز هویتی لازم نیست؛ هیچ توکن یا کوکی‌ای هم صادر نمی‌شود. مسیرهای مدیریتی (`/admin/*`) با HTTP Basic و رمز `STATS_PASSWORD` محافظت می‌شوند و برای ایجنت‌ها باز نیستند. ساخت فاکتور فروشگاه فقط از خود صفحه و با کلیدهای NoaPay روی سرور انجام می‌شود؛ API عمومی برای پرداخت وجود ندارد.", "Public routes need no authentication and issue no token or cookie. Admin routes (`/admin/*`) use HTTP Basic with the `STATS_PASSWORD` secret and are not open to agents. Shop invoices are created only from the page, with the NoaPay keys kept server-side; there is no public payment API."),
    mcpHeading: S("ابزارهای MCP", "MCP tools"),
    mcpLead: S("سرور MCP این سایت در `/mcp` قرار دارد و فقط واقعیت‌های منتشرشده را می‌خواند:", "This site's MCP server lives at `/mcp` and only reads published facts:"),
    mcpHeads: [S("ابزار", "Tool"), S("توضیح", "Description")],
    sandboxHeading: S("سندباکس و سقف نرخ", "Sandbox and rate limits"),
    sandbox: S("`POST /api/sandbox/echo` بدنهٔ JSON (تا ۸ کیلوبایت) را بدون هیچ نوشتنی برمی‌گرداند تا اتصال را بی‌خطر تست کنید. سقف‌ها: `/ask` سی درخواست در دقیقه، `/api/sandbox/echo` شصت در دقیقه و ثبت یادگاری سه در ده دقیقه برای هر IP؛ پاسخ ۴۲۹ یعنی صبر کنید.", "`POST /api/sandbox/echo` echoes a JSON body (up to 8 KB) without writing anything, so you can test a connection safely. Limits: `/ask` 30 requests per minute, `/api/sandbox/echo` 60 per minute, guestbook posts 3 per 10 minutes per IP; a 429 means wait."),
    sandboxLink: S("صفحهٔ سندباکس", "Sandbox page"),
    filesHeading: S("فایل‌های ماشینی", "Machine-readable files"),
    files: [
      { label: "openapi.json", path: "/openapi.json", note: S("مشخصات OpenAPI 3.1", "OpenAPI 3.1 specification") },
      { label: "api-catalog", path: "/.well-known/api-catalog", note: "RFC 9727" },
      { label: "agent-skills", path: "/.well-known/agent-skills/index.json", note: S("فهرست مهارت‌ها", "skills index") },
      { label: "llms.txt · index.md · sitemap.xml", path: "/llms.txt", note: "" }
    ],
    versionHeading: S("نسخه‌بندی و کنارگذاری", "Versioning and deprecation"),
    version: S("هر پاسخ `x-api-version: 1` دارد و می‌توانید همان هدر را بفرستید. تغییرهای افزودنی بدون نسخهٔ تازه می‌آیند؛ تغییر شکننده مسیر تازه با پیشوند نسخه می‌گیرد و مسیر قدیمی حداقل ۹۰ روز می‌ماند. پاسخ منسوخ هدرهای `Deprecation` (تاریخ اعلام) و `Sunset` (آخرین روز پشتیبانی) دارد. ثبت یادگاری با هدر `Idempotency-Key` تکرارپذیر است: همان کلید تا ۲۴ ساعت پاسخ اول را برمی‌گرداند و پیام دوم نمی‌سازد. فهرست پیام‌ها با `?limit=` و `?offset=` صفحه‌بندی می‌شود.", "Every response carries `x-api-version: 1`, and you may send the same header. Additive changes ship without a new version; a breaking change gets a new versioned path prefix and the old one stays for at least 90 days. A deprecated response carries `Deprecation` (announcement date) and `Sunset` (last supported date). Guestbook posts are retry-safe with `Idempotency-Key`: the same key for 24h returns the first response and writes nothing new. The guestbook list paginates with `?limit=` and `?offset=`.")
  };
}
function handleDevelopers(url) {
  const lang = pageLang(url);
  const base = seoBase(url);
  const d = devCopy(lang);
  const curls = devCurls(base);
  const tools = MCP_TOOLS.map((t) => "<tr><th scope=\"row\"><code>" + escHtml(t.name) + "</code></th><td>" + escHtml(t.description) + "</td></tr>").join("");
  const rows = d.routes.map((r) => "<tr><th scope=\"row\"><code>" + escHtml(r.method) + "</code></th><td><code>" + escHtml(r.path) + "</code></td><td>" + escHtml(r.purpose) + "</td></tr>").join("");
  const body = [
    "<h2>" + escHtml(d.glanceHeading) + "</h2>",
    "<p>" + escHtml(d.glance) + "</p>",
    "<table><caption class=\"meta\">" + escHtml(base) + "</caption><thead><tr>" + d.routeHeads.map((h) => '<th scope="col">' + escHtml(h) + "</th>").join("") + "</tr></thead><tbody>" + rows + "</tbody></table>",
    "<h2>" + escHtml(d.quickHeading) + "</h2>",
    "<p>" + escHtml(d.quickLead) + "</p>",
    devPre(curls[0]),
    devPre(curls[1]),
    "<p>" + escHtml(d.askLead) + "</p>",
    devPre(curls[2]),
    "<h2>" + escHtml(d.authHeading) + "</h2>",
    "<p>" + inlineCodeHtml(d.auth) + "</p>",
    "<h2>" + escHtml(d.mcpHeading) + "</h2>",
    "<p>" + inlineCodeHtml(d.mcpLead) + "</p>",
    "<table><thead><tr>" + d.mcpHeads.map((h) => '<th scope="col">' + escHtml(h) + "</th>").join("") + "</tr></thead><tbody>" + tools + "</tbody></table>",
    "<h2>" + escHtml(d.sandboxHeading) + "</h2>",
    "<p>" + inlineCodeHtml(d.sandbox) + ' <a href="' + escHtml(base) + '/sandbox">' + escHtml(d.sandboxLink) + "</a></p>",
    "<h2>" + escHtml(d.filesHeading) + "</h2>",
    '<ul class="items">' + d.files.map((f) => '<li><a href="' + escHtml(base + f.path) + '">' + escHtml(f.label) + "</a>" + (f.note ? " — " + escHtml(f.note) : "") + "</li>").join("") + "</ul>"
  ].join("\n");
  const canonical = base + "/developers" + (lang === DEFAULT_LANG ? "" : "?lang=" + lang);
  return devHtml(url, {
    title: d.title, desc: d.desc, body, canonical,
    urlFor: (l) => base + "/developers" + (l === DEFAULT_LANG ? "" : "?lang=" + l),
    graph: devGraph(canonical, base, "WebPage", d.title, d.desc, lang)
  });
}
// Markdown twin of /developers: the same facts an agent needs, without HTML.
function handleDevMarkdown(url) {
  const lang = pageLang(url);
  const fa = lang === "fa";
  const base = seoBase(url);
  const d = devCopy(lang);
  const curls = devCurls(base);
  const out = [
    "# " + d.title, "",
    "> " + d.desc, "",
    "- " + (fa ? "سایت" : "Site") + ": " + base + "/",
    "- " + (fa ? "نسخهٔ API" : "API version") + ": 1 (`x-api-version`)",
    "- " + (fa ? "احراز هویت" : "Authentication") + ": " + (fa ? "هیچ، برای مسیرهای عمومی" : "none for the public routes"),
    "", "## " + d.glanceHeading, "", d.glance, "",
    "| " + d.routeHeads.join(" | ") + " |",
    "| --- | --- | --- |"
  ];
  for (const r of d.routes) out.push("| " + r.method + " | `" + r.path + "` | " + r.purpose + " |");
  out.push("", "## " + d.quickHeading, "", d.quickLead, "", "```bash", curls[0], "```", "", "```bash", curls[1], "```", "", d.askLead, "", "```bash", curls[2], "```", "");
  out.push("## " + d.authHeading, "", d.auth, "");
  out.push("## " + d.mcpHeading, "", d.mcpLead, "", "| " + d.mcpHeads.join(" | ") + " |", "| --- | --- |");
  for (const t of MCP_TOOLS) out.push("| `" + t.name + "` | " + t.description + " |");
  out.push("", "## " + d.sandboxHeading, "", d.sandbox + " [" + d.sandboxLink + "](" + base + "/sandbox)", "");
  out.push("## " + d.filesHeading, "");
  for (const f of d.files) out.push("- [" + f.label + "](" + base + f.path + ")" + (f.note ? " — " + f.note : ""));
  out.push("", "## " + d.versionHeading, "", d.version, "");
  if (SEO_UPDATED) out.push(tr(T.updated, lang) + ": " + fmtDate(SEO_UPDATED, lang), "");
  out.push("## Links", "", "- [Home](" + base + "/)", "- [OpenAPI](" + base + "/openapi.json)", "- [llms.txt](" + base + "/llms.txt)", "- [sitemap.xml](" + base + "/sitemap.xml)", "");
  return new Response(out.join("\n"), { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=600" } });
}
// WorkOS-style auth.md. This site has no agent identity provider, and the file
// says so instead of inventing a flow an agent could follow into a dead end.
function handleAuthMd(url) {
  const base = seoBase(url);
  const out = [
    "# auth.md — how agents authenticate with " + SEO_HOST, "",
    "This site publishes a public, read-only API and a deliberately small write surface. There is no account to register and no credential to obtain for the endpoints in `" + base + "/openapi.json`; a request without any header succeeds. This file exists so an agent can confirm that before trying an OAuth flow. The WorkOS auth.md conventions are used for the headings only: the site runs no `agent_auth` `identity_endpoint`, issues no `identity_assertion`, has no `service_auth` and no `id-jag` token exchange.", "",
    "## Discover", "",
    "- API catalog (RFC 9727): `" + base + "/.well-known/api-catalog`",
    "- OpenAPI 3.1: `" + base + "/openapi.json`",
    "- A2A agent card: `" + base + "/.well-known/agent-card.json`",
    "- Human-facing portal: `" + base + "/developers` (markdown: `" + base + "/developers.md`)", "",
    "## Pick a method", "",
    "| Surface | Method | Credential |",
    "| --- | --- | --- |",
    "| `GET /mcp`, `POST /mcp` (read-only tools) | none | none |",
    "| `GET|POST /ask` | none | none |",
    "| `GET /api/guestbook`, `GET /api/donate-stats` | none | none |",
    "| `POST /api/guestbook` | none | none; IP rate limit 3 per 10 minutes |",
    "| `POST /api/sandbox/echo` | none | none; writes nothing |",
    "| `/admin/*` | HTTP Basic | `STATS_PASSWORD`, for the site owner only |",
    "",
    "## Register", "",
    "Not applicable. There is no registration endpoint and no client ID to create. Do not send an email or open an issue to ask for API credentials; the public API needs none.", "",
    "## Claim", "",
    "Not applicable. No account is created, so there is nothing to claim.", "",
    "## Exchange", "",
    "Not applicable. The site issues no access token and has no token endpoint, so there is no `access_token` to exchange for.", "",
    "## Use the access_token", "",
    "Not applicable. Call the endpoints directly; every response includes `x-api-version: 1` and `RateLimit-*` headers so an agent can throttle itself. The admin area is the only surface that answers `401` with `WWW-Authenticate: Basic realm=\"DevParsi admin\"`.", "",
    "## Permissions", "",
    "There are no OAuth scopes to request: public endpoints are unscoped and read-only, and `POST /api/guestbook` / `POST /api/sandbox/echo` need no scope either. The only credential on the site is the admin HTTP Basic scheme (`AdminBasic` in `/openapi.json`), which grants the site owner full access to `/admin/*`; it is not issued to agents and has no scope list. No endpoint grants partial or delegated access.", "",
    "## Errors", "",
    "- `400` malformed JSON or a missing `query.text` on `/ask`.",
    "- `401` admin area only, with `WWW-Authenticate`.",
    "- `429` rate limit; read `Retry-After` and the `RateLimit-*` headers, then retry after that many seconds.",
    "- `404` unknown path.", "",
    "## Revocation", "",
    "There are no tokens to revoke. The admin password can be rotated by the owner in the Worker secret `STATS_PASSWORD`; rotating it invalidates every existing Basic credential immediately. Nothing else on the site is credential-based.", ""
  ];
  return new Response(out.join("\n"), { headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
function handleAgentCard(url) {
  const base = seoBase(url);
  const card = {
    protocolVersion: "0.3.0",
    name: "DevParsi — Arshia Mohebi",
    description: "Public profile, links, projects and writing by Arshia Mohebi (DevParsi), readable through MCP and NLWeb /ask. Read-only, no authentication.",
    url: base + "/",
    preferredTransport: "JSONRPC",
    version: "1.0.0",
    provider: { organization: "DevParsi", url: base + "/" },
    capabilities: { streaming: false, pushNotifications: false },
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["application/json"],
    skills: [
      { id: "site-search", name: "Site search", description: "Keyword search over the site pages, published projects and posts in Persian and English (NLWeb v0.55).", tags: ["search", "nlweb", "content"], examples: ["who is Arshia Mohebi?", "which projects use Go?"] },
      { id: "profile", name: "Profile facts", description: "Read published facts about Arshia Mohebi, official links and contact channels, without guessing.", tags: ["profile", "links", "contact"], examples: ["Where can I find DevParsi on Telegram?"] }
    ],
    documentationUrl: base + "/developers",
    additionalInterfaces: [{ url: base + "/mcp", transport: "JSONRPC" }]
  };
  return new Response(JSON.stringify(card, null, 2), { headers: { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" } });
}
function openapiDoc(base) {
  const op = (summary, extra) => Object.assign({ summary, operationId: summary.toLowerCase().replace(/[^a-z0-9]+/g, "_") }, extra);
  const err = { description: "Error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } };
  return {
    openapi: "3.1.0",
    info: {
      title: "DevParsi — Arshia Mohebi public API",
      version: "1.0.0",
      summary: "Read-only public API, MCP server and NLWeb /ask endpoint of " + SEO_HOST + ".",
      description: "Public, read-only endpoints plus guestbook posting. No authentication, no API key, no signup. Admin routes and payment processing are deliberately not part of this API.\n\nVersioning: this is API version 1. Every response carries `x-api-version: 1`; send `x-api-version: 1` to pin it. Additive changes ship without a new version, and a breaking change gets a new path prefix with both served for at least 90 days. Deprecation policy: a deprecated response carries a `Deprecation` header with the date and a `Sunset` header with the last supported date, both announced at least 90 days ahead in `/developers.md`.\n\nRate limits: every response carries `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset` and `RateLimit-Policy`; a `429` also carries `Retry-After`. Limits are per IP: 30/min on `/ask`, 60/min on the sandbox, 90/min on the rest of `/api/`.",
      termsOfService: base + "/privacy",
      contact: { name: "Arshia Mohebi (DevParsi)", url: base + "/contact" },
      license: { name: "PolyForm Noncommercial 1.0.0", url: base + "/privacy" }
    },
    servers: [{ url: base, description: "Production" }],
    security: [],
    tags: [{ name: "agent" }, { name: "content" }, { name: "sandbox" }],
    externalDocs: { description: "Developer portal, quickstart and sandbox", url: base + "/developers" },
    paths: {
      "/mcp": {
        post: op("MCP JSON-RPC 2.0", {
          tags: ["agent"],
          description: "Model Context Protocol endpoint. Methods: initialize, ping, tools/list, tools/call, resources/list, resources/read. Read-only tools: get_profile, list_links, get_link, get_contact, get_sections.",
          parameters: [{ $ref: "#/components/parameters/ApiVersion" }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/McpRequest" } } } },
          responses: { 200: { description: "JSON-RPC response", content: { "application/json": { schema: { type: "object", additionalProperties: true } } } }, 400: err, 429: err }
        })
      },
      "/ask": {
        post: op("ask", {
          tags: ["agent"],
          description: "NLWeb v0.55 keyword search over the site. Set prefer.streaming to true for Server-Sent Events (start, result, complete).",
          parameters: [{ $ref: "#/components/parameters/ApiVersion" }],
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/AskRequest" } } } },
          responses: {
            200: { description: "Answer or stream", content: { "application/json": { schema: { $ref: "#/components/schemas/AskResponse" } }, "text/event-stream": { schema: { type: "string" } } } },
            400: err, 429: err
          }
        }),
        get: op("ask_get", { tags: ["agent"], parameters: [{ name: "query", in: "query", required: true, schema: { type: "string" } }, { name: "streaming", in: "query", schema: { type: "boolean" } }], responses: { 200: { description: "Answer", content: { "application/json": { schema: { $ref: "#/components/schemas/AskResponse" } } } }, 400: err } })
      },
      "/api/guestbook": {
        get: op("guestbook_list", {
          tags: ["content"],
          description: "Messages, newest first. Cursor pagination: pass `limit` (1-100) and the opaque `cursor` from `x-next-cursor` (or `Link` rel=next). The body stays a plain array, the total is in `x-total-count`, and offset paging with `offset` still works.",
          parameters: [
            { name: "limit", in: "query", required: false, description: "Page size, 1-100. Defaults to the whole list.", schema: { type: "integer", minimum: 1, maximum: 100, default: 20 } },
            { name: "cursor", in: "query", required: false, description: "Opaque cursor from `x-next-cursor` of the previous page.", schema: { type: "string", example: "g1:20" } },
            { name: "offset", in: "query", required: false, description: "Items to skip (alternative to cursor).", schema: { type: "integer", minimum: 0, default: 0 } },
            { $ref: "#/components/parameters/ApiVersion" }
          ],
          responses: { 200: { description: "Messages", headers: { "x-total-count": { description: "Total messages before pagination", schema: { type: "integer" } }, "x-next-cursor": { description: "Cursor for the next page; absent on the last page", schema: { type: "string" } }, Link: { description: "RFC 8288 rel=next / rel=prev", schema: { type: "string" } } }, content: { "application/json": { schema: { type: "array", items: { $ref: "#/components/schemas/GuestbookMessage" } } } } } }
        }),
        post: op("guestbook_create", {
          tags: ["content"],
          description: "Post a public message. Rate limited to 3 per 10 minutes per IP. No authentication. Send an `Idempotency-Key` header to make retries safe: the same key for 24h returns the first response and writes nothing new (`Idempotent-Replayed: true`).",
          parameters: [
            { name: "Idempotency-Key", in: "header", required: false, description: "Client-generated key, up to 128 chars, reused when retrying the same request.", schema: { type: "string", maxLength: 128 } },
            { $ref: "#/components/parameters/ApiVersion" }
          ],
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", required: ["text"], properties: { name: { type: "string", maxLength: 30 }, text: { type: "string", maxLength: 300 } } } } } },
          responses: { 200: { description: "Created", headers: { "Idempotent-Replayed": { description: "true when this response replays an earlier request with the same Idempotency-Key", schema: { type: "string" } } }, content: { "application/json": { schema: { type: "object", properties: { success: { type: "boolean" } } } } } }, 400: err, 429: err }
        })
      },
      "/api/donate-stats": {
        get: op("donate_stats", { tags: ["content"], description: "Live Daramet campaign totals.", responses: { 200: { description: "Totals", content: { "application/json": { schema: { type: "object", additionalProperties: true } } } } } })
      },
      "/api/sandbox/echo": {
        post: op("sandbox_echo", {
          tags: ["sandbox"],
          description: "Echoes the JSON body back. Writes nothing, touches no production data. Body limit 8 KB, 60 requests per minute per IP.",
          parameters: [{ $ref: "#/components/parameters/ApiVersion" }],
          requestBody: { required: true, content: { "application/json": { schema: { type: "object", additionalProperties: true } } } },
          responses: { 200: { description: "Echo", content: { "application/json": { schema: { type: "object", properties: { ok: { type: "boolean" }, sandbox: { type: "boolean" }, received: {} } } } } }, 400: err, 429: err }
        })
      },
      "/openapi.json": { get: op("openapi", { tags: ["agent"], responses: { 200: { description: "This document", content: { "application/json": { schema: { type: "object" } } } } } }) }
    },
    components: {
      securitySchemes: {
        AdminBasic: { type: "http", scheme: "basic", description: "Admin-only (`/admin/*`, guestbook delete). Protected by the `STATS_PASSWORD` secret; public endpoints need no security scheme and grant no scopes." }
      },
      parameters: {
        ApiVersion: { name: "x-api-version", in: "header", required: false, description: "Pins the response to an API version. The current and only version is 1.", schema: { type: "string", enum: ["1"], default: "1" } }
      },
      schemas: {
        McpRequest: { type: "object", required: ["jsonrpc", "method"], properties: { jsonrpc: { type: "string", const: "2.0" }, id: { type: ["string", "number", "null"] }, method: { type: "string" }, params: { type: "object", additionalProperties: true } } },
        AskRequest: {
          type: "object", required: ["query"],
          properties: {
            query: { type: "object", required: ["text"], properties: { text: { type: "string" }, site: { type: "string" } } },
            context: { type: "object", properties: { prev: { type: "array", items: { type: "string" } } } },
            prefer: { type: "object", properties: { streaming: { type: "boolean", default: false }, mode: { type: "string", const: "list" }, response_format: { type: "string", const: "conversational_search" } } },
            meta: { type: "object", properties: { version: { type: "string", const: "0.55" } } }
          }
        },
        AskResponse: {
          type: "object", required: ["_meta", "results"],
          properties: {
            query_id: { type: "string" }, query: { type: "string" }, site: { type: "string" }, mode: { type: "string" }, total_results: { type: "integer" },
            _meta: { type: "object", required: ["response_type", "version"], properties: { response_type: { type: "string", enum: ["answer", "failure"] }, version: { type: "string", const: "0.55" }, streaming: { type: "boolean" }, query_id: { type: "string" } } },
            results: { type: "array", items: { type: "object", properties: { "@type": { type: "string" }, url: { type: "string" }, site: { type: "string" }, name: { type: "string" }, description: { type: "string" }, score: { type: "number" }, schema_object: { type: "object" } } } }
          }
        },
        GuestbookMessage: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, text: { type: "string" }, date: { type: "string", format: "date-time" } } },
        Error: { type: "object", properties: { error: { type: "string" } } }
      }
    }
  };
}
function handleOpenApi(url) {
  return new Response(JSON.stringify(openapiDoc(seoBase(url)), null, 2), {
    headers: { "content-type": "application/openapi+json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" }
  });
}
function handleApiCatalog(url) {
  const base = seoBase(url);
  const linkset = [{
    anchor: base + "/",
    item: [
      { href: base + "/openapi.json", type: "application/openapi+json", title: "OpenAPI 3.1 specification" },
      { href: base + "/mcp", type: "application/json", title: "MCP JSON-RPC 2.0 endpoint" },
      { href: base + "/ask", type: "application/json", title: "NLWeb v0.55 /ask endpoint" },
      { href: base + "/developers", type: "text/html", title: "Developer portal" },
      { href: base + "/llms.txt", type: "text/plain", title: "llms.txt" },
      { href: base + "/index.md", type: "text/markdown", title: "Site index as markdown" }
    ]
  }];
  return new Response(JSON.stringify({ linkset }), {
    headers: { "content-type": "application/linkset+json; profile=\"https://www.rfc-editor.org/info/rfc9727\"", "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" }
  });
}
var AGENT_SKILLS = [
  { name: "devparsi-site-guide", path: "/skills/devparsi-site-guide.md", text: SKILL_SITE_GUIDE, description: "Read-only facts about Arshia Mohebi (DevParsi): who he is, official links, contact channels and where the machine-readable files live. Use the MCP tools at /mcp or /index.md." },
  { name: "devparsi-shop", path: "/skills/devparsi-shop.md", text: SKILL_SHOP, description: "How the shop on " + SEO_HOST + " works: products from the admin panel, invoice or redirect checkout, custom amount, and what an agent may safely do. No public payment API." }
];
// The digest is taken from the same committed text the asset serves, so it can
// never drift from the published file.
async function skillDigest(text) {
  try {
    const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return "sha256:" + [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch (e) {
    return "";
  }
}
async function handleAgentSkills(env, url) {
  const base = seoBase(url);
  const skills = [];
  for (const s of AGENT_SKILLS) {
    const digest = await skillDigest(s.text);
    skills.push(Object.assign({ name: s.name, type: "skill-md", url: base + s.path, description: s.description }, digest ? { digest } : {}));
  }
  return new Response(JSON.stringify({ "$schema": "https://schemas.agentskills.io/discovery/0.2.0/schema.json", skills }, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" }
  });
}
function handleSandboxPage(url) {
  const lang = pageLang(url);
  const fa = lang === "fa";
  const base = seoBase(url);
  const body = [
    "<p>" + (fa ? "این صفحه یک محیط تمرینی است: <code>POST /api/sandbox/echo</code> هر بدنهٔ JSON (تا ۸ کیلوبایت) را همان‌طور برمی‌گرداند و هیچ چیزی را ذخیره یا تغییر نمی‌دهد. با آن می‌توانید اتصال، هدرها و تجزیهٔ JSON را بی‌خطر تست کنید." : "This page is a practice environment: <code>POST /api/sandbox/echo</code> returns any JSON body (up to 8 KB) unchanged and stores or changes nothing. Use it to test connectivity, headers and JSON parsing without risk.") + "</p>",
    "<h2>" + (fa ? "درخواست" : "Request") + "</h2>",
    devPre("curl -s -X POST " + base + "/api/sandbox/echo \\\n  -H 'content-type: application/json' \\\n  -d '{\"hello\":\"agent\",\"n\":1}'"),
    "<h2>" + (fa ? "پاسخ" : "Response") + "</h2>",
    devPre('{\n  "ok": true,\n  "sandbox": true,\n  "received": { "hello": "agent", "n": 1 }\n}'),
    "<h2>" + (fa ? "چه چیزی امن است" : "What is safe") + "</h2>",
    "<ul><li>" + (fa ? "سندباکس هیچ نوشتنی ندارد؛ KV و محتوا دست‌نخورده می‌مانند." : "The sandbox never writes; KV and content stay untouched.") + "</li>" +
      "<li>" + (fa ? "همهٔ ابزارهای MCP فقط‌خواندنی‌اند." : "Every MCP tool is read-only.") + "</li>" +
      "<li>" + (fa ? "تنها نوشتن عمومی، ثبت یادگاری است که محدود و قابل حذف توسط مدیر است." : "The only public write is a guestbook message, which is rate-limited and the admin can delete.") + "</li></ul>",
    "<p><a href=\"" + escHtml(base) + "/developers\">" + (fa ? "بازگشت به درگاه توسعه‌دهنده" : "Back to the developer portal") + "</a></p>"
  ].join("\n");
  const canonical = base + "/sandbox" + (lang === DEFAULT_LANG ? "" : "?lang=" + lang);
  const title = fa ? "سندباکس — عرشیا محبی (DevParsi)" : "Sandbox — Arshia Mohebi (DevParsi)";
  const desc = fa ? "محیط تمرینی امن برای تست API این سایت؛ هیچ داده‌ای تغییر نمی‌کند." : "A safe practice environment for this site's API; no data is changed.";
  return devHtml(url, {
    title, desc, body, canonical,
    urlFor: (l) => base + "/sandbox" + (l === DEFAULT_LANG ? "" : "?lang=" + l),
    graph: devGraph(canonical, base, "WebPage", title, desc, lang)
  });
}
async function handleSandboxEcho(request, env) {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "content-type" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return new Response(JSON.stringify({ ok: false, error: "POST a JSON body to /api/sandbox/echo" }), { status: 405, headers: Object.assign({ "content-type": "application/json" }, cors) });
  if (await overLimit(request, env, "sbx", 60, 6e4)) return tooMany();
  return request.text().then((raw) => {
    if (raw.length > 8192) return new Response(JSON.stringify({ ok: false, error: "body too large (max 8 KB)" }), { status: 413, headers: Object.assign({ "content-type": "application/json" }, cors) });
    let data;
    try { data = raw ? JSON.parse(raw) : null; } catch (e) { return new Response(JSON.stringify({ ok: false, error: "invalid JSON" }), { status: 400, headers: Object.assign({ "content-type": "application/json" }, cors) }); }
    return new Response(JSON.stringify({ ok: true, sandbox: true, received: data, note: "Nothing was written. This is a safe sandbox." }), { headers: Object.assign({ "content-type": "application/json", "cache-control": "no-store" }, cors) });
  });
}
function askNorm(s) {
  return String(s || "").toLowerCase().replace(/[\u200c\u200e\u200f]/g, " ").replace(/\u064a/g, "\u06cc").replace(/\u0643/g, "\u06a9").replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}
async function askEntries(env, base, lang) {
  const out = [];
  for (const k of Object.keys(PAGES)) {
    out.push({
      type: "WebPage",
      url: pageUrlFor(base, k, lang),
      name: tr(PAGES[k].title, lang),
      description: tr(PAGES[k].desc, lang),
      // Index both languages: a question and the page can be in different ones.
      body: (PAGES[k].body ? [].concat(PAGES[k].body.fa || [], PAGES[k].body.en || []).join(" ") : "")
    });
  }
  const staticPages = [
    ["/projects", lang === "fa" ? "پروژه‌های عرشیا محبی" : "Projects by Arshia Mohebi", lang === "fa" ? "پروژه‌های عمومی، کد و لینک مخزن‌ها" : "Public projects, code and repository links"],
    ["/blog", lang === "fa" ? "نوشته‌های فنی" : "Technical writing", lang === "fa" ? "یادداشت‌های فنی دربارهٔ Go، لینوکس و وب" : "Technical notes about Go, Linux and the web"],
    ["/shop", lang === "fa" ? "فروشگاه" : "Shop", lang === "fa" ? "محصولات با قیمت تومان، خرید با فاکتور یا صفحهٔ پرداخت محصول، و پرداخت مبلغ دلخواه" : "Products priced in Toman, invoice or redirect checkout, and custom-amount payment"],
    ["/entities", lang === "fa" ? "موجودیت‌ها و نام‌های جایگزین" : "Entities and alternate names", lang === "fa" ? "DevParsi، عرشیا محبی، گمج، ارگنشین، روراست و شکل‌های نوشتاری" : "DevParsi, Arshia Mohebi, Gamaj, Argneshin, RooRast and their spellings"],
    ["/developers", lang === "fa" ? "درگاه توسعه‌دهنده" : "Developer portal", lang === "fa" ? "MCP، OpenAPI، /ask و سندباکس" : "MCP, OpenAPI, /ask and the sandbox"]
  ];
  for (const p of staticPages) out.push({ type: "WebPage", url: base + p[0], name: p[1], description: p[2], body: p[2] });
  const c = await getContent(env);
  for (const p of publishedOnly(c.projects)) {
    out.push({ type: "SoftwareSourceCode", url: base + "/projects", name: tr(p.title, lang), description: tr(p.desc, lang), body: [tr(p.title, "fa"), tr(p.title, "en"), tr(p.desc, "fa"), tr(p.desc, "en"), (p.tags || []).join(" ")].join(" ") });
  }
  for (const p of publishedOnly(c.posts)) {
    out.push({ type: "BlogPosting", url: postUrl(base, p.slug, lang), name: tr(p.title, lang), description: tr(p.desc, lang), body: [tr(p.title, "fa"), tr(p.title, "en"), tr(p.desc, "fa"), tr(p.desc, "en"), tr(p.body, "fa"), tr(p.body, "en")].join(" ") });
  }
  return out;
}
async function askSearch(env, base, lang, text) {
  const q = askNorm(text);
  const tokens = q.split(" ").filter((t) => t.length > 1).slice(0, 12);
  if (!tokens.length) return [];
  const entries = await askEntries(env, base, lang);
  const scored = [];
  for (const e of entries) {
    const name = askNorm(e.name), desc = askNorm(e.description), body = askNorm(e.body);
    let score = 0;
    for (const t of tokens) {
      if (name.indexOf(t) !== -1) score += 6;
      else if (desc.indexOf(t) !== -1) score += 3;
      else if (body.indexOf(t) !== -1) score += 1;
    }
    if (score > 0) scored.push({ e, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 5).map((x) => ({
    "@type": x.e.type, url: x.e.url, site: new URL(base).hostname, name: x.e.name, description: x.e.description, score: x.score,
    schema_object: { "@context": "https://schema.org", "@type": x.e.type, name: x.e.name, description: x.e.description, url: x.e.url }
  }));
}
function askPayload(base, query, results, streaming) {
  const qid = "ask_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  return {
    query_id: qid, query, site: new URL(base).hostname, mode: "list", total_results: results.length, results,
    _meta: { version: "0.55", response_type: "answer", query, query_id: qid, site: new URL(base).hostname, streaming: !!streaming }
  };
}
async function handleAsk(request, url, env) {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-methods": "POST, GET, OPTIONS", "access-control-allow-headers": "content-type, accept", "access-control-expose-headers": "content-type" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  const base = seoBase(url);
  const lang = pageLang(url);
  let text = "", streaming = false;
  if (request.method === "GET") {
    text = (url.searchParams.get("query") || url.searchParams.get("q") || "").slice(0, 400);
    streaming = url.searchParams.get("streaming") === "true";
  } else if (request.method === "POST") {
    const raw = await request.text();
    if (raw.length > 16384) return new Response(JSON.stringify({ _meta: { version: "0.55", response_type: "failure" }, error: { code: "body_too_large", message: "Body limit is 16 KB." } }), { status: 413, headers: Object.assign({ "content-type": "application/json" }, cors) });
    let body;
    try { body = JSON.parse(raw || "{}"); } catch (e) {
      return new Response(JSON.stringify({ _meta: { version: "0.55", response_type: "failure" }, error: { code: "invalid_json", message: "Send a JSON body." } }), { status: 400, headers: Object.assign({ "content-type": "application/json" }, cors) });
    }
    const q = body && body.query;
    text = (typeof q === "string" ? q : q && typeof q.text === "string" ? q.text : typeof body.decontextualized_query === "string" ? body.decontextualized_query : "").slice(0, 400);
    streaming = !!(body.prefer && body.prefer.streaming) || /text\/event-stream/i.test(request.headers.get("accept") || "");
  } else {
    return new Response(JSON.stringify({ _meta: { version: "0.55", response_type: "failure" }, error: { code: "method_not_allowed", message: "Use POST or GET." } }), { status: 405, headers: Object.assign({ "content-type": "application/json" }, cors) });
  }
  if (!text.trim()) {
    return new Response(JSON.stringify({ _meta: { version: "0.55", response_type: "failure" }, error: { code: "missing_query", message: "query.text is required." } }), { status: 400, headers: Object.assign({ "content-type": "application/json" }, cors) });
  }
  if (await overLimit(request, env, "ask", 30, 6e4)) return tooMany();
  const results = await askSearch(env, base, lang, text);
  const payload = askPayload(base, text, results, streaming);
  if (!streaming) return new Response(JSON.stringify(payload), { headers: Object.assign({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }, cors) });
  const lines = [];
  lines.push("event: start\ndata: " + JSON.stringify({ _meta: payload._meta }) + "\n");
  results.forEach((item, i) => lines.push("event: result\ndata: " + JSON.stringify({ index: i, item }) + "\n"));
  lines.push("event: complete\ndata: " + JSON.stringify({ _meta: payload._meta, total_results: results.length }) + "\n");
  return new Response(lines.join("\n"), { headers: Object.assign({ "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no", connection: "keep-alive" }, cors) });
}
// The homepage as markdown: same facts, no markup. /index.md and /llms.md.
function mdHome(base, lang) {
  const name = tr(SEO.fullName, lang) || SITE.name;
  const out = [
    "---",
    "title: " + JSON.stringify(name + " (" + SITE.name + ")"),
    "description: " + JSON.stringify(tr(SEO.about, lang) || tr(SITE.description, lang) || ""),
    "canonical: " + base + "/",
    "language: " + lang,
    "---",
    "",
    "# " + name + " (" + SITE.name + ")", ""
  ];
  if (tr(SITE.tagline, lang)) out.push("> " + tr(SITE.tagline, lang), "");
  out.push(tr(SEO.about, lang) || tr(SITE.description, lang) || "", "");
  out.push("## Links", "");
  if (LINKS.telegram) out.push("- [Telegram](" + LINKS.telegram + ") — " + (lang === "fa" ? "کانال عمومی و پیام مستقیم" : "public channel and direct messages"));
  if (LINKS.youtube) out.push("- [YouTube](" + LINKS.youtube + ")");
  if (LINKS.instagram) out.push("- [Instagram](" + LINKS.instagram + ")");
  if (LINKS.github) out.push("- [GitHub](" + LINKS.github + ")");
  for (const l of EXTRA_LINKS) out.push("- [" + (tr(l.label, lang) || l.id) + "](" + base + "/go/" + l.id + ")");
  out.push("", "## Pages", "");
  out.push("- [Home](" + base + "/)", "- [About](" + base + "/about)", "- [Projects](" + base + "/projects)", "- [Blog](" + base + "/blog)", "- [Shop](" + base + "/shop)", "- [Entities](" + base + "/entities)", "- [Developers](" + base + "/developers)", "- [Contact](" + base + "/contact)", "- [Privacy](" + base + "/privacy)");
  out.push("", "## For agents", "");
  out.push("- MCP: POST " + base + "/mcp (JSON-RPC 2.0; get_profile, list_links, get_link, get_contact, get_sections)");
  out.push("- OpenAPI 3.1: " + base + "/openapi.json");
  out.push("- API catalog (RFC 9727): " + base + "/.well-known/api-catalog");
  out.push("- NLWeb /ask (JSON or SSE): POST " + base + "/ask");
  out.push("- Sandbox: POST " + base + "/api/sandbox/echo (writes nothing); agent skills: " + base + "/.well-known/agent-skills/index.json");
  out.push("", "## Facts", "");
  out.push("- Full name: " + name + " (" + (tr(SEO.fullName, "fa") || name) + ")");
  if (tr(SEO.jobTitle, lang)) out.push("- Role: " + tr(SEO.jobTitle, lang));
  if (SEO_KNOWS.length) out.push("- Works with: " + SEO_KNOWS.join(", "));
  const sameAs = seoSameAs();
  if (sameAs.length) out.push("- Profiles: " + sameAs.join(", "));
  out.push("", "## Machine-readable", "");
  out.push("- [llms.txt](" + base + "/llms.txt) — fact sheet and agent instructions", "- [sitemap.xml](" + base + "/sitemap.xml)", "- [ARD catalog](" + base + "/.well-known/ard.json)", "- [MCP server](" + base + "/mcp) — Streamable HTTP, read-only; card at " + base + "/mcp/server-card");
  out.push("", "Source of truth: " + base + "/" + (lang === DEFAULT_LANG ? "" : "?lang=" + lang), "");
  return out.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}
function handleMarkdownHome(request, url) {
  const lang = LANGS.indexOf(url.searchParams.get("lang")) !== -1 ? url.searchParams.get("lang") : DEFAULT_LANG;
  return new Response(mdHome(seoBase(url), lang), {
    headers: { "content-type": "text/markdown; charset=UTF-8", "cache-control": "public, max-age=300", vary: "Accept" }
  });
}
// When to use this site, written for the agent that just landed on it.
function agentInstructions(base) {
  return [
    "# When to use this site", "",
    "This is the personal site of Arshia Mohebi, who works as DevParsi in the Argneshin team.", "",
    "## Use it when", "",
    "- A question is about Arshia Mohebi / DevParsi himself: who he is, what he works with, or how to reach him.",
    "- You need his official links (Telegram, Instagram, GitHub) instead of a scraped copy.",
    "- You are citing him as a Go developer working on Ubuntu servers and Cloudflare Workers, and you want the primary source.",
    "- You need his published projects or his technical writing, not a scraped copy.",
    "", "## Do not use it for", "",
    "- Anything that needs a phone number, price list or support contract: none are published here.",
    "- Claims about other members of the Argneshin team: this page only speaks for Arshia Mohebi.",
    "", "## How to read it", "",
    "- `" + base + "/index.md` — the whole page as markdown.",
    "- `" + base + "/projects` and `" + base + "/blog` — what he has published, and his writing (markdown twins: `/projects.md`, `/blog.md`).",
    "- `" + base + "/llms.txt` — facts, sections and links in one file.",
    "- `" + base + "/about`, `/contact`, `/privacy` — the trust-anchor pages.",
    "- Send `Accept: text/markdown` to any page above and you get markdown instead of HTML.",
    "",
    "## MCP server", "",
    "POST JSON-RPC 2.0 to " + base + "/mcp (Streamable HTTP, stateless, no auth). Tools: get_profile, list_links, get_link, get_contact, get_sections. " +
      "Server card: " + base + "/mcp/server-card; manifest: " + base + "/.well-known/mcp.json. All tools are read-only.",
    "",     "## How to cite it", "",
    "Link the page you used, for example " + base + "/ or " + base + "/about. Facts on this site are date-stamped only by what is written in the text; do not invent dates.", "",
    ""
  ].join("\n");
}
// Per-section llms.txt, so an agent working on one area gets a short index.
function handleSectionLlms(url, slug) {
  const base = seoBase(url);
  const page = PAGES[slug];
  if (!page) return notFoundResponse(url.pathname, null);
  let out = "# " + tr(page.title, "en") + "\n\n> " + tr(page.desc, "en") + "\n\n";
  out += "Section index for " + base + "/" + slug + ". The whole file for this section: " + base + "/" + slug + ".md\n\n";
  out += "## Facts\n\n";
  for (const t of tr(page.body, "en")) out += "- " + t + "\n";
  out += "\n## Links\n\n- [HTML](" + base + "/" + slug + ")\n- [Markdown](" + base + "/" + slug + ".md)\n- [Root llms.txt](" + base + "/llms.txt)\n";
  return new Response(out, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
// ARD v0.91: the one catalog that tells an agent what this domain offers (/.well-known/ard.json)
function agentCatalogEntries(base) {
  return [
      {
        identifier: "urn:air:" + SEO_HOST + ":site:devparsi",
        displayName: "DevParsi — Arshia Mohebi",
        type: "text/html",
        url: base + "/",
        description: "Personal link page of Arshia Mohebi (DevParsi), a Go developer in the Argneshin team: profile, official links and contact channels.",
        capabilities: ["profile", "links", "contact"],
        representativeQueries: ["who is Arshia Mohebi", "DevParsi links and projects", "how do I contact DevParsi on Telegram"],
        trustManifest: { identity: base }
      },
      {
        identifier: "urn:air:" + SEO_HOST + ":docs:index",
        displayName: "DevParsi site in markdown",
        type: "text/markdown",
        url: base + "/index.md",
        description: "The whole site as one markdown file: about, links, contact page and machine-readable file list.",
        representativeQueries: ["read " + SEO_HOST + " as markdown", "DevParsi site summary for an agent"],
        trustManifest: { identity: base }
      },
      {
        identifier: "urn:air:" + SEO_HOST + ":mcp:site",
        displayName: "DevParsi MCP server",
        type: "application/mcp-server-card+json",
        url: base + "/mcp/server-card",
        description: "Read-only MCP server (Streamable HTTP at /mcp) with tools for the profile, official links, contact channels and the site's markdown sections.",
        capabilities: ["tools"],
        representativeQueries: ["mcp server for " + SEO_HOST + "", "agent tools for the DevParsi site"],
        trustManifest: { identity: base }
      }
  ];
}
function handleArd(url) {
  const base = seoBase(url);
  const catalog = {
    "$schema": "https://agenticresourcediscovery.org/schema/v0.91/ard.json",
    version: "0.91",
    entries: agentCatalogEntries(base)
  };
  return new Response(JSON.stringify(catalog, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" }
  });
}
// ── MCP: a stateless Streamable HTTP server over the same read-only facts ──
// POST /mcp speaks JSON-RPC 2.0. Every tool answers from what the pages already
// show; nothing here writes, and there is no session to keep.
var MCP_PROTOCOL = "2025-06-18";
var MCP_SERVER = { name: "devparsi-site", title: "DevParsi — Arshia Mohebi", version: "1.0.0" };
var MCP_INSTRUCTIONS = "Read-only facts from " + SEO_HOST + ", the personal site of Arshia Mohebi (DevParsi), a Go developer in the Argneshin team. " +
  "get_profile says who he is and what he works with, list_links and get_link give his official links, get_contact gives his Telegram, Instagram and contact page, " +
  "and get_sections points at the about, contact and privacy pages, each also served as markdown. " +
  "Nothing here changes state, no address, phone number or price is published, and the server speaks only for Arshia Mohebi.";
var MCP_LANG_ARG = { type: "string", enum: ["fa", "en"], description: "Language for the answer: fa (Persian, the site default) or en (English)." };
var MCP_READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
var MCP_TOOLS = [
  {
    name: "get_profile",
    description: "Who this site is about: full name, what Arshia Mohebi (DevParsi) does, a short about text, the names he is known by and the topics he works with. Start here.",
    inputSchema: { type: "object", properties: { language: MCP_LANG_ARG }, required: [], additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: {
        name: { type: "string" }, role: { type: "string" }, about: { type: "string" },
        knownAs: { type: "array", items: { type: "string" } },
        topics: { type: "array", items: { type: "string" } },
        languages: { type: "array", items: { type: "string" } }
      },
      required: ["name", "role", "about", "knownAs", "topics", "languages"],
      additionalProperties: false
    },
    annotations: MCP_READ_ONLY
  },
  {
    name: "list_links",
    description: "List every link this page publishes (Telegram, Instagram and the outbound links), with the id each one can be fetched by and its absolute URL. Optional query filters by id or label.",
    inputSchema: { type: "object", properties: { query: { type: "string", description: "Optional text matched case-insensitively against link ids and labels, for example telegram." } }, required: [], additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: {
        links: {
          type: "array",
          items: { type: "object", properties: { id: { type: "string" }, label: { type: "string" }, url: { type: "string" } }, required: ["id", "label", "url"], additionalProperties: false }
        }
      },
      required: ["links"],
      additionalProperties: false
    },
    annotations: MCP_READ_ONLY
  },
  {
    name: "get_link",
    description: "Get one published link by its id: the absolute URL, the label and what the link is for. Use list_links first when the id is unknown.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "The link id from list_links, for example telegram, instagram or donate." } }, required: ["id"], additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: { id: { type: "string" }, label: { type: "string" }, url: { type: "string" }, note: { type: "string" } },
      required: ["id", "label", "url"],
      additionalProperties: false
    },
    annotations: MCP_READ_ONLY
  },
  {
    name: "get_contact",
    description: "How to reach Arshia Mohebi: the contact channels this site publishes, what each is for, and the contact page. No email address or phone number is published.",
    inputSchema: { type: "object", properties: { language: MCP_LANG_ARG }, required: [], additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: {
        channels: {
          type: "array",
          items: {
            type: "object",
            properties: { kind: { type: "string" }, label: { type: "string" }, url: { type: "string" }, note: { type: "string" } },
            required: ["kind", "label", "url", "note"],
            additionalProperties: false
          }
        }
      },
      required: ["channels"],
      additionalProperties: false
    },
    annotations: MCP_READ_ONLY
  },
  {
    name: "get_sections",
    description: "The prose sections of this site (about, contact, privacy) with their HTML URL and markdown twin, for citing or reading the long text without scraping.",
    inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
    outputSchema: {
      type: "object",
      properties: {
        sections: {
          type: "array",
          items: { type: "object", properties: { title: { type: "string" }, url: { type: "string" }, markdown: { type: "string" } }, required: ["title", "url", "markdown"], additionalProperties: false }
        }
      },
      required: ["sections"],
      additionalProperties: false
    },
    annotations: MCP_READ_ONLY
  }
];
// The same documents, readable as MCP resources without a second request.
function mcpResources(base) {
  const out = [
    {
      uri: base + "/index.md",
      name: "index",
      title: "The whole site as markdown",
      description: "Profile, official links, contact channels and the machine-readable file list as one markdown document.",
      mimeType: "text/markdown"
    }
  ];
  for (const k of Object.keys(PAGES)) {
    out.push({
      uri: base + "/" + k + ".md",
      name: k,
      title: tr(PAGES[k].title, "en"),
      description: tr(PAGES[k].desc, "en"),
      mimeType: "text/markdown"
    });
  }
  return out;
}
function mcpReadResource(uri, base) {
  const idx = base + "/index.md";
  if (uri === idx) return { uri, mimeType: "text/markdown", text: mdHome(base, DEFAULT_LANG) };
  for (const k of Object.keys(PAGES)) {
    if (uri === base + "/" + k + ".md") return { uri, mimeType: "text/markdown", text: renderProseMarkdown(k, base, DEFAULT_LANG) };
  }
  return null;
}
function mcpResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-session-id",
      "mcp-protocol-version": MCP_PROTOCOL
    }
  });
}
function mcpFacts(base, lang) {
  const site = clientSite();
  const a = site.agent || {};
  const abs = (u) => (/^https?:\/\//i.test(String(u || "")) ? u : base + (u || "/"));
  return {
    name: site.name,
    role: tr(a.role, lang) || "",
    about: tr(a.about, lang) || tr(SEO.about, lang) || "",
    knownAs: a.names || [],
    topics: a.knows || [],
    languages: site.langs || LANGS,
    links: (a.links || []).map((l) => ({ id: l.id, label: tr(l.label, lang) || l.id, url: abs(l.url) })),
    contact: (a.contact || []).map((c) => ({ kind: c.kind, label: c.label, url: abs(c.url), note: tr(c.note, lang) || "" }))
  };
}
function mcpToolResult(text, structured) {
  return { content: [{ type: "text", text }], structuredContent: structured, isError: false };
}
function mcpToolError(text) {
  return { content: [{ type: "text", text }], isError: true };
}
function mcpCallTool(name, args, base) {
  const lang = args && (args.language === "fa" || args.language === "en") ? args.language : DEFAULT_LANG;
  const f = mcpFacts(base, lang);
  if (name === "get_profile") {
    const out = ["# " + f.name, ""];
    if (f.role) out.push("Role: " + f.role, "");
    if (f.about) out.push(f.about, "");
    if (f.knownAs.length) out.push("Also known as: " + f.knownAs.join(", "));
    if (f.topics.length) out.push("Works with: " + f.topics.join(", "));
    out.push("Languages: " + f.languages.join(", "));
    return mcpToolResult(out.join("\n"), { name: f.name, role: f.role, about: f.about, knownAs: f.knownAs, topics: f.topics, languages: f.languages });
  }
  if (name === "list_links") {
    const q = String((args && args.query) || "").toLowerCase();
    const links = f.links.filter((l) => !q || (l.id + " " + l.label + " " + l.url).toLowerCase().indexOf(q) !== -1);
    const text = links.length ? "# Links\n\n" + links.map((l) => "- [" + l.label + "](" + l.url + ") — id: `" + l.id + "`").join("\n") : "No link matches \"" + q + "\". This page publishes " + f.links.length + " link(s); call list_links without a query to see them all.";
    return mcpToolResult(text, { links });
  }
  if (name === "get_link") {
    const id = String((args && args.id) || "").toLowerCase();
    const l = f.links.filter((x) => x.id === id)[0];
    if (!l) return mcpToolError("There is no link with id \"" + id + "\". Available ids: " + f.links.map((x) => x.id).join(", ") + ".");
    const out = ["# " + l.label, "", "URL: " + l.url];
    return mcpToolResult(out.join("\n"), { id: l.id, label: l.label, url: l.url });
  }
  if (name === "get_contact") {
    const text = "# Contact\n\n" + f.contact.map((c) => "- [" + c.label + "](" + c.url + ") — " + c.note).join("\n") +
      "\n\nTelegram is the reliable channel for a quick reply" + (SEO_EMAIL ? "; for formal messages the email is " + SEO_EMAIL : "") + ". No phone number is published on this site.";
    return mcpToolResult(text, { channels: f.contact });
  }
  if (name === "get_sections") {
    const sections = Object.keys(PAGES).map((k) => ({ title: tr(PAGES[k].title, lang), url: base + "/" + k, markdown: base + "/" + k + ".md" }));
    const text = "# Sections\n\n" + sections.map((s) => "- [" + s.title + "](" + s.url + ") — markdown: " + s.markdown).join("\n");
    return mcpToolResult(text, { sections });
  }
  return null;
}
// Body and batch limits for the MCP endpoint. The tools are read-only, but an
// unauthenticated JSON-RPC endpoint still has to be bounded: a large batch or a
// nested argument list is work the Worker does for free otherwise.
const MCP_MAX_BODY = 32 * 1024;
const MCP_MAX_BATCH = 20;
const MCP_MAX_ARGS_BYTES = 8192;
const MCP_MAX_METHOD = 64;
async function handleMcp(request, url, env) {
  const base = seoBase(url);
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "POST, OPTIONS",
        "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-session-id",
        "access-control-max-age": "86400"
      }
    });
  }
  if (request.method !== "POST") {
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message: "This MCP endpoint is stateless: send JSON-RPC over POST. GET and DELETE are not supported." } }), {
      status: 405,
      headers: { "content-type": "application/json; charset=utf-8", allow: "POST, OPTIONS", "cache-control": "no-store" }
    });
  }
  if (await overLimit(request, env, "mcp", 60, 6e4)) {
    return mcpResponse({ jsonrpc: "2.0", id: null, error: { code: -32029, message: "Too many requests: 60 per minute per client. Retry after the reset." } }, 429);
  }
  let body;
  try {
    body = await readLimitedJson(request, MCP_MAX_BODY);
  } catch (e) {
    const tooLarge = e instanceof BodyTooLargeError;
    return mcpResponse({
      jsonrpc: "2.0",
      id: null,
      error: {
        code: tooLarge ? -32600 : -32700,
        message: tooLarge ? "Request too large: the body limit is 32 KB." : "Parse error: the body is not valid JSON.",
        data: { expected: "a JSON-RPC 2.0 object with method, params and an optional id" }
      }
    }, tooLarge ? 413 : 400);
  }
  if (maxDepth(body, 10) > 10) {
    return mcpResponse({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: the body is nested too deeply." } }, 400);
  }
  const one = (msg) => {
    if (!msg || typeof msg !== "object" || typeof msg.method !== "string") {
      return { jsonrpc: "2.0", id: (msg && msg.id) || null, error: { code: -32600, message: "Invalid Request: expected an object with a string method." } };
    }
    const rawId = Object.prototype.hasOwnProperty.call(msg, "id") ? msg.id : null;
    // JSON-RPC ids are a string, a number or null. Anything else is an invalid
    // request, and echoing it back would let a caller reflect arbitrary data.
    const id = rawId === null || typeof rawId === "string" || (typeof rawId === "number" && Number.isFinite(rawId)) ? rawId : null;
    if (rawId !== null && id === null) {
      return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: id must be a string, a number or null." } };
    }
    if (msg.method.length > MCP_MAX_METHOD) {
      return { jsonrpc: "2.0", id, error: { code: -32600, message: "Invalid Request: method name is too long." } };
    }
    const params = msg.params && typeof msg.params === "object" ? msg.params : {};
    if (msg.method === "initialize") {
      const asked = String(params.protocolVersion || "");
      const version = /^20\d\d-\d\d-\d\d$/.test(asked) ? asked : MCP_PROTOCOL;
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: version,
          capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } },
          serverInfo: MCP_SERVER,
          instructions: MCP_INSTRUCTIONS
        }
      };
    }
    if (msg.method === "notifications/initialized" || msg.method === "notifications/cancelled" || msg.method.indexOf("notifications/") === 0) return null;
    if (msg.method === "ping") return { jsonrpc: "2.0", id, result: {} };
    if (msg.method === "tools/list") return { jsonrpc: "2.0", id, result: { tools: MCP_TOOLS } };
    if (msg.method === "resources/list") return { jsonrpc: "2.0", id, result: { resources: mcpResources(base) } };
    if (msg.method === "resources/read") {
      const uri = String(params.uri || "");
      const doc = mcpReadResource(uri, base);
      if (!doc) {
        return {
          jsonrpc: "2.0",
          id,
          error: { code: -32602, message: "Unknown resource uri \"" + uri + "\". Readable resources: " + mcpResources(base).map((r) => r.uri).join(", ") + ".", data: { resources: mcpResources(base).map((r) => r.uri) } }
        };
      }
      return { jsonrpc: "2.0", id, result: { contents: [doc] } };
    }
    if (msg.method === "tools/call") {
      const name = String(params.name || "");
      const tool = MCP_TOOLS.filter((t) => t.name === name)[0];
      if (!tool) {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: "Unknown tool \"" + name + "\". This server exposes: " + MCP_TOOLS.map((t) => t.name).join(", ") + ".", data: { tools: MCP_TOOLS.map((t) => t.name) } } };
      }
      const args = params.arguments && typeof params.arguments === "object" ? params.arguments : {};
      if (maxDepth(args, 6) > 6 || jsonBytes(args) > MCP_MAX_ARGS_BYTES) {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: "Invalid params for " + name + ": arguments must be a shallow object under 8 KB." } };
      }
      const required = (tool.inputSchema && tool.inputSchema.required) || [];
      const missing = required.filter((k) => args[k] === undefined || args[k] === null || args[k] === "");
      if (missing.length) {
        return { jsonrpc: "2.0", id, error: { code: -32602, message: "Missing required argument(s) for " + name + ": " + missing.join(", ") + ".", data: { tool: name, missing, inputSchema: tool.inputSchema } } };
      }
      const result = mcpCallTool(name, args, base);
      return { jsonrpc: "2.0", id, result };
    }
    return { jsonrpc: "2.0", id, error: { code: -32601, message: "Method not found: " + msg.method + ". Supported: initialize, ping, tools/list, tools/call, resources/list, resources/read.", data: { methods: ["initialize", "ping", "tools/list", "tools/call", "resources/list", "resources/read"] } } };
  };
  if (Array.isArray(body)) {
    if (!body.length) return mcpResponse({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: empty batch." } }, 400);
    if (body.length > MCP_MAX_BATCH) return mcpResponse({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request: a batch may contain at most " + MCP_MAX_BATCH + " requests." } }, 413);
    const out = body.map(one).filter(Boolean);
    return mcpResponse(out.length ? out : null, out.length ? 200 : 202);
  }
  const res = one(body);
  if (!res) return new Response(null, { status: 202, headers: { "cache-control": "no-store", "access-control-allow-origin": "*" } });
  return mcpResponse(res);
}
function handleMcpServerCard(url) {
  const base = seoBase(url);
  const card = {
    name: MCP_SERVER.name,
    title: MCP_SERVER.title,
    description: "Read-only MCP server for " + SEO_HOST + ": profile, links, contact channels and the site's markdown sections.",
    version: MCP_SERVER.version,
    protocolVersion: MCP_PROTOCOL,
    transport: { type: "streamable-http", url: base + "/mcp", protocolVersion: MCP_PROTOCOL },
    endpoint: base + "/mcp",
    capabilities: { tools: { listChanged: false }, resources: { subscribe: false, listChanged: false } },
    serverInfo: MCP_SERVER,
    instructions: MCP_INSTRUCTIONS,
    tools: MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
    resources: mcpResources(base).map((r) => ({ uri: r.uri, name: r.name, title: r.title, mimeType: r.mimeType })),
    iconUrl: base + "/logo.png",
    icons: [{ src: base + "/logo.png", mimeType: "image/png", sizes: ["512x512"] }],
    homepage: base + "/",
    repository: SEO_REPO || undefined
  };
  return new Response(JSON.stringify(card, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } });
}
function handleMcpDiscovery(url) {
  const base = seoBase(url);
  const manifest = {
    mcpServers: {
      "devparsi-site": {
        type: "streamable-http",
        url: base + "/mcp",
        name: MCP_SERVER.title,
        description: "Read-only facts about Arshia Mohebi (DevParsi): profile, links, contact channels and markdown sections.",
        serverCard: base + "/mcp/server-card"
      }
    }
  };
  return new Response(JSON.stringify(manifest, null, 2), { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" } });
}
// The legacy AI Catalog path other clients still read first (/.well-known/ai-catalog.json)
function handleAiCatalog(url) {
  const base = seoBase(url);
  const catalog = {
    specVersion: "0.9",
    host: { displayName: SITE.name, documentationUrl: base + "/llms.txt", logoUrl: base + "/logo.png" },
    entries: agentCatalogEntries(base)
  };
  return new Response(JSON.stringify(catalog, null, 2), {
    headers: { "content-type": "application/ai-catalog+json; charset=utf-8", "cache-control": "public, max-age=3600", "access-control-allow-origin": "*" }
  });
}
function handleManifest() {
  const manifest = {
    name: SITE.name,
    short_name: SITE.shortName || SITE.name,
    description: tr(SITE.description, DEFAULT_LANG),
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f4faf6",
    theme_color: "#f4faf6",
    lang: DEFAULT_LANG,
    dir: DEFAULT_LANG === "fa" ? "rtl" : "ltr",
    icons: [{ src: "/logo.png", type: "image/png", sizes: "512x512", purpose: "any" }, { src: "/logo.png", type: "image/png", sizes: "512x512", purpose: "maskable" }]
  };
  return new Response(JSON.stringify(manifest), {
    headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "public, max-age=3600" }
  });
}
var CACHE_TTL_MS = 30 * 60 * 1e3;
var RETRY_MS = 5 * 60 * 1e3;
// The accounts are part of the key, so changing one in site.config.js never shows old numbers
var KV_KEY = "stats:v5:" + [YOUTUBE_HANDLE, GITHUB_USER, GITHUB_FEATURED, TELEGRAM_CHANNEL, TELEGRAM_POSTS_CHANNEL].join("|").slice(0, 400);
var SOURCES = ["youtube", "github", "telegram", "videos", "repo", "posts"];
var OPTIONAL = new Set(["repo", "posts"]);
var SEC = SITE.sections || {};
// Sources that are not configured are never fetched and never count as errors
var SOURCE_ON = {
  youtube: !!YOUTUBE_HANDLE,
  videos: !!YOUTUBE_HANDLE && SEC.videos !== false,
  github: !!GITHUB_USER,
  telegram: !!TELEGRAM_CHANNEL,
  posts: !!TELEGRAM_POSTS_CHANNEL && SEC.posts !== false,
  repo: !!GITHUB_FEATURED && SEC.project !== false
};
function mergeStats(fresh, cached) {
  const data = {};
  let allOk = true;
  for (const k of SOURCES) {
    if (!SOURCE_ON[k]) data[k] = null;
    else if (fresh[k] !== null) data[k] = fresh[k];
    else {
      if (!OPTIONAL.has(k)) allOk = false;
      data[k] = cached && cached.data ? cached.data[k] ?? null : null;
    }
  }
  return { data, allOk };
}
async function collectStats(env) {
  const errors = {};
  const run = (key, fn) => !SOURCE_ON[key] ? Promise.resolve(null) : fn().catch((e) => {
    errors[key] = String(e && e.message || e);
    return null;
  });
  const [youtube, gh, telegram, videos, posts] = await Promise.all([
    run("youtube", () => fetchYouTube(env)),
    run("github", () => fetchGitHub(env)),
    run("telegram", fetchTelegram),
    run("videos", () => fetchLatestVideos(env)),
    run("posts", fetchTelegramPosts)
  ]);
  return {
    data: { youtube, github: gh ? gh.stars : null, telegram, videos, repo: gh ? gh.repo : null, posts },
    errors
  };
}
async function statsData(env, ctx) {
  const kv = env.STATS_KV;
  let cached = null;
  if (kv) {
    try {
      cached = await kv.get(KV_KEY, "json");
    } catch (e) {
    }
  }
  const now = Date.now();
  if (cached) {
    if (now - cached.ts < CACHE_TTL_MS) return cached.data;
    if (cached.tried && now - cached.tried < RETRY_MS) return cached.data;
  }
  const { data: fresh } = await collectStats(env);
  const { data, allOk } = mergeStats(fresh, cached);
  if (kv) {
    const ts = allOk ? now : cached ? cached.ts : 0;
    const w = kv.put(KV_KEY, JSON.stringify({ data, ts, tried: now })).catch(() => {
    });
    if (ctx && typeof ctx.waitUntil === "function") ctx.waitUntil(w);
  }
  return data;
}
async function handleStats(request, env, ctx) {
  const url = new URL(request.url);
  const debug = url.searchParams.has("debug");
  if (debug) {
    const pass = getEnv(env, "STATS_PASSWORD");
    if (!pass || !basicAuthOk(request, pass)) return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": 'Basic realm="debug"' } });
  }
  const refresh = url.searchParams.has("refresh");
  const kv = env.STATS_KV;
  if (!debug && !refresh) return json(await memo("stats", 3e4, () => statsData(env, ctx)), "public, max-age=60");
  let cached = null;
  if (kv) {
    try {
      cached = await kv.get(KV_KEY, "json");
    } catch (e) {
    }
  }
  const now = Date.now();
  const cooledDown = !cached || !cached.tried || now - cached.tried > 3e4;
  const force = (debug || refresh) && cooledDown;
  if (debug && !cooledDown) {
    return json(
      { throttled: true, note: "Debug refreshes at most every 30 seconds, try again shortly", cachedData: cached.data },
      "no-store",
      2
    );
  }
  if (!force && cached) {
    if (now - cached.ts < CACHE_TTL_MS) return json(cached.data, "public, max-age=60");
    if (cached.tried && now - cached.tried < RETRY_MS) return json(cached.data, "public, max-age=60");
  }
  const { data: fresh, errors } = await collectStats(env);
  const { data, allOk } = mergeStats(fresh, cached);
  if (kv) {
    const ts = allOk ? now : cached ? cached.ts : 0;
    ctx.waitUntil(kv.put(KV_KEY, JSON.stringify({ data, ts, tried: now })).catch(() => {
    }));
  }
  if (debug) {
    return json(
      {
        data: fresh,
        // what the APIs returned just now (null = failed, see errors)
        errors,
        savedToKV: !!kv,
        hasKV: !!kv,
        hasYoutubeKey: !!getEnv(env, "YOUTUBE_API_KEY"),
        youtubeKeyLooksValid: /^AIza[\w-]{35}$/.test(getEnv(env, "YOUTUBE_API_KEY")),
        hasGithubToken: !!getEnv(env, "GITHUB_TOKEN"),
        hasStatsPassword: !!getEnv(env, "STATS_PASSWORD"),
        envNames: Object.keys(env)
        // names only, never values
      },
      "no-store",
      2
    );
  }
  return json(data, refresh ? "no-store" : "public, max-age=" + (allOk ? 60 : 15));
}
function json(obj, cacheControl, indent) {
  return new Response(JSON.stringify(obj, null, indent), {
    headers: {
      "content-type": "application/json",
      "access-control-allow-origin": "*",
      "cache-control": cacheControl
    }
  });
}
function parseCompact(s) {
  const m = String(s).replace(/,/g, "").trim().match(/^([\d.]+)\s*([kKmMbB])?/);
  if (!m) return NaN;
  const mult = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || "").toLowerCase()] || 1;
  return Math.round(parseFloat(m[1]) * mult);
}
async function fetchYouTube(env) {
  let apiError;
  const ytKey = getEnv(env, "YOUTUBE_API_KEY");
  if (ytKey) {
    try {
      return await fetchYouTubeApi(ytKey);
    } catch (e) {
      apiError = e.message;
    }
  } else {
    apiError = "YOUTUBE_API_KEY is not set";
  }
  try {
    return await fetchYouTubeScrape();
  } catch (e) {
    throw new Error("api: " + apiError + " | scrape: " + e.message);
  }
}
async function fetchYouTubeApi(key) {
  const res = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=statistics&forHandle=" + encodeURIComponent(YOUTUBE_HANDLE) + "&key=" + encodeURIComponent(key),
    { signal: AbortSignal.timeout(8e3) }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error && data.error.message || "HTTP " + res.status);
  }
  const item = data.items && data.items[0];
  if (!item) throw new Error("channel not found for handle " + YOUTUBE_HANDLE);
  if (item.statistics.hiddenSubscriberCount) throw new Error("subscriber count is hidden");
  return parseInt(item.statistics.subscriberCount || "0", 10);
}
async function fetchYouTubeScrape() {
  const res = await fetch("https://www.youtube.com/@" + YOUTUBE_HANDLE, {
    headers: {
      "User-Agent": UA,
      "Accept-Language": "en-US,en;q=0.9",
      "Cookie": "CONSENT=YES+1; SOCS=CAI"
    },
    signal: AbortSignal.timeout(8e3)
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const html = await res.text();
  const m = html.match(/(\d[\d.,]*\s*[KMB]?)\s*subscribers/i);
  if (!m) throw new Error("subscriber text not found");
  const n = parseCompact(m[1]);
  if (isNaN(n)) throw new Error("could not parse " + m[1]);
  return n;
}
async function fetchGitHub(env) {
  let apiError;
  try {
    return await fetchGitHubApi(env);
  } catch (e) {
    apiError = e.message;
  }
  try {
    return await fetchGitHubScrape();
  } catch (e) {
    throw new Error("api: " + apiError + " | scrape: " + e.message);
  }
}
async function fetchGitHubApi(env) {
  const headers = { "User-Agent": "devparsi/1.0", "Accept": "application/vnd.github+json" };
  const ghToken = getEnv(env, "GITHUB_TOKEN");
  if (ghToken) headers["Authorization"] = "Bearer " + ghToken;
  let total = 0;
  let repo = null;
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(
      "https://api.github.com/users/" + GITHUB_USER + "/repos?per_page=100&type=owner&page=" + page,
      { headers, signal: AbortSignal.timeout(8e3) }
    );
    if (!res.ok) throw new Error("HTTP " + res.status);
    const repos = await res.json();
    if (!Array.isArray(repos)) throw new Error("unexpected response");
    for (const r of repos) {
      if (r.fork) continue;
      total += r.stargazers_count || 0;
      if (String(r.name).toLowerCase() === GITHUB_FEATURED.toLowerCase()) {
        repo = {
          name: r.name,
          description: r.description ? String(r.description).slice(0, 240) : null,
          language: r.language || null,
          color: null,
          stars: r.stargazers_count || 0,
          forks: r.forks_count || 0,
          pushed: r.pushed_at || null
        };
      }
    }
    if (repos.length < 100) break;
  }
  return { stars: total, repo };
}
function parseRepoBlock(html) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\\-]/g, "\\$&");
  const start = new RegExp('href="/' + esc(GITHUB_USER) + "/" + esc(GITHUB_FEATURED) + '"\\s+itemprop="name codeRepository"', "i").exec(html);
  if (!start) return null;
  const from = start.index + start[0].length;
  const next = html.indexOf('itemprop="name codeRepository"', from);
  const seg = html.slice(from, next === -1 ? html.length : next);
  const strip = (s) => decodeEntities(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
  const d = seg.match(/itemprop="description"[^>]*>([\s\S]*?)<\/p>/);
  const lang = seg.match(/itemprop="programmingLanguage">([^<]+)</);
  const col = seg.match(/repo-language-color"\s+style="background-color:\s*(#[0-9a-fA-F]{3,8})/);
  const st = seg.match(/\/stargazers">([\s\S]*?)<\/a>/);
  const fk = seg.match(/\/forks">([\s\S]*?)<\/a>/);
  const tm = seg.match(/<relative-time[^>]*datetime="([^"]+)"/);
  const n = (m) => {
    const v = m ? parseCompact(strip(m[1])) : 0;
    return isNaN(v) ? 0 : v;
  };
  return {
    name: GITHUB_FEATURED,
    description: d ? strip(d[1]).slice(0, 240) || null : null,
    language: lang ? strip(lang[1]) : null,
    color: col ? col[1] : null,
    stars: n(st),
    forks: n(fk),
    pushed: tm ? tm[1] : null
  };
}
async function fetchGitHubScrape() {
  const re = new RegExp('href="/' + GITHUB_USER + '/[^"/]+/stargazers"[^>]*>([\\s\\S]*?)</a>', "gi");
  let total = 0;
  let repo = null;
  for (let page = 1; page <= 10; page++) {
    const res = await fetch(
      "https://github.com/" + GITHUB_USER + "?tab=repositories&type=source&page=" + page,
      { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8e3) }
    );
    if (!res.ok) throw new Error("HTTP " + res.status);
    const html = await res.text();
    let m;
    while (m = re.exec(html)) {
      const n = parseCompact(m[1].replace(/<[^>]+>/g, ""));
      if (!isNaN(n)) total += n;
    }
    if (!repo) repo = parseRepoBlock(html);
    if (!/rel="next"/.test(html)) break;
  }
  return { stars: total, repo };
}
function decodeXml(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
function num(v) {
  const n = parseInt(v, 10);
  return isNaN(n) ? null : n;
}
function isoDuration(d) {
  const m = String(d || "").match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0);
}
function cleanVideo(id, title, published, extra) {
  if (!/^[\w-]{11}$/.test(id || "")) throw new Error("bad video id");
  extra = extra || {};
  return {
    id,
    title: String(title || "").slice(0, 200),
    published: published || null,
    views: extra.views ?? null,
    likes: extra.likes ?? null,
    comments: extra.comments ?? null,
    duration: extra.duration ?? null
  };
}
var VIDEO_COUNT = 3;
function isPlaceholderTitle(title) {
  return /^(private|deleted) video$/i.test(String(title || "").trim());
}
async function fetchLatestVideos(env) {
  let apiError;
  const ytKey = getEnv(env, "YOUTUBE_API_KEY");
  if (ytKey) {
    try {
      return await fetchLatestVideosApi(ytKey);
    } catch (e) {
      apiError = e.message;
    }
  } else {
    apiError = "YOUTUBE_API_KEY is not set";
  }
  try {
    return await fetchLatestVideosRss();
  } catch (e) {
    throw new Error("api: " + apiError + " | rss: " + e.message);
  }
}
async function fetchLatestVideosApi(key) {
  const base = "https://www.googleapis.com/youtube/v3/";
  const chRes = await fetch(
    base + "channels?part=contentDetails&forHandle=" + encodeURIComponent(YOUTUBE_HANDLE) + "&key=" + encodeURIComponent(key)
  );
  const ch = await chRes.json().catch(() => ({}));
  if (!chRes.ok) throw new Error(ch.error && ch.error.message || "HTTP " + chRes.status);
  const uploads = ch.items && ch.items[0] && ch.items[0].contentDetails.relatedPlaylists.uploads;
  if (!uploads) throw new Error("uploads playlist not found");
  const plRes = await fetch(
    base + "playlistItems?part=snippet,contentDetails&maxResults=6&playlistId=" + encodeURIComponent(uploads) + "&key=" + encodeURIComponent(key)
  );
  const pl = await plRes.json().catch(() => ({}));
  if (!plRes.ok) throw new Error(pl.error && pl.error.message || "HTTP " + plRes.status);
  const items = (pl.items || []).filter(
    (i) => i.snippet && i.snippet.resourceId && /^[\w-]{11}$/.test(i.snippet.resourceId.videoId || "") && !isPlaceholderTitle(i.snippet.title)
  ).slice(0, VIDEO_COUNT);
  if (!items.length) throw new Error("no videos");
  const stats = {};
  try {
    const ids = items.map((i) => i.snippet.resourceId.videoId).join(",");
    const vRes = await fetch(
      base + "videos?part=statistics,contentDetails&id=" + ids + "&key=" + encodeURIComponent(key)
    );
    const v = await vRes.json().catch(() => ({}));
    for (const vi of vRes.ok && v.items || []) {
      stats[vi.id] = {
        views: num(vi.statistics.viewCount),
        likes: num(vi.statistics.likeCount),
        // absent when likes are hidden
        comments: num(vi.statistics.commentCount),
        // absent when comments are disabled
        duration: isoDuration(vi.contentDetails && vi.contentDetails.duration)
      };
    }
  } catch (e) {
  }
  return items.map(
    (i) => cleanVideo(
      i.snippet.resourceId.videoId,
      i.snippet.title,
      i.contentDetails && i.contentDetails.videoPublishedAt || i.snippet.publishedAt,
      stats[i.snippet.resourceId.videoId]
    )
  );
}
async function fetchLatestVideosRss() {
  const page = await fetch("https://www.youtube.com/@" + YOUTUBE_HANDLE, {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9", "Cookie": "CONSENT=YES+1; SOCS=CAI" }
  });
  if (!page.ok) throw new Error("channel page HTTP " + page.status);
  const html = await page.text();
  const idMatch = html.match(/"(?:channelId|externalId)":"(UC[\w-]{22})"/) || html.match(/channel\/(UC[\w-]{22})/);
  if (!idMatch) throw new Error("channel id not found");
  const feed = await fetch("https://www.youtube.com/feeds/videos.xml?channel_id=" + idMatch[1], {
    headers: { "User-Agent": UA }
  });
  if (!feed.ok) throw new Error("feed HTTP " + feed.status);
  const xml = await feed.text();
  const entries = (xml.match(/<entry>[\s\S]*?<\/entry>/g) || []).slice(0, VIDEO_COUNT);
  if (!entries.length) throw new Error("feed has no entries");
  return entries.map((entry) => {
    const id = (entry.match(/<yt:videoId>([^<]+)</) || [])[1];
    const title = (entry.match(/<title>([^<]*)</) || [])[1];
    const published = (entry.match(/<published>([^<]+)</) || [])[1];
    const views = num((entry.match(/<media:statistics views="(\d+)"/) || [])[1]);
    return cleanVideo(id, decodeXml(title || ""), published, { views });
  });
}
async function fetchTelegram() {
    const res = await fetch(
    "https://t.me/" + TELEGRAM_CHANNEL,
    { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(8e3) }
  );
  if (!res.ok) throw new Error("Telegram fetch error");
  const html = await res.text();
  const match = html.match(/(\d[\d\s]*)\s*(members|subscribers)/i);
  if (match) return parseInt(match[1].replace(/\s/g, ""), 10);
  throw new Error("Could not parse Telegram members");
}
function cleanTgText(h) {
  const s = decodeEntities(h.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();
  const chars = Array.from(s);
  return chars.length > 180 ? chars.slice(0, 177).join("").trimEnd() + "…" : s;
}
async function fetchTelegramPosts() {
  const res = await fetch("https://t.me/s/" + TELEGRAM_POSTS_CHANNEL, {
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
    signal: AbortSignal.timeout(8e3)
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const html = await res.text();
  const posts = [];
  for (const chunk of html.split('data-post="').slice(1)) {
    const idm = chunk.match(/^[^"/]+\/(\d+)"/);
    if (!idm) continue;
    const tm = chunk.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/);
    const text = tm ? cleanTgText(tm[1]) : "";
    if (!text) continue;
    const date = (chunk.match(/<time[^>]*datetime="([^"]+)"/) || [])[1] || null;
    const viewsRaw = (chunk.match(/tgme_widget_message_views">([^<]+)</) || [])[1] || "";
    const views = /^[\d.,KMkm\s]{1,8}$/.test(viewsRaw.trim()) ? viewsRaw.trim() : null;
    posts.push({ n: parseInt(idm[1], 10), text, date, views });
  }
  if (!posts.length) throw new Error("no posts found");
  return posts.slice(-1).reverse();
}
function handleOverlay(request, url) {
  if (!DONATE_ON && !Object.keys(LINKS).length) return notFoundResponse("/overlay");
  const NAMES = { telegram: ["تلگرام", "Telegram", "63,158,120"], youtube: ["یوتیوب", "YouTube", "79,191,146"], instagram: ["اینستاگرام", "Instagram", "92,180,145"], github: ["گیت‌هاب", "GitHub", "58,157,120"] };
  const items = Object.keys(NAMES).filter((k) => LINKS[k]).map((k) => ({ k, fa: NAMES[k][0], en: NAMES[k][1], c: NAMES[k][2], h: handleOf(k) }));
  for (const l of EXTRA_LINKS) items.push({ k: l.id, fa: tr(l.label, "fa"), en: tr(l.label, "en"), c: /^[\d, ]+$/.test(l.color || "") ? l.color : "79,191,146", h: handleOf(l.id) });
  if (DONATE_URL) items.push({ k: "donate", fa: tr(DONATE.button.label, "fa"), en: tr(DONATE.button.label, "en"), c: "79,191,146", h: shortUrl(DONATE_URL) });
  if (CRYPTO_URL) items.push({ k: "crypto", fa: tr(DONATE.crypto.label, "fa"), en: tr(DONATE.crypto.label, "en"), c: "79,191,146", h: shortUrl(CRYPTO_URL) });
  const qrs = {};
  for (const it of items) {
    try {
      qrs[it.k] = qrSvg(url.origin + "/" + it.k);
    } catch (e) {
    }
  }
  const text = {};
  for (const l of ["fa", "en"]) text[l] = { title: tr(DONATE.title, l), toman: tr(DONATE.currency, l) };
  const page = fill(OVERLAY_HTML, {
    name: escHtml(SITE.name),
    host: escHtml(url.host),
    title: escHtml(tr(DONATE.title, "fa")),
    currency: escHtml(tr(DONATE.currency, "fa")),
    hostJson: scriptJson(url.host),
    off: offParts().map((k) => "off-" + k).join(" "),
    data: scriptJson({ qrs, items, text, donate: DONATE_ON })
  });
  return new Response(page, {
    headers: { "content-type": "text/html; charset=UTF-8", "cache-control": "no-cache", "x-robots-tag": "noindex" }
  });
}


export {
  worker_default as default,
  LockDO
};
