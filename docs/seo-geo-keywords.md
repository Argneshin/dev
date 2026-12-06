# SEO / GEO and keyword coverage

Last updated: December 6, 2026. Source of truth: [`src/lexicon.js`](../src/lexicon.js), [`site.config.js`](../site.config.js) and the route code in [`src/worker.js`](../src/worker.js).

This document records what the site actually ships for search engines and answer engines. It is a coverage and implementation document, not a ranking report.

## Identity

| Item | Value |
|---|---|
| Display name | عرشیا محبی (DevParsi) |
| English | Arshia Mohebi (DevParsi) |
| Canonical origin | `https://arshia.rrast.ir` |
| Person | Arshia Mohebi, Go developer in the Argneshin team |
| Working name | DevParsi |
| Languages | Persian (`fa-IR`, default, RTL) and English (`en`, LTR) |

The old extra title line «لینک‌ها و پروژه‌های کد» is not part of the title, Open Graph title or identity data any more. The title everywhere is the name and the working name.

## The 22 covered categories

The lexicon has **5 entities** and **17 topic groups**. Together with the entity records this covers the 22 categories of the brief:

| # | Category | Where it lives | Terms |
|---|---|---|---|
| 1 | DevParsi and its written forms | entity `devparsi` | see [keywords.md](keywords.md#entities) |
| 2 | Gamaj / گمج | entity `gamaj` | see [keywords.md](keywords.md#gamaj-گمج) |
| 3 | Arshia Mohebi / عرشیا محبی | entity `arshia` | see [keywords.md](keywords.md#arshia-mohebi-عرشیا-محبی) |
| 4 | Argneshin / ارگنشین | entity `argneshin` | see [keywords.md](keywords.md#argneshin-ارگنشین) |
| 5 | RooRast / روراست | entity `roorast` | see [keywords.md](keywords.md#roorast-روراست) |
| 6 | Programming and software development | group 1 | 42 |
| 7 | Languages and programming technologies | group 2 | 70 |
| 8 | Servers and Linux | group 3 | 61 |
| 9 | VPN and networking | group 4 | 50 |
| 10 | VPN panels and reseller systems | group 5 | 39 |
| 11 | Telegram bots | group 6 | 39 |
| 12 | Cloudflare | group 7 | 33 |
| 13 | Web design and WordPress | group 8 | 67 |
| 14 | Frameworks and tools | group 9 | 60 |
| 15 | Databases | group 10 | 31 |
| 16 | Security and optimization | group 11 | 42 |
| 17 | DevOps and infrastructure | group 12 | 39 |
| 18 | Question phrases | group 13 | 51 |
| 19 | Name plus specialty | group 14 | 40 |
| 20 | Semantic concepts and entities | group 16 | 35 |
| 21 | Synonyms and alternate spellings | group 15 | 28 |
| 22 | General search words | group 17 | 42 |

Total: **1,157 unique terms** (769 group entries + 407 entity spellings, deduplicated). The full list, group by group, is in [keywords.md](keywords.md) and [keywords.fa.md](keywords.fa.md); the live list is `/keywords.txt`, `/entities` and `/entities.md`.

The terms are used in visible copy, headings, the entity page, structured data, `llms.txt`, `index.md`, the sitemap and the machine-readable files. There is no hidden keyword text, no cloaking and no doorway page, and no ranking is claimed.

## What each page ships

| Page | Title | Canonical + hreflang | Description | Structured data | Markdown twin |
|---|---|---|---|---|---|
| `/` | عرشیا محبی (DevParsi) | yes + `fa-IR` / `en` / `x-default` | yes | `ProfilePage`, `Person`, `WebSite`, `Organization` (Argneshin), `ImageObject`, `FAQPage` | `/index.md` |
| `/about` | About — name | yes | yes | `ProfilePage` + `FAQPage` graph | `/about.md` |
| `/projects` | Projects — name | yes | yes | `CollectionPage`, `ItemList`, `SoftwareSourceCode`, `BreadcrumbList` | `/projects.md` |
| `/blog` | Writing — name | yes | yes | `Blog`, `CollectionPage`, `BreadcrumbList` | `/blog.md` |
| `/blog/<slug>` | post title | yes | yes | `BlogPosting`, `BreadcrumbList` | `/blog/<slug>.md` |
| `/shop` | Shop — name | yes | yes | `CollectionPage`, `ItemList`, `Product` + `Offer` for real products, `BreadcrumbList` | `/shop.md` |
| `/pricing` | Pricing — name | yes | yes | `CollectionPage`, `ItemList`, real prices, `BreadcrumbList` | `/pricing.md` |
| `/entities` | Entities — DevParsi | yes | yes | `CollectionPage`, `DefinedTermSet`, `DefinedTerm`, `BreadcrumbList` | `/entities.md` |
| `/developers` | Developer surface | yes | yes | `CollectionPage`, `BreadcrumbList` | `/developers.md` |
| `/contact`, `/privacy` | page title | yes | yes | `CollectionPage`, `BreadcrumbList` | `.md` twin |

`Product` and `Offer` are emitted only for products that exist in the shop KV and have a real Toman price. `FAQPage` is emitted only for the FAQ that is visible on the page. `Organization` is used for the real Argneshin team, with its GitHub URL, not as a placeholder.

## Machine-readable and agent surface

- `/sitemap.xml`: canonical HTML pages in both languages, with `hreflang` and last modification dates.
- `/robots.txt`: allows crawling, points at the sitemap and the schemamap, blocks `/admin`, `/stats` and the API from indexing.
- `/llms.txt` and `/index.md`: a short, factual site summary for language models.
- `/entities.md` and `/keywords.txt`: the entity list and every written form, generated from the same lexicon.
- `/schemamap.xml` and `/feeds/schema.jsonl`: the NLWeb schema-feed pair advertised in `robots.txt`.
- `/openapi.json`, `/.well-known/api-catalog`, `/auth.md`, `/developers`, `/sandbox`, `/ask`, `/.well-known/agent-skills/index.json`, `/.well-known/agent-card.json` and `/mcp`.
- Every HTML page that has a twin links it with `rel="alternate" type="text/markdown"`.

## IndexNow

- The key is `seo.indexNowKey` in `site.config.js`, published at `/<key>.txt`.
- Only real HTML pages are submitted. `.md` twins and `/blog/feed.xml` are never sent.
- After a project, post or shop change the changed listings are sent; a changed or new post also sends its own page in both languages. A removed or unpublished post is sent again so the engine recrawls it and sees the 404 or `noindex`.
- The request goes to `api.indexnow.org`, `bing.com/indexnow` and `yandex.com/indexnow`. The last real status code and error per endpoint is stored in `indexnow:last:v1` and shown in `/admin?tab=backup` with the time, URL count and failure count.
- A log line is not treated as success. If an endpoint fails, the panel says so; nothing here claims that Bing or Yandex accepted a URL.

## Google Search Console, Bing Webmaster and Yandex

Nothing in this repository can sign in to those consoles. What is implemented and verifiable from the code is listed above: canonical URLs, hreflang, sitemap, robots, structured data, the IndexNow key and the HTML-only submission filter. Search Console properties, indexing status, Core Web Vitals and Bing crawl data were **not** read in this environment, so no coverage or ranking is claimed.

## Ora.ai and agent readiness

The public agent surface (agent card, OpenAPI, API catalog, skills index, `llms.txt`, `auth.md`, markdown twins, JSON API with rate-limit headers) exists and is linked from `llms.txt` and `/developers`. No directory listing, OAuth server, MCP service or search ranking is claimed: those need an account and a real deployed service.

## What was done in this update

1. The semantic-concepts group was added to the lexicon, bringing the coverage to 17 topic groups and 5 entities (the 22 categories above).
2. The support card now reports the time of the last valid Daramet reading, marks a cached reading as stale, and shows a readable error instead of a number when Daramet never answered.
3. The shop Markdown twin now carries the same price-page CTA and the same title as the HTML page.
4. The public title and description no longer contain the removed «لینک‌ها و پروژه‌های کد» line.
5. The restore and IndexNow flows now keep a real, inspectable result (previous state and per-engine status), documented in `AGENTS.md`.

## What was not done and cannot be claimed here

- No ranking, impression, click or indexing claim for any engine.
- No Search Console, Bing Webmaster or Yandex console inspection.
- No backlink, paid link, bought mention or directory submission.
- No fake `Organization`, `Product`, `Offer`, FAQ or review markup.
- No claim that an AI assistant cites the site.

## How to check

```bash
npm run check
# with a local Worker running:
curl -sI https://arshia.rrast.ir/sitemap.xml
curl -s  https://arshia.rrast.ir/robots.txt
curl -s  https://arshia.rrast.ir/llms.txt
curl -s  https://arshia.rrast.ir/keywords.txt | head
curl -s  https://arshia.rrast.ir/entities.md | head
```

For the live status of submissions, open `/admin?tab=backup` and read the IndexNow box: it shows the time, the URL count, the failure count and the real response code from each endpoint.
