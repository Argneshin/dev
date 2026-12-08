// ────────────────────────────────────────────────────────────────
//  This is the only file you need to edit.  تنها فایلی که لازمه تغییر بدی همینه.
//
//  - Text with { fa, en } is shown in the matching language.
//  - Leave a value as "" (empty) to hide that part of the page.
//  - Never put passwords, tokens or API keys here: this file is public.
//    Those go in Cloudflare as secrets (see README).
// ────────────────────────────────────────────────────────────────
import { NAME_SPELLINGS, ALL_KEYWORDS } from "./src/lexicon.js";

export default {
  // ── Who you are ──
  name: "DevParsi", //      big title, browser tab, share preview
  shortName: "DevParsi", //  name under the icon when installed on a phone
  tagline: {
    fa: "اینجا همهٔ لینک‌ها و پروژه‌های من یک‌جا جمع شده",
    en: "All my links and projects in one place"
  },
  description: {
    fa: "لینک‌ها و پروژه‌های من",
    en: "My links and projects"
  },
  // Footer: two centered lines, the signature directly above the copyright.
  // Keep them exactly as written; they are the site's signature.
  signature: "· 𝐍𝐨 𝐌𝐚𝐠𝐢𝐜, 𝐍𝐨 𝐓𝐫𝐢𝐜𝐤𝐬, 𝐉𝐮𝐬𝐭 𝐃𝐞𝐯𝐏𝐚𝐫𝐬𝐢 & 𝐂𝐨𝐟𝐟𝐞𝐞",
  copyright: "𝐂𝐨𝐩𝐲𝐫𝐢𝐠𝐡𝐭 © 𝐀𝐫𝐠𝐧𝐞𝐬𝐡𝐢𝐧",
  cardSubtitle: "LINKS · CODE", //     line on the visitor card image
  showCredit: true, //            small "made with DevParsi" link; false removes it

  // ── Search engines (SEO) and AI answer engines (GEO) ──
  // These fill <title>, the description, hreflang, structured data (schema.org),
  // /robots.txt, /sitemap.xml and /llms.txt. Write the name the way people
  // actually search for it — that is what decides whether you get found.
  seo: {
    siteUrl: "https://dev.rrast.ir", // the real address; previews still point here
    fullName: { fa: "عرشیا محبی", en: "Arshia Mohebi" },
    jobTitle: { fa: "برنامه‌نویس Go", en: "Go developer" },
    title: {
      fa: "عرشیا محبی (DevParsi)",
      en: "Arshia Mohebi (DevParsi)"
    },
    description: {
      fa: "عرشیا محبی — DevParsi در تیم Argneshin؛ برنامه‌نویس Go روی Ubuntu و سازندهٔ سرویس‌های وب.",
      en: "Arshia Mohebi — DevParsi in the Argneshin team, Go developer on Ubuntu. Links and code projects in one place."
    },
    // Every spelling people use for you. Goes into schema.org alternateName,
    // the keyword list, and the visible "about" text below.
    names: NAME_SPELLINGS,
    keywords: ALL_KEYWORDS.slice(0, 320),
    sameAs: ["https://github.com/DevParsi", "https://github.com/Argneshin", "https://t.me/Dev_Parsi", "https://instagram.com/DevParsi"],
    // Public source repo of this site. Linked from /about, /llms.txt and the agent
    // instructions so coding agents can find AGENTS.md and the plugin manifest.
    repo: "https://github.com/Argneshin/dev",
    knowsAbout: ["Go", "Golang", "PHP", "JavaScript", "HTML", "CSS", "Bash", "Linux", "Ubuntu", "Debian", "Nginx", "SSH", "VPS", "VPN", "VLESS", "Xray", "WireGuard", "Telegram bots", "Telegram Bot API", "Cloudflare Workers", "Cloudflare", "DNS", "Docker", "Git", "GitHub", "MySQL", "PostgreSQL", "Redis", "Database design", "API design", "Web security", "Server security", "Performance optimization", "DevOps", "Web development", "WordPress", "Website design", "SEO", "GEO", "Answer engine optimization", "Reseller panels"],
// The paragraph on the page (also used by /llms.txt). Keep it factual:
    // answer engines quote these lines, so no claims you cannot back up.
    about: {
      fa: "من عرشیا محبی هستم؛ با نام کاری DevParsi و در تیم Argneshin فعالیت می‌کنم. زبان کاری اصلی‌ام Go (بک‌اند) است و برای فرانت از HTML و CSS و در حد نیاز JavaScript استفاده می‌کنم. از ۲۰۲۱ با ساخت ربات‌های تلگرام و سایت‌های تک‌صفحه و طراحی وب با وردپرس وارد برنامه‌نویسی شدم و کم‌کم رفتم سمت سرور و Go؛ بیشتر روی پروژه‌های کاربردی و سرورهای Ubuntu کار می‌کنم.",
      en: "I'm Arshia Mohebi — known as DevParsi, working in the Argneshin team. My primary language is Go (backend); for the frontend I use HTML and CSS, and JavaScript where a page needs it. I got into programming in 2021 through Telegram bots, single-page sites and WordPress work, then moved step by step to servers and Go. Most of what I build runs on Ubuntu servers."
    },
    // Shown on /about and in the Person schema. Leave a value as "" to hide it.
    email: "DevParsi@am.rrast.ir",
    location: { city: { fa: "تهران", en: "Tehran" }, country: "IR" },
    since: 2021, // year programming started: Telegram bots, one-page sites, WordPress, then Go
    // Date the pages were last changed by hand: shown on /about and in schema dateModified.
    updated: "2026-11-30",
    // IndexNow key: it is public by design (the file /<key>.txt must be readable by
    // the engines). After each publish from /admin the changed URLs are
    // sent straight to Bing and Yandex, so a new page is queued for indexing in
    // minutes without signing in to any dashboard. Any 8–128 letters, digits or
    // dashes work; this one is random. Set it to "" to turn submissions off.
    indexNowKey: "b44d496a657127a82790be0899389500",
    // Questions people (and answer engines) actually ask. Rendered on /about and
    // published as schema.org FAQPage, which is what AI Overviews quote.
    faq: [
      {
        q: { fa: "عرشیا محبی کیست؟", en: "Who is Arshia Mohebi?" },
        a: {
          fa: "عرشیا محبی با نام کاری DevParsi برنامه‌نویس Go در تیم Argneshin است. بک‌اند و ابزارهای خط فرمان می‌نویسد، سرورهای Ubuntu را راه می‌اندازد و نگه می‌دارد، و برای فرانت از HTML و CSS و در حد نیاز JavaScript استفاده می‌کند.",
          en: "Arshia Mohebi, known as DevParsi, is a Go developer in the Argneshin team. He writes backend services and command-line tools, sets up and maintains Ubuntu servers, and uses HTML, CSS and as much JavaScript as a page needs on the frontend."
        }
      },
      {
        q: { fa: "با چه زبان‌ها و ابزارهایی کار می‌کند؟", en: "Which languages and tools does he work with?" },
        a: {
          fa: "Go برای بک‌اند، HTML و CSS برای فرانت، JavaScript وقتی لازم باشد، Linux/Ubuntu برای سرور، و Cloudflare Workers برای سرویس‌های کوچک وب. همین سایت هم یک Worker است.",
          en: "Go for the backend, HTML and CSS for the frontend, JavaScript when a page needs it, Linux/Ubuntu on the server side, and Cloudflare Workers for small web services. This site is itself a Worker."
        }
      },
      {
        q: { fa: "چطور می‌شود با او تماس گرفت؟", en: "How can I contact him?" },
        a: {
          fa: "تلگرام (t.me/Dev_Parsi) سریع‌ترین راه است و ایمیل DevParsi@am.rrast.ir برای پیام‌های رسمی‌تر. ایشو و پول‌ریکوئست هم در گیت‌هاب سازمان Argneshin بررسی می‌شود.",
          en: "Telegram (t.me/Dev_Parsi) is the fastest route, and the email DevParsi@am.rrast.ir is for more formal messages. Issues and pull requests are handled on the Argneshin GitHub organisation."
        }
      },
      {
        q: { fa: "از چه سالی برنامه‌نویسی می‌کند؟", en: "Since when has he been programming?" },
        a: {
          fa: "از ۲۰۲۱ وارد برنامه‌نویسی شد؛ با ربات تلگرام، سایت‌های تک‌صفحه و طراحی وب وردپرس شروع کرد و بعد سراغ سرور و Go رفت. الان تمرکزش روی بک‌اند Go و سرورهای Linux است.",
          en: "He got into programming in 2021, starting with Telegram bots, single-page sites and WordPress, then moved to servers and Go. Today the focus is Go backends and Linux servers."
        }
      },
      {
        q: { fa: "پروژه‌هایش کجاست؟", en: "Where are his projects?" },
        a: {
          fa: "پروژه‌های عمومی در صفحهٔ /projects این سایت و در سازمان گیت‌هاب Argneshin منتشر می‌شوند. هر چه آنجا نیست، یا خصوصی است یا هنوز منتشر نشده.",
          en: "Public work is published on this site's /projects page and on the Argneshin GitHub organisation. Anything not there is either private or not published yet."
        }
      },
      {
        q: { fa: "DevParsi یعنی چه و چه کسی است؟", en: "What is DevParsi and who is it?" },
        a: {
          fa: "DevParsi نام کاری عرشیا محبی است؛ برنامه‌نویس Go در تیم Argneshin. این سایت و پروژه‌های عمومی منتشرشده زیر همین هویت، همه به یک نفر تعلق دارند.",
          en: "DevParsi is the working name of Arshia Mohebi, a Go developer in the Argneshin team. This site and the public projects published under it all belong to this one identity."
        }
      },
      {
        q: { fa: "گمج (Gamaj) چیست؟", en: "What is Gamaj?" },
        a: {
          fa: "گمج یکی از نام‌های آنلاین مرتبط با DevParsi است و با شکل‌های نوشتاری گاماج، گاماژ، گمچ و گمژ هم جست‌وجو می‌شود.",
          en: "Gamaj (گمج) is one of the online names associated with DevParsi, also written as Gamaaj, گاماج, گاماژ and گمچ."
        }
      },
      {
        q: { fa: "Argneshin و روراست چه هستند؟", en: "What are Argneshin and RooRast?" },
        a: {
          fa: "Argneshin تیمی است که عرشیا محبی در آن کار می‌کند و کد عمومی پروژه‌ها در سازمان گیت‌هاب آن منتشر می‌شود. روراست (RooRast / RRast) پلتفرمی است که همین سایت یکی از سرویس‌های آن است.",
          en: "Argneshin is the team Arshia Mohebi works in, with public code in its GitHub organisation. RooRast (روراست, also RRast) is a platform, and this site is one of its services."
        }
      },
      {
        q: { fa: "چه خدماتی ارائه می‌دهد؟", en: "What services are offered?" },
        a: {
          fa: "توسعه بک‌اند با Go، طراحی و پیاده‌سازی API، ربات تلگرام، پنل مدیریت VPN و نمایندگی، راه‌اندازی و نگهداری سرور Ubuntu، سرویس روی Cloudflare Workers و طراحی سایت. برای شرایط در تلگرام پیام بدهید.",
          en: "Go backend development, API design and implementation, Telegram bots, VPN and reseller panels, Ubuntu server setup and maintenance, Cloudflare Workers services and website design. Ask on Telegram for scope."
        }
      },
      {
        q: { fa: "آیا برای پروژهٔ جدید وقت دارد؟", en: "Is he available for new work?" },
        a: {
          fa: "در تلگرام بپرسید. برای پروژه‌های Go، ابزار خط فرمان، راه‌اندازی سرور Ubuntu و سرویس‌های Cloudflare Workers درخواست می‌پذیرد؛ شرایط و زمان‌بندی را همان‌جا صحبت می‌کنیم.",
          en: "Ask on Telegram. He takes on Go work, command-line tools, Ubuntu server setup and Cloudflare Workers services; scope and timing are discussed there."
        }
      }
    ]
  },

  // ── Languages ──
  languages: ["fa", "en"], //     ["fa"] or ["en"] for a single language (hides the switch)
  defaultLang: "fa",

  // ── Social accounts: username only, without @ or https:// ──
  // The four big tiles. "telegram", "YouTube"... are only samples: put your own, or "" to hide one.
  // Members / subscribers / stars are fetched automatically.
  social: {
    telegram: "Dev_Parsi", //    public channel username (member count)
    telegramPosts: "", // channel whose latest message is shown on the site (disabled)
    youtube: "", //        hidden
    instagram: "DevParsi",
    github: "DevParsi", //          personal GitHub
    featuredRepo: "" //       one of your GitHub repositories to show as a card, "" to hide it
  },

  // ── Any other link you want ──
  // id    : used in the address, so id "website" also works as your-site.com/website
  // icon  : code | globe | mail | chat | x | discord | linkedin | store | star
  // color : red,green,blue
  // handle: optional text with a copy button
  links: [
    { id: "website", label: { fa: "وب‌سایت", en: "Website" }, url: "https://Pages.RRast.ir", icon: "globe", color: "79,191,146", handle: "" }
  ],

  // ── Donation card ──
  donate: {
    enabled: true,
    title: { fa: "حمایت از من", en: "Support me" },
    goalName: { fa: "راه اندازی پلتفرم روراست", en: "Launch the RooRast platform" }, // fallback only; Daramet's title wins when reachable
    goal: 100000000, //            fallback goal amount; Daramet's goal wins when reachable
    currency: { fa: "تومان", en: "Toman" },
    button: { label: { fa: "حمایت", en: "Donate" }, url: "https://daramet.com/AsliCode" }, // url "" hides the button
    crypto: { label: { fa: "کریپتو ⚡", en: "Crypto ⚡" }, url: "" },
    // Daramet (daramet.com) page. All donation info (raised amount, count, goal, title)
    // is read from it; the goal/title below are fallbacks if Daramet is unreachable.
    daramet: { id: "63448", username: "AsliCode" }
  },

  // ── Turn parts of the page on / off ──
  sections: {
    videos: true, //        latest YouTube videos
    posts: false, //         latest Telegram channel posts (disabled)
    project: false, //       featured GitHub project (disabled)
    tip: true, //           Linux tip of the day (edit the tips in public/tips.js)
    guestbook: true,
    map: true, //           visitors globe
    snake: true, //         snake game with a shared leaderboard
    terminal: true,
    achievements: true,
    visitorCard: true,
    qr: true
  },

  // ── Look ──
  theme: {
    // null = colours follow the visitor's time of day.
    // For fixed colours: { a1: [47, 139, 255], a2: [139, 92, 246] }  (red, green, blue)
    accent: { a1: [79, 191, 146], a2: [165, 230, 200] }
  },
  hubCountry: "DE", //     lines on the globe fly to this country (two-letter code)
  hubLabel: "HQ",
  terminalUser: "guest", // shown as guest@devparsi in the terminal

  // ── Optional ──
  securityContact: "" //   "mailto:you@example.com" or "https://t.me/you", used in /.well-known/security.txt
};
