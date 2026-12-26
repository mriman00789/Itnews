// Daily tech news generator.
// Reads RSS feeds, writes a static Persian site into public/.
// Optional AI: set GEMINI_API_KEY to get Persian titles and summaries.

import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PUBLIC = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');

const MAX_ITEMS = 24;
const KEEP_DAYS = 30;
const MAX_AGE_DAYS = 3;
const SLIDES = 10;

const SITE_URL = (process.env.SITE_URL || 'https://mriman00789.github.io/Itnews/').replace(
  /\/*$/,
  '/',
);
const SITE_NAME = 'تک‌لاین';
const SITE_DESC = 'خلاصه فارسی اخبار تکنولوژی جهان: هوش مصنوعی، موبایل، کامپیوتر، نرم‌افزار و سخت‌افزار. هر روز به‌روز می‌شود.';
const CONTACT_URL = 'https://github.com/mriman00789/Itnews/issues';

// Ads and search-console keys come from repository secrets. Without them the
// site works as before, with no ad code and no empty boxes.
const ADS_CLIENT = (process.env.ADSENSE_CLIENT || '').trim();
const ADS_SLOT = (process.env.ADSENSE_SLOT || '').trim();
const HAS_ADS = /^ca-pub-\d+$/.test(ADS_CLIENT) && /^\d+$/.test(ADS_SLOT);
const VERIFY_TAG = (process.env.GOOGLE_SITE_VERIFICATION || '').trim();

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

// Order matters: the first match wins.
const CATEGORIES = [
  {
    slug: 'ai',
    name: 'هوش مصنوعی',
    desc: 'مدل‌ها، ابزارها و خبرهای هوش مصنوعی.',
    keywords: [
      'ai ', 'ais ', 'artificial intelligence', 'openai', 'chatgpt', 'gemini', 'copilot',
      'llm', 'deepmind', 'machine learning', 'deepfake', 'anthropic', 'claude', 'midjourney',
      'stable diffusion', 'neural', 'chatbot', 'gpt',
    ],
  },
  {
    slug: 'mobile',
    name: 'موبایل',
    desc: 'گوشی، تبلت و هر چیز جیبی.',
    keywords: [
      'iphone', 'android', 'galaxy', 'pixel', 'smartphone', 'phone', 'ipad', 'tablet',
      'oneplus', 'xiaomi', 'huawei', 'samsung', 'airpods', 'wearable', 'smartwatch', 'ios',
      'smart glasses', 'glasses', 'kindle', 'kobo', 'fitbit', 'headset', 'vr', 'tablets',
    ],
  },
  {
    slug: 'hardware',
    name: 'سخت‌افزار',
    desc: 'تراشه، پردازنده، گجت و قطعات.',
    keywords: [
      'chip', 'gpu', 'cpu', 'nvidia', 'amd', 'intel', 'qualcomm', 'tsmc', 'semiconductor',
      'ssd', 'battery', 'charger', 'robot', 'drone', 'drones', 'camera sensor', 'risc-v',
      'processor', 'display panel', 'electric vehicle', 'cybercab', 'satellite', 'data center',
      'server', 'servers', 'lidar', 'sensor', 'fcc',
    ],
  },
  {
    slug: 'software',
    name: 'نرم‌افزار',
    desc: 'اپلیکیشن، سیستم‌عامل، امنیت و به‌روزرسانی.',
    keywords: [
      'app ', 'apps', 'software', 'update', 'windows', 'macos', 'linux', 'chrome', 'browser',
      'spotify', 'netflix', 'tiktok', 'instagram', 'whatsapp', 'telegram', 'google play',
      'app store', 'security', 'malware', 'ransomware', 'vpn', 'password', 'hack', 'patch',
    ],
  },
  {
    slug: 'computer',
    name: 'کامپیوتر',
    desc: 'لپ‌تاپ، رایانه رومیزی و لوازم کار.',
    keywords: [
      'laptop', 'macbook', 'desktop', 'monitor', 'keyboard', 'mouse', 'pc ', 'chromebook',
      'workstation', 'docking', 'usb-c', 'webcam', 'printer',
    ],
  },
  {
    slug: 'other',
    name: 'فناوری',
    desc: 'دیگر خبرهای دنیای فناوری.',
    keywords: [],
  },
];

const CAT_BY_SLUG = new Map(CATEGORIES.map((c) => [c.slug, c]));

const TECH_HINT =
  /(tech|\bai\b|artificial intelligence|phone|smartphone|iphone|android|\bapp|software|chip|robot|laptop|computer|cyber|data|google|apple|microsoft|\bmeta\b|amazon|nvidia|openai|tesla|samsung|startup|internet|digital|cloud|gadget|gaming|console|xbox|playstation|stream|browser|security|hack)/i;
const NOISE =
  /(invest|\betf\b|\bstocks?\b|shareholder|dividend|portfolio|worth today|earnings|market cap|nasdaq|s&p|\bbuy\b.*\bshares?\b|% off|discount code|deal of the day)/i;

// Google News mixes in press releases and finance blogs. Keep known outlets only.
const PUBLISHERS = [
  'the verge', 'techcrunch', 'ars technica', 'engadget', 'wired', 'bbc', 'reuters', 'bloomberg',
  'associated press', 'ap news', 'the new york times', 'the guardian', 'cnbc', 'financial times',
  'the wall street journal', 'venturebeat', 'mashable', 'the information', 'axios', 'npr',
  'android authority', '9to5google', '9to5mac', 'macrumors', 'gsm arena', 'gsmarena',
  "tom's hardware", 'toms hardware', 'xda developers', 'digital trends', 'cnet', 'cnn',
  'the washington post', 'nikkei', 'the register', 'zdnet', 'mit technology review',
  'the atlantic', 'time', 'forbes', 'business insider', 'stat news', 'semafor', 'rest of world',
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

const hasFa = (s = '') => /[\u0600-\u06FF]/.test(s);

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
    return `${u.origin}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return (url || '').trim().toLowerCase();
  }
}

function isoDate(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Scores every category instead of stopping at the first hit, so a phone story
// that mentions AI once still lands in "mobile".
function categorize(item) {
  const title = (item.title || '').toLowerCase();
  const body = (item.summary || '').toLowerCase();
  let best = 'other';
  let bestScore = 0;
  for (const cat of CATEGORIES) {
    if (!cat.keywords.length) continue;
    let score = 0;
    for (const kw of cat.keywords) {
      const re = new RegExp(`\\b${escapeRe(kw.trim())}\\b`, 'i');
      if (re.test(title)) score += 3;
      else if (re.test(body)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = cat.slug;
    }
  }
  return best;
}

const catOf = (item) => CAT_BY_SLUG.get(item.category || 'other') || CAT_BY_SLUG.get('other');

// Many feeds ship no picture. Read the article page for its preview image.
async function enrichImages(items) {
  const missing = items.filter((it) => !it.image).slice(0, 24);
  const queue = [...missing];
  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      try {
        const res = await fetch(item.link, {
          headers: { 'user-agent': 'Mozilla/5.0 (compatible; TechLineBot/1.0)', accept: 'text/html' },
          signal: AbortSignal.timeout(8000),
        });
        if (!res.ok) continue;
        const html = (await res.text()).slice(0, 400000);
        const m =
          html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
          html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
          html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
        if (m) item.image = decodeEntities(m[1]);
      } catch {
        /* keep the placeholder */
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  console.log(`images: ${items.filter((it) => it.image).length}/${items.length} items have a picture`);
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
    // Google News search is noisy: drop finance and non-tech stories.
    let publisher = '';
    if (source === 'Google News') {
      publisher = tagText(entry, 'source');
      const okPublisher = PUBLISHERS.some((p) => publisher.toLowerCase().includes(p));
      if (!okPublisher || NOISE.test(title) || !TECH_HINT.test(title)) continue;
    }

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
    if (!image) {
      const decoded = decodeEntities(entry);
      const m = decoded.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (m) image = m[1];
    }

    const item = {
      title: title.replace(/\s+-\s+[^-]+$/, (m) => (source === 'Google News' ? '' : m)).trim(),
      link,
      summary,
      image,
      source,
      publisher,
      published,
      id: normalizeLink(link),
    };
    item.category = categorize(item);
    items.push(item);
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
    'Pick one category for each item from: ai, mobile, hardware, software, computer, other.',
    'Return ONLY a JSON array with objects: {"i": number, "title_fa": string, "summary_fa": string, "category": string}.',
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

// Google retires model names. Ask the API which text models still work.
async function listModels(key) {
  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
      headers: { 'x-goog-api-key': key },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => String(m.name || '').replace(/^models\//, ''))
      .filter((n) => /flash|pro/i.test(n) && !/embedding|image|tts|audio|live/i.test(n))
      .sort((a, b) => {
        const score = (n) => (/latest/i.test(n) ? 100 : 0) + (/flash/i.test(n) ? 50 : 0) + (parseFloat(n.match(/(\d+(?:\.\d+)?)/)?.[1] || '0'));
        return score(b) - score(a);
      });
  } catch {
    return [];
  }
}

// Rewrites items to Persian. Tries several model names because free keys differ.
async function aiRewrite(items, key) {
  if (!key) return { ok: false, error: 'GEMINI_API_KEY is not set', model: '', count: 0 };
  if (items.length === 0) return { ok: true, error: '', model: '', count: 0 };

  const discovered = await listModels(key);
  console.log(`AI: models found: ${discovered.slice(0, 5).join(', ') || 'none'}`);
  const models = [
    ...new Set(
      [
        process.env.GEMINI_MODEL,
        ...discovered.slice(0, 4),
        'gemini-3.8-flash',
        'gemini-flash-latest',
        'gemini-2.5-flash',
      ].filter(Boolean),
    ),
  ].slice(0, 6);
  // A batch can fail on a long answer. Split it until the pieces work, so one
  // bad batch never leaves the rest of the news in English.
  async function translateChunk(model, chunk) {
    try {
      const parsed = await askAi(model, key, chunk);
      let got = 0;
      for (const row of parsed) {
        const item = chunk[row?.i];
        if (!item) continue;
        if (typeof row.title_fa === 'string' && row.title_fa.trim()) item.title = row.title_fa.trim();
        if (typeof row.summary_fa === 'string' && row.summary_fa.trim())
          item.summary = row.summary_fa.trim();
        if (typeof row.category === 'string' && CAT_BY_SLUG.has(row.category.trim()))
          item.category = row.category.trim();
        item.translated = true;
        got += 1;
      }
      return got;
    } catch (err) {
      if (chunk.length <= 1) throw err;
      const mid = Math.ceil(chunk.length / 2);
      const a = await translateChunk(model, chunk.slice(0, mid));
      const b = await translateChunk(model, chunk.slice(mid));
      return a + b;
    }
  }

  let lastErr = '';
  for (const model of models) {
    let total = 0;
    let modelErr = '';
    // Small batches keep the JSON answer complete.
    for (let start = 0; start < items.length; start += 8) {
      const chunk = items.slice(start, start + 8).filter((it) => !it.translated);
      if (!chunk.length) continue;
      try {
        total += await translateChunk(model, chunk);
      } catch (err) {
        modelErr = `${model}: ${err.message}`;
        console.warn(`AI: ${model} batch at ${start}: ${err.message}`);
      }
    }
    if (total > 0) {
      console.log(`AI: rewrote ${total} items with ${model}`);
      return { ok: !modelErr, error: modelErr.slice(0, 400), model, count: total };
    }
    lastErr = modelErr || `${model}: no answer`;
    console.warn(`AI: ${lastErr}`);
  }
  return { ok: false, error: lastErr.slice(0, 400), model: '', count: 0 };
}

/* ---------- dates ---------- */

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

/* ---------- rendering ---------- */

function thumb(item) {
  const initial = (item.source || '?').trim().charAt(0).toUpperCase();
  if (item.image) {
    return `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" loading="lazy" referrerpolicy="no-referrer">`;
  }
  return `<div class="ph" aria-hidden="true">${escapeHtml(initial)}</div>`;
}

// A stable file name for each news item, so links do not change between runs.
const slugOf = (item) =>
  createHash('sha1')
    .update(item.id || item.link || item.title || '')
    .digest('hex')
    .slice(0, 10);

const pageOf = (item, prefix = '') => `${prefix}news/${item.slug || slugOf(item)}.html`;

function card(item, prefix = '') {
  const cat = catOf(item);
  const href = escapeHtml(pageOf(item, prefix));
  return `      <article class="card">
        <a class="thumb" href="${href}">${thumb(item)}</a>
        <div class="body">
          <div class="meta">
            <a class="badge c-${cat.slug}" href="${prefix}category/${cat.slug}.html">${escapeHtml(cat.name)}</a>
            <span class="source">${escapeHtml(item.publisher || item.source)}</span>
          </div>
          <h2><a href="${href}">${escapeHtml(item.title)}</a></h2>
          <p>${escapeHtml(item.summary || '')}</p>
          <a class="read" href="${href}">خواندن خبر</a>
        </div>
      </article>`;
}

function slide(item, index) {
  const cat = catOf(item);
  return `        <a class="slide${index === 0 ? ' is-active' : ''}" href="${escapeHtml(pageOf(item))}">
          ${item.image ? `<img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" referrerpolicy="no-referrer">` : `<span class="ph big" aria-hidden="true">${escapeHtml((item.source || '?').charAt(0))}</span>`}
          <span class="slide-body">
            <span class="badge c-${cat.slug}">${escapeHtml(cat.name)}</span>
            <span class="slide-title">${escapeHtml(item.title)}</span>
            <span class="slide-source">${escapeHtml(item.publisher || item.source)}</span>
          </span>
        </a>`;
}

function carousel(items) {
  if (!items.length) return '';
  return `    <section class="carousel" data-carousel aria-label="خبرهای مهم">
      <div class="slides">
${items.map(slide).join('\n')}
      </div>
      <button class="nav prev" type="button" data-prev aria-label="اسلاید قبلی">‹</button>
      <button class="nav next" type="button" data-next aria-label="اسلاید بعدی">›</button>
      <div class="dots" data-dots></div>
    </section>`;
}

function jsonLd(data) {
  return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
}

// One ad box. It stays empty until the ad account keys are set.
function adSlot(extraClass = '') {
  if (!HAS_ADS) return '';
  return `    <aside class="ad${extraClass ? ` ${extraClass}` : ''}" aria-label="تبلیغ">
      <span class="ad-label">تبلیغ</span>
      <ins class="adsbygoogle" style="display:block" data-ad-client="${escapeHtml(ADS_CLIENT)}" data-ad-slot="${escapeHtml(ADS_SLOT)}" data-ad-format="auto" data-full-width-responsive="true"></ins>
      <script>(adsbygoogle = window.adsbygoogle || []).push({});</script>
    </aside>`;
}

const siteLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: SITE_NAME,
  url: SITE_URL,
  logo: `${SITE_URL}favicon.svg`,
  sameAs: ['https://github.com/mriman00789/Itnews'],
};

function layout({
  title,
  description,
  prefix,
  content,
  canonical = '',
  ogImage = '',
  head = '',
  active = '',
  ogType = 'website',
}) {
  const navItems = [
    ['index.html', 'امروز', 'home'],
    ...CATEGORIES.map((c) => [`category/${c.slug}.html`, c.name, c.slug]),
    ['archive/index.html', 'آرشیو', 'archive'],
  ];
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="theme-color" content="#0b0d12">
  ${canonical ? `<link rel="canonical" href="${escapeHtml(canonical)}">` : ''}
  <meta property="og:type" content="${ogType}">
  <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}">
  <meta property="og:locale" content="fa_IR">
  <meta property="og:title" content="${escapeHtml(title)}">
  <meta property="og:description" content="${escapeHtml(description)}">
  ${canonical ? `<meta property="og:url" content="${escapeHtml(canonical)}">` : ''}
  ${ogImage ? `<meta property="og:image" content="${escapeHtml(ogImage)}">` : ''}
  <meta name="twitter:card" content="${ogImage ? 'summary_large_image' : 'summary'}">
  <meta name="twitter:title" content="${escapeHtml(title)}">
  <meta name="twitter:description" content="${escapeHtml(description)}">
  <link rel="icon" href="${prefix}favicon.svg" type="image/svg+xml">
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE_NAME)}" href="${prefix}feed.xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;800&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="${prefix}style.css">
${VERIFY_TAG ? `  <meta name="google-site-verification" content="${escapeHtml(VERIFY_TAG)}">\n` : ''}${HAS_ADS ? `  <meta name="google-adsense-account" content="${escapeHtml(ADS_CLIENT)}">\n  <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADS_CLIENT)}" crossorigin="anonymous"></script>\n` : ''}${jsonLd(siteLd)}
${head}
</head>
<body>
  <header class="top">
    <div class="wrap bar">
      <a class="brand" href="${prefix}index.html">
        <span class="branddot"></span>
        ${escapeHtml(SITE_NAME)}
      </a>
      <nav class="cats" aria-label="دسته‌ها">
