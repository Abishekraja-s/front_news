/**
 * Netlify Edge: bots hitting /{category}/{slug} or /news/:slug get full OG HTML
 * (SPA does not run JS for them). Humans always get context.next() → SPA.
 */

const BOT_RE =
  /whatsapp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Slackbot|LinkedInBot|Discordbot|SkypeUriPreview|vkShare|Iframely|Pinterest|Googlebot|bot|crawler|spider|preview/i;

/** App roots that are never article category slugs */
const RESERVED_ROOTS = new Set([
  'admin',
  'api',
  'og',
  'assets',
  'explore',
  'marketplace',
  'seller',
  'matrimony',
  'astrology',
  'live-sports',
  'government-notifications',
  'google-news',
  'travel-updates',
  'author',
  'search',
  'about',
  'contact',
  'privacy-policy',
  'terms',
  'editorial-policy',
  'correction-policy',
  'copyright',
  'grievance',
  'disclaimer',
  'marketplace-disclaimer',
  'matrimony-disclaimer',
  'gdpr-privacy-policy',
  'advertise',
  'login',
  'register',
]);

const API = (Deno.env.get('VITE_API_URL') || 'https://news-backend-pxp9-a6j6.onrender.com').replace(
  /\/$/,
  ''
);
const SITE = (Deno.env.get('VITE_SITE_URL') || 'https://www.thegreatindianews.com').replace(
  /\/$/,
  ''
);
/** HARDCODED — never www ( /og/img 404 → WhatsApp blank thumbnail ). */
const OG_HOST = 'https://thegreatindianews.netlify.app';
const SITE_NAME = 'The Great India News';
const FALLBACK_TITLE = 'The Great India News - தி கிரேட் இந்தியா நியூஸ்';
const FALLBACK_DESC = 'Latest Tamil news from Tamil Nadu, India and World.';
const DEFAULT_OG = `${OG_HOST}/assets/images/default-og-image.jpg`;

const stripImageQuery = (u = '') => {
  try {
    const parsed = new URL(u);
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  } catch {
    return String(u || '').split('?')[0].split('#')[0];
  }
};

const isWeakImage = (u = '') => !u || /default-og-image\.jpg/i.test(u);

const isEphemeralUpload = (u = '') => /\/uploads\//i.test(String(u));
const isExternalHttp = (u = '') =>
  /^https:\/\//i.test(String(u)) &&
  !/onrender\.com|netlify\.app|thegreatindianews\.com/i.test(String(u));

/** Prefer durable external URLs (we proxy them) over Render /uploads (often wiped). */
const pickShareImage = (ogImage, featuredImage) => {
  const og = String(ogImage || '').trim();
  const feat = String(featuredImage || '').trim();
  if (og && !isWeakImage(og) && isExternalHttp(og)) return og;
  if (feat && !isWeakImage(feat) && isExternalHttp(feat)) return feat;
  if (feat && !isWeakImage(feat) && !isEphemeralUpload(feat)) return feat;
  if (og && !isWeakImage(og) && !isEphemeralUpload(og)) return og;
  if (feat && !isWeakImage(feat)) return feat;
  if (og && !isWeakImage(og)) return og;
  return feat || og;
};

/** WhatsApp drops the whole card when og:image 404s — verify before emit. */
const ensureReachableImage = async (img) => {
  const candidate = String(img || '').trim() || DEFAULT_OG;
  if (candidate === DEFAULT_OG) return DEFAULT_OG;
  try {
    const head = await fetch(candidate, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
    });
    if (head.ok) {
      const ct = (head.headers.get('content-type') || '').toLowerCase();
      if (!ct || ct.startsWith('image/') || ct.includes('octet-stream')) return candidate;
    }
    // Some hosts reject HEAD — probe first byte
    if (head.status === 405 || head.status === 501 || head.status === 403) {
      const get = await fetch(candidate, {
        method: 'GET',
        redirect: 'follow',
        headers: { Range: 'bytes=0-1023' },
        signal: AbortSignal.timeout(5000),
      });
      if (get.ok || get.status === 206) return candidate;
    }
  } catch {
    /* fall through */
  }
  return DEFAULT_OG;
};

