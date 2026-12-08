<div align="center">

<img src="public/logo.png" width="96" alt="DevParsi" />

# DevParsi

**Your own animated link page. Free, on Cloudflare, with one config file.**

[فارسی](README.fa.md) · [Report a bug](https://github.com/Argneshin/dev/issues)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/Argneshin/dev)

<img src="docs/preview-en.png" alt="Screenshot" />

</div>

## What you get

- Social tiles with live numbers: Telegram members, YouTube subscribers, GitHub stars
- Latest YouTube videos, latest Telegram posts and a featured GitHub project
- As many extra links as you want, each with a short address (`your-site.com/website`) and a click counter
- Visitors globe, guestbook, terminal, Snake with a leaderboard, achievements, visitor card, QR code
- Optional support card whose goal, raised total and 0–100% progress come straight from Daramet
- Optional Telegram bot: daily report, backup, donation and guestbook management (Persian)
- OBS overlay for streams at `/overlay`
- A real shop, a public pricing page and one admin panel for content, products and payments
- Persian (RTL) and English, or only one of them
- No server, no database to run, no build step. The free Cloudflare plan is enough.

## What is on the site

The home page is the personal link page: a 2×2 page menu (projects, writing, shop, Daramet shop) plus one full-width **Pricing & payment** link, so people do not need an agent or a sitemap to find the prices. Below it are the social tiles, the latest videos and posts, the guestbook, the terminal, Snake, the visitor card, the QR code and the support card that reads Daramet.

| Path | What it is |
|---|---|
| `/` | Home page, both languages, all interactive parts |
| `/projects` | Project list from the admin panel, with `.md` and JSON twins |
| `/blog` | Writing list; each post has its own page, `.md` twin and RSS feed |
| `/shop` | Products, checkout fields, the custom-amount dialog and NoaPay payment |
| `/pricing` | Human-readable price page: what is free, what is paid, how payment works, short FAQ |
| `/entities` | The person, the working name and the projects as readable entities |
| `/about`, `/contact`, `/privacy` | Text pages with the same shell, eyebrow and typography as the rest |
| `/admin` | Private panel for content, products, custom payments, NoaPay keys and guestbook |
| `/stats` | Private visit counts and charts |
| `/overlay` | OBS overlay for streams |
| `llms.txt`, `index.md`, `sitemap.xml`, `keywords.txt` | Machine-readable views for search engines and agents |

Every text page shares the same header, nav pills, card, type scale and mobile layout. The pricing page is built from four cards (free pages and APIs, products on this site, the Daramet shop, custom amount), a three-step payment path, the existing terms in a readable section, three short FAQs and a custom-work call to action. Its numbers and claims come from the same data the shop and payment code already use; nothing is invented for the page.

### Shop and payments

Products live in KV as `shop:v1` and are edited only at `/admin?tab=products`: name, description, price in Toman, up to eight checkout fields and a delivery mode.

- `invoice` creates a NoaPay invoice (minimum 1,000 Toman) through `/api/shop/order`.
- `redirect` sends the buy button to the product's own HTTPS page.
- `/shop?custom=1` (or the corner button) opens the arbitrary-amount dialog; its fields also come from the panel.
- `/shop2` is a permanent 301 to `/shop`.

The NoaPay API key and webhook secret are edited at `/admin?tab=payments` and stored in KV, not in this repository. The webhook is `/noapay/webhook` and checks the HMAC signature.

> Note: NoaPay payments are excluded from the v1.0.0 supported feature set and are unverified; the gateway stays disabled by default until configured and tested.

### Admin panel

`/admin` uses Basic auth with `STATS_PASSWORD` (any username, 10 characters or more). It has tabs for overview, products, custom payments, projects, posts, payments, guestbook, backup and help; `?tab=` and `?lang=fa|en` keep it usable without JavaScript. After a save, changed public URLs are submitted to IndexNow (Bing and Yandex) when a key is configured, and the Backup tab shows the last real response code from each endpoint. Restoring a backup is always preview first: the panel counts added, changed and removed projects, posts and products, asks for confirmation on a second page, and saves the current state so it can be downloaded with `/admin/content.json?previous=1`.

### SEO, structured data and keyword coverage

The site has a sitemap, `robots.txt`, `llms.txt`, `index.md`, per-page `.md` twins, a schema map, JSON-LD, an OpenAPI document and an agent card. `/entities`, `/entities.md` and `/keywords.txt` are generated from one source, [`src/lexicon.js`](src/lexicon.js): 1,157 unique terms across 17 topic groups and 5 entities (the person, DevParsi, GAMAG, Argneshin and Roorast), including Persian and English spellings.

What was actually done with those words, what was not, and every term are in [docs/keywords.md](docs/keywords.md). The short honest version: the terms are used in visible copy, entity pages, structured data and machine-readable files; no ranking, Search Console coverage or third-party placement is claimed here.

## Documentation

| File | Language | Contents |
|---|---|---|
| [README.md](README.md) | English | This file |
| [README.fa.md](README.fa.md) | فارسی | همین راهنما |
| [AGENTS.md](AGENTS.md) | English | Notes for AI coding tools working on the repo |
| [docs/README.md](docs/README.md) | English | Index of the docs folder |
| [docs/README.fa.md](docs/README.fa.md) | فارسی | فهرست پوشهٔ مستندات |
| [docs/keywords.md](docs/keywords.md) | English | Every keyword group and term, and what was done with them |
| [docs/keywords.fa.md](docs/keywords.fa.md) | فارسی | همهٔ گروه‌ها و کلمه‌ها و کاری که رویشان شد |
| [docs/seo-geo-keywords.md](docs/seo-geo-keywords.md) | English | SEO/GEO implementation, schemas, page surfaces and the 22 covered categories |
| [docs/seo-geo-keywords.fa.md](docs/seo-geo-keywords.fa.md) | فارسی | پیاده‌سازی سئو/GEO، اسکیماها، سطح صفحه‌ها و ۲۲ دسته |
| [docs/screenshots.md](docs/screenshots.md) | English | Screenshot gallery and how the images were captured |
| [docs/screenshots.fa.md](docs/screenshots.fa.md) | فارسی | گالری اسکرین‌شات‌ها و روش گرفتنشان |

## Screenshots

All screenshots of this site are committed in [`screenshots/`](screenshots). The curated gallery (home, shop and pricing at 320, 390 and 1280 pixels in both languages) is in [docs/screenshots.md](docs/screenshots.md). Some files in the folder are older audit shots kept for history; the `final-*` files are the current set.

## What is verified (and what is not)

Checked on November 30, 2026 against the local Worker:

- `npm run check` and `node --check src/worker.js public/app.js` pass.
- `/`, `/shop` and `/pricing` at 320 and 390 pixels, in Persian and English: no element wider than the viewport, one `h1` per page, and the pricing link is visible and reachable from the home page and from `/shop`.
- `docs/preview-en.png` and `docs/preview-fa.png` were captured from this version.

Not verified here, and not claimed anywhere:

- NoaPay payments are **excluded from the v1.0.0 supported feature set** and remain unverified: no real NoaPay payment or webhook delivery has been tested (needs a live key and a real order). The gateway stays disabled by default and is not part of v1.0.0.
- Search Console coverage, rankings, Bing Webmaster data or any third-party mention.
- The production KV contents; a local KV starts empty, so the local shop shows its empty state.

## Set it up

### Option 1: one click (no terminal)

You need a free [Cloudflare](https://dash.cloudflare.com/sign-up) account and a [GitHub](https://github.com/signup) account.

1. Press **Deploy to Cloudflare** above and follow the page. It copies this project to your GitHub, creates the storage and puts the site online.
2. Choose a long password for `STATS_PASSWORD` when it asks.
3. Open the new repository on **your** GitHub → `site.config.js` → pencil icon → put your name, accounts and links → **Commit changes**.
4. Wait about a minute and refresh your site. Every commit is deployed again.

### Option 2: terminal

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/Argneshin/dev.git
cd dev
npm install
# edit site.config.js, then look at it on http://localhost:8787
npm run dev
# put it online (the first time it opens a Cloudflare login)
npm run check
npm run deploy
npx wrangler secret put STATS_PASSWORD
```

## Make it yours

| I want to change... | Edit |
|---|---|
| Name, texts, links, languages, colours, parts on/off | [`site.config.js`](site.config.js) |
| Logo and favicon | replace [`public/logo.png`](public) (square PNG, 512×512) |
| Image shown when the link is shared | replace [`public/og.png`](public) (1200×630) |
| Linux tips (or turn them into any other tips) | [`public/tips.js`](public/tips.js) |
| Design | [`public/style.css`](public/style.css), variables are at the top |
| Page structure | [`src/home.html`](src/home.html) |
| Behaviour in the browser | [`public/app.js`](public/app.js) |
| Server side, API, bot | [`src/worker.js`](src/worker.js) |

Add a link:

```js
links: [
  { id: "shop", label: { fa: "فروشگاه", en: "Shop" }, url: "https://example.com", icon: "store", color: "250,190,88", handle: "" }
]
```

Hide a part:

```js
sections: { snake: false, map: false }
```

Not a programmer? Give the repository to an AI coding tool (Claude Code, Cursor, ...) and say what you want. [`AGENTS.md`](AGENTS.md) explains the project to it.

### Your own domain

Cloudflare dashboard → **Workers & Pages** → your worker → **Settings** → **Domains & Routes** → **Add** → **Custom domain**.

## Secrets (all optional)

Set them in the Cloudflare dashboard (worker → **Settings** → **Variables and Secrets** → type **Secret**) or with `npx wrangler secret put NAME`. **Never write them in a file of the repository.**

| Name | What it does |
|---|---|
| `STATS_PASSWORD` | 10 characters or more. Opens the private pages `/stats`, `/admin/guestbook` and `/admin` (any username) |
| `YOUTUBE_API_KEY` | Exact subscriber count, likes and comments. Without it the public page is read |
| `GITHUB_TOKEN` | Higher GitHub limit. A token with no permissions is enough |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Bot token from [@BotFather](https://t.me/BotFather) and your own numeric id |
| `USD_TO_TOMAN` | Fallback rate. Normally it is fetched automatically |

To start the bot, set the two Telegram secrets and `STATS_PASSWORD`, then open `https://YOUR-DOMAIN/api/telegram-setup` once and log in with the password.

## Update later

Deployed with one click: in your copy, add this repository as a second remote and merge.

```bash
git remote add upstream https://github.com/Argneshin/dev.git
git fetch upstream
git merge upstream/main --allow-unrelated-histories
```

On a conflict in `site.config.js` or the images, keep your own version.

## Problems

- **The guestbook or stats do not save:** check that the worker has a KV binding named `STATS_KV` (Settings → Bindings). If not, create a KV namespace and bind it with that name.
- **Numbers are empty:** the account must be public and written without `@`. Numbers refresh every 30 minutes.
- **The support bar stays at 0:** it reads the public Daramet profile of the account in `site.config.js`; the last good reading is cached, so a short Daramet outage does not reset it to zero.
- **The page is broken after an edit:** run `npm run check`, or look at the failed check in the **Actions** tab. It is usually a missing comma or quote.

## Contributing

Ideas, fixes and translations are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Free to use and change, **not for sale**: [PolyForm Noncommercial 1.0.0](LICENSE.md) with [additional permissions](LICENSE-PERMISSIONS.md).

- ✅ Run it for yourself, your channel or your own business
- ✅ Change anything, and share your version for free with the license files kept
- ⛔ Selling it, or charging for its setup, hosting or customisation. Only DevParsi may sell it
