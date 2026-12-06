<div dir="rtl">

# کلیدواژه‌ها و پوشش موجودیت‌ها

آخرین به‌روزرسانی: ۱۵ آذر ۱۴۰۵ (۶ دسامبر ۲۰۲۶). منبع اصلی: [`src/lexicon.js`](../src/lexicon.js).

این فایل ثبت می‌کند سایت با چه کلماتی کار می‌کند و دقیقاً چه کاری رویشان انجام شده. این یک سند پوشش است، نه گزارش رتبه.

## خلاصهٔ کوتاه و صادقانه

- **1157 کلمهٔ یکتا** در یک فایل تعریف شده‌اند: **17 گروه موضوعی** و **5 موجودیت** (769 ورودی گروهی و 407 شکل نوشتاری موجودیت؛ بعد از حذف تکراری‌ها 1157 یکتا).
- این کلمه‌ها در متن دیده‌شدنی، صفحهٔ موجودیت‌ها، داده ساختاریافته (JSON-LD از نوع `DefinedTerm` و `knowsAbout`)، فایل `/keywords.txt`، `/entities.md`، `llms.txt`، `index.md` و سایت‌مپ استفاده می‌شوند.
- **هیچ رتبه‌ای ادعا نمی‌شود.** پوشش سرچ کنسول، دادهٔ Bing Webmaster، حضور در ora.ai، بک‌لینک و اشارهٔ سایت‌های دیگر در این محیط اندازه‌گیری نشده و هیچ‌جای این ریپو وعده داده نمی‌شود.
- گوگل خودش گفته تگ `meta keywords` عامل رتبه نیست. این تگ برای کامل بودن ساخته می‌شود؛ کار اصلی، محتوای دیده‌شدنی، شفافیت موجودیت و داده ساختاریافته است.
- گروه «مفاهیم معنایی و موجودیت‌ها» (موجودیت، گراف دانش، داده ساختاریافته، JSON-LD و هویت برند) به‌عنوان گروه ۱۶ به `src/lexicon.js` اضافه شد؛ پس هر ۲۲ دستهٔ خواسته‌شده پوشش داده می‌شود: ۵ موجودیت، ۱۲ موضوع فنی، عبارت‌های پرسشی، نام و تخصص، مترادف‌ها، مفاهیم معنایی و کلمات عمومی جست‌وجو.

## چه کاری انجام شد

۱. یک فهرست واحد برای شکل‌های فارسی و انگلیسی اسم شخص، نام کاری، GAMAG، Argneshin و Roorast. غلط‌های نوشتاری و شکل‌های لاتین و فارسی هم آمده‌اند تا ایجنت یا موتور جست‌وجو بتواند آن‌ها را به یک موجودیت وصل کند.
۲. صفحهٔ خوانای موجودیت‌ها در `/entities` و نسخهٔ ماشین‌خوان `/entities.md`.
۳. داده ساختاریافته: `DefinedTermSet`، `DefinedTerm`، `Person`، `knowsAbout` و پیوندهای `sameAs`، همه از همان رکوردهای موجودیت.
۴. فایل `/keywords.txt`: فهرست گروه‌بندی‌شده به متن ساده، هر گروه یک بخش.
۵. `site.config.js` شکل‌های نوشتاری اسم را از lexicon می‌خواند تا نسخهٔ دوم در پروژه نماند؛ فهرست `knowsAbout` آن یک فهرست جدا و کوچک‌تر از نام فناوری‌هاست.
۶. متن صفحه‌ها در هر دو زبان، استک و سرویس‌های واقعی را نام می‌برد (Go، Ubuntu، Cloudflare Workers، KV، ربات تلگرام، پنل VPN، وردپرس، NoaPay و دارمت) نه جمله‌های کلی.
۷. صفحهٔ قیمت حالا خانهٔ دیده‌شدنی و لینک‌شدهٔ کلمه‌های تجاری است: صفحه‌ها و APIهای رایگان، قیمت هر محصول به تومان، فاکتور NoaPay، پرداخت در دارمت، مبلغ دلخواه از ۱٬۰۰۰ تومان و کار سفارشی با دامنهٔ مشخص.

## چه کاری انجام نشد

- نه متن پنهان پر از کلیدواژه، نه کلواکینگ و نه صفحهٔ درگاه.
- نه لینک پولی، نه تبادل لینک و نه خرید اشاره.
- نه ادعای رتبه، نه ادعای نمایش در سرچ کنسول و نه ادعای ایندکس شدن آدرس در Bing یا Yandex.
- نه اندازه‌گیری ترافیک یا نرخ تبدیل. تنها بررسی‌های اندازه‌گیری‌شده، بیلد، پاسخ مسیرها و چیدمان ۳۲۰/۳۹۰ است که در README آمده.
- گروه مفاهیم معنایی فهرست مفاهیمی است که همین سایت پیاده کرده (JSON-LD، DefinedTerm، sameAs)؛ ادعای تازه‌ای نیست.

## شماره‌ها