${navItems
  .map(
    ([href, label, key]) =>
      `        <a class="${active === key ? 'on' : ''}" href="${prefix}${href}">${escapeHtml(label)}</a>`,
  )
  .join('\n')}
      </nav>
    </div>
  </header>
  <main class="wrap">
${content}
  </main>
  <footer class="wrap">
    <p>${escapeHtml(SITE_NAME)} — اخبار فناوری با خلاصه فارسی. ساخته‌شده با فیدهای آزاد خبری و هوش مصنوعی.</p>
    <p class="footlinks">
      <a href="${prefix}about.html">درباره ما</a> ·
      <a href="${prefix}privacy.html">حریم خصوصی</a> ·
      <a href="${prefix}feed.xml">خوراک RSS</a> ·
      <a href="${escapeHtml(CONTACT_URL)}" target="_blank" rel="noopener">تماس با ما</a>
    </p>
  </footer>
  <script src="${prefix}app.js" defer></script>
</body>
</html>
`;
}

function homePage(days) {
  const [latest, ...older] = days;
  const items = latest?.items || [];
  if (!items.length) {
    return layout({
      title: `${SITE_NAME} | اخبار تکنولوژی هر روز`,
      description: SITE_DESC,
      prefix: '',
      canonical: SITE_URL,
      active: 'home',
      content: `    <section class="hero">
      <h1>اخبار تکنولوژی، هر روز</h1>
      <p class="lead">هنوز خبری ثبت نشده است. اجرای بعدی اخبار را می‌آورد.</p>
    </section>`,
    });
  }

  // Slides with a real picture look better, so they come first.
  const top = [...items.filter((it) => it.image), ...items.filter((it) => !it.image)].slice(
    0,
    SLIDES,
  );
  const strip = CATEGORIES.map((cat) => {
    const list = items.filter((it) => catOf(it).slug === cat.slug).slice(0, 3);
    if (list.length < 1) return '';
    return `    <section class="strip">
      <div class="strip-head">
        <h2><a href="category/${cat.slug}.html">${escapeHtml(cat.name)}</a></h2>
        <a class="more" href="category/${cat.slug}.html">همه ${escapeHtml(cat.name)} ←</a>
      </div>
      <div class="grid three">
