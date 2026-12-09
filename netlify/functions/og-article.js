/**
 * Netlify Function — server HTML with full Open Graph + Twitter tags.
 * Crawlers (WhatsApp/Facebook) do not run React; they read this response.
 *
 * Route: /og/news/:slug  →  /.netlify/functions/og-article?slug=:slug
 * Fallback only — primary shares use /{category}/{slug} via edge article-og.
 */

const API = (process.env.VITE_API_URL || 'https://news-backend-pxp9-a6j6.onrender.com').replace(
  /\/$/,
  ''
);
const SITE = (process.env.VITE_SITE_URL || 'https://www.thegreatindianews.com').replace(
  /\/$/,
  ''
);
/**
 * HARDCODED — do not read VITE_SITE_URL / www for OG images.
 * Live www.thegreatindianews.com/og/img returns 404; WhatsApp then shows no thumbnail.
 */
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

const isWeakImage = (u = '') =>
  !u || /default-og-image\.jpg/i.test(u);

const isEphemeralUpload = (u = '') => /\/uploads\//i.test(String(u));
const isExternalHttp = (u = '') =>
  /^https:\/\//i.test(String(u)) &&
  !/onrender\.com|netlify\.app|thegreatindianews\.com/i.test(String(u));

/** Prefer durable external URLs (proxied) over Render /uploads (often wiped). */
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

const isLocal = (u = '') => /localhost|127\.0\.0\.1/i.test(u);