| مورد | تعداد |
|---|---|
| کلمهٔ یکتا | 1157 |
| گروه موضوعی | 17 |
| موجودیت | 5 |
| ورودی داخل گروه‌ها | 769 |
| شکل‌های نام داخل موجودیت‌ها | 407 |

## موجودیت‌ها

| موجودیت | نقش | شکل‌های نوشتاری |
|---|---|---|
| دِو پارسی | نام کاری | 53 |
| عرشیا محبی | برنامه‌نویس | 76 |
| گمج | نام آنلاین | 144 |
| ارگنشین | تیم | 67 |
| روراست | پلتفرم | 67 |

### دِو پارسی (DevParsi)

**نقش:** نام کاری  
**نوع:** `DefinedTerm`

DevParsi نام کاری عرشیا محبی است؛ برنامه‌نویس Go و عضو تیم Argneshin. همین سایت با نام DevParsi منتشر می‌شود.

**کلمه‌ها (53):** DevParsi · DevParsie · DevParsi Official · DevParsi Developer · DevParsi Programmer · DevParsi Software Developer · DevParsi Web Developer · DevParsi Backend Developer · DevParsi Full Stack Developer · DevParsi Portfolio · DevParsi Website · DevParsi Iran · DevParsi Profile · DevParsi Dev · DevParsi Tech · DevParsi Coding · DevParsi SEO · DevParsi GEO · DevParsis · DevParsir · DevParsirs · DevParsiDev · DevParsiProgrammer · DevParsiOfficial · دِو پارسی · دِو‌پارسی · دِوپارسی · دِو پارسی رسمی · دِو پارسی برنامه نویس · دِو پارسی برنامه‌نویس · دِو پارسی توسعه دهنده · دِو پارسی توسعه‌دهنده · دِو پارسی دولوپر · دِو پارسی طراح سایت · دِو پارسی برنامه نویسی · دِو پارسی نرم افزار · دِو پارسی وب · دِو پارسی سرور · دِو پارسی بک اند · دِو پارسی فول استک · دِو پارسی گولنگ · دِو پارسی گو · دِو پارسی PHP · دِو پارسی جاوا اسکریپت · دِو پارسی تلگرام · دِو پارسی لینوکس · دِو پارسی شخصی · دِو پارسی سایت · دِو پارسی وب سایت · دِو پارسی رزومه · دِو پارسی نمونه کار · دِو پارسی پروفایل · دِو پارسی ایران

### عرشیا محبی (Arshia Mohebi)

**نقش:** برنامه‌نویس  
**نوع:** `Person`

عرشیا محبی، شناخته‌شده با نام DevParsi، برنامه‌نویس Go و عضو تیم Argneshin است. بک‌اند، ابزارهای خط فرمان، سرور Ubuntu و سرویس‌های Cloudflare Workers کار او هستند.

**کلمه‌ها (76):** Arshia · Arshiya · Arshia Mohebi · ArshiaMohebi · Arshia-Mohebi · Arshia_Mohebi · Arshia Moheby · Arshia Mohibi · Arshia Mohaby · ArshiaMohibi · ArshiaMohaby · ArshiaMohabi · ArshiyaMohebi · Arshiya Mohebi · Arshia Official · Arshia Developer · Arshia Programmer · Arshia Software Developer · Arshia Web Developer · Arshia Backend Developer · Arshia Full Stack Developer · Arshia Go Developer · Arshia Golang Developer · Arshia PHP Developer · Arshia Programmer Iran · Arshia Portfolio · Arshia Website · Arshia Profile · Arshia Code · Arshia Coding · Arshia Tech · Arshia Technology · Arshia Dev · ArshiaDev · ArshiaM · عرشیا · آرشیا · عرشیا محبی · آرشیا محبی · عرشیا‌محبی · عرشیا-محبی · عرشیامحبی · عرشیا محبی رسمی · عرشیا محبی برنامه نویس · عرشیا محبی برنامه‌نویس · عرشیا محبی توسعه دهنده · عرشیا محبی توسعه‌دهنده · عرشیا محبی دولوپر · عرشیا محبی برنامه نویس وب · عرشیا محبی برنامه نویس بک اند · عرشیا محبی برنامه نویس فول استک · عرشیا محبی توسعه نرم افزار · عرشیا محبی برنامه نویسی · عرشیا محبی طراحی سایت · عرشیا محبی گو · عرشیا محبی گولنگ · عرشیا محبی PHP · عرشیا محبی لینوکس · عرشیا محبی سرور · عرشیا محبی تلگرام · عرشیا محبی رزومه · عرشیا محبی نمونه کار · عرشیا محبی سایت · عرشیا محبی وب سایت · عرشیا محبی پروفایل · عرشیا محبی ایران · عرشیا محیبی · عرشیا موهبی · عرشیا موحبی · عرشیا محابی · عرشیا محبیی · آرشیا محیبی · آرشیا موهبی · آرشیا موحبی · آرشیا محابی · آرشیا محبیی

### گمج (Gamaj)

**نقش:** نام آنلاین  
**نوع:** `DefinedTerm`

گمج (Gamaj) یکی از نام‌های آنلاین مرتبط با DevParsi است و با شکل‌های نوشتاری گاماج، گاماژ، گمچ و گمژ هم جست‌وجو می‌شود.

