/**
 * Netlify Edge: bots hitting /news/:slug get full OG HTML (SPA does not run JS for them).
 */

const BOT_RE =
  /whatsapp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Slackbot|LinkedInBot|Discordbot|SkypeUriPreview|vkShare|Iframely|Pinterest|Googlebot|bot|crawler|spider|preview/i;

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

const pickShareImage = (ogImage, featuredImage) => {
  const og = String(ogImage || '').trim();
  const feat = String(featuredImage || '').trim();
  if (feat && !isWeakImage(feat)) return feat;
  if (og && !isWeakImage(og)) return og;
  if (feat) return feat;
  return og;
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

/** Third-party → netlify.app /og/img/<token>.jpg (never www) */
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
  if (img.includes('onrender.com') && !/picsum\.photos/i.test(img)) return img;
  return `${OG_HOST}/og/img/${toBase64Url(img)}.jpg`;
};

const buildHtml = ({ title, description, image, pageUrl, shareUrl }) => {
  const t = escapeHtml(title || FALLBACK_TITLE);
  const d = escapeHtml(description || FALLBACK_DESC);
  const img = escapeHtml(image || DEFAULT_OG);
  const article = escapeHtml(pageUrl);
  // og:url = this crawler document (or /og/news), never SPA-only mismatch
  const ogUrl = escapeHtml(shareUrl || pageUrl);

  return `<!DOCTYPE html>
<html lang="ta"><head>
<meta charset="utf-8" />
<!-- og-build: netlify-hardcoded-v15 -->
<title>${t}</title>
<link rel="canonical" href="${article}" />
<meta name="description" content="${d}" />
<meta property="og:title" content="${t}" />
<meta property="og:description" content="${d}" />
<meta property="og:image" content="${img}" />
<meta property="og:image:secure_url" content="${img}" />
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
</body></html>`;
};

async function loadArticleMeta(slug) {
  try {
    const artRes = await fetch(`${API}/api/articles/slug/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
    });
    if (artRes.ok) {
      const json = await artRes.json();
      const a = json?.data;
      if (a?.title) {
        return {
          title: clean(a.ogTitle || a.title, 110) || FALLBACK_TITLE,
          description:
            clean(
              a.ogDescription || a.metaDescription || a.excerpt || stripHtml(a.content || ''),
              200
            ) || FALLBACK_DESC,
          image: toAbsoluteImage(pickShareImage(a.ogImage, a.featuredImage)),
          pageUrl: a.category?.slug
            ? `${SITE}/${a.category.slug}/${a.slug || slug}`
            : `${SITE}/news/${a.slug || slug}`,
          canonicalSlug: a.slug || slug,
        };
      }
    }
  } catch {
    /* fall through */
  }

  try {
    const gRes = await fetch(`${API}/api/google-news/public/slug/${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json' },
    });
    if (gRes.ok) {
      const json = await gRes.json();
      const g = json?.data;
      if (g?.title) {
        return {
          title: clean(g.title, 110) || FALLBACK_TITLE,
          description:
            clean(g.excerpt || g.description || stripHtml(g.content || ''), 200) || FALLBACK_DESC,
          image: toAbsoluteImage(g.image),
          pageUrl: `${SITE}/news/${g.slug || slug}`,
          canonicalSlug: g.slug || slug,
        };
      }
    }
  } catch {
    /* fall through */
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
        return {
          title: clean(al.title, 110) || FALLBACK_TITLE,
          description: clean(al.description || al.title, 200) || FALLBACK_DESC,
          image: toAbsoluteImage(cover),
          pageUrl: `${SITE}/albums/${al.slug || slug}`,
          canonicalSlug: al.slug || slug,
        };
      }
    }
  } catch {
    /* fall through */
  }

  return null;
}

export default async (request, context) => {
  const ua = request.headers.get('user-agent') || '';
  if (!BOT_RE.test(ua)) return context.next();

  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[0] !== 'news' || !parts[1]) return context.next();
  const slug = decodeURIComponent(parts[1]);

  try {
    const meta = await loadArticleMeta(slug);
    if (!meta?.title) return context.next();
    const canon = meta.canonicalSlug || slug;
    const shareUrl = `${OG_HOST}/og/news/${encodeURIComponent(canon)}`;

    return new Response(buildHtml({ ...meta, shareUrl }), {
      status: 200,
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'public, max-age=300',
      },
    });
  } catch {
    return context.next();
  }
};
