/**
 * Lightweight Runtime App & Domain Environment Config (Backend)
 * Safe to import in both full server boot and isolated unit tests without requiring DB/JWT secrets.
 */

const normalizeUrl = (url, fallback) =>
  String(url || fallback).trim().replace(/\/+$/, '');

const splitCsv = (raw, fallback = []) => {
  if (!raw || typeof raw !== 'string') return fallback;
  const list = raw.split(',').map((s) => s.trim()).filter(Boolean);
  return list.length > 0 ? list : fallback;
};

const appDomain = String(process.env.APP_DOMAIN || 'erp.eliteedition.in').trim().toLowerCase();
const appUrl = normalizeUrl(process.env.APP_URL, `https://${appDomain}`);
const legacyServerIps = splitCsv(process.env.LEGACY_SERVER_IPS, ['3.7.174.180']);
const allowedHosts = splitCsv(process.env.ALLOWED_HOSTS, [
  appDomain,
  `www.${appDomain}`,
  'localhost',
  '127.0.0.1',
]);
const corsAllowedOrigins = splitCsv(process.env.CORS_ALLOWED_ORIGINS, []);

const r2PublicUrl = normalizeUrl(
  process.env.R2_PUBLIC_URL,
  'https://pub-66cb4aaa7dca442893dd7569e70ff7bd.r2.dev'
);

module.exports = {
  appDomain,
  appUrl,
  legacyServerIps,
  allowedHosts,
  corsAllowedOrigins,
  cookieDomain: process.env.COOKIE_DOMAIN || undefined,
  r2PublicUrl,
  r2AccountId: process.env.CLOUDFLARE_R2_ACCOUNT_ID || process.env.R2_ACCOUNT_ID || 'dbdba1b10ec8bff95252f8f2073ccf49',
  normalizeLegacyIpUrls(rawUrl) {
    let out = String(rawUrl || '');
    for (const ip of legacyServerIps) {
      const escaped = ip.replace(/\./g, '\\.');
      out = out.replace(new RegExp(`http://${escaped}(:\\d+)?`, 'g'), appUrl);
    }
    return out;
  },
  isLegacyIpHost(hostname) {
    const h = String(hostname || '').toLowerCase();
    return legacyServerIps.includes(h);
  },
};