**کلمه‌ها (144):** Gamaj · GAMAj · GAMAJ · gamaj · GaMaj · Ga-Maj · Ga Maj · Ga_Maj · Gamajh · Gamaaj · GamaJ · Gamaajh · Gamajj · Gamajjj · Gamaje · Gamajy · Gamajii · GamaJi · Gamaj Official · Gamaj Brand · Gamaj Iran · Gamaj Website · Gamaj Search · Gamaj Profile · Gamaj Digital · Gamaj Technology · Gamaj Programming · Gamaj Software · Gamaj Online · Gamaj Web · Gamaj Internet · Gamaj Tech · Gamaj Computer · Gamaj Code · Gamaj Coding · Gamaj Developer · Gamaj Programmer · Gamaj Name · Gamaj Persian · Gamaj Farsi · Gamaaj Official · Gamaaj Iran · Gamaaj Website · Gamaaj Digital · Gamaaj Technology · Gamaaj Programming · Gamaaj Software · Gamaaj Tech · Gamaaj Online · Gamaaj Web · Gamaaj Coding · Gamaaj Developer · Gamaaj Programmer · Gamaaj Persian · Gamaaj Farsi · گمج · گاماج · گامَج · گاماژ · گمژ · گمچ · گامچ · گمج رسمی · گمج ایران · گمج فارسی · گمج سایت · گمج وب سایت · گمج وب · گمج پروفایل · گمج برند · گمج نام · گمج سرچ · گمج جستجو · گمج گوگل · گمج اینترنت · گمج آنلاین · گمج دیجیتال · گمج تکنولوژی · گمج فناوری · گمج کامپیوتر · گمج برنامه نویسی · گمج برنامه‌نویسی · گمج کدنویسی · گمج نرم افزار · گمج نرم‌افزار · گمج تکنیک · گمج گاماج · گاماج رسمی · گاماج ایران · گاماج فارسی · گاماج سایت · گاماج وب · گاماج آنلاین · گاماج دیجیتال · گاماج فناوری · گاماج تکنولوژی · گاماج اینترنت · گاماج سرچ · گاماج گوگل · گاماج برنامه نویسی · گاماج برنامه‌نویسی · گاماج نرم افزار · گاماج نرم‌افزار · گاماج کدنویسی · گاماج کامپیوتر · گاماج تکنیک · گاماج پروفایل · گاماج برند · گاماج نام · گاماج وب سایت · گاماج وب‌سایت · گاماجی · گاماجی رسمی · گاماجی سایت · گاماجی آنلاین · گاماجی دیجیتال · گاماجی تکنولوژی · گاماجی برنامه نویسی · گاماجی نرم افزار · گاماجه · گاماژ رسمی · گاماژ ایران · گاماژ سایت · گاماژ آنلاین · گاماژ دیجیتال · گاماژ تکنولوژی · گاماژ برنامه نویسی · گاماژ نرم افزار · گمچ رسمی · گمچ ایران · گمچ سایت · گمچ آنلاین · گمچ دیجیتال · گمچ تکنولوژی · گمچ برنامه نویسی · گمچ نرم افزار · گمژ رسمی · گمژ ایران · گمژ سایت · گمژ آنلاین · گمژ دیجیتال · گمژ تکنولوژی · گمژ برنامه نویسی · گمژ نرم افزار

### ارگنشین (Argneshin)

**نقش:** تیم  
**نوع:** `Organization`

Argneshin تیمی است که عرشیا محبی در آن کار می‌کند؛ کد عمومی پروژه‌ها در سازمان گیت‌هاب Argneshin منتشر می‌شود.

**کلمه‌ها (67):** Argneshin · Arg Neshin · Arg-Neshin · Arg_Neshin · Arghneshin · Argnishin · Argnesheen · Argneshen · Argneshinn · Argnashin · Argneshan · Argnishen · Argneshin Official · Argneshin Brand · Argneshin Iran · Argneshin Website · Argneshin Online · Argneshin Digital · Argneshin Technology · Argneshin Tech · Argneshin Network · Argneshin Profile · Argneshin Search · Argneshin Farsi · Argneshin Persian · Arg Neshin Official · Argneshin team · ارگنشین · ارگ نشین · ارگ‌نشین · ارگ نشین رسمی · ارگنشین رسمی · ارگنشین ایران · ارگنشین فارسی · ارگنشین وب · ارگنشین سایت · ارگنشین وب سایت · ارگنشین آنلاین · ارگنشین دیجیتال · ارگنشین فناوری · ارگنشین تکنولوژی · ارگنشین شبکه · ارگنشین اینترنت · ارگنشین پروفایل · ارگنشین برند · ارگ نشین ایران · ارگ نشین فارسی · ارگ نشین دیجیتال · ارگ نشین تکنولوژی · ارگ نشین آنلاین · ارگ نشین وب سایت · ارگنشین سرچ · ارگنشین گوگل · ارگنشین اینترنتی · ارگنشین تکنیک · ارگنشین کامپیوتر · ارگنشین برنامه نویسی · ارگنشین نرم افزار · ارگ‌نشین رسمی · ارگ‌نشین ایران · ارگ‌نشین دیجیتال · ارگ‌نشین تکنولوژی · ارگ‌نشین آنلاین · ارگ‌نشین وب · ارگ‌نشین سایت · تیم ارگنشین · تیم Argneshin

