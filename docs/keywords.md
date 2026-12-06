# Keywords and entity coverage

Last updated: December 6, 2026. Source of truth: [`src/lexicon.js`](../src/lexicon.js).

This file records the words the site works with and what was actually done with them. It is a coverage document, not a ranking report.

## Short, honest summary

- **1157 unique terms** are defined in one file, in **17 topic groups** and **5 entities** (769 group entries and 407 entity spellings; 1157 unique after deduplication).
- They are used in visible copy, the entity page, structured data (JSON-LD `DefinedTerm` / `knowsAbout`), `/keywords.txt`, `/entities.md`, `llms.txt`, `index.md` and the sitemap.
- **No ranking is claimed.** Search Console coverage, Bing Webmaster data, ora.ai presence, backlinks and third-party mentions were not measured here and are not promised anywhere in this repository.
- Google has said the `meta keywords` tag is not a ranking factor. It is still emitted for completeness; the real work is the visible content, entity clarity and structured data.
- The semantic-concepts group (entity, knowledge graph, structured data, JSON-LD, brand identity) was added to `src/lexicon.js` as group 16, so the 22 categories from the brief are now covered: 5 entities, 12 technical topics, question phrases, name-plus-specialty, synonyms, semantic concepts and general search words.

## What was done

1. One list for Persian and English spellings of the person, the working name, GAMAG, Argneshin and Roorast. Misspellings and Latin/Persian variants of the same name are included so an agent or a search engine can connect them.
2. A human-readable entity page at `/entities`, plus `/entities.md` for machines.
3. Structured data: `DefinedTermSet`, `DefinedTerm`, `Person`, `knowsAbout` and `sameAs` links, generated from the same entity records.
4. `/keywords.txt`: the grouped list in plain text, one group per section.
5. `site.config.js` reads the name spellings from the lexicon instead of keeping a second copy; its `knowsAbout` list is a separate, smaller set of stack names.
6. Page copy in both languages names the real stack and services (Go, Ubuntu, Cloudflare Workers, KV, Telegram bots, VPN panels, WordPress, NoaPay, Daramet) instead of generic filler.
7. The pricing page now gives the commercial words a visible, linked home: free pages/APIs, per-product Toman prices, NoaPay invoice, Daramet checkout, custom amount from 1,000 Toman and scoped custom work.

## What was not done

- No keyword-stuffed hidden text, cloaking or doorway pages.
- No paid links, link exchanges or bought mentions.
- No claim that a term ranks, that Search Console shows impressions, or that Bing/Yandex indexed a URL.
- No measurement of traffic or conversion. The only measured checks are the build, the route responses and the 320/390 layout described in the README.
- The semantic-concepts group is a list of the concepts this site already implements (JSON-LD, DefinedTerm, sameAs); it is not a new claim.

## Totals

| Item | Count |
|---|---|
| Unique terms | 1157 |
| Topic groups | 17 |
| Entities | 5 |
| Terms inside groups | 769 |
| Name spellings inside entities | 407 |

## Entities

| Entity | Role | Spellings |
|---|---|---|
| DevParsi | Working name | 53 |
| Arshia Mohebi | Developer | 76 |
| Gamaj | Online name | 144 |
| Argneshin | Team | 67 |
| RooRast | Platform | 67 |

### DevParsi (دِو پارسی)

**Role:** Working name  
**Type:** `DefinedTerm`

DevParsi is the working name of Arshia Mohebi, a Go developer in the Argneshin team. This site is published under DevParsi.

**Terms (53):** DevParsi · DevParsie · DevParsi Official · DevParsi Developer · DevParsi Programmer · DevParsi Software Developer · DevParsi Web Developer · DevParsi Backend Developer · DevParsi Full Stack Developer · DevParsi Portfolio · DevParsi Website · DevParsi Iran · DevParsi Profile · DevParsi Dev · DevParsi Tech · DevParsi Coding · DevParsi SEO · DevParsi GEO · DevParsis · DevParsir · DevParsirs · DevParsiDev · DevParsiProgrammer · DevParsiOfficial · دِو پارسی · دِو‌پارسی · دِوپارسی · دِو پارسی رسمی · دِو پارسی برنامه نویس · دِو پارسی برنامه‌نویس · دِو پارسی توسعه دهنده · دِو پارسی توسعه‌دهنده · دِو پارسی دولوپر · دِو پارسی طراح سایت · دِو پارسی برنامه نویسی · دِو پارسی نرم افزار · دِو پارسی وب · دِو پارسی سرور · دِو پارسی بک اند · دِو پارسی فول استک · دِو پارسی گولنگ · دِو پارسی گو · دِو پارسی PHP · دِو پارسی جاوا اسکریپت · دِو پارسی تلگرام · دِو پارسی لینوکس · دِو پارسی شخصی · دِو پارسی سایت · دِو پارسی وب سایت · دِو پارسی رزومه · دِو پارسی نمونه کار · دِو پارسی پروفایل · دِو پارسی ایران

