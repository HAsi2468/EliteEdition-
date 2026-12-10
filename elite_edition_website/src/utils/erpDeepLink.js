/**
 * Unified ERP-wide deep-link resolver & event dispatcher.
 * Maps any module / entity / record (Chat cards, Global Search, Notifications, URL hashes)
 * to its exact company department, target screen tab, sub-tab, and record modal target.
 */

export const ERP_DEEPLINK_EVENT = 'elite-erp-deeplink';
export const BILLING_DEEPLINK_EVENT = 'elite-billing-deeplink';
const DEEPLINK_GLOBAL_KEY = '__ELITE_ERP_DEEPLINK__';
const DEEPLINK_TTL_MS = 25000;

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

const ENTITY_ROUTE_MATRIX = {
  'Elite Digital Prints': {
    entity: 'Elite Digital Prints',
    department: 'digital_print',
    billingTab: 'jobcards_billing',
    complaintTab: 'jobcards_complain',
    expenseTab: 'jobcards_expense',
    rawTab: 'raw_materials',
  },
  'Elite Edition': {
    entity: 'Elite Edition',
    department: 'elite_edition',
    billingTab: 'ee_invoices',
    complaintTab: 'ee_complaints',
    expenseTab: 'ee_expenses',
    rawTab: 'ee_raw_materials',
  },
  'Elite Fabtex': {
    entity: 'Elite Fabtex',
    department: 'elite_fabtex',
    billingTab: 'ef_invoices',
    complaintTab: 'ef_complaints',
    expenseTab: 'ef_expenses',
    rawTab: 'ef_raw_materials',
  },
  'Sobise': {
    entity: 'Sobise',
    department: 'sobise',
    billingTab: 'so_invoices',
    complaintTab: 'so_complaints',
    expenseTab: 'so_expenses',
    rawTab: 'so_raw_materials',
  },
  'Ethno wear': {
    entity: 'Ethno wear',
    department: 'ethno_wear',
    billingTab: 'ew_invoices',
    complaintTab: 'ew_complaints',
    expenseTab: 'ew_expenses',
    rawTab: 'ew_raw_materials',
  },
  'Yamunaji': {
    entity: 'Yamunaji',
    department: 'yamunaji',
    billingTab: 'yj_invoices',
    complaintTab: 'yj_complaints',
    expenseTab: 'yj_expenses',
    rawTab: 'yj_raw_materials',
  },
  'Elite Stitching': {
    entity: 'Elite Stitching',
    department: 'stitching',
    billingTab: 'es_invoices',
    complaintTab: 'es_complaints',
    expenseTab: 'es_expenses',
    rawTab: 'es_raw_materials',
  },
  'Elite Online': {
    entity: 'Elite Online',
    department: 'elite_online',
    billingTab: 'eo_invoices',
    complaintTab: 'eo_complaints',
    expenseTab: 'eo_expenses',
    rawTab: 'eo_raw_materials',
  },
  'EXEDP': {
    entity: 'EXEDP',
    department: 'exedp',
    billingTab: 'exedp_invoices',
    complaintTab: 'exedp_invoices',
    expenseTab: 'exedp_expenses',
    rawTab: 'exedp_invoices',
  },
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

export function inferEntityFromDocRef(docRef) {
  const s = String(docRef || '').trim();
  if (!s) return '';
  for (const [regex, entity] of DOC_PREFIX_ENTITY_RULES) {
    if (regex.test(s)) return entity;
  }
  return '';
}

export function getEntityRoutes(rawCompanyEntity, fallbackRef = '') {
  const inferred = rawCompanyEntity || inferEntityFromDocRef(fallbackRef) || 'Elite Digital Prints';
  const normalized = normalizeDeepLinkEntity(inferred) || 'Elite Digital Prints';
  return ENTITY_ROUTE_MATRIX[normalized] || ENTITY_ROUTE_MATRIX['Elite Digital Prints'];
}

export function resolveBillingRouteTarget({ companyEntity, docType, docNumber } = {}) {
  const entry = getEntityRoutes(companyEntity, docNumber);
  const isPurchase = docType === 'purchase';
  const isJobChallan = docType === 'job_challan';
  const isChallan = docType === 'challan' || docType === 'delivery_challan';

  return {
    tab: isJobChallan ? 'job_challan' : entry.billingTab,
    department: entry.department,
    companyEntity: entry.entity,
    subTab: isPurchase ? 'purchase' : isChallan ? 'challans' : 'invoices',
    moduleKey: isJobChallan ? 'job_challan' : 'billing',
  };
}

/**
 * Resolve any ERP module / notification / chat card into its exact route target.
 */
export function resolveModuleRouteTarget({
  module = '',
  permissionScope = '',
  action = '',
  companyEntity = '',
  docType = '',
  recordRef = '',
} = {}) {
  const scope = `${permissionScope || ''} ${module || ''}`.trim().toLowerCase();
  const ref = String(recordRef || '').trim();
  const entry = getEntityRoutes(companyEntity, ref);

  if (action === 'SIGNED_COPY_UPLOADED' || scope.includes('billing') || scope.includes('invoice') || scope.includes('purchase') || docType) {
    return resolveBillingRouteTarget({ companyEntity: entry.entity, docType, docNumber: ref });
  }
  if (scope.includes('designerscreen') || scope.includes('designer_screen') || scope.includes('designer screen') || /^DES-\d+/i.test(ref) || /^SM-\d+/i.test(ref)) {
    return { tab: 'designer_screen', department: 'digital_print', companyEntity: 'Elite Digital Prints', moduleKey: 'designer_screen' };
  }
  if (scope.includes('catalogue') || scope.includes('catalog') || scope.includes('design')) {
    return {
      tab: entry.entity === 'Ethno wear' ? 'ew_design' : 'jobcards_catalogue',
      department: entry.entity === 'Ethno wear' ? 'ethno_wear' : 'digital_print',
      companyEntity: entry.entity,
      moduleKey: 'catalogue',
    };
  }
  if (scope.includes('complain') || scope.includes('complaint') || /^COMP-/i.test(ref)) {
    return { tab: entry.complaintTab, department: entry.department, companyEntity: entry.entity, moduleKey: 'complaints' };
  }
  if (scope.includes('expense') || scope.includes('voucher') || /^EXP-/i.test(ref)) {
    return { tab: entry.expenseTab, department: entry.department, companyEntity: entry.entity, moduleKey: 'expenses' };
  }
  if (scope.includes('task') || /^TSK-/i.test(ref)) {
    return { tab: 'task_management', department: entry.department, companyEntity: entry.entity, moduleKey: 'tasks' };
  }
  if (scope.includes('stitching')) {
    return { tab: 'jobcards_stitching_challan', department: 'stitching', companyEntity: 'Elite Stitching', moduleKey: 'stitching_challan' };
  }
  if (scope.includes('printing') || action === 'EDP_EXEC_SUMMARY_REPORT') {
    return { tab: 'jobcards_printing_log', department: 'digital_print', companyEntity: 'Elite Digital Prints', moduleKey: 'printing_log' };
  }
  if (scope.includes('fabric')) {
    return { tab: 'jobcards_fabric', department: 'digital_print', companyEntity: 'Elite Digital Prints', moduleKey: 'fabric' };
  }
  if (scope.includes('inventory') || scope.includes('stock')) {
    return { tab: 'inventory', department: 'elite_online', companyEntity: 'Elite Online', moduleKey: 'inventory' };
  }
  if (scope.includes('party') || scope.includes('crm') || scope.includes('client')) {
    return { tab: 'jobcards_crm', department: entry.department, companyEntity: entry.entity, moduleKey: 'crm' };
  }
  return { tab: 'jobcards_list', department: 'digital_print', companyEntity: 'Elite Digital Prints', moduleKey: 'jobcards' };
}

export function dispatchErpDeepLink(payload) {
  if (typeof window === 'undefined' || !payload) return;
  const fullPayload = { ...payload, timestamp: Date.now() };
  window[DEEPLINK_GLOBAL_KEY] = fullPayload;
  window.dispatchEvent(new CustomEvent(ERP_DEEPLINK_EVENT, { detail: fullPayload }));
  window.dispatchEvent(new CustomEvent(BILLING_DEEPLINK_EVENT, { detail: fullPayload }));
}

export function peekErpDeepLink(moduleKey = null) {
  if (typeof window === 'undefined') return null;
  const pending = window[DEEPLINK_GLOBAL_KEY];
  if (!pending) return null;
  if (Date.now() - (pending.timestamp || 0) > DEEPLINK_TTL_MS) {
    delete window[DEEPLINK_GLOBAL_KEY];
    return null;
  }
  if (moduleKey && pending.moduleKey && pending.moduleKey !== moduleKey) {
    return null;
  }
  return pending;
}

export function clearErpDeepLink(expectedId = null) {
  if (typeof window === 'undefined') return;
  const pending = window[DEEPLINK_GLOBAL_KEY];
  if (!pending) return;
  if (!expectedId || pending.docId === expectedId || pending.recordId === expectedId || pending.docNumber === expectedId || pending.recordRef === expectedId) {
    delete window[DEEPLINK_GLOBAL_KEY];
  }
}

/**
 * Subscribe a module panel cleanly to both initial mount deep-links and live CustomEvent updates.
 */
export function useErpDeepLinkSubscription(moduleKey, handler) {
  // Intentionally plain helper (components wrap in useEffect cleanly with their own deps)
  const pending = peekErpDeepLink(moduleKey);
  if (pending) handler(pending);
}
