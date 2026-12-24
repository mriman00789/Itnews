// Daily tech news generator.
// Reads RSS feeds, writes a static Persian site into public/.
// Optional AI: set GEMINI_API_KEY to get Persian titles and summaries.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');

const MAX_ITEMS = 14;
const KEEP_DAYS = 30;
const MAX_AGE_DAYS = 3;

const FEEDS = [
  { name: 'The Verge', url: 'https://www.theverge.com/rss/index.xml' },
  { name: 'TechCrunch', url: 'https://techcrunch.com/feed/' },
  { name: 'Ars Technica', url: 'https://feeds.arstechnica.com/arstechnica/technology-lab' },
  { name: 'Engadget', url: 'https://www.engadget.com/rss.xml' },
  {
    name: 'Google News',
    url: 'https://news.google.com/rss/search?q=technology+when:1d&hl=en-US&gl=US&ceid=US:en',
  },
  { name: 'BBC Technology', url: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },
  { name: 'Wired', url: 'https://www.wired.com/feed/rss' },
];

/* ---------- helpers ---------- */

function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function text(raw = '') {
  const s = raw
    .replace(/<!\[CDATA\[/g, '')
    .replace(/\]\]>/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return decodeEntities(s);
}

function escapeHtml(s = '') {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function blocks(xml, tag) {
  const out = [];
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?</${tag}>`, 'gi');
  let m;
  while ((m = re.exec(xml)) !== null) out.push(m[0]);
  return out;
}

function tagText(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? text(m[1]) : '';
}

function normalizeLink(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    const clean = `${u.origin}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
    return clean;
  } catch {
    return (url || '').trim().toLowerCase();
  }
}

function isoDate(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: {
      'user-agent': 'TechLineDailyBot/1.0 (+https://github.com)',
      accept: 'application/rss+xml, application/xml, text/xml, */*',
    },
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

/* ---------- feed parsing ---------- */

function parseFeed(xml, source) {
  const items = [];
  const isAtom = /<feed[\s>]/i.test(xml);
  const entries = isAtom ? blocks(xml, 'entry') : blocks(xml, 'item');

  for (const entry of entries) {
    const title = tagText(entry, 'title');
    let link = isAtom ? '' : tagText(entry, 'link');
    if (!link) {
      const m = entry.match(/<link[^>]*href="([^"]+)"/i);
      link = m ? decodeEntities(m[1]) : '';
    }
    if (!title || !link) continue;

    const rawDate =
      tagText(entry, 'pubDate') ||
      tagText(entry, 'published') ||
      tagText(entry, 'updated') ||
      tagText(entry, 'dc:date');
    const published = isoDate(rawDate) || new Date().toISOString();

    const rawSummary =
      tagText(entry, 'description') ||
      tagText(entry, 'summary') ||
      tagText(entry, 'content:encoded') ||
      tagText(entry, 'content');
    // Some feeds (Google News) double-encode HTML. Clean twice.
    const summary = text(text(rawSummary)).slice(0, 320).trim();

    let image = '';
    const media =
      entry.match(/<media:content[^>]*url="([^"]+)"/i) ||
      entry.match(/<enclosure[^>]*url="([^"]+)"/i) ||
      entry.match(/<media:thumbnail[^>]*url="([^"]+)"/i);
    if (media) image = decodeEntities(media[1]);

    items.push({
      title: title.replace(/\s+-\s+[^-]+$/, (m) => (source === 'Google News' ? '' : m)).trim(),
      link,
      summary,
      image,
      source,
      published,
      id: normalizeLink(link),
    });
  }
  return items;
}

/* ---------- AI ---------- */

async function askAi(model, key, items) {
  const payload = items.map((it, i) => ({
    i,
    title: it.title,
    summary: it.summary.slice(0, 220),
    source: it.source,
  }));

  const prompt = [
    'You are the editor of a Persian technology news site.',
    'For each item, translate the title into natural Persian and write a short Persian summary of 2 sentences (max 220 characters).',
    'Be neutral and factual. Do not invent facts that are not in the input.',
    'Return ONLY a JSON array with objects: {"i": number, "title_fa": string, "summary_fa": string}.',
    '',
    JSON.stringify(payload),
  ].join('\n');

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.3, responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(45000),
    },
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
  const json = await res.json();
  const raw = json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '';
  const cleaned = raw.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const parsed = JSON.parse(cleaned);
  if (!Array.isArray(parsed)) throw new Error('AI answer is not a list');
  return parsed;
}