### Arshia Mohebi (عرشیا محبی)

**Role:** Developer  
**Type:** `Person`

Arshia Mohebi, known as DevParsi, is a Go developer in the Argneshin team. His work is backend services, command-line tools, Ubuntu servers and Cloudflare Workers services.

**Terms (76):** Arshia · Arshiya · Arshia Mohebi · ArshiaMohebi · Arshia-Mohebi · Arshia_Mohebi · Arshia Moheby · Arshia Mohibi · Arshia Mohaby · ArshiaMohibi · ArshiaMohaby · ArshiaMohabi · ArshiyaMohebi · Arshiya Mohebi · Arshia Official · Arshia Developer · Arshia Programmer · Arshia Software Developer · Arshia Web Developer · Arshia Backend Developer · Arshia Full Stack Developer · Arshia Go Developer · Arshia Golang Developer · Arshia PHP Developer · Arshia Programmer Iran · Arshia Portfolio · Arshia Website · Arshia Profile · Arshia Code · Arshia Coding · Arshia Tech · Arshia Technology · Arshia Dev · ArshiaDev · ArshiaM · عرشیا · آرشیا · عرشیا محبی · آرشیا محبی · عرشیا‌محبی · عرشیا-محبی · عرشیامحبی · عرشیا محبی رسمی · عرشیا محبی برنامه نویس · عرشیا محبی برنامه‌نویس · عرشیا محبی توسعه دهنده · عرشیا محبی توسعه‌دهنده · عرشیا محبی دولوپر · عرشیا محبی برنامه نویس وب · عرشیا محبی برنامه نویس بک اند · عرشیا محبی برنامه نویس فول استک · عرشیا محبی توسعه نرم افزار · عرشیا محبی برنامه نویسی · عرشیا محبی طراحی سایت · عرشیا محبی گو · عرشیا محبی گولنگ · عرشیا محبی PHP · عرشیا محبی لینوکس · عرشیا محبی سرور · عرشیا محبی تلگرام · عرشیا محبی رزومه · عرشیا محبی نمونه کار · عرشیا محبی سایت · عرشیا محبی وب سایت · عرشیا محبی پروفایل · عرشیا محبی ایران · عرشیا محیبی · عرشیا موهبی · عرشیا موحبی · عرشیا محابی · عرشیا محبیی · آرشیا محیبی · آرشیا موهبی · آرشیا موحبی · آرشیا محابی · آرشیا محبیی

### Gamaj (گمج)

**Role:** Online name  
**Type:** `DefinedTerm`

Gamaj (گمج) is one of the online names associated with DevParsi, also searched as Gamaaj, GamaJ and other spellings.

