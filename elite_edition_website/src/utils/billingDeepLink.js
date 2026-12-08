/**
 * Shared deep-link & company-to-tab resolution helpers for opening Billing / Purchase / Challan
 * records straight from Chat activity cards into the right company screen, sub-tab, and modal.
 */

export const BILLING_DEEPLINK_EVENT = 'elite-billing-deeplink';
const DEEPLINK_GLOBAL_KEY = '__ELITE_BILLING_DEEPLINK__';
const DEEPLINK_TTL_MS = 20000;

export function normalizeDeepLinkEntity(raw) {
  if (!raw) return '';
  const s = String(raw).trim();
  if (/^ex[-_]?edp$/i.test(s) || /^exedp$/i.test(s)) return 'EXEDP';
  if (/^elite\s*digital\s*print/i.test(s) || /^edp$/i.test(s) || s === 'digital_print') return 'Elite Digital Prints';
  if (/^elite\s*stitch/i.test(s) || /^es$/i.test(s) || s === 'stitching') return 'Elite Stitching';
  if (/^elite\s*edition/i.test(s) || /^ee$/i.test(s) || s === 'elite_edition') return 'Elite Edition';
  if (/^elite\s*fabtex/i.test(s) || /^ef$/i.test(s) || s === 'elite_fabtex') return 'Elite Fabtex';
  if (/^sobise/i.test(s) || /^so$/i.test(s)) return 'Sobise';
  if (/^elite\s*online/i.test(s) || /^eo[n]?$/i.test(s) || s === 'elite_online') return 'Elite Online';
  if (/^ethno\s*wear/i.test(s) || /^ew$/i.test(s) || s === 'ethno_wear') return 'Ethno wear';
  if (/^yamunaji/i.test(s) || /^yj$/i.test(s) || s === 'yamunaji') return 'Yamunaji';
  return s;
}

const COMPANY_ROUTE_TABLE = {
  'Elite Digital Prints': { tab: 'jobcards_billing', department: 'digital_print', entity: 'Elite Digital Prints' },
  'Elite Edition': { tab: 'ee_invoices', department: 'elite_edition', entity: 'Elite Edition' },
  'Elite Fabtex': { tab: 'ef_invoices', department: 'elite_fabtex', entity: 'Elite Fabtex' },
  'Sobise': { tab: 'so_invoices', department: 'sobise', entity: 'Sobise' },
  'Ethno wear': { tab: 'ew_invoices', department: 'ethno_wear', entity: 'Ethno wear' },
  'Yamunaji': { tab: 'yj_invoices', department: 'yamunaji', entity: 'Yamunaji' },
  'Elite Stitching': { tab: 'es_invoices', department: 'stitching', entity: 'Elite Stitching' },
  'Elite Online': { tab: 'eo_invoices', department: 'elite_online', entity: 'Elite Online' },
  'EXEDP': { tab: 'exedp_invoices', department: 'exedp', entity: 'EXEDP' },
};

const DOC_PREFIX_ENTITY_RULES = [
  [/EXEDP/i, 'EXEDP'],
  [/\bEDP(?:\s*[-/]|\d)/i, 'Elite Digital Prints'],
  [/\bEE\s*[-/]/i, 'Elite Edition'],
  [/\bEF\s*[-/]/i, 'Elite Fabtex'],
  [/\bSO\s*[-/]/i, 'Sobise'],
  [/\bSOB\s*[-/]/i, 'Sobise'],
  [/\bEW\s*[-/]/i, 'Ethno wear'],
  [/\bYJ\s*[-/]/i, 'Yamunaji'],
  [/\bES\s*[-/]/i, 'Elite Stitching'],
  [/\bEO\s*[-/]/i, 'Elite Online'],
  [/\bEON\s*[-/]/i, 'Elite Online'],
];

/**
 * Infer companyEntity from a document reference such as "EDP/26-27/583" or "DC SO-2627-014".
 */
export function inferEntityFromDocRef(docRef) {
  const s = String(docRef || '').trim();
  if (!s) return '';
  for (const [regex, entity] of DOC_PREFIX_ENTITY_RULES) {
    if (regex.test(s)) return entity;
  }
  return '';
}

/**
 * Resolve target App tab, department ID, and billing sub-tab for a document card.
 */
export function resolveBillingRouteTarget({ companyEntity, docType, docNumber } = {}) {
  const inferred = companyEntity || inferEntityFromDocRef(docNumber) || 'Elite Digital Prints';
  const normalized = normalizeDeepLinkEntity(inferred) || 'Elite Digital Prints';
  const entry = COMPANY_ROUTE_TABLE[normalized] || COMPANY_ROUTE_TABLE['Elite Digital Prints'];

  const isPurchase = docType === 'purchase';
  const isJobChallan = docType === 'job_challan';
  const isChallan = docType === 'challan' || docType === 'delivery_challan';

  return {
    tab: isJobChallan ? 'job_challan' : entry.tab,
    department: entry.department,
    companyEntity: entry.entity,
    subTab: isPurchase ? 'purchase' : isChallan ? 'challans' : 'invoices',
  };
}

/**
 * Store pending deep-link payload and notify already-mounted panels.
 */
export function dispatchBillingDeepLink(payload) {
  if (typeof window === 'undefined' || !payload) return;
  const fullPayload = { ...payload, timestamp: Date.now() };
  window[DEEPLINK_GLOBAL_KEY] = fullPayload;
  window.dispatchEvent(new CustomEvent(BILLING_DEEPLINK_EVENT, { detail: fullPayload }));
}

/**
 * Peek without clearing (useful when a parent Billing tab mounts a child Challan panel).
 */
export function peekBillingDeepLink() {
  if (typeof window === 'undefined') return null;
  const pending = window[DEEPLINK_GLOBAL_KEY];
  if (!pending) return null;
  if (Date.now() - (pending.timestamp || 0) > DEEPLINK_TTL_MS) {
    delete window[DEEPLINK_GLOBAL_KEY];
    return null;
  }
  return pending;
}

/**
 * Clear pending deep-link after the target modal/search has handled it.
 */
export function clearBillingDeepLink(expectedId = null) {
  if (typeof window === 'undefined') return;
  const pending = window[DEEPLINK_GLOBAL_KEY];
  if (!pending) return;
  if (!expectedId || pending.docId === expectedId || pending.docNumber === expectedId) {
    delete window[DEEPLINK_GLOBAL_KEY];
  }
}