const toBase64Url = (s) =>
  Buffer.from(String(s), 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

/** Never emit www.thegreatindianews.com for OG images ( /og/img is 404 there ). */
const rewriteToOgHost = (img = '') =>
  String(img).replace(/https?:\/\/(www\.)?thegreatindianews\.com/gi, OG_HOST);

/**
 * Absolute HTTPS featured image for WhatsApp/Facebook.
 * Own /uploads → direct; ALL external hosts → Render /api/share/img/<token>.jpg
 */
const toAbsoluteImage = (image) => {
  if (!image || !String(image).trim()) return DEFAULT_OG;
  let img = String(image).trim();
  if (/^http:\/\//i.test(img)) img = img.replace(/^http:/i, 'https:');
  if (img.startsWith('/')) img = `${API}${img}`;
  else if (!/^https:\/\//i.test(img)) img = `${API}/${img}`;
  img = stripImageQuery(img);
  img = rewriteToOgHost(img);
  if (isLocal(img) || !img.startsWith('https://')) return DEFAULT_OG;
  if (img.startsWith(`${OG_HOST}/og/img/`)) return img;
  if (img.startsWith(`${OG_HOST}/assets/`)) return img;
  if (img.includes('onrender.com') && img.includes('/uploads/') && !/picsum\.photos/i.test(img)) {
    return img;
  }
  if (img.includes(`${API}/api/share/img/`)) return img;
  return `${API}/api/share/img/${toBase64Url(img)}.jpg`;
};

const renderHtml = ({ title, description, image, pageUrl, shareUrl }, { redirect = false } = {}) => {
  const t = escapeHtml(title || FALLBACK_TITLE);
  const d = escapeHtml(description || FALLBACK_DESC);
  const img = escapeHtml(image || DEFAULT_OG);
  const article = escapeHtml(pageUrl);
  // Keep crawlers on this OG document (do not bounce via og:url to the SPA)
  const ogUrl = escapeHtml(shareUrl || pageUrl);

  const redirectBits = redirect
    ? `
  <meta http-equiv="refresh" content="1;url=${article}" />
  <script>setTimeout(function(){location.replace(${JSON.stringify(pageUrl)});},800);</script>`
    : '';

  return `<!DOCTYPE html>
<html lang="ta">
<head>
  <meta charset="utf-8" />
  <!-- og-build: netlify-category-path-v20 -->
  <meta name="viewport" content="width=device-width, initial-scale=1" />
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
${redirectBits}
</head>
<body>
  <h1>${t}</h1>
  <p>${d}</p>
  <img src="${img}" alt="${t}" width="1200" height="630" />
  <p><a href="${article}">Continue to article →</a></p>
</body>
</html>`;
};

async function loadMeta(slug) {
  try {
    const artRes = await fetch(`${API}/api/articles/slug/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
    });
    if (artRes.ok) {
      const json = await artRes.json();
      const a = json?.data;
      if (a?.title) {
        const cat = a.category?.slug || '';
        const newsSlug = a.slug || slug;
        const path = cat
          ? `/${encodeURIComponent(cat)}/${encodeURIComponent(newsSlug)}`
          : `/news/${encodeURIComponent(newsSlug)}`;
        return {
          title: clean(a.ogTitle || a.title, 110) || FALLBACK_TITLE,
          description:
            clean(
              a.ogDescription || a.metaDescription || a.excerpt || stripHtml(a.content || ''),
              200
            ) || FALLBACK_DESC,
          image: await ensureReachableImage(
            toAbsoluteImage(pickShareImage(a.ogImage, a.featuredImage))
          ),
          pageUrl: `${OG_HOST}${path}`,
          shareUrl: `${OG_HOST}${path}`,
          canonicalSlug: newsSlug,
          categorySlug: cat,
        };
      }
    }
  } catch {
    /* continue */
  }

  try {
    const gRes = await fetch(`${API}/api/google-news/public/slug/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
    });
    if (gRes.ok) {
      const json = await gRes.json();
      const g = json?.data;
      if (g?.title) {
        const newsSlug = g.slug || slug;
        const path = `/news/${encodeURIComponent(newsSlug)}`;
        return {
          title: clean(g.title, 110) || FALLBACK_TITLE,
          description:
            clean(g.excerpt || g.description || stripHtml(g.content || ''), 200) || FALLBACK_DESC,
          image: await ensureReachableImage(toAbsoluteImage(g.image)),
          pageUrl: `${OG_HOST}${path}`,
          shareUrl: `${OG_HOST}${path}`,
          canonicalSlug: newsSlug,
        };
      }
    }
  } catch {
    /* continue */
  }

  try {
    const alRes = await fetch(`${API}/api/albums/slug/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
    });
    if (alRes.ok) {
      const json = await alRes.json();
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
        return {
          title: clean(al.title, 110) || FALLBACK_TITLE,
          description: clean(al.description || al.title, 200) || FALLBACK_DESC,
          image: await ensureReachableImage(toAbsoluteImage(cover)),
          pageUrl: `${OG_HOST}${path}`,
          shareUrl: `${OG_HOST}${path}`,
          canonicalSlug: albumSlug,
        };
      }
    }
  } catch {
    /* continue */
  }

  return null;
}

export async function handler(event) {
  const slug =
    event.queryStringParameters?.slug ||
    event.path?.split('/').filter(Boolean).pop() ||
    '';

  if (!slug || slug === 'og-article') {
    return {
      statusCode: 400,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: 'Missing article slug',
    };
  }

  try {
    const decoded = decodeURIComponent(slug);
    const meta = await loadMeta(decoded);
    // Prefer category article path (not /og/news) for og:url + canonical
    const shareUrl =
      meta?.shareUrl ||
      (meta?.canonicalSlug
        ? `${OG_HOST}/news/${encodeURIComponent(meta.canonicalSlug)}`
        : `${OG_HOST}/news/${encodeURIComponent(decoded)}`);
    // Always HTTP 200 — WhatsApp ignores og:* on 404 and shows raw URL only.
    if (!meta) {
      return {
        statusCode: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'public, max-age=60, must-revalidate',
        },
        body: renderHtml(
          {
            title: FALLBACK_TITLE,
            description: FALLBACK_DESC,
            image: DEFAULT_OG,
            pageUrl: SITE,
            shareUrl,
          },
          { redirect: false }
        ),
      };
    }

    return {
      statusCode: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        // Short cache so WhatsApp can pick up image/title fixes quickly
        'cache-control': 'public, max-age=60, must-revalidate',
      },
      // NEVER meta-refresh redirect — WhatsApp Web uses a browser UA and follows
      // refresh to www (Hostinger SPA has no og:*) → preview shows raw URL only.
      // Humans can click "Continue to article".
      body: renderHtml(
        { ...meta, pageUrl: meta.pageUrl || shareUrl, shareUrl },
        { redirect: false }
      ),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
      body: `Share error: ${err.message}`,
    };
  }
}
