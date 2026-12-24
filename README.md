# تک‌لاین — سایت خبری تکنولوژی با انتشار خودکار روزانه

هر روز صبح یک ربات، خبرهای تازه را از فیدهای RSS جمع می‌کند، با هوش مصنوعی خلاصه فارسی می‌نویسد و سایت را روی GitHub Pages منتشر می‌کند. همه‌چیز رایگان است.

## هزینه‌ها

| مورد | ابزار | هزینه |
| --- | --- | --- |
| هاست | GitHub Pages | رایگان |
| اجرای روزانه | GitHub Actions | رایگان (۲۰۰۰ دقیقه در ماه) |
| دامنه | زیردامنه رایگان `USERNAME.github.io/REPO` | رایگان |
| هوش مصنوعی | Google Gemini API (سطح رایگان) | رایگان |

تمام می‌شود: صفر تومان. اگر دامنه اختصاصی مثل `mysite.com` بخواهید، آن پول می‌خواهد (حدود سالی ۱۰ دلار). بدون آن هم سایت با آدرس رایگان بالا می‌شود.

## راه‌اندازی (۵ دقیقه)

1. در GitHub یک حساب بسازید و یک مخزن (Repository) عمومی به نام مثلاً `techline` بسازید.
2. این پروژه را در آن مخزن بگذارید (فایل‌ها را آپلود کنید یا push کنید).
3. در مخزن به **Settings → Pages → Build and deployment → Source** بروید و **GitHub Actions** را انتخاب کنید.
4. در **Settings → Actions → General** مطمئن شوید Workflow permissions روی **Read and write** است.
5. (اختیاری، برای خلاصه فارسی با هوش مصنوعی) به [Google AI Studio](https://aistudio.google.com/apikey) بروید، یک کلید رایگان Gemini بسازید و آن را در **Settings → Secrets and variables → Actions** با نام `GEMINI_API_KEY` ذخیره کنید.
6. به تب **Actions** بروید و روی **Daily tech news** و سپس **Run workflow** بزنید.

بعد از چند دقیقه سایت شما اینجا بالا می‌آید:

```
https://USERNAME.github.io/techline/
```

از این به بعد هر روز ساعت ۶:۳۰ UTC (حدود ۱۰ صبح تهران) خودکار اجرا می‌شود.

بدون کلید Gemini هم سایت کار می‌کند، ولی عنوان و متن خبر به انگلیسی می‌ماند. با کلید، همه چیز فارسی می‌شود.

## اجرای محلی

```bash
node scripts/generate.mjs   # تولید سایت در پوشه public/
node scripts/serve.mjs      # نمایش روی http://localhost:3002
```

برای تست هوش مصنوعی:

```bash
GEMINI_API_KEY=کلید_شما node scripts/generate.mjs
```

## تغییر دادن سایت

- منابع خبر: آرایه `FEEDS` در `scripts/generate.mjs`
- تعداد خبر در هر روز: `MAX_ITEMS`
- تعداد روزهای آرشیو: `KEEP_DAYS`
- ظاهر سایت: `public/style.css`
- ساعت اجرا: `cron` در `.github/workflows/daily-news.yml`

## فایل‌ها

```
scripts/generate.mjs    رباط روزانه: خواندن فید، خلاصه با AI، ساخت HTML
scripts/serve.mjs       سرور کوچک برای دیدن سایت روی سیستم خودتان
public/                 خروجی سایت (چیزی که منتشر می‌شود)
public/index.html       صفحه امروز
public/archive/         آرشیو روزهای قبل
public/feed.xml         فید RSS خود سایت
data/history.json       خبرهای روزهای قبل (برای آرشیو)
data/seen.json          لینک‌های دیده‌شده (برای جلوگیری از تکرار)
.github/workflows/      اجرای خودکار روزانه
```