**Terms (144):** Gamaj · GAMAj · GAMAJ · gamaj · GaMaj · Ga-Maj · Ga Maj · Ga_Maj · Gamajh · Gamaaj · GamaJ · Gamaajh · Gamajj · Gamajjj · Gamaje · Gamajy · Gamajii · GamaJi · Gamaj Official · Gamaj Brand · Gamaj Iran · Gamaj Website · Gamaj Search · Gamaj Profile · Gamaj Digital · Gamaj Technology · Gamaj Programming · Gamaj Software · Gamaj Online · Gamaj Web · Gamaj Internet · Gamaj Tech · Gamaj Computer · Gamaj Code · Gamaj Coding · Gamaj Developer · Gamaj Programmer · Gamaj Name · Gamaj Persian · Gamaj Farsi · Gamaaj Official · Gamaaj Iran · Gamaaj Website · Gamaaj Digital · Gamaaj Technology · Gamaaj Programming · Gamaaj Software · Gamaaj Tech · Gamaaj Online · Gamaaj Web · Gamaaj Coding · Gamaaj Developer · Gamaaj Programmer · Gamaaj Persian · Gamaaj Farsi · گمج · گاماج · گامَج · گاماژ · گمژ · گمچ · گامچ · گمج رسمی · گمج ایران · گمج فارسی · گمج سایت · گمج وب سایت · گمج وب · گمج پروفایل · گمج برند · گمج نام · گمج سرچ · گمج جستجو · گمج گوگل · گمج اینترنت · گمج آنلاین · گمج دیجیتال · گمج تکنولوژی · گمج فناوری · گمج کامپیوتر · گمج برنامه نویسی · گمج برنامه‌نویسی · گمج کدنویسی · گمج نرم افزار · گمج نرم‌افزار · گمج تکنیک · گمج گاماج · گاماج رسمی · گاماج ایران · گاماج فارسی · گاماج سایت · گاماج وب · گاماج آنلاین · گاماج دیجیتال · گاماج فناوری · گاماج تکنولوژی · گاماج اینترنت · گاماج سرچ · گاماج گوگل · گاماج برنامه نویسی · گاماج برنامه‌نویسی · گاماج نرم افزار · گاماج نرم‌افزار · گاماج کدنویسی · گاماج کامپیوتر · گاماج تکنیک · گاماج پروفایل · گاماج برند · گاماج نام · گاماج وب سایت · گاماج وب‌سایت · گاماجی · گاماجی رسمی · گاماجی سایت · گاماجی آنلاین · گاماجی دیجیتال · گاماجی تکنولوژی · گاماجی برنامه نویسی · گاماجی نرم افزار · گاماجه · گاماژ رسمی · گاماژ ایران · گاماژ سایت · گاماژ آنلاین · گاماژ دیجیتال · گاماژ تکنولوژی · گاماژ برنامه نویسی · گاماژ نرم افزار · گمچ رسمی · گمچ ایران · گمچ سایت · گمچ آنلاین · گمچ دیجیتال · گمچ تکنولوژی · گمچ برنامه نویسی · گمچ نرم افزار · گمژ رسمی · گمژ ایران · گمژ سایت · گمژ آنلاین · گمژ دیجیتال · گمژ تکنولوژی · گمژ برنامه نویسی · گمژ نرم افزار

### Argneshin (ارگنشین)

**Role:** Team  
**Type:** `Organization`

Argneshin is the team Arshia Mohebi works in; public project code is published in the Argneshin GitHub organisation.

**Terms (67):** Argneshin · Arg Neshin · Arg-Neshin · Arg_Neshin · Arghneshin · Argnishin · Argnesheen · Argneshen · Argneshinn · Argnashin · Argneshan · Argnishen · Argneshin Official · Argneshin Brand · Argneshin Iran · Argneshin Website · Argneshin Online · Argneshin Digital · Argneshin Technology · Argneshin Tech · Argneshin Network · Argneshin Profile · Argneshin Search · Argneshin Farsi · Argneshin Persian · Arg Neshin Official · Argneshin team · ارگنشین · ارگ نشین · ارگ‌نشین · ارگ نشین رسمی · ارگنشین رسمی · ارگنشین ایران · ارگنشین فارسی · ارگنشین وب · ارگنشین سایت · ارگنشین وب سایت · ارگنشین آنلاین · ارگنشین دیجیتال · ارگنشین فناوری · ارگنشین تکنولوژی · ارگنشین شبکه · ارگنشین اینترنت · ارگنشین پروفایل · ارگنشین برند · ارگ نشین ایران · ارگ نشین فارسی · ارگ نشین دیجیتال · ارگ نشین تکنولوژی · ارگ نشین آنلاین · ارگ نشین وب سایت · ارگنشین سرچ · ارگنشین گوگل · ارگنشین اینترنتی · ارگنشین تکنیک · ارگنشین کامپیوتر · ارگنشین برنامه نویسی · ارگنشین نرم افزار · ارگ‌نشین رسمی · ارگ‌نشین ایران · ارگ‌نشین دیجیتال · ارگ‌نشین تکنولوژی · ارگ‌نشین آنلاین · ارگ‌نشین وب · ارگ‌نشین سایت · تیم ارگنشین · تیم Argneshin

### RooRast (روراست)

**Role:** Platform  
**Type:** `DefinedTerm`

RooRast (روراست, also RRast) is a platform known by the same online identity; this site is one of its services.

**Terms (67):** RooRast · Roo Rast · Roo-Rast · Roo_Rast · RRast · R Rast · RoRast · Ro Rast · Ro-Rast · Roorast · RooRasst · RooRaast · RooRas · Rorast · RooRastt · RooRast Official · RooRast Brand · RooRast Iran · RooRast Website · RooRast Online · RooRast Digital · RooRast Platform · RooRast Profile · RooRast Persian · RooRast Farsi · RooRastWeb · RooRastSite · RooRastApp · RooRastOnline · Rorast Official · RRast.ir · RooRast.ir · RooRast platform · رو راست · رو‌راست · روراست · رو-راست · رو_راست · روراست رسمی · رو راست رسمی · روراست ایران · روراست فارسی · روراست آنلاین · روراست اینترنتی · روراست دیجیتال · روراست وب · روراست سایت · روراست وب سایت · روراست پلتفرم · روراست پروفایل · روراست برند · روراست سرچ · روراست گوگل · روراست شبکه · رو راست ایران · رو راست فارسی · رو راست آنلاین · رو راست اینترنتی · رو راست دیجیتال · رو راست وب · رو راست سایت · رو راست وب سایت · رو راست پلتفرم · روراستی · رو راستی · روراستی رسمی · روراستی آنلاین

