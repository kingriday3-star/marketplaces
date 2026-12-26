export const DEFAULT_LIVE_ORIGIN =
  'https://ais-pre-kzmx5l3uac4a3lv7cxr3sf-870223207021.europe-west2.run.app';

/**
 * Sanitizes a user-configured store domain / URL (e.g. "marketplace.com" or "https://marketplace.com/anything")
 * down to a single clean origin ("https://marketplace.com") with no paths, query strings, or unsafe schemes.
 */
export function sanitizePublicSiteUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return '';

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    const host = parsed.hostname.toLowerCase();
    if (!host || (!host.includes('.') && host !== 'localhost')) return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

/**
 * Returns the single clean store base URL with no trailing slash or query parameters.
 */
export function getStoreBaseUrl(customSiteUrl?: string): string {
  const configured = sanitizePublicSiteUrl(customSiteUrl);
  if (configured) return configured;

  if (typeof window !== 'undefined' && window.location?.origin) {
    const host = window.location.hostname || '';
    if (!host.includes('ais-dev')) {
      return window.location.origin.replace(/\/+$/, '');
    }
  }
  return DEFAULT_LIVE_ORIGIN;
}

/**
 * Returns a clean, short product share link (<origin>/p/<id>) without noisy query params.
 */
export function getProductShareUrl(productId: string, customSiteUrl?: string): string {
  const base = getStoreBaseUrl(customSiteUrl);
  return `${base}/p/${encodeURIComponent(productId)}`;
}

/**
 * Returns a clean hostname-only representation (e.g. "marketplace.com").
 */
export function getStoreDisplayHost(customSiteUrl?: string): string {
  const url = getStoreBaseUrl(customSiteUrl);
  try {
    return new URL(url).host;
  } catch {
    return url.replace(/^https?:\/\//i, '');
  }
}

export interface ParsedDeepLink {
  productId?: string;
  category?: string;
  offers?: boolean;
  tab?: 'orders' | 'cart' | 'checkout';
  install?: boolean;
  shouldCleanUrl: boolean;
}

export const productPath = (id: string) => `/p/${encodeURIComponent(id)}`;
export const categoryPath = (category: string) =>
  !category || category === 'সব পণ্য' ? '/' : `/c/${encodeURIComponent(category)}`;
export const OFFERS_PATH = '/offers';

/**
 * Parses both clean single-path URLs (/p/<id>, /orders, /cart, /install)
 * and legacy query-parameter URLs (?product=<id>, ?tab=orders, ?source=pwa, ?direct_install=true).
 */
export function parseDeepLinkFromLocation(pathname: string, search: string): ParsedDeepLink {
  const cleanPath = (pathname || '/').replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search || '');

  let productId: string | undefined;
  let category: string | undefined;
  let offers = false;
  let tab: 'orders' | 'cart' | 'checkout' | undefined;
  let install = false;

  // Clean path format: /p/<productId>
  if (cleanPath.startsWith('/p/')) {
    const rawId = cleanPath.slice(3).split('/')[0];
    if (rawId) {
      try {
        productId = decodeURIComponent(rawId);
      } catch {
        productId = rawId;
      }
    }
  } else if (cleanPath.startsWith('/c/')) {
    const raw = cleanPath.slice(3).split('/')[0];
    if (raw) { try { category = decodeURIComponent(raw); } catch { category = raw; } }
  } else if (cleanPath === '/offers') {
    offers = true;
  } else if (cleanPath === '/orders') {
    tab = 'orders';
  } else if (cleanPath === '/cart') {
    tab = 'cart';
  } else if (cleanPath === '/checkout') {
    tab = 'checkout';
  } else if (cleanPath === '/install') {
    install = true;
  }

  // Backward compatibility for query params
  const qProduct = params.get('product');
  if (!productId && qProduct) {
    productId = qProduct;
  }
  const qTab = params.get('tab');
  if (!tab && (qTab === 'orders' || qTab === 'cart')) {
    tab = qTab;
  }
  if (params.get('direct_install') === 'true' || params.get('install') === '1') {
    install = true;
  }

  // Clean SEO paths (/p/…, /c/…, /offers) stay in the address bar so
  // refresh, sharing and Google all see the real page. Only legacy
  // query links and app-only paths are normalised.
  const shouldCleanUrl =
    Boolean(qProduct || qTab || params.get('direct_install') || params.get('install')) ||
    cleanPath === '/orders' || cleanPath === '/install';

  return { productId, category, offers, tab, install, shouldCleanUrl };
}