${list.map((it) => card(it)).join('\n')}
      </div>
    </section>`;
  })
    .filter(Boolean)
    .join('\n\n');

  const content = `    <section class="hero">
      <h1>${escapeHtml(SITE_NAME)}؛ اخبار تکنولوژی، هر روز</h1>
      <p class="date">${escapeHtml(fa(new Date(latest.date)))}</p>
    </section>

${carousel(top)}

${adSlot()}

    <section class="latest">
      <div class="strip-head">
        <h2>تازه‌ترین خبرها</h2>
        <span class="count">${escapeHtml(String(items.length))} خبر</span>
      </div>
      <div class="grid">
${items.map((it) => card(it)).join('\n')}
      </div>
    </section>

${strip}

${adSlot()}

    <section class="cats-links">
      <h2>دسته‌بندی‌ها</h2>
      <ul class="chips">
${CATEGORIES.map(
  (c) => `        <li><a class="badge c-${c.slug}" href="category/${c.slug}.html">${escapeHtml(c.name)}</a></li>`,
).join('\n')}
      </ul>
    </section>

${
  older.length
    ? `    <section class="older">
      <div class="strip-head"><h2>روزهای قبل</h2><a class="more" href="archive/index.html">آرشیو کامل ←</a></div>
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
}`;

  const ogImage = top.find((it) => it.image)?.image || '';
  return layout({
    title: `${SITE_NAME} | اخبار تکنولوژی هر روز`,
    description: SITE_DESC,
    prefix: '',
    canonical: SITE_URL,
    ogImage,
    active: 'home',
    content,
    head: jsonLd([
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: SITE_NAME,
        url: SITE_URL,
        inLanguage: 'fa',
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE_URL}archive/index.html`,
          'query-input': 'required name=term',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        itemListElement: items.map((it, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: it.link,
          name: it.title,
        })),
      },
    ]),
  });
}

function archivePage(day) {
  return layout({
    title: `آرشیو ${faShort(new Date(day.date))} | ${SITE_NAME}`,
    description: `اخبار تکنولوژی ${faShort(new Date(day.date))} با خلاصه فارسی.`,
    prefix: '../',
    canonical: `${SITE_URL}archive/${day.date}.html`,
    ogImage: day.items.find((it) => it.image)?.image || '',
    active: 'archive',
    content: `    <section class="hero small">
      <h1>آرشیو ${escapeHtml(faShort(new Date(day.date)))}</h1>
      <p class="lead"><a href="../index.html">بازگشت به صفحه امروز</a></p>
    </section>

    <section class="grid">
${day.items.map((it) => card(it, '../')).join('\n')}
    </section>`,
    head: jsonLd({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: `آرشیو ${faShort(new Date(day.date))}`,
      url: `${SITE_URL}archive/${day.date}.html`,
      inLanguage: 'fa',
    }),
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
    title: `آرشیو اخبار | ${SITE_NAME}`,
    description: 'همه روزهای آرشیو اخبار تکنولوژی.',
    prefix: '../',
    canonical: `${SITE_URL}archive/`,
    active: 'archive',
    content: `    <section class="hero small">
      <h1>آرشیو</h1>
      <p class="lead">هر روز یک صفحه، هر صفحه چند خبر.</p>
    </section>
    <ul class="daylist">
${rows}
    </ul>`,
  });
}

function categoryPage(cat, days) {
  const items = days.flatMap((d) => d.items).filter((it) => catOf(it).slug === cat.slug);
  const cards = items.map((it) => card(it, '../')).join('\n');
  return layout({
    title: `اخبار ${cat.name} | ${SITE_NAME}`,
    description: `${cat.desc} آخرین اخبار ${cat.name} با خلاصه فارسی.`,
    prefix: '../',
    canonical: `${SITE_URL}category/${cat.slug}.html`,
    ogImage: items.find((it) => it.image)?.image || '',
    active: cat.slug,
    content: `    <section class="hero small">
      <h1>اخبار ${escapeHtml(cat.name)}</h1>
      <p class="lead">${escapeHtml(cat.desc)}</p>
    </section>

${adSlot()}

    ${
      items.length
        ? `    <section class="grid">
${cards}
    </section>`
        : `    <p class="lead">هنوز خبری در این دسته ثبت نشده است.</p>`
    }`,
    head: jsonLd({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      name: `اخبار ${cat.name}`,
      url: `${SITE_URL}category/${cat.slug}.html`,
      inLanguage: 'fa',
    }),
  });
}

// One Persian page per news item: summary and picture here, source link at the end.
function newsPage(item) {
  const cat = catOf(item);
  const source = item.publisher || item.source;
  const day = String(item.published || '').slice(0, 10);
  const url = `${SITE_URL}news/${item.slug || slugOf(item)}.html`;
  const description = (item.summary || item.title).slice(0, 200);
  return layout({
    title: `${item.title} | ${SITE_NAME}`,
    description,
    prefix: '../',
    canonical: url,
    ogImage: item.image || '',
    active: cat.slug,
    ogType: 'article',
    content: `    <article class="news">
      <nav class="crumbs" aria-label="مسیر">
        <a href="../index.html">امروز</a> ‹
        <a href="../category/${cat.slug}.html">${escapeHtml(cat.name)}</a>
      </nav>
      <h1>${escapeHtml(item.title)}</h1>
      <p class="date">${escapeHtml(faShort(new Date(item.published)))} · ${escapeHtml(source)}</p>
      ${item.image ? `<figure class="news-figure"><img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title)}" referrerpolicy="no-referrer"></figure>` : ''}
      <p class="news-lead">${escapeHtml(item.summary || '')}</p>
${adSlot()}
      <p class="news-note">این صفحه خلاصه فارسی خبر است. متن کامل در سایت منبع منتشر شده است.</p>
      <p><a class="origin" href="${escapeHtml(item.link)}" target="_blank" rel="noopener noreferrer nofollow">خواندن اصل خبر در ${escapeHtml(source)} ↗</a></p>
      <p class="news-more">
        <a href="../archive/${escapeHtml(day)}.html">همه خبرهای این روز</a> ·
        <a href="../index.html">بازگشت به صفحه امروز</a>
      </p>
    </article>`,
    head: [
      `<meta property="article:published_time" content="${escapeHtml(item.published || '')}">`,
      `<meta property="article:section" content="${escapeHtml(cat.name)}">`,
      `<meta name="author" content="${escapeHtml(SITE_NAME)}">`,
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'NewsArticle',
        headline: item.title,
        description,
        url,
        mainEntityOfPage: { '@type': 'WebPage', '@id': url },
        inLanguage: 'fa',
        datePublished: item.published,
        dateModified: item.published,
        articleSection: cat.name,
        ...(item.image ? { image: [item.image] } : {}),
        isBasedOn: item.link,
        author: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
        publisher: { '@type': 'Organization', name: SITE_NAME, url: SITE_URL },
      }),
      jsonLd({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'امروز', item: SITE_URL },
          {
            '@type': 'ListItem',
            position: 2,
            name: cat.name,
            item: `${SITE_URL}category/${cat.slug}.html`,
          },
          { '@type': 'ListItem', position: 3, name: item.title, item: url },
        ],
      }),
    ].join('\n'),
  });
}

// Ad networks ask for these two pages before they approve a site.
function aboutPage() {
  return layout({
    title: `درباره ما | ${SITE_NAME}`,
    description: `درباره ${SITE_NAME}: خبرهای فناوری جهان با عنوان و خلاصه فارسی، هر روز.`,
    prefix: '',
    canonical: `${SITE_URL}about.html`,
    content: `    <section class="news">
      <nav class="crumbs" aria-label="مسیر"><a href="index.html">امروز</a> ‹ درباره ما</nav>
      <h1>درباره ${escapeHtml(SITE_NAME)}</h1>
      <p class="news-lead">${escapeHtml(SITE_NAME)} خبرهای مهم فناوری جهان را هر روز جمع می‌کند و با عنوان و خلاصه کوتاه فارسی منتشر می‌کند.</p>
      <h2>چه چیزی منتشر می‌کنیم؟</h2>
      <p>خبرهای هوش مصنوعی، موبایل، کامپیوتر، نرم‌افزار و سخت‌افزار. هر خبر یک صفحه دارد: عکس، خلاصه فارسی و لینک متن کامل در سایت منبع.</p>
      <h2>منبع خبرها کجاست؟</h2>
      <p>خبرها از فیدهای آزاد خبری گرفته می‌شوند و متن کامل در سایت اصلی منتشر شده است. ما فقط خلاصه فارسی می‌نویسیم و همیشه به منبع لینک می‌دهیم.</p>
      <h2>تماس با ما</h2>
      <p>برای گزارش خطا، پیشنهاد یا همکاری، <a href="${escapeHtml(CONTACT_URL)}" target="_blank" rel="noopener">این صفحه</a> را باز کنید.</p>
      <p class="news-more"><a href="index.html">بازگشت به صفحه امروز</a> · <a href="privacy.html">حریم خصوصی</a></p>
    </section>`,
  });
}

function privacyPage() {
  return layout({
    title: `حریم خصوصی | ${SITE_NAME}`,
    description: `سیاست حریم خصوصی ${SITE_NAME}: کوکی‌ها، تبلیغات و اطلاعات بازدیدکننده.`,
    prefix: '',
    canonical: `${SITE_URL}privacy.html`,
    content: `    <section class="news">
      <nav class="crumbs" aria-label="مسیر"><a href="index.html">امروز</a> ‹ حریم خصوصی</nav>
      <h1>حریم خصوصی</h1>
      <p class="news-note">آخرین به‌روزرسانی: ${escapeHtml(faShort(new Date()))}</p>
      <h2>چه اطلاعاتی جمع می‌کنیم؟</h2>
      <p>این سایت حساب کاربری ندارد و فرم ثبت‌نام ندارد. ما نام و ایمیل شما را نمی‌گیریم.</p>
      <h2>کوکی‌ها و تبلیغات</h2>
      <p>برای نمایش تبلیغ، از سرویس‌های تبلیغاتی مثل گوگل ادسنس استفاده می‌کنیم. این سرویس‌ها ممکن است کوکی بگذارند و بر اساس بازدیدهای شما تبلیغ نشان دهند. اگر نمی‌خواهید، کوکی‌ها را در تنظیمات مرورگر خود ببندید.</p>
      <p>سرویس تبلیغاتی گوگل ممکن است از کوکی DoubleClick برای نمایش تبلیغ مرتبط استفاده کند. جزئیات در <a href="https://policies.google.com/technologies/ads?hl=fa" target="_blank" rel="noopener nofollow">سیاست تبلیغات گوگل</a> آمده است.</p>
      <h2>فونت و عکس</h2>
      <p>فونت از گوگل فونت و بعضی عکس‌ها از سایت منبع خبر بارگذاری می‌شوند. این سرویس‌ها آدرس IP شما را می‌بینند.</p>
      <h2>لینک سایت‌های دیگر</h2>
      <p>هر خبر به سایت منبع لینک دارد. حریم خصوصی آن سایت‌ها مربوط به خودشان است.</p>
      <p class="news-more"><a href="about.html">درباره ما</a> · <a href="index.html">بازگشت به صفحه امروز</a></p>
    </section>`,
  });
}

function rssFeed(days) {
  const items = days
    .flatMap((d) => d.items.slice(0, 5))
    .slice(0, 30)
    .map(
      (item) => `    <item>
      <title>${escapeHtml(item.title)}</title>
      <link>${escapeHtml(`${SITE_URL}news/${item.slug || slugOf(item)}.html`)}</link>
      <guid isPermaLink="false">${escapeHtml(item.id)}</guid>
      <pubDate>${new Date(item.published).toUTCString()}</pubDate>
      <description>${escapeHtml(item.summary || '')}</description>
      <category>${escapeHtml(catOf(item).name)}</category>
      <source>${escapeHtml(item.source)}</source>
    </item>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeHtml(SITE_NAME)}</title>
    <link>${escapeHtml(SITE_URL)}</link>
    <description>${escapeHtml(SITE_DESC)}</description>
    <language>fa</language>
${items}
  </channel>
</rss>
`;
}

function sitemap(days) {
  const urls = [
    { loc: SITE_URL, pri: '1.0', freq: 'hourly' },
    ...CATEGORIES.map((c) => ({
      loc: `${SITE_URL}category/${c.slug}.html`,
      pri: '0.8',
      freq: 'daily',
    })),
    { loc: `${SITE_URL}archive/`, pri: '0.6', freq: 'daily' },
    { loc: `${SITE_URL}about.html`, pri: '0.3', freq: 'yearly' },
    { loc: `${SITE_URL}privacy.html`, pri: '0.3', freq: 'yearly' },
    ...days.map((d) => ({ loc: `${SITE_URL}archive/${d.date}.html`, pri: '0.7', freq: 'weekly' })),
    ...days.flatMap((d) =>
      d.items.map((it) => ({
        loc: `${SITE_URL}news/${it.slug || slugOf(it)}.html`,
        pri: '0.6',
        freq: 'monthly',
      })),
    ),
  ];
  const today = new Date().toISOString().slice(0, 10);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) =>
      `  <url><loc>${escapeHtml(u.loc)}</loc><lastmod>${today}</lastmod><changefreq>${u.freq}</changefreq><priority>${u.pri}</priority></url>`,
  )
  .join('\n')}
</urlset>
`;
}

const APP_JS = `(function () {
  var roots = document.querySelectorAll('[data-carousel]');
  for (var r = 0; r < roots.length; r++) {
    (function (root) {
      var slides = root.querySelectorAll('.slide');
      if (slides.length < 2) return;
      var dotsWrap = root.querySelector('[data-dots]');
      var index = 0;
      var timer = null;
      var dots = [];
      for (var i = 0; i < slides.length; i++) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'dot';
        b.setAttribute('aria-label', 'اسلاید ' + (i + 1));
        b.dataset.go = String(i);
        dotsWrap.appendChild(b);
        dots.push(b);
      }
      function show(n) {
        index = (n + slides.length) % slides.length;
        for (var k = 0; k < slides.length; k++) {
          slides[k].classList.toggle('is-active', k === index);
          dots[k].classList.toggle('is-active', k === index);
        }
      }
      function stop() {
        if (timer) window.clearInterval(timer);
        timer = null;
      }
      function play() {
        stop();
        timer = window.setInterval(function () { show(index + 1); }, 6000);
      }
      dotsWrap.addEventListener('click', function (e) {
        var t = e.target.closest('.dot');
        if (!t) return;
        show(Number(t.dataset.go));
        play();
      });
      root.querySelector('[data-prev]').addEventListener('click', function () { show(index - 1); play(); });
      root.querySelector('[data-next]').addEventListener('click', function () { show(index + 1); play(); });
      root.addEventListener('mouseenter', stop);
      root.addEventListener('mouseleave', play);
      root.addEventListener('touchstart', stop, { passive: true });
      root.addEventListener('touchend', play, { passive: true });
      show(0);
      play();
    })(roots[r]);
  }
})();
`;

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
  const used = new Map();
  let index = 0;
  let added = true;
  while (out.length < MAX_ITEMS && added) {
    added = false;
    for (const list of lists) {
      if (out.length >= MAX_ITEMS) break;
      const next = list[index];
      if (!next) continue;
      const count = used.get(next.source) || 0;
      if (count >= 6) continue;
      used.set(next.source, count + 1);
      out.push(next);
      added = true;
    }
    index += 1;
  }
  return out;
}

async function main() {
  await mkdir(path.join(PUBLIC, 'archive'), { recursive: true });
  await mkdir(path.join(PUBLIC, 'category'), { recursive: true });
  await mkdir(path.join(PUBLIC, 'news'), { recursive: true });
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
    const oldToday = history.find((d) => d.date === today)?.items || [];
    const pickedIds = new Set(picked.map((it) => it.id));
    const merged = [...picked, ...oldToday.filter((it) => !pickedIds.has(it.id))].slice(0, 30);
    history = history.filter((d) => d.date !== today);
    history.unshift({ date: today, items: merged });
  } else {
    console.log('no new items today, keeping the existing page');
  }
  history = history.slice(0, KEEP_DAYS);
  // Recompute categories while the text is still English. Persian text would
  // not match the English keywords.
  for (const day of history) {
    for (const it of day.items) {
      if (!it.translated || !it.category) it.category = categorize(it);
      it.slug = slugOf(it);
    }
  }

  // Items saved before the AI key existed (or when the AI failed) still need Persian text.
  const pending = [...picked];
  const freshIds = new Set(picked.map((it) => it.id));
  for (const day of history) {
    for (const it of day.items) {
      if (pending.length >= 40) break;
      if (it.translated || freshIds.has(it.id)) continue;
      pending.push(it);
    }
  }
  await enrichImages(pending);
  const ai = await aiRewrite(pending, process.env.GEMINI_API_KEY);
  await writeFile(
    path.join(DATA, 'ai-status.json'),
    JSON.stringify({ checkedAt: new Date().toISOString(), pending: pending.length, ...ai }, null, 2),
  );

  await writeFile(path.join(DATA, 'history.json'), JSON.stringify(history, null, 2));
  await writeFile(path.join(DATA, 'seen.json'), JSON.stringify([...newSeen].slice(-3000), null, 2));

  // Never show an English card: keep untranslated news in the data and try
  // again tomorrow. If the AI did not work at all, keep the old page as it is.
  let days = history;
  if (ai.count > 0) {
    const faDays = history
      .map((day) => ({ ...day, items: day.items.filter((it) => it.translated || hasFa(it.title)) }))
      .filter((day) => day.items.length > 0);
    if (faDays.length) days = faDays;
  }

  await writeFile(path.join(PUBLIC, 'index.html'), homePage(days));
  for (const day of days) {
    await writeFile(path.join(PUBLIC, 'archive', `${day.date}.html`), archivePage(day));
  }
  await writeFile(path.join(PUBLIC, 'archive', 'index.html'), archiveIndex(days));
  for (const cat of CATEGORIES) {
    await writeFile(path.join(PUBLIC, 'category', `${cat.slug}.html`), categoryPage(cat, days));
  }
  const used = new Set();
  for (const day of days) {
    for (const it of day.items) {
      const name = `${it.slug || slugOf(it)}.html`;
      used.add(name);
      await writeFile(path.join(PUBLIC, 'news', name), newsPage(it));
    }
  }
  // Remove pages of news that dropped off the site.
  try {
    for (const name of await readdir(path.join(PUBLIC, 'news'))) {
      if (name.endsWith('.html') && !used.has(name)) await unlink(path.join(PUBLIC, 'news', name));
    }
  } catch {
    /* nothing to clean */
  }
  await writeFile(path.join(PUBLIC, 'feed.xml'), rssFeed(days));
  await writeFile(path.join(PUBLIC, 'sitemap.xml'), sitemap(days));
  await writeFile(
    path.join(PUBLIC, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}sitemap.xml\n`,
  );
  await writeFile(path.join(PUBLIC, 'about.html'), aboutPage());
  await writeFile(path.join(PUBLIC, 'privacy.html'), privacyPage());
  await writeFile(path.join(PUBLIC, 'app.js'), APP_JS);
  await writeFile(path.join(PUBLIC, '.nojekyll'), '');
  // ads.txt tells ad buyers that this site may sell ads. It needs the account key.
  if (HAS_ADS) {
    await writeFile(
      path.join(PUBLIC, 'ads.txt'),
      `google.com, ${ADS_CLIENT.replace(/^ca-/, '')}, DIRECT, f08c47fec0942fa0\n`,
    );
  }

  console.log(
    `done: ${picked.length} new items, ${pending.length} AI rewrites, ${history.length} days`,
  );
  process.exit(0);
}

// Never let a slow network keep the job open for hours.
const guard = setTimeout(() => {
  console.error('timeout: stopped after 8 minutes');
  process.exit(0);
}, 8 * 60 * 1000);
guard.unref();

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