## Topic groups

| # | Group | گروه | Terms |
|---|---|---|---|
| 1 | Programming and software development | برنامه‌نویسی و توسعه نرم‌افزار | 42 |
| 2 | Languages and programming technologies | زبان‌ها و فناوری‌های برنامه‌نویسی | 70 |
| 3 | Servers and Linux | سرور و لینوکس | 61 |
| 4 | VPN and networking | VPN و شبکه | 50 |
| 5 | VPN panels and reseller systems | پنل VPN و نمایندگی | 39 |
| 6 | Telegram bots | ربات تلگرام | 39 |
| 7 | Cloudflare | کلودفلر | 33 |
| 8 | Web design and WordPress | طراحی سایت و وردپرس | 67 |
| 9 | Frameworks and tools | فریم‌ورک‌ها و ابزارها | 60 |
| 10 | Databases | دیتابیس | 31 |
| 11 | Security and performance | امنیت و بهینه‌سازی | 42 |
| 12 | DevOps and infrastructure | DevOps و زیرساخت | 39 |
| 13 | Question phrases | عبارت‌های پرسشی | 51 |
| 14 | Name plus specialty | نام و تخصص | 40 |
| 15 | Synonyms and alternate spellings | مترادف‌ها و شکل‌های نوشتاری | 28 |
| 16 | Semantic concepts and entities | مفاهیم معنایی و موجودیت‌ها | 35 |
| 17 | General search words | کلمات عمومی جست‌وجو | 42 |

### 1. Programming and software development — برنامه‌نویسی و توسعه نرم‌افزار

**Terms (42):** Programming · Software Development · Software Developer · Software Engineer · Software Engineering · Programmer · Coding · Computer Programming · Application Development · Web Development · Web Developer · Web Engineering · Custom Software Development · System Development · Software Architecture · Backend Programming · Server Side Programming · API Development · API Integration · برنامه نویسی · برنامه‌نویسی · برنامه نویس · برنامه‌نویس · توسعه نرم افزار · توسعه نرم‌افزار · توسعه دهنده نرم افزار · توسعه‌دهنده نرم‌افزار · مهندسی نرم افزار · مهندسی نرم‌افزار · برنامه نویسی کامپیوتر · برنامه نویسی وب · برنامه نویسی حرفه ای · توسعه سیستم · طراحی سیستم نرم افزاری · برنامه نویسی اختصاصی · ساخت نرم افزار · توسعه اپلیکیشن · توسعه برنامه های تحت وب · معماری نرم افزار · مهندسی سیستم · برنامه نویسی سمت سرور · توسعه API

### 2. Languages and programming technologies — زبان‌ها و فناوری‌های برنامه‌نویسی

**Terms (70):** Go · Golang · GoLang · Go Programming · Go Developer · Golang Developer · Go Programmer · Go Backend · Go Backend Developer · Go Server Programming · Golang Programming · PHP · PHP Developer · PHP Programming · PHP Backend · PHP Web Development · JavaScript · Java Script · Javascript · JS · JavaScript Developer · JavaScript Programming · Vanilla JavaScript · ECMAScript · ES6 · HTML · HTML5 · CSS · CSS3 · HTML Developer · CSS Developer · HTML CSS · Bash · Bash Script · Bash Scripting · Shell · Shell Script · Shell Scripting · Linux Shell · Command Line · CLI · زبان برنامه نویسی Go · زبان گو · گولنگ · گو لنگ · برنامه نویسی گو · برنامه نویس گو · برنامه نویس گولنگ · توسعه دهنده Go · توسعه دهنده گولنگ · برنامه نویسی PHP · برنامه نویس PHP · توسعه دهنده PHP · جاوا اسکریپت · جاوااسکریپت · جی اس · برنامه نویسی جاوا اسکریپت · برنامه نویس جاوا اسکریپت · اچ تی ام ال · سی اس اس · طراحی سایت با HTML CSS · کدنویسی HTML · کدنویسی CSS · بش · باش · شل · شل اسکریپت · بش اسکریپت · خط فرمان · ترمینال لینوکس

### 3. Servers and Linux — سرور و لینوکس