const escapeHtml = (s = '') =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const stripHtml = (s = '') =>
  String(s)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const clean = (s, max = 200) => stripHtml(s || '').slice(0, max);

const toBase64Url = (s) => {
  const bytes = new TextEncoder().encode(String(s));
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
};

const rewriteToOgHost = (img = '') =>
  String(img).replace(/https?:\/\/(www\.)?thegreatindianews\.com/gi, OG_HOST);

/**
 * WhatsApp-reliable absolute image:
 * - our /uploads + onrender (non-picsum) → direct
 * - ALL other external hosts (tv9, ndtv, etc.) → Render /api/share/img/<token>.jpg
 *   (same host as working crime uploads; path token, no ?query)
 */
const toAbsoluteImage = (image) => {
  if (!image || !String(image).trim()) return DEFAULT_OG;
  let img = String(image).trim();
  if (/^http:\/\//i.test(img)) img = img.replace(/^http:/i, 'https:');
  if (img.startsWith('/')) img = `${API}${img}`;
  else if (!/^https:\/\//i.test(img)) img = `${API}/${img}`;
  img = stripImageQuery(img);
  img = rewriteToOgHost(img);
  if (/localhost|127\.0\.0\.1/i.test(img) || !img.startsWith('https://')) return DEFAULT_OG;
  if (img.startsWith(`${OG_HOST}/og/img/`)) return img;
  if (img.startsWith(`${OG_HOST}/assets/`)) return img;
  // Own API uploads only — never third-party CDNs (WhatsApp often drops bare tv9 cards)
  if (img.includes('onrender.com') && img.includes('/uploads/') && !/picsum\.photos/i.test(img)) {
    return img;
  }
  if (img.includes(`${API}/api/share/img/`)) return img;
  return `${API}/api/share/img/${toBase64Url(img)}.jpg`;
};

const articleSharePath = (categorySlug, newsSlug) => {
  const slug = encodeURIComponent(newsSlug);
  if (categorySlug) return `/${encodeURIComponent(categorySlug)}/${slug}`;
  return `/news/${slug}`;
};

const buildHtml = ({ title, description, image, pageUrl, shareUrl }) => {
  const t = escapeHtml(title || FALLBACK_TITLE);
  const d = escapeHtml(description || FALLBACK_DESC);
  const img = escapeHtml(image || DEFAULT_OG);
  const article = escapeHtml(pageUrl);
  const ogUrl = escapeHtml(shareUrl || pageUrl);

  return `<!DOCTYPE html>
<html lang="ta"><head>
<meta charset="utf-8" />
<!-- og-build: netlify-category-path-v20 -->
<title>${t}</title>
<link rel="canonical" href="${article}" />
<meta name="description" content="${d}" />
<meta property="og:title" content="${t}" />
<meta property="og:description" content="${d}" />
<meta property="og:image" content="${img}" />
<meta property="og:image:secure_url" content="${img}" />
<meta property="og:image:type" content="image/jpeg" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta property="og:image:alt" content="${t}" />
<meta property="og:url" content="${ogUrl}" />
<meta property="og:type" content="article" />
<meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
<meta property="og:locale" content="ta_IN" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${t}" />
<meta name="twitter:description" content="${d}" />
<meta name="twitter:image" content="${img}" />
</head><body>
<h1>${t}</h1>
<p>${d}</p>
<img src="${img}" alt="${t}" width="1200" height="630" />
<p><a href="${article}">Continue to article →</a></p>
</body></html>`;
};

const fetchJsonWithRetry = async (url, attempts = 2) => {
  let lastErr = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(i === 0 ? 12000 : 20000),
      });
      if (res.ok) return res.json();
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
  }
  if (lastErr) throw lastErr;
  return null;
};

