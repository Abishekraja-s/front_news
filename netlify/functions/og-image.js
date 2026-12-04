/**
 * Proxies article images through our Netlify domain so WhatsApp can fetch them.
 *
 * Preferred (no query string — WhatsApp-friendly):
 *   /og/img/<base64url>.jpg  →  /.netlify/functions/og-image?b64=<base64url>
 *
 * Always prefers JPEG. Publisher CDNs often return WebP (WhatsApp drops .jpg URL + WebP
 * body) or block Netlify IPs (NDTV 403). Fallback: Render /api/share/img, then default OG.
 */

const DEFAULT_OG =
  'https://thegreatindianews.netlify.app/assets/images/default-og-image.jpg';
const RENDER_IMG_PROXY =
  (process.env.VITE_API_URL || 'https://news-backend-pxp9-a6j6.onrender.com').replace(/\/$/, '') +
  '/api/share/img';

const fromBase64Url = (token = '') => {
  const cleaned = String(token)
    .replace(/\.jpe?g$/i, '')
    .replace(/\.png$/i, '')
    .replace(/\.webp$/i, '')
    .trim();
  const b64 = cleaned.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  return Buffer.from(b64 + pad, 'base64').toString('utf8');
};

const detectImageType = (buf) => {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif';
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
};

const browserHeaders = (targetUrl) => {
  let referer = 'https://www.google.com/';
  try {
    referer = `${new URL(targetUrl).origin}/`;
  } catch {
    /* keep */
  }
  return {
    // Negotiate JPEG/PNG — avoid WebP (breaks WhatsApp when URL ends in .jpg)
    Accept: 'image/jpeg,image/png,image/*;q=0.8,*/*;q=0.5',
    'Accept-Language': 'en-US,en;q=0.9',
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    Referer: referer,
  };
};

const fetchBuffer = async (url, headers) => {
  const upstream = await fetch(url, { headers, redirect: 'follow' });
  if (!upstream.ok) {
    const err = new Error(`Upstream ${upstream.status}`);
    err.status = upstream.status;
    throw err;
  }
  const buf = Buffer.from(await upstream.arrayBuffer());
  const detected = detectImageType(buf);
  const headerType = (upstream.headers.get('content-type') || '').split(';')[0].trim();
  const contentType = detected || (headerType.startsWith('image/') ? headerType : null);
  if (!contentType || !contentType.startsWith('image/')) {
    const err = new Error('Not an image');
    err.status = 415;
    throw err;
  }
  return { buf, contentType };
};

const okImage = (buf, contentType) => ({
  statusCode: 200,
  headers: {
    'content-type': contentType,
    'cache-control': 'public, max-age=86400',
    'access-control-allow-origin': '*',
  },
  body: buf.toString('base64'),
  isBase64Encoded: true,
});

export async function handler(event) {
  const qs = event.queryStringParameters || {};
  let raw = qs.url || '';
  if (!raw && qs.b64) {
    try {
      raw = fromBase64Url(qs.b64);
    } catch {
      return { statusCode: 400, body: 'Invalid b64' };
    }
  }
  if (!raw && event.path) {
    const part = event.path.split('/').filter(Boolean).pop() || '';
    if (part && part !== 'og-image') {
      try {
        raw = fromBase64Url(part);
      } catch {
        /* ignore */
      }
    }
  }

  let target;
  try {
    target = new URL(raw);
  } catch {
    return { statusCode: 400, body: 'Invalid url' };
  }

  if (!/^https?:$/i.test(target.protocol)) {
    return { statusCode: 400, body: 'Only http(s) allowed' };
  }

  try {
    target.search = '';
    target.hash = '';
  } catch {
    /* ignore */
  }

  const sourceUrl = target.toString();

  try {
    let result = null;

    // 1) Direct from publisher (JPEG preferred)
    try {
      result = await fetchBuffer(sourceUrl, browserHeaders(sourceUrl));
    } catch {
      result = null;
    }

    // 2) Render proxy (different IP + sharp → JPEG) when blocked / WebP / PNG
    //    WhatsApp drops previews when URL ends in .jpg but body is PNG/WebP.
    const needsJpeg =
      !result ||
      result.contentType === 'image/webp' ||
      result.contentType === 'image/png';
    if (needsJpeg) {
      try {
        const viaRender = `${RENDER_IMG_PROXY}?url=${encodeURIComponent(sourceUrl)}`;
        const converted = await fetchBuffer(viaRender, {
          Accept: 'image/jpeg,image/*',
          'User-Agent': 'GreatIndiaNews-OG/1.0',
        });
        if (converted.contentType === 'image/jpeg' || detectImageType(converted.buf) === 'image/jpeg') {
          result = { buf: converted.buf, contentType: 'image/jpeg' };
        } else if (!result) {
          result = converted;
        }
      } catch {
        /* keep prior / fall through */
      }
    }

    if (result && detectImageType(result.buf) === 'image/jpeg') {
      return okImage(result.buf, 'image/jpeg');
    }

    if (result && result.contentType.startsWith('image/')) {
      // Last resort non-JPEG (better than blank)
      return okImage(result.buf, detectImageType(result.buf) || result.contentType);
    }

    // 3) Site default — WhatsApp always gets a thumbnail
    const fallback = await fetchBuffer(DEFAULT_OG, browserHeaders(DEFAULT_OG));
    return okImage(fallback.buf, detectImageType(fallback.buf) || 'image/jpeg');
  } catch (err) {
    return { statusCode: 502, body: `Proxy failed: ${err.message}` };
  }
}