**Terms (61):** Server · Server Administration · Server Management · Server Configuration · Server Setup · Server Development · Server Engineer · Server Architecture · Linux Server · Dedicated Server · VPS · Virtual Private Server · Cloud Server · Web Server · Application Server · Reverse Proxy · Nginx · Apache · Caddy · SSH · SFTP · FTP · DNS · TCP/IP · Linux · Ubuntu · Debian · AlmaLinux · Rocky Linux · CentOS · سرور · مدیریت سرور · ادمین سرور · برنامه نویس سرور · توسعه دهنده سرور · راه اندازی سرور · کانفیگ سرور · پیکربندی سرور · سرور لینوکس · سرور مجازی · سرور اختصاصی · سرور ابری · وب سرور · اپلیکیشن سرور · ریورس پروکسی · انجین ایکس · آپاچی · لینوکس · مدیریت لینوکس · ادمین لینوکس · دستورات لینوکس · ترمینال لینوکس · اوبونتو · اوبنتو · اوبونتو سرور · دبیان · سنت او اس · آلما لینوکس · راکی لینوکس · امنیت لینوکس · مدیریت سیستم عامل

### 4. VPN and networking — VPN و شبکه

**Terms (50):** VPN · Virtual Private Network · VPN Server · VPN Configuration · VPN Management · VPN Infrastructure · VPN Development · VPN Protocol · VPN Connection · VPN Service · VPN Subscription · Proxy · Proxy Server · Reverse Proxy · Network Engineering · Network Administration · Network Security · Network Tunneling · Tunneling · VLESS · VMess · Trojan · Shadowsocks · Xray · Xray Core · V2Ray · WireGuard · OpenVPN · sing-box · وی پی ان · وی‌پی‌ان · فیلترشکن · سرور وی پی ان · کانفیگ وی پی ان · مدیریت وی پی ان · پروتکل وی پی ان · پروکسی · سرور پروکسی · تونل شبکه · تونلینگ · امنیت شبکه · شبکه کامپیوتری · مدیریت شبکه · کانفیگ VLESS · کانفیگ VMess · تروجان · شدوساکس · ایکس ری · وایرگارد · اوپن وی پی ان

### 5. VPN panels and reseller systems — پنل VPN و نمایندگی

**Terms (39):** VPN Panel · VPN Management Panel · VPN Reseller Panel · VPN Reseller Management · VPN Reseller System · VPN Sales Panel · VPN Provider Panel · VPN Subscription Management · VPN User Management · VPN Account Management · Multi Panel Management · Multi Server Management · Reseller Dashboard · Reseller Automation · Reseller Wallet · Traffic Management · Bandwidth Management · Config Generator · Subscription Generator · پنل وی پی ان · پنل مدیریت وی پی ان · پنل فروش وی پی ان · پنل نمایندگی وی پی ان · پنل نمایندگی فیلترشکن · مدیریت نمایندگی VPN · سیستم مدیریت نمایندگان · مدیریت کاربران VPN · سیستم مدیریت اشتراک · مدیریت اشتراک کاربران · مدیریت حجم و ترافیک · مدیریت چند سرور · مدیریت چند پنل · مدیریت فروشندگان · ساخت کانفیگ خودکار · تولید اشتراک خودکار · سیستم کیف پول نمایندگان · مدیریت اعتبار نمایندگان · اتوماسیون فروش · اتصال پنل با API

### 6. Telegram bots — ربات تلگرام

**Terms (39):** Telegram · Telegram Bot · Telegram Bots · Telegram Bot Development · Telegram Bot Developer · Telegram Bot Programming · Telegram Bot API · Telegram API · Telegram Webhook · Telegram Automation · Telegram Mini App · Telegram Web Apps · Telegram Integration · Telegram Business Bot · Telegram Management Bot · Telegram Admin Bot · Telegram Sales Bot · Telegram Payment Bot · Telegram Support Bot · Telegram Notification Bot · ربات تلگرام · ربات های تلگرام · ساخت ربات تلگرام · برنامه نویسی ربات تلگرام · برنامه نویس ربات تلگرام · توسعه دهنده ربات تلگرام · توسعه ربات اختصاصی · طراحی ربات تلگرام · ربات فروشگاهی · ربات مدیریتی · ربات پشتیبانی · ربات پرداخت · ربات اطلاع رسانی · ربات اتوماسیون · ربات فروش آنلاین · برنامه نویسی Telegram API · وب هوک تلگرام · مینی اپ تلگرام · اتوماسیون تلگرام

### 7. Cloudflare — کلودفلر