### روراست (RooRast)

**نقش:** پلتفرم  
**نوع:** `DefinedTerm`

روراست (RooRast / RRast) پلتفرمی است که با همین هویت آنلاین شناخته می‌شود؛ این سایت یکی از سرویس‌های همان مجموعه است.

**کلمه‌ها (67):** RooRast · Roo Rast · Roo-Rast · Roo_Rast · RRast · R Rast · RoRast · Ro Rast · Ro-Rast · Roorast · RooRasst · RooRaast · RooRas · Rorast · RooRastt · RooRast Official · RooRast Brand · RooRast Iran · RooRast Website · RooRast Online · RooRast Digital · RooRast Platform · RooRast Profile · RooRast Persian · RooRast Farsi · RooRastWeb · RooRastSite · RooRastApp · RooRastOnline · Rorast Official · RRast.ir · RooRast.ir · RooRast platform · رو راست · رو‌راست · روراست · رو-راست · رو_راست · روراست رسمی · رو راست رسمی · روراست ایران · روراست فارسی · روراست آنلاین · روراست اینترنتی · روراست دیجیتال · روراست وب · روراست سایت · روراست وب سایت · روراست پلتفرم · روراست پروفایل · روراست برند · روراست سرچ · روراست گوگل · روراست شبکه · رو راست ایران · رو راست فارسی · رو راست آنلاین · رو راست اینترنتی · رو راست دیجیتال · رو راست وب · رو راست سایت · رو راست وب سایت · رو راست پلتفرم · روراستی · رو راستی · روراستی رسمی · روراستی آنلاین

## گروه‌های موضوعی

| # | گروه | Group | تعداد |
|---|---|---|---|
| 1 | برنامه‌نویسی و توسعه نرم‌افزار | Programming and software development | 42 |
| 2 | زبان‌ها و فناوری‌های برنامه‌نویسی | Languages and programming technologies | 70 |
| 3 | سرور و لینوکس | Servers and Linux | 61 |
| 4 | VPN و شبکه | VPN and networking | 50 |
| 5 | پنل VPN و نمایندگی | VPN panels and reseller systems | 39 |
| 6 | ربات تلگرام | Telegram bots | 39 |
| 7 | کلودفلر | Cloudflare | 33 |
| 8 | طراحی سایت و وردپرس | Web design and WordPress | 67 |
| 9 | فریم‌ورک‌ها و ابزارها | Frameworks and tools | 60 |
| 10 | دیتابیس | Databases | 31 |
| 11 | امنیت و بهینه‌سازی | Security and performance | 42 |
| 12 | DevOps و زیرساخت | DevOps and infrastructure | 39 |
| 13 | عبارت‌های پرسشی | Question phrases | 51 |
| 14 | نام و تخصص | Name plus specialty | 40 |
| 15 | مترادف‌ها و شکل‌های نوشتاری | Synonyms and alternate spellings | 28 |
| 16 | مفاهیم معنایی و موجودیت‌ها | Semantic concepts and entities | 35 |
| 17 | کلمات عمومی جست‌وجو | General search words | 42 |

### 1. برنامه‌نویسی و توسعه نرم‌افزار — Programming and software development

**کلمه‌ها (42):** Programming · Software Development · Software Developer · Software Engineer · Software Engineering · Programmer · Coding · Computer Programming · Application Development · Web Development · Web Developer · Web Engineering · Custom Software Development · System Development · Software Architecture · Backend Programming · Server Side Programming · API Development · API Integration · برنامه نویسی · برنامه‌نویسی · برنامه نویس · برنامه‌نویس · توسعه نرم افزار · توسعه نرم‌افزار · توسعه دهنده نرم افزار · توسعه‌دهنده نرم‌افزار · مهندسی نرم افزار · مهندسی نرم‌افزار · برنامه نویسی کامپیوتر · برنامه نویسی وب · برنامه نویسی حرفه ای · توسعه سیستم · طراحی سیستم نرم افزاری · برنامه نویسی اختصاصی · ساخت نرم افزار · توسعه اپلیکیشن · توسعه برنامه های تحت وب · معماری نرم افزار · مهندسی سیستم · برنامه نویسی سمت سرور · توسعه API

### 2. زبان‌ها و فناوری‌های برنامه‌نویسی — Languages and programming technologies

