/** Instant local placeholder — never hit slow external hosts (picsum) on homepage */
export const DEFAULT_NEWS_IMAGE =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">' +
      '<rect fill="#e7e5e4" width="800" height="450"/>' +
      '<rect fill="#d6d3d1" x="320" y="175" width="160" height="100" rx="12"/>' +
      '</svg>'
  );

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export const getImageUrl = (url, seed = 'news') => {
  if (!url || url.trim() === '') {
    return DEFAULT_NEWS_IMAGE;
  }
  if (url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  if (url.startsWith('http://')) {
    return url.replace(/^http:/i, 'https:');
  }
  if (url.startsWith('https://')) {
    return url;
  }
  if (url.startsWith('/')) {
    return API_BASE ? `${API_BASE}${url}` : url;
  }
  const path = `/${url}`;
  return API_BASE ? `${API_BASE}${path}` : path;
};

/** Site listing image — never use the social default-og brand card as a news thumb */
export const getArticleImage = (article) => {
  let url = article?.featuredImage || '';
  if (/default-og-image\.jpg/i.test(url)) url = '';
  return getImageUrl(url, article?.slug || 'article');
};

export const getMediaUrl = (url) => {
  if (!url || url.trim() === '') return '';
  const raw = String(url).trim();
  if (raw.startsWith('blob:') || raw.startsWith('data:')) return raw;
  // Live HTTPS pages block mixed-content http:// audio/images
  if (raw.startsWith('http://')) {
    return raw.replace(/^http:/i, 'https:');
  }
  if (raw.startsWith('https://')) return raw;
  // Encode path segments so spaces / special filenames still play in <audio>
  const withSlash = raw.startsWith('/') ? raw : `/${raw}`;
  const encoded = withSlash
    .split('/')
    .map((seg, i) => {
      if (i === 0) return seg;
      try {
        return encodeURIComponent(decodeURIComponent(seg));
      } catch {
        return encodeURIComponent(seg);
      }
    })
    .join('/');
  return API_BASE ? `${API_BASE}${encoded}` : encoded;
};

/** Prefer durable GridFS URL when gridFsId is present (survives Render disk wipes). */
const resolveBrandPath = (asset) => {
  if (!asset) return '';
  if (typeof asset === 'string') return asset.trim();
  if (asset.gridFsId) return `/api/brand-assets/${asset.gridFsId}`;
  return String(asset.url || '').trim();
};

/** True when logo still points at ephemeral /uploads (will break on Render). */
export const isLegacyBrandUploadUrl = (asset) => {
  if (!asset) return false;
  if (typeof asset === 'object' && asset.gridFsId) return false;
  const url = typeof asset === 'string' ? asset : asset.url;
  return Boolean(url && String(url).includes('/uploads/'));
};

/** Brand asset from settings — supports { url, version, gridFsId } with cache busting */
export const getBrandAssetUrl = (asset) => {
  if (!asset) return '';
  const url = resolveBrandPath(asset);
  if (!url) return '';
  const base = getMediaUrl(url);
  const version = typeof asset === 'object' ? asset.version : null;
  if (!version) return base;
  const sep = base.includes('?') ? '&' : '?';
  return `${base}${sep}v=${version}`;
};

export const getBrandPosterUrl = (asset) => {
  if (!asset) return '';
  if (typeof asset === 'object' && asset.posterGridFsId) {
    return getBrandAssetUrl({
      url: `/api/brand-assets/${asset.posterGridFsId}`,
      gridFsId: asset.posterGridFsId,
      version: asset.version,
    });
  }
  if (!asset?.posterUrl) return '';
  return getBrandAssetUrl({ url: asset.posterUrl, version: asset.version });
};

export const isBrandVideo = (asset) => {
  if (!asset) return false;
  if (typeof asset === 'object') {
    if (asset.mimeType === 'video/mp4') return true;
    return asset.url?.toLowerCase().endsWith('.mp4');
  }
  return String(asset).toLowerCase().endsWith('.mp4');
};

export const isBrandImageFavicon = (asset) => {
  if (!asset || isBrandVideo(asset)) return false;
  return Boolean(getBrandAssetUrl(asset));
};

export const HEADER_BRAND_LOGO_CLASS =
  'h-11 sm:h-12 md:h-14 w-auto max-w-[220px] sm:max-w-[300px] md:max-w-[380px] object-contain object-left flex-shrink-0';

export const FOOTER_BRAND_LOGO_CLASS =
  'h-11 sm:h-12 md:h-14 w-auto max-w-[220px] sm:max-w-[300px] md:max-w-[380px] object-contain object-left flex-shrink-0';

export const getAuthorImage = (author) =>
  getImageUrl(author?.profileImage, author?.slug || 'author');

export const getSiteUrl = () =>
  import.meta.env.VITE_SITE_URL || (typeof window !== 'undefined' ? window.location.origin : '');