**Terms (33):** Cloudflare · Cloudflare DNS · Cloudflare CDN · Cloudflare Proxy · Cloudflare Workers · Cloudflare Pages · Cloudflare Tunnel · Cloudflare SSL · Cloudflare WAF · Cloudflare Security · Cloudflare API · CDN · DNS Management · DNS Configuration · SSL Certificate · HTTPS · DDoS Protection · Web Application Firewall · کلودفلر · کلود فلر · کلودفلیر · مدیریت کلودفلر · تنظیم DNS · پروکسی کلودفلر · کلودفلر ورکرز · کلودفلر پیجز · کلودفلر تونل · گواهینامه SSL · امنیت وب · محافظت DDoS · شبکه توزیع محتوا · مدیریت DNS · اتصال دامنه به سرور

### 8. Web design and WordPress — طراحی سایت و وردپرس

**Terms (67):** Website Design · Web Design · Website Development · Custom Website Development · Professional Website Design · Personal Website · Business Website · Corporate Website · Portfolio Website · Landing Page · Web Application · Dynamic Website · Static Website · Responsive Website · Modern Website · Website Programming · Website Coding · Website Optimization · Website Maintenance · SEO Friendly Website · WordPress · WordPress Developer · WordPress Development · WordPress Design · WordPress Theme Development · WordPress Plugin Development · WordPress Customization · WordPress Security · WordPress SEO · WooCommerce · CMS · Content Management System · طراحی سایت · طراحی وب سایت · طراحی وب · ساخت سایت · برنامه نویسی سایت · توسعه وب سایت · طراحی سایت اختصاصی · طراحی سایت حرفه ای · طراحی سایت شخصی · طراحی سایت شرکتی · طراحی سایت نمونه کار · طراحی لندینگ پیج · طراحی سایت فروشگاهی · سایت پویا · سایت داینامیک · سایت استاتیک · طراحی سایت واکنش گرا · طراحی سایت با کدنویسی · بهینه سازی سایت · پشتیبانی سایت · توسعه وب اپلیکیشن · ساخت سامانه تحت وب · وردپرس · برنامه نویس وردپرس · طراحی سایت وردپرسی · توسعه وردپرس · طراحی قالب وردپرس · برنامه نویسی افزونه · ساخت افزونه وردپرس · توسعه پلاگین · سفارشی سازی وردپرس · امنیت وردپرس · سئو وردپرس · ووکامرس · سیستم مدیریت محتوا

### 9. Frameworks and tools — فریم‌ورک‌ها و ابزارها

**Terms (60):** Laravel · Symfony · Gin · Echo · Fiber · Chi · Node.js · Express.js · React · React.js · Vue.js · Next.js · Nuxt.js · Alpine.js · Tailwind CSS · Bootstrap · jQuery · Svelte · Angular · Django · Flask · FastAPI · Spring Boot · ASP.NET · Composer · npm · Yarn · Vite · Webpack · Git · GitHub · Docker · Redis · WebSocket · JSON · AJAX · لاراول · سیمفونی · جین · اکو · فایبر · چی · نود جی اس · اکسپرس · ری اکت · ویو · نکست جی اس · آلپاین جی اس · تیلویند · بوت استرپ · جی کوئری · اسولت · آنگولار · داجنگو · فست ای پی آی · گیت · گیت هاب · داکر · ردیس · وب سوکت

### 10. Databases — دیتابیس

**Terms (31):** Database · SQL · MySQL · MariaDB · MongoDB · PostgreSQL · SQLite · Redis · NoSQL · Database Design · Database Management · Database Administration · Database Optimization · Database Security · Data Modeling · دیتابیس · پایگاه داده · اس کیو ال · مای اس کیو ال · ماریا دی بی · مونگو دی بی · پستگرس · اس کیو ال لایت · ردیس · دیتابیس رابطه ای · دیتابیس غیر رابطه ای · طراحی دیتابیس · مدیریت دیتابیس · بهینه سازی دیتابیس · امنیت پایگاه داده · مدل سازی داده

### 11. Security and performance — امنیت و بهینه‌سازی

**Terms (42):** Cybersecurity · Web Security · Server Security · Application Security · API Security · Secure Coding · Secure Development · Authentication · Authorization · Access Control · RBAC · CSRF Protection · XSS Protection · SQL Injection Prevention · Rate Limiting · Encryption · Hashing · SSL · HTTPS · Security Headers · Performance Optimization · Website Speed Optimization · Server Performance · Code Optimization · امنیت سایبری · امنیت وب · امنیت سرور · امنیت اپلیکیشن · امنیت API · برنامه نویسی امن · توسعه نرم افزار امن · احراز هویت · کنترل دسترسی · مدیریت سطح دسترسی · رمزنگاری · محافظت CSRF · محافظت XSS · جلوگیری از SQL Injection · محدودیت درخواست · بهینه سازی کد · افزایش سرعت سایت · بهینه سازی سرور