**کلمه‌ها (70):** Go · Golang · GoLang · Go Programming · Go Developer · Golang Developer · Go Programmer · Go Backend · Go Backend Developer · Go Server Programming · Golang Programming · PHP · PHP Developer · PHP Programming · PHP Backend · PHP Web Development · JavaScript · Java Script · Javascript · JS · JavaScript Developer · JavaScript Programming · Vanilla JavaScript · ECMAScript · ES6 · HTML · HTML5 · CSS · CSS3 · HTML Developer · CSS Developer · HTML CSS · Bash · Bash Script · Bash Scripting · Shell · Shell Script · Shell Scripting · Linux Shell · Command Line · CLI · زبان برنامه نویسی Go · زبان گو · گولنگ · گو لنگ · برنامه نویسی گو · برنامه نویس گو · برنامه نویس گولنگ · توسعه دهنده Go · توسعه دهنده گولنگ · برنامه نویسی PHP · برنامه نویس PHP · توسعه دهنده PHP · جاوا اسکریپت · جاوااسکریپت · جی اس · برنامه نویسی جاوا اسکریپت · برنامه نویس جاوا اسکریپت · اچ تی ام ال · سی اس اس · طراحی سایت با HTML CSS · کدنویسی HTML · کدنویسی CSS · بش · باش · شل · شل اسکریپت · بش اسکریپت · خط فرمان · ترمینال لینوکس

### 3. سرور و لینوکس — Servers and Linux

**کلمه‌ها (61):** Server · Server Administration · Server Management · Server Configuration · Server Setup · Server Development · Server Engineer · Server Architecture · Linux Server · Dedicated Server · VPS · Virtual Private Server · Cloud Server · Web Server · Application Server · Reverse Proxy · Nginx · Apache · Caddy · SSH · SFTP · FTP · DNS · TCP/IP · Linux · Ubuntu · Debian · AlmaLinux · Rocky Linux · CentOS · سرور · مدیریت سرور · ادمین سرور · برنامه نویس سرور · توسعه دهنده سرور · راه اندازی سرور · کانفیگ سرور · پیکربندی سرور · سرور لینوکس · سرور مجازی · سرور اختصاصی · سرور ابری · وب سرور · اپلیکیشن سرور · ریورس پروکسی · انجین ایکس · آپاچی · لینوکس · مدیریت لینوکس · ادمین لینوکس · دستورات لینوکس · ترمینال لینوکس · اوبونتو · اوبنتو · اوبونتو سرور · دبیان · سنت او اس · آلما لینوکس · راکی لینوکس · امنیت لینوکس · مدیریت سیستم عامل

### 4. VPN و شبکه — VPN and networking

**کلمه‌ها (50):** VPN · Virtual Private Network · VPN Server · VPN Configuration · VPN Management · VPN Infrastructure · VPN Development · VPN Protocol · VPN Connection · VPN Service · VPN Subscription · Proxy · Proxy Server · Reverse Proxy · Network Engineering · Network Administration · Network Security · Network Tunneling · Tunneling · VLESS · VMess · Trojan · Shadowsocks · Xray · Xray Core · V2Ray · WireGuard · OpenVPN · sing-box · وی پی ان · وی‌پی‌ان · فیلترشکن · سرور وی پی ان · کانفیگ وی پی ان · مدیریت وی پی ان · پروتکل وی پی ان · پروکسی · سرور پروکسی · تونل شبکه · تونلینگ · امنیت شبکه · شبکه کامپیوتری · مدیریت شبکه · کانفیگ VLESS · کانفیگ VMess · تروجان · شدوساکس · ایکس ری · وایرگارد · اوپن وی پی ان

### 5. پنل VPN و نمایندگی — VPN panels and reseller systems

**کلمه‌ها (39):** VPN Panel · VPN Management Panel · VPN Reseller Panel · VPN Reseller Management · VPN Reseller System · VPN Sales Panel · VPN Provider Panel · VPN Subscription Management · VPN User Management · VPN Account Management · Multi Panel Management · Multi Server Management · Reseller Dashboard · Reseller Automation · Reseller Wallet · Traffic Management · Bandwidth Management · Config Generator · Subscription Generator · پنل وی پی ان · پنل مدیریت وی پی ان · پنل فروش وی پی ان · پنل نمایندگی وی پی ان · پنل نمایندگی فیلترشکن · مدیریت نمایندگی VPN · سیستم مدیریت نمایندگان · مدیریت کاربران VPN · سیستم مدیریت اشتراک · مدیریت اشتراک کاربران · مدیریت حجم و ترافیک · مدیریت چند سرور · مدیریت چند پنل · مدیریت فروشندگان · ساخت کانفیگ خودکار · تولید اشتراک خودکار · سیستم کیف پول نمایندگان · مدیریت اعتبار نمایندگان · اتوماسیون فروش · اتصال پنل با API

### 6. ربات تلگرام — Telegram bots

**کلمه‌ها (39):** Telegram · Telegram Bot · Telegram Bots · Telegram Bot Development · Telegram Bot Developer · Telegram Bot Programming · Telegram Bot API · Telegram API · Telegram Webhook · Telegram Automation · Telegram Mini App · Telegram Web Apps · Telegram Integration · Telegram Business Bot · Telegram Management Bot · Telegram Admin Bot · Telegram Sales Bot · Telegram Payment Bot · Telegram Support Bot · Telegram Notification Bot · ربات تلگرام · ربات های تلگرام · ساخت ربات تلگرام · برنامه نویسی ربات تلگرام · برنامه نویس ربات تلگرام · توسعه دهنده ربات تلگرام · توسعه ربات اختصاصی · طراحی ربات تلگرام · ربات فروشگاهی · ربات مدیریتی · ربات پشتیبانی · ربات پرداخت · ربات اطلاع رسانی · ربات اتوماسیون · ربات فروش آنلاین · برنامه نویسی Telegram API · وب هوک تلگرام · مینی اپ تلگرام · اتوماسیون تلگرام

