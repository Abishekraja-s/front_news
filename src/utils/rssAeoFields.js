/** Mirror of server RSS AEO seed — fill Entities + Question headings when empty. */

const STOP = new Set([
  'the', 'a', 'an', 'and', 'or', 'of', 'in', 'to', 'for', 'on', 'is', 'with', 'from', 'at', 'by', 'as',
  'this', 'that', 'are', 'was', 'were', 'be', 'been', 'will', 'its', 'new', 'after', 'over', 'into',
  'says', 'said', 'has', 'have', 'had', 'not', 'but', 'also', 'about', 'their', 'they', 'his', 'her',
  'மற்றும்', 'ஒரு', 'இந்த', 'அந்த', 'என்ற', 'ஆக', 'உள்ள', 'என', 'முதல்', 'போன்ற',
]);

const hasTamil = (s = '') => /[\u0B80-\u0BFF]/.test(String(s || ''));
const plain = (s = '') => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tokenize = (text = '') =>
  String(text)
    .split(/[\s,|/–—:·.•\-_/\\()[\]{}]+/u)
    .map((w) => w.trim())
    .filter((w) => w.length > 1 && !STOP.has(w.toLowerCase()));

export const buildRssAeoFields = ({ title = '', excerpt = '', content = '', tags = [] } = {}) => {
  const titlePlain = plain(title);
  const bodyPlain = plain(`${excerpt} ${content}`).slice(0, 2500);
  const found = [];

  (titlePlain.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)+)\b/g) || []).forEach((p) => found.push(p.trim()));
  (titlePlain.match(/\b([A-Z][a-z]{2,})\b/g) || []).forEach((p) => {
    if (!STOP.has(p.toLowerCase())) found.push(p);
  });
  (titlePlain.match(/[\u0B80-\u0BFF]{3,}/g) || []).forEach((p) => found.push(p));
  (bodyPlain.match(/[\u0B80-\u0BFF]{4,}/g) || []).slice(0, 8).forEach((p) => found.push(p));

  (Array.isArray(tags) ? tags : String(tags || '').split(','))
    .map((t) => String(t || '').trim())
    .filter((s) => s && !/^(tamil|தமிழ்|rss)$/i.test(s))
    .forEach((s) => found.push(s));

  if (found.length < 3) tokenize(titlePlain).slice(0, 6).forEach((w) => found.push(w));

  const entities = [];
  const seen = new Set();
  for (const raw of found) {
    const s = String(raw || '').trim();
    if (!s || s.length < 2) continue;
    const key = s.toLowerCase();
    if (seen.has(key) || STOP.has(key)) continue;
    seen.add(key);
    entities.push(s);
    if (entities.length >= 10) break;
  }

  const t = titlePlain.replace(/[?.!]+$/g, '').trim();
  const short = t.length > 70 ? `${t.slice(0, 67)}…` : t;
  const topic = entities[0] || tokenize(t).slice(0, 3).join(' ') || short;
  const aeoHeadings = !t
    ? []
    : hasTamil(t)
      ? [
          `${short} — என்ன நடந்தது?`,
          `${topic} குறித்து முக்கிய தகவல்கள் என்ன?`,
          `இதன் அடுத்த கட்டம் என்ன?`,
          `${topic} ஏன் முக்கியம்?`,
        ]
      : [
          `What happened: ${short}?`,
          `Why does ${topic} matter?`,
          `What should you know about ${topic}?`,
          `What comes next after ${short}?`,
        ];

  return { entities, aeoHeadings };
};