### 12. DevOps and infrastructure — DevOps و زیرساخت

**Terms (39):** DevOps · Deployment · CI/CD · Continuous Integration · Continuous Deployment · Software Deployment · Application Deployment · Server Deployment · Version Control · Git Workflow · Infrastructure Management · Automation · Monitoring · Logging · Backup Management · Cloud Infrastructure · Web Hosting · Shared Hosting · cPanel · DirectAdmin · Apache Configuration · Nginx Configuration · مدیریت انتشار · دیپلوی · استقرار نرم افزار · اتوماسیون سرور · مدیریت نسخه · گیت · گیت هاب · مدیریت زیرساخت · مانیتورینگ · مدیریت لاگ · پشتیبان گیری · زیرساخت ابری · میزبانی وب · هاست اشتراکی · سی پنل · دایرکت ادمین · مدیریت هاست و سرور

### 13. Question phrases — عبارت‌های پرسشی

**Terms (51):** DevParsi کیست؟ · دِو پارسی کیست؟ · عرشیا محبی کیست؟ · آرشیا محبی کیست؟ · گمج چیست؟ · گاماج چیست؟ · Argneshin چیست؟ · ارگنشین چیست؟ · RooRast چیست؟ · روراست چیست؟ · برنامه نویس بک اند کیست؟ · برنامه نویس گو چه کسی است؟ · برنامه نویس گولنگ چه کسی است؟ · برنامه نویس سرور چه کاری انجام می دهد؟ · برنامه نویس فول استک کیست؟ · برنامه نویس ربات تلگرام چه می کند؟ · توسعه دهنده نرم افزار چه تخصص هایی دارد؟ · چگونه برنامه نویسی Go را یاد بگیریم؟ · چگونه سرور لینوکس راه اندازی کنیم؟ · چگونه ربات تلگرام بسازیم؟ · چگونه API طراحی کنیم؟ · چگونه پنل VPN طراحی کنیم؟ · چگونه یک وب سایت اختصاصی بسازیم؟ · تفاوت بک اند و فرانت اند چیست؟ · تفاوت برنامه نویس بک اند و فول استک چیست؟ · بهترین زبان برنامه نویسی سمت سرور چیست؟ · کاربرد زبان Go چیست؟ · کاربرد PHP چیست؟ · کاربرد JavaScript چیست؟ · چگونه سرور را امن کنیم؟ · چگونه دیتابیس طراحی کنیم؟ · Who is DevParsi? · Who is Arshia Mohebi? · What is Gamaj? · What is Argneshin? · What is RooRast? · What does a backend developer do? · What is Go programming? · What is Golang used for? · What is server-side programming? · What is full stack development? · What is backend development? · How to build a Telegram bot? · How to develop a VPN panel? · How to manage a Linux server? · How to develop a REST API? · How to build a custom website? · What is the difference between backend and frontend? · What is the best backend programming language? · How to secure a Linux server? · How to optimize a database?

### 14. Name plus specialty — نام و تخصص

**Terms (40):** DevParsi Developer · DevParsi Programmer · DevParsi Software Engineer · DevParsi Backend Developer · DevParsi Full Stack Developer · DevParsi Go Developer · DevParsi Golang Developer · DevParsi PHP Developer · DevParsi JavaScript Developer · DevParsi Web Developer · DevParsi Server Developer · DevParsi Linux Developer · DevParsi Telegram Bot Developer · DevParsi Software Programming · DevParsi Web Programming · DevParsi Backend Programming · DevParsi Server Programming · DevParsi Portfolio · DevParsi Resume · DevParsi Profile · دِو پارسی برنامه نویس · دِو پارسی توسعه دهنده نرم افزار · دِو پارسی برنامه نویس بک اند · دِو پارسی برنامه نویس فول استک · دِو پارسی برنامه نویس گو · دِو پارسی برنامه نویس گولنگ · دِو پارسی برنامه نویس PHP · دِو پارسی برنامه نویس جاوا اسکریپت · دِو پارسی توسعه دهنده وب · دِو پارسی برنامه نویس سرور · دِو پارسی توسعه دهنده لینوکس · دِو پارسی برنامه نویس ربات تلگرام · دِو پارسی مهندس نرم افزار · دِو پارسی رزومه برنامه نویسی · دِو پارسی نمونه کار برنامه نویسی · عرشیا محبی برنامه نویس گو · عرشیا محبی برنامه نویس بک اند · عرشیا محبی توسعه دهنده نرم افزار · عرشیا محبی برنامه نویس سرور · عرشیا محبی توسعه دهنده وب