### 7. کلودفلر — Cloudflare

**کلمه‌ها (33):** Cloudflare · Cloudflare DNS · Cloudflare CDN · Cloudflare Proxy · Cloudflare Workers · Cloudflare Pages · Cloudflare Tunnel · Cloudflare SSL · Cloudflare WAF · Cloudflare Security · Cloudflare API · CDN · DNS Management · DNS Configuration · SSL Certificate · HTTPS · DDoS Protection · Web Application Firewall · کلودفلر · کلود فلر · کلودفلیر · مدیریت کلودفلر · تنظیم DNS · پروکسی کلودفلر · کلودفلر ورکرز · کلودفلر پیجز · کلودفلر تونل · گواهینامه SSL · امنیت وب · محافظت DDoS · شبکه توزیع محتوا · مدیریت DNS · اتصال دامنه به سرور

### 8. طراحی سایت و وردپرس — Web design and WordPress

**کلمه‌ها (67):** Website Design · Web Design · Website Development · Custom Website Development · Professional Website Design · Personal Website · Business Website · Corporate Website · Portfolio Website · Landing Page · Web Application · Dynamic Website · Static Website · Responsive Website · Modern Website · Website Programming · Website Coding · Website Optimization · Website Maintenance · SEO Friendly Website · WordPress · WordPress Developer · WordPress Development · WordPress Design · WordPress Theme Development · WordPress Plugin Development · WordPress Customization · WordPress Security · WordPress SEO · WooCommerce · CMS · Content Management System · طراحی سایت · طراحی وب سایت · طراحی وب · ساخت سایت · برنامه نویسی سایت · توسعه وب سایت · طراحی سایت اختصاصی · طراحی سایت حرفه ای · طراحی سایت شخصی · طراحی سایت شرکتی · طراحی سایت نمونه کار · طراحی لندینگ پیج · طراحی سایت فروشگاهی · سایت پویا · سایت داینامیک · سایت استاتیک · طراحی سایت واکنش گرا · طراحی سایت با کدنویسی · بهینه سازی سایت · پشتیبانی سایت · توسعه وب اپلیکیشن · ساخت سامانه تحت وب · وردپرس · برنامه نویس وردپرس · طراحی سایت وردپرسی · توسعه وردپرس · طراحی قالب وردپرس · برنامه نویسی افزونه · ساخت افزونه وردپرس · توسعه پلاگین · سفارشی سازی وردپرس · امنیت وردپرس · سئو وردپرس · ووکامرس · سیستم مدیریت محتوا

### 9. فریم‌ورک‌ها و ابزارها — Frameworks and tools

**کلمه‌ها (60):** Laravel · Symfony · Gin · Echo · Fiber · Chi · Node.js · Express.js · React · React.js · Vue.js · Next.js · Nuxt.js · Alpine.js · Tailwind CSS · Bootstrap · jQuery · Svelte · Angular · Django · Flask · FastAPI · Spring Boot · ASP.NET · Composer · npm · Yarn · Vite · Webpack · Git · GitHub · Docker · Redis · WebSocket · JSON · AJAX · لاراول · سیمفونی · جین · اکو · فایبر · چی · نود جی اس · اکسپرس · ری اکت · ویو · نکست جی اس · آلپاین جی اس · تیلویند · بوت استرپ · جی کوئری · اسولت · آنگولار · داجنگو · فست ای پی آی · گیت · گیت هاب · داکر · ردیس · وب سوکت

### 10. دیتابیس — Databases

**کلمه‌ها (31):** Database · SQL · MySQL · MariaDB · MongoDB · PostgreSQL · SQLite · Redis · NoSQL · Database Design · Database Management · Database Administration · Database Optimization · Database Security · Data Modeling · دیتابیس · پایگاه داده · اس کیو ال · مای اس کیو ال · ماریا دی بی · مونگو دی بی · پستگرس · اس کیو ال لایت · ردیس · دیتابیس رابطه ای · دیتابیس غیر رابطه ای · طراحی دیتابیس · مدیریت دیتابیس · بهینه سازی دیتابیس · امنیت پایگاه داده · مدل سازی داده

### 11. امنیت و بهینه‌سازی — Security and performance

**کلمه‌ها (42):** Cybersecurity · Web Security · Server Security · Application Security · API Security · Secure Coding · Secure Development · Authentication · Authorization · Access Control · RBAC · CSRF Protection · XSS Protection · SQL Injection Prevention · Rate Limiting · Encryption · Hashing · SSL · HTTPS · Security Headers · Performance Optimization · Website Speed Optimization · Server Performance · Code Optimization · امنیت سایبری · امنیت وب · امنیت سرور · امنیت اپلیکیشن · امنیت API · برنامه نویسی امن · توسعه نرم افزار امن · احراز هویت · کنترل دسترسی · مدیریت سطح دسترسی · رمزنگاری · محافظت CSRF · محافظت XSS · جلوگیری از SQL Injection · محدودیت درخواست · بهینه سازی کد · افزایش سرعت سایت · بهینه سازی سرور