async function loadArticleMeta(slug) {
  try {
    const json = await fetchJsonWithRetry(
      `${API}/api/articles/slug/${encodeURIComponent(slug)}`
    );
    const a = json?.data;
    if (a?.title) {
      const cat = a.category?.slug || '';
      const newsSlug = a.slug || slug;
      const path = articleSharePath(cat, newsSlug);
      const image = await ensureReachableImage(
        toAbsoluteImage(pickShareImage(a.ogImage, a.featuredImage))
      );
      return {
        title: clean(a.ogTitle || a.title, 110) || FALLBACK_TITLE,
        description:
          clean(
            a.ogDescription || a.metaDescription || a.excerpt || stripHtml(a.content || ''),
            200
          ) || FALLBACK_DESC,
        image,
        pageUrl: `${OG_HOST}${path}`,
        shareUrl: `${OG_HOST}${path}`,
        canonicalSlug: newsSlug,
        categorySlug: cat,
      };
    }
  } catch {
    /* fall through */
  }

  try {
    const json = await fetchJsonWithRetry(
      `${API}/api/google-news/public/slug/${encodeURIComponent(slug)}`
    );
    const g = json?.data;
    if (g?.title) {
      const newsSlug = g.slug || slug;
      const path = `/news/${encodeURIComponent(newsSlug)}`;
      const image = await ensureReachableImage(toAbsoluteImage(g.image));
      return {
        title: clean(g.title, 110) || FALLBACK_TITLE,
        description:
          clean(g.excerpt || g.description || stripHtml(g.content || ''), 200) || FALLBACK_DESC,
        image,
        pageUrl: `${OG_HOST}${path}`,
        shareUrl: `${OG_HOST}${path}`,
        canonicalSlug: newsSlug,
        categorySlug: '',
      };
    }
  } catch {
    /* fall through */
  }

  try {
    const json = await fetchJsonWithRetry(`${API}/api/albums/slug/${encodeURIComponent(slug)}`);
    const al = json?.data;
    if (al?.title) {
      const cover =
        al.coverImage ||
        al.images?.[0]?.webpUrl ||
        al.images?.[0]?.url ||
        al.images?.[0]?.thumbnailUrl ||
        '';
      const albumSlug = al.slug || slug;
      const path = `/albums/${encodeURIComponent(albumSlug)}`;
      const image = await ensureReachableImage(toAbsoluteImage(cover));
      return {
        title: clean(al.title, 110) || FALLBACK_TITLE,
        description: clean(al.description || al.title, 200) || FALLBACK_DESC,
        image,
        pageUrl: `${OG_HOST}${path}`,
        shareUrl: `${OG_HOST}${path}`,
        canonicalSlug: albumSlug,
        categorySlug: '',
        kind: 'album',
      };
    }
  } catch {
    /* fall through */
  }

  return null;
}

/** Parse /news/slug, /post/slug, /albums/slug, or /{category}/slug */
const parseShareTarget = (pathname = '') => {
  const parts = String(pathname || '')
    .split('/')
    .filter(Boolean);
  if (parts.length < 2) return null;

  const [root, second] = parts;
  if (!second) return null;

  if (root === 'albums') {
    return { kind: 'album', slug: decodeURIComponent(second) };
  }
  if (root === 'news' || root === 'post') {
    return { kind: 'article', slug: decodeURIComponent(second), categoryHint: '' };
  }
  if (RESERVED_ROOTS.has(root)) return null;
  // /{category}/{articleSlug}
  return {
    kind: 'article',
    slug: decodeURIComponent(second),
    categoryHint: decodeURIComponent(root),
  };
};

export default async (request, context) => {
  const ua = request.headers.get('user-agent') || '';
  if (!BOT_RE.test(ua)) return context.next();

  const url = new URL(request.url);
  const target = parseShareTarget(url.pathname);
  if (!target?.slug) return context.next();

  try {
    const meta = await loadArticleMeta(target.slug);
    if (!meta?.title) return context.next();

    // Prefer the path the bot actually opened when it already looks like category/slug
    let shareUrl = meta.shareUrl;
    if (target.kind === 'article' && target.categoryHint) {
      shareUrl = `${OG_HOST}/${encodeURIComponent(target.categoryHint)}/${encodeURIComponent(
        meta.canonicalSlug || target.slug
      )}`;
    } else if (target.kind === 'album') {
      shareUrl = `${OG_HOST}/albums/${encodeURIComponent(meta.canonicalSlug || target.slug)}`;
    }

    const pageUrl = shareUrl;

    return new Response(buildHtml({ ...meta, pageUrl, shareUrl }), {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        // Short TTL so image/title fixes reach WhatsApp faster after deploy
        'cache-control': 'public, max-age=60',
      },
    });
  } catch {
    return context.next();
  }
};
