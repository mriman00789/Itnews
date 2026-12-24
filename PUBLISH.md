# انتشار تک‌لاین روی گیت‌هاب — بدون فایل مخفی

مخزن شما: `github.com/mriman00789/Itnews`
آدرس سایت شما بعد از انتشار: `https://mriman00789.github.io/Itnews/`

## گام ۱ — آپلود فایل‌های معمولی

این لینک را باز کنید:

```
https://github.com/mriman00789/Itnews/upload/main
```

پوشه `upload` را در رایانه خود باز کنید. این چهار قلم را بفرستید:

- پوشه `public`
- پوشه `data`
- پوشه `scripts`
- فایل `README.md`
- فایل `package.json`

همه را انتخاب کنید و داخل کادر صفحه رها کنید (drag & drop).
بعد پایین صفحه **Commit changes** را بزنید.

هیچ فایل مخفی در این مرحله نیست.

## گام ۲ — ساخت فایل ربات (کپی و چسباندن)

این کار در سایت گیت‌هاب انجام می‌شود، پس فایل مخفی لازم نیست.

1. در مخزن به تب **Actions** بروید.
2. روی **set up a workflow yourself** بزنید. یک ویرایشگر باز می‌شود با مسیر `.github/workflows/main.yml`.
3. همه متن داخل ویرایشگر را پاک کنید.
4. متن فایل `workflow.yml` (لینکش را در چت فرستادم) را کامل کپی کنید و آنجا بچسبانید.
5. اسم فایل بالا را عوض نکنید. روی **Commit changes** بزنید. اگر پنجره تأیید باز شد، دوباره Commit بزنید.

## گام ۳ — روشن کردن سایت

1. **Settings** → **Pages**
2. در **Source** گزینه **GitHub Actions** را انتخاب کنید.
3. **Settings** → **Actions** → **General** → پایین صفحه **Workflow permissions** → **Read and write permissions** → **Save**

بدون گام ۳.۳ ربات نمی‌تواند خبر جدید را ذخیره کند.

## گام ۴ — اجرای اول

1. تب **Actions** → ستون چپ **Daily tech news**
2. **Run workflow** → **Run workflow**
3. حدود ۳ دقیقه صبر کنید. دو تیک سبز باید بیاید.
4. سایت شما اینجا بالا می‌آید: `https://mriman00789.github.io/Itnews/`

## گام ۵ — فارسی شدن خبرها (اختیاری)

1. به `https://aistudio.google.com/apikey` بروید و یک کلید رایگان بسازید.
2. **Settings** → **Secrets and variables** → **Actions** → **New repository secret**
3. Name: `GEMINI_API_KEY` — Secret: کلید → **Add secret**
4. تب Actions → **Run workflow**

## اگر گیر کردید

- اگر دکمه **set up a workflow yourself** را پیدا نکردید: **Add file** → **Create new file** → در کادر نام دقیقاً بنویسید `.github/workflows/daily-news.yml` → متن را بچسبانید → Commit.
- اگر Actions پیام تأیید نشان داد، اول **I understand my workflows, go ahead and enable them** را بزنید.
- پوشه `upload` را با خودش آپلود نکنید. فقط محتوای آن.

## کارهایی که من انجام دادم

- ساخت سایت، ربات روزانه، طراحی و فید RSS.
- حذف همه فایل‌های مخفی از پوشه آپلود.
- کوتاه کردن فایل ربات تا کپی‌کردنش راحت باشد.
- بررسی نحو اسکریپت‌ها و ساخت سایت به‌صورت محلی.

## تست نشده

- آپلود و اجرای Actions در حساب شما.
- آدرس نهایی `github.io`.