// Rewrites items to Persian. Tries several model names because free keys differ.
async function aiRewrite(items, key) {
  if (!key) return { ok: false, error: 'GEMINI_API_KEY is not set', model: '', count: 0 };
  if (items.length === 0) return { ok: true, error: '', model: '', count: 0 };

  const models = [
    ...new Set(
      [process.env.GEMINI_MODEL, 'gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.0-flash']
        .filter(Boolean),
    ),
  ];
  let lastErr = '';
  for (const model of models) {
    try {
      const parsed = await askAi(model, key, items);
      let count = 0;
      for (const row of parsed) {
        const item = items[row?.i];
        if (!item) continue;
        if (typeof row.title_fa === 'string' && row.title_fa.trim()) item.title = row.title_fa.trim();
        if (typeof row.summary_fa === 'string' && row.summary_fa.trim())
          item.summary = row.summary_fa.trim();
        item.translated = true;
        count += 1;
      }
      console.log(`AI: rewrote ${count} items with ${model}`);
      return { ok: true, error: '', model, count };
    } catch (err) {
      lastErr = `${model}: ${err.message}`;
      console.warn(`AI: ${lastErr}`);
    }
  }
  return { ok: false, error: lastErr.slice(0, 400), model: '', count: 0 };
}

/* ---------- page rendering ---------- */