### 12. DevOps و زیرساخت — DevOps and infrastructure

**کلمه‌ها (39):** DevOps · Deployment · CI/CD · Continuous Integration · Continuous Deployment · Software Deployment · Application Deployment · Server Deployment · Version Control · Git Workflow · Infrastructure Management · Automation · Monitoring · Logging · Backup Management · Cloud Infrastructure · Web Hosting · Shared Hosting · cPanel · DirectAdmin · Apache Configuration · Nginx Configuration · مدیریت انتشار · دیپلوی · استقرار نرم افزار · اتوماسیون سرور · مدیریت نسخه · گیت · گیت هاب · مدیریت زیرساخت · مانیتورینگ · مدیریت لاگ · پشتیبان گیری · زیرساخت ابری · میزبانی وب · هاست اشتراکی · سی پنل · دایرکت ادمین · مدیریت هاست و سرور

### 13. عبارت‌های پرسشی — Question phrases

**کلمه‌ها (51):** DevParsi کیست؟ · دِو پارسی کیست؟ · عرشیا محبی کیست؟ · آرشیا محبی کیست؟ · گمج چیست؟ · گاماج چیست؟ · Argneshin چیست؟ · ارگنشین چیست؟ · RooRast چیست؟ · روراست چیست؟ · برنامه نویس بک اند کیست؟ · برنامه نویس گو چه کسی است؟ · برنامه نویس گولنگ چه کسی است؟ · برنامه نویس سرور چه کاری انجام می دهد؟ · برنامه نویس فول استک کیست؟ · برنامه نویس ربات تلگرام چه می کند؟ · توسعه دهنده نرم افزار چه تخصص هایی دارد؟ · چگونه برنامه نویسی Go را یاد بگیریم؟ · چگونه سرور لینوکس راه اندازی کنیم؟ · چگونه ربات تلگرام بسازیم؟ · چگونه API طراحی کنیم؟ · چگونه پنل VPN طراحی کنیم؟ · چگونه یک وب سایت اختصاصی بسازیم؟ · تفاوت بک اند و فرانت اند چیست؟ · تفاوت برنامه نویس بک اند و فول استک چیست؟ · بهترین زبان برنامه نویسی سمت سرور چیست؟ · کاربرد زبان Go چیست؟ · کاربرد PHP چیست؟ · کاربرد JavaScript چیست؟ · چگونه سرور را امن کنیم؟ · چگونه دیتابیس طراحی کنیم؟ · Who is DevParsi? · Who is Arshia Mohebi? · What is Gamaj? · What is Argneshin? · What is RooRast? · What does a backend developer do? · What is Go programming? · What is Golang used for? · What is server-side programming? · What is full stack development? · What is backend development? · How to build a Telegram bot? · How to develop a VPN panel? · How to manage a Linux server? · How to develop a REST API? · How to build a custom website? · What is the difference between backend and frontend? · What is the best backend programming language? · How to secure a Linux server? · How to optimize a database?

### 14. نام و تخصص — Name plus specialty

**کلمه‌ها (40):** DevParsi Developer · DevParsi Programmer · DevParsi Software Engineer · DevParsi Backend Developer · DevParsi Full Stack Developer · DevParsi Go Developer · DevParsi Golang Developer · DevParsi PHP Developer · DevParsi JavaScript Developer · DevParsi Web Developer · DevParsi Server Developer · DevParsi Linux Developer · DevParsi Telegram Bot Developer · DevParsi Software Programming · DevParsi Web Programming · DevParsi Backend Programming · DevParsi Server Programming · DevParsi Portfolio · DevParsi Resume · DevParsi Profile · دِو پارسی برنامه نویس · دِو پارسی توسعه دهنده نرم افزار · دِو پارسی برنامه نویس بک اند · دِو پارسی برنامه نویس فول استک · دِو پارسی برنامه نویس گو · دِو پارسی برنامه نویس گولنگ · دِو پارسی برنامه نویس PHP · دِو پارسی برنامه نویس جاوا اسکریپت · دِو پارسی توسعه دهنده وب · دِو پارسی برنامه نویس سرور · دِو پارسی توسعه دهنده لینوکس · دِو پارسی برنامه نویس ربات تلگرام · دِو پارسی مهندس نرم افزار · دِو پارسی رزومه برنامه نویسی · دِو پارسی نمونه کار برنامه نویسی · عرشیا محبی برنامه نویس گو · عرشیا محبی برنامه نویس بک اند · عرشیا محبی توسعه دهنده نرم افزار · عرشیا محبی برنامه نویس سرور · عرشیا محبی توسعه دهنده وب

### 15. مترادف‌ها و شکل‌های نوشتاری — Synonyms and alternate spellings

