/**
 * Centralized Runtime Environment Configuration (Frontend)
 * Separates all environment-specific URLs, domains, and feature flags from UI/business code.
 */

const metaEnv = (typeof import.meta !== 'undefined' && import.meta.env) ? import.meta.env : {};

const normalizeBaseUrl = (url, fallback) =>
  String(url || fallback).trim().replace(/\/+$/, '');

const splitCsv = (raw, fallbackList = []) => {
  if (!raw || typeof raw !== 'string') return fallbackList;
  const items = raw.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return items.length > 0 ? items : fallbackList;
};

export const ENV = Object.freeze({
  MODE: metaEnv.MODE || 'production',
  IS_DEV: Boolean(metaEnv.DEV),
  IS_PROD: Boolean(metaEnv.PROD),
  API_BASE_URL: normalizeBaseUrl(metaEnv.VITE_API_BASE_URL, '/v1') || '/v1',
  APP_URL: normalizeBaseUrl(metaEnv.VITE_APP_URL, 'https://erp.eliteedition.in'),
  APP_DOMAIN: String(metaEnv.VITE_APP_DOMAIN || 'erp.eliteedition.in').trim().toLowerCase(),
  R2_PUBLIC_URL: normalizeBaseUrl(
    metaEnv.VITE_R2_PUBLIC_URL,
    'https://pub-66cb4aaa7dca442893dd7569e70ff7bd.r2.dev'
  ),
  LEGACY_HOSTS: Object.freeze(splitCsv(metaEnv.VITE_LEGACY_HOSTS, ['3.7.174.180'])),
});

/**
 * Returns the public origin used for QR codes, share links, and webhooks.
 * Uses window.location.origin outside local development, falling back to ENV.APP_URL.
 */
export function getPublicAppUrl() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin;
    if (!origin.includes('localhost') && !origin.includes('127.0.0.1')) {
      return origin;
    }
  }
  return ENV.APP_URL;
}

/**
 * Returns true if the hostname refers to internal storage, localhost, or a configured legacy host.
 */
export function isInternalAssetHost(hostname) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  return (
    ENV.LEGACY_HOSTS.includes(host) ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === ENV.APP_DOMAIN ||
    host.endsWith(`.${ENV.APP_DOMAIN}`) ||
    host.endsWith('eliteedition.in') ||
    host.endsWith('.r2.dev') ||
    host.endsWith('.r2.cloudflarestorage.com')
  );
}

/**
 * Returns true when a raw URL string references a legacy server IP or direct host.
 */
export function containsLegacyHost(rawUrl) {
  const str = String(rawUrl || '').toLowerCase();
  return ENV.LEGACY_HOSTS.some((host) => str.includes(host));
}