function faParts(d, withWeekday) {
  const parts = new Intl.DateTimeFormat('fa-IR', {
    ...(withWeekday ? { weekday: 'long' } : {}),
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value || '';
  return [withWeekday ? get('weekday') : '', get('day'), get('month'), get('year')]
    .filter(Boolean)
    .join(' ');
}
const fa = (d) => faParts(d, true);
const faShort = (d) => faParts(d, false);

function card(item) {
  const initial = (item.source || '?').trim().charAt(0).toUpperCase();
  const media = item.image
    ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">`
    : `<div class="ph" aria-hidden="true">${escapeHtml(initial)}</div>`;
  return `      <article class="card">
        <div class="thumb">${media}</div>
        <div class="body">
          <span class="source">${escapeHtml(item.source)}</span>
          <h2>${escapeHtml(item.title)}</h2>
          <p>${escapeHtml(item.summary || '')}</p>
          <a class="read" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer">خواندن اصل خبر ↗</a>
        </div>
      </article>`;
}

function layout({ title, description, prefix, content, footer }) {
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="icon" href="${prefix}favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="${prefix}style.css">
</head>
<body>
  <header class="top">
    <div class="wrap">
      <a class="brand" href="${prefix}index.html">
        <span class="dot"></span>
        تک‌لاین
      </a>
      <nav>
        <a href="${prefix}index.html">امروز</a>
        <a href="${prefix}archive/index.html">آرشیو</a>
      </nav>
    </div>
  </header>
  <main class="wrap">
${content}
  </main>
  <footer class="wrap">
    <p>${footer}</p>
  </footer>
</body>
</html>
`;
}

function homePage(days) {
  const [latest, ...older] = days;
  const items = latest?.items || [];
  const cards = items.map(card).join('\n');
  const content = items.length
    ? `    <section class="hero">
      <h1>اخبار تکنولوژی، هر روز</h1>
      <p class="date">${escapeHtml(fa(new Date(latest.date)))}</p>
      <p class="lead">${escapeHtml(String(items.length))} خبر تازه از منابع معتبر دنیای فناوری، با خلاصه فارسی.</p>
    </section>

    <section class="grid">
${cards}
    </section>

${
  older.length
    ? `    <section class="older">
      <h2 class="section-title">روزهای قبل</h2>
      <ul class="daylist">
${older
  .slice(0, 8)
  .map(
    (d) =>
      `        <li><a href="archive/${escapeHtml(d.date)}.html">${escapeHtml(faShort(new Date(d.date)))}</a><span>${escapeHtml(String(d.items.length))} خبر</span></li>`,
  )
  .join('\n')}
      </ul>
    </section>`
    : ''
}`
    : `    <section class="hero">
      <h1>اخبار تکنولوژی، هر روز</h1>
      <p class="lead">هنوز خبری ثبت نشده است. اجرای بعدی اخبار را می‌آورد.</p>
    </section>`;

  return layout({
    title: 'تک‌لاین | اخبار تکنولوژی هر روز',
    description: 'خلاصه فارسی اخبار تکنولوژی جهان، هر روز به‌روز می‌شود.',
    prefix: '',
    content,
    footer: 'تک‌لاین — ساخته‌شده با فیدهای آزاد خبری و هوش مصنوعی.',
  });
}

function archivePage(day) {
  const cards = day.items.map(card).join('\n');
  return layout({
    title: `آرشیو ${faShort(new Date(day.date))} | تک‌لاین`,
    description: 'آرشیو روزانه اخبار تکنولوژی.',
    prefix: '../',
    content: `    <section class="hero small">
      <h1>آرشیو ${escapeHtml(faShort(new Date(day.date)))}</h1>
      <p class="lead"><a href="../index.html">بازگشت به صفحه امروز</a></p>
    </section>

    <section class="grid">
${cards}
    </section>`,
    footer: 'تک‌لاین — آرشیو روزانه.',
  });
}

function archiveIndex(days) {
  const rows = days
    .map(
      (d) =>
        `        <li><a href="${escapeHtml(d.date)}.html">${escapeHtml(faShort(new Date(d.date)))}</a><span>${escapeHtml(String(d.items.length))} خبر</span></li>`,
    )
    .join('\n');
  return layout({
    title: 'آرشیو | تک‌لاین',
    description: 'همه روزهای آرشیو اخبار تکنولوژی.',
    prefix: '../',
    content: `    <section class="hero small">
      <h1>آرشیو</h1>
      <p class="lead">هر روز یک صفحه، هر صفحه چند خبر.</p>
    </section>
    <ul class="daylist">
${rows}
    </ul>`,
    footer: 'تک‌لاین — آرشیو روزانه.',
  });
}

/* ---------- main ---------- */

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(path.join(DATA, file), 'utf8'));
  } catch {
    return fallback;
  }
}

function pickBalanced(items) {
  const bySource = new Map();
  for (const item of items) {
    if (!bySource.has(item.source)) bySource.set(item.source, []);
    bySource.get(item.source).push(item);
  }
  for (const list of bySource.values()) list.sort((a, b) => b.published.localeCompare(a.published));

  const out = [];
  const lists = [...bySource.values()];
  let index = 0;
  while (out.length < MAX_ITEMS && lists.some((l) => l.length > 0)) {
    for (const list of lists) {
      if (out.length >= MAX_ITEMS) break;
      const next = list[index];
      if (next) out.push(next);
    }
    index += 1;
  }
  return out;
}

async function main() {
  await mkdir(path.join(PUBLIC, 'archive'), { recursive: true });
  await mkdir(DATA, { recursive: true });

  const seen = new Set(await readJson('seen.json', []));
  const today = new Date().toISOString().slice(0, 10);
  const oldest = Date.now() - MAX_AGE_DAYS * 86400000;

  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const xml = await fetchText(feed.url);
      return parseFeed(xml, feed.name);
    }),
  );

  const fresh = [];
  const newSeen = new Set(seen);
  results.forEach((result, i) => {
    const feed = FEEDS[i];
    if (result.status === 'rejected') {
      console.warn(`feed failed: ${feed.name} (${result.reason?.message || result.reason})`);
      return;
    }
    const items = result.value;
    console.log(`feed ok: ${feed.name} (${items.length})`);
    for (const item of items) {
      if (newSeen.has(item.id)) continue;
      if (new Date(item.published).getTime() < oldest) continue;
      newSeen.add(item.id);
      fresh.push(item);
    }
  });

  const picked = pickBalanced(fresh);

  let history = await readJson('history.json', []);
  if (picked.length > 0) {
    history = history.filter((d) => d.date !== today);
    history.unshift({ date: today, items: picked });
  } else {
    console.log('no new items today, keeping the existing page');
  }
  history = history.slice(0, KEEP_DAYS);

  // Items that were saved before the AI key existed (or when the AI failed)
  // still need a Persian title and summary.
  const pending = [...picked];
  const freshIds = new Set(picked.map((it) => it.id));
  for (const day of history.slice(0, 3)) {
    for (const it of day.items) {
      if (pending.length >= 24) break;
      if (it.translated || freshIds.has(it.id)) continue;
      pending.push(it);
    }
  }
  const ai = await aiRewrite(pending, process.env.GEMINI_API_KEY);
  await writeFile(
    path.join(DATA, 'ai-status.json'),
    JSON.stringify({ checkedAt: new Date().toISOString(), pending: pending.length, ...ai }, null, 2),
  );

  await writeFile(path.join(DATA, 'history.json'), JSON.stringify(history, null, 2));
  await writeFile(path.join(DATA, 'seen.json'), JSON.stringify([...newSeen].slice(-3000), null, 2));

  await writeFile(path.join(PUBLIC, 'index.html'), homePage(history));
  for (const day of history) {
    await writeFile(path.join(PUBLIC, 'archive', `${day.date}.html`), archivePage(day));
  }
  await writeFile(path.join(PUBLIC, 'archive', 'index.html'), archiveIndex(history));
  await writeFile(path.join(PUBLIC, 'feed.xml'), rssFeed(history));
  await writeFile(path.join(PUBLIC, '.nojekyll'), '');

  console.log(`done: ${picked.length} new items, ${pending.length} AI rewrites, ${history.length} days in archive`);
}

function rssFeed(days) {
  const items = days
    .flatMap((d) => d.items.slice(0, 5))
    .slice(0, 30)
    .map(
      (item) => `    <item>
      <title>${escapeHtml(item.title)}</title>
      <link>${escapeHtml(item.link)}</link>
      <guid isPermaLink="false">${escapeHtml(item.id)}</guid>
      <pubDate>${new Date(item.published).toUTCString()}</pubDate>
      <description>${escapeHtml(item.summary || '')}</description>
      <source>${escapeHtml(item.source)}</source>
    </item>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>تک‌لاین</title>
    <link>/</link>
    <description>اخبار تکنولوژی هر روز</description>
    <language>fa</language>
${items}
  </channel>
</rss>
`;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