### 15. Synonyms and alternate spellings — مترادف‌ها و شکل‌های نوشتاری

**Terms (28):** برنامه نویس = Programmer = Coder · توسعه دهنده = Developer = Dev · مهندس نرم افزار = Software Engineer · برنامه نویسی = Programming = Coding · بک اند = Backend = Back-End · فرانت اند = Frontend = Front-End · فول استک = Full Stack = Fullstack · سرور = Server · سرور مجازی = VPS = Virtual Private Server · سرور اختصاصی = Dedicated Server · پایگاه داده = Database = دیتابیس · زبان گو = Go = Golang = GoLang · جاوا اسکریپت = JavaScript = JS · اچ تی ام ال = HTML · سی اس اس = CSS · پی اچ پی = PHP · لینوکس = Linux · اوبونتو = Ubuntu = Ubunto · فیلترشکن = VPN · وی پی ان = VPN · پروکسی = Proxy · ربات تلگرام = Telegram Bot · طراحی سایت = Web Design = Website Design · توسعه وب = Web Development · کلودفلر = Cloudflare · گمج = Gamaj · گاماج = Gamaaj · دِو پارسی = DevParsi

### 16. Semantic concepts and entities — مفاهیم معنایی و موجودیت‌ها

**Terms (35):** Entity · Entity SEO · Entity Recognition · Knowledge Graph · Knowledge Panel · Brand Entity · Personal Entity · Named Entity · Semantic Search · Semantic Web · Structured Data · Schema Markup · JSON-LD · SameAs · Knowledge Base · Brand Identity · Digital Identity · Online Identity · موجودیت · موجودیت برند · موجودیت شخصی · شناسایی موجودیت · گراف دانش · پنل دانش · جست‌وجوی معنایی · وب معنایی · داده ساختاریافته · اسکیما · جی‌سان‌ال‌دی · هویت دیجیتال · هویت آنلاین · برند شخصی دیجیتال · پایگاه دانش · نام تجاری · اعتبار برند

### 17. General search words — کلمات عمومی جست‌وجو

**Terms (42):** Official · Official Website · Official Profile · Personal Website · Personal Brand · Portfolio · Resume · CV · Developer Portfolio · Programmer Portfolio · Software Developer Profile · Web Developer Profile · Technology · Technology Expert · Programming Expert · Professional Developer · Iranian Developer · Persian Developer · Web Technology · Server Technology · Digital Technology · رسمی · وب سایت رسمی · سایت رسمی · پروفایل رسمی · وب سایت شخصی · برند شخصی · رزومه · نمونه کار · پورتفولیو · پروفایل برنامه نویس · پروفایل توسعه دهنده · متخصص برنامه نویسی · متخصص نرم افزار · توسعه دهنده ایرانی · برنامه نویس ایرانی · تکنولوژی · فناوری · مهندسی نرم افزار · فناوری وب · فناوری سرور · تکنولوژی دیجیتال

## Where the terms appear

| Surface | What it contains | File |
|---|---|---|
| `/entities` | Readable entity page with role, description and related links | `src/worker.js` (`handleEntitiesPage`) |
| `/entities.md` | Same entities as Markdown | `src/worker.js` |
| `/keywords.txt` | Grouped plain-text list | `src/worker.js` |
| JSON-LD | `DefinedTermSet`, `DefinedTerm`, `Person`, `knowsAbout`, `sameAs` | `src/worker.js`, `site.config.js` |
| Visible copy | About, home, pricing, project and post pages; both languages | `src/worker.js`, `src/home.html`, `site.config.js` |
| `llms.txt`, `index.md`, sitemap | Machine-readable site description and links | `src/worker.js` |

## How to change or check

1. Edit [`src/lexicon.js`](../src/lexicon.js), never the generated HTML by hand.
2. Keep both `fa` and `en` values; the site renders both languages.
3. Run:

```bash
node --check src/lexicon.js
npm run check
curl -s http://localhost:8787/keywords.txt | head
curl -s http://localhost:8787/entities | grep -c "DefinedTerm"
```

4. If you add a route or a page that should be discoverable, update `/sitemap.xml`, `/llms.txt` and the `PAGES` list together. The README explains the rest.

## Limits

Counts above come from the file at the commit this document was written for. The words show what the site targets; they do not prove that a search engine indexed, ranked or displayed any of them. Those checks belong in Search Console and Bing Webmaster, with a verified property, and are deliberately left out of this repository.