**کلمه‌ها (28):** برنامه نویس = Programmer = Coder · توسعه دهنده = Developer = Dev · مهندس نرم افزار = Software Engineer · برنامه نویسی = Programming = Coding · بک اند = Backend = Back-End · فرانت اند = Frontend = Front-End · فول استک = Full Stack = Fullstack · سرور = Server · سرور مجازی = VPS = Virtual Private Server · سرور اختصاصی = Dedicated Server · پایگاه داده = Database = دیتابیس · زبان گو = Go = Golang = GoLang · جاوا اسکریپت = JavaScript = JS · اچ تی ام ال = HTML · سی اس اس = CSS · پی اچ پی = PHP · لینوکس = Linux · اوبونتو = Ubuntu = Ubunto · فیلترشکن = VPN · وی پی ان = VPN · پروکسی = Proxy · ربات تلگرام = Telegram Bot · طراحی سایت = Web Design = Website Design · توسعه وب = Web Development · کلودفلر = Cloudflare · گمج = Gamaj · گاماج = Gamaaj · دِو پارسی = DevParsi

### 16. مفاهیم معنایی و موجودیت‌ها — Semantic concepts and entities

**کلمه‌ها (35):** Entity · Entity SEO · Entity Recognition · Knowledge Graph · Knowledge Panel · Brand Entity · Personal Entity · Named Entity · Semantic Search · Semantic Web · Structured Data · Schema Markup · JSON-LD · SameAs · Knowledge Base · Brand Identity · Digital Identity · Online Identity · موجودیت · موجودیت برند · موجودیت شخصی · شناسایی موجودیت · گراف دانش · پنل دانش · جست‌وجوی معنایی · وب معنایی · داده ساختاریافته · اسکیما · جی‌سان‌ال‌دی · هویت دیجیتال · هویت آنلاین · برند شخصی دیجیتال · پایگاه دانش · نام تجاری · اعتبار برند

### 17. کلمات عمومی جست‌وجو — General search words

**کلمه‌ها (42):** Official · Official Website · Official Profile · Personal Website · Personal Brand · Portfolio · Resume · CV · Developer Portfolio · Programmer Portfolio · Software Developer Profile · Web Developer Profile · Technology · Technology Expert · Programming Expert · Professional Developer · Iranian Developer · Persian Developer · Web Technology · Server Technology · Digital Technology · رسمی · وب سایت رسمی · سایت رسمی · پروفایل رسمی · وب سایت شخصی · برند شخصی · رزومه · نمونه کار · پورتفولیو · پروفایل برنامه نویس · پروفایل توسعه دهنده · متخصص برنامه نویسی · متخصص نرم افزار · توسعه دهنده ایرانی · برنامه نویس ایرانی · تکنولوژی · فناوری · مهندسی نرم افزار · فناوری وب · فناوری سرور · تکنولوژی دیجیتال

## کلمه‌ها کجا دیده می‌شوند

| سطح | چه دارد | فایل |
|---|---|---|
| `/entities` | صفحهٔ خوانای موجودیت با نقش، توضیح و پیوندهای مرتبط | `src/worker.js` (`handleEntitiesPage`) |
| `/entities.md` | همان موجودیت‌ها به Markdown | `src/worker.js` |
| `/keywords.txt` | فهرست گروه‌بندی‌شده به متن ساده | `src/worker.js` |
| JSON-LD | `DefinedTermSet`، `DefinedTerm`، `Person`، `knowsAbout`، `sameAs` | `src/worker.js`، `site.config.js` |
| متن دیده‌شدنی | درباره، خانه، قیمت‌ها، پروژه‌ها و نوشته‌ها؛ هر دو زبان | `src/worker.js`، `src/home.html`، `site.config.js` |
| `llms.txt`، `index.md`، سایت‌مپ | توضیح و پیوندهای ماشین‌خوان سایت | `src/worker.js` |

## چطور عوضش کنی و چک کنی

۱. فقط [`src/lexicon.js`](../src/lexicon.js) را ویرایش کن؛ هرگز HTML تولیدشده را دستی تغییر نده.
۲. هر دو مقدار `fa` و `en` را نگه دار؛ سایت هر دو زبان را می‌سازد.
۳. اجرا کن:

```bash
node --check src/lexicon.js
npm run check
curl -s http://localhost:8787/keywords.txt | head
curl -s http://localhost:8787/entities | grep -c "DefinedTerm"
```

۴. اگر مسیر یا صفحهٔ تازه‌ای اضافه کردی که باید پیدا شود، `/sitemap.xml`، `/llms.txt` و فهرست `PAGES` را با هم به‌روز کن. بقیه‌اش در README آمده.

## محدودیت‌ها

تعدادهای بالا از فایل همان کامیتی است که این سند برایش نوشته شده. این کلمه‌ها نشان می‌دهند سایت چه چیزی را هدف گرفته؛ ثابت نمی‌کنند موتور جست‌وجو آن را ایندکس، رتبه‌بندی یا نمایش داده. آن بررسی‌ها جای سرچ کنسول و Bing Webmaster با مالکیت تأییدشده است و عمداً از این ریپو بیرون مانده‌اند.

</div>
