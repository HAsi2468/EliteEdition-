/**
 * Enterprise Hash Routing & Department Resolution Utilities
 * Separates route alias mapping and department context inference from the App shell UI.
 */

export const ROUTE_ALIASES = {
  'dashboard': { tab: 'dashboard', dept: null },
  'tasks': { tab: 'task_management', dept: null },
  'task': { tab: 'task_management', dept: null },
  'task-manager': { tab: 'task_management', dept: null },
  'task_management': { tab: 'task_management', dept: null },
  'printing': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'printing_log': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'printing-log': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'printlog': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'print_log': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'jobcards_printing_log': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'fusing': { tab: 'jobcards_fusing_log', dept: 'digital_print' },
  'fusing_log': { tab: 'jobcards_fusing_log', dept: 'digital_print' },
  'fusing-log': { tab: 'jobcards_fusing_log', dept: 'digital_print' },
  'jobcards_fusing_log': { tab: 'jobcards_fusing_log', dept: 'digital_print' },
  'costing': { tab: 'jobcards_costing', dept: 'digital_print' },
  'jobcards_costing': { tab: 'jobcards_costing', dept: 'digital_print' },
  'jobcards-costing': { tab: 'jobcards_costing', dept: 'digital_print' },
  'fabric': { tab: 'jobcards_fabric', dept: 'digital_print' },
  'challans': { tab: 'jobcards_challan', dept: 'digital_print' },
  'challan': { tab: 'jobcards_challan', dept: 'digital_print' },
  'jobcards_challan': { tab: 'jobcards_challan', dept: 'digital_print' },
  'jobcards_fabric': { tab: 'jobcards_fabric', dept: 'digital_print' },
  'finance': { tab: 'ee_invoices', dept: 'elite_edition' },
  'gst': { tab: 'ee_invoices', dept: 'elite_edition' },
  'gstr1': { tab: 'ee_invoices', dept: 'elite_edition' },
  'gstr3b': { tab: 'ee_invoices', dept: 'elite_edition' },
  'billing': { tab: 'ee_invoices', dept: 'elite_edition' },
  'invoices': { tab: 'ee_invoices', dept: 'elite_edition' },
  'invoice': { tab: 'ee_invoices', dept: 'elite_edition' },
  'ee_invoices': { tab: 'ee_invoices', dept: 'elite_edition' },
  'ee_stitching': { tab: 'ee_stitching', dept: 'elite_edition' },
  'ee-stitching': { tab: 'ee_stitching', dept: 'elite_edition' },
  'stitching': { tab: 'ee_stitching', dept: 'elite_edition' },
  'ew_invoices': { tab: 'ew_invoices', dept: 'ethno_wear' },
  'ew_design': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew-design': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew_catalogue': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew-catalogue': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew_design_room': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew-design-room': { tab: 'ew_design', dept: 'ethno_wear' },
  'ethno_wear': { tab: 'ew_invoices', dept: 'ethno_wear' },
  'yj_invoices': { tab: 'yj_invoices', dept: 'yamunaji' },
  'yamunaji': { tab: 'yj_invoices', dept: 'yamunaji' },
  'yj': { tab: 'yj_invoices', dept: 'yamunaji' },
  'yj_rfd': { tab: 'yj_rfd', dept: 'yamunaji' },
  'yj-fabric-process': { tab: 'yj_rfd', dept: 'yamunaji' },
  'yj_fabric_process': { tab: 'yj_rfd', dept: 'yamunaji' },
  'rfd': { tab: 'yj_rfd', dept: 'yamunaji' },
  'fabric_process': { tab: 'yj_rfd', dept: 'yamunaji' },
  'fabric-process': { tab: 'yj_rfd', dept: 'yamunaji' },
  'yamunaji_rfd': { tab: 'yj_rfd', dept: 'yamunaji' },
  'yj_dashboard': { tab: 'yj_dashboard', dept: 'yamunaji' },
  'yj_settings': { tab: 'yj_settings', dept: 'yamunaji' },
  'yj_complaints': { tab: 'yj_complaints', dept: 'yamunaji' },
  'yj_expenses': { tab: 'yj_expenses', dept: 'yamunaji' },
  'jobcards': { tab: 'jobcards_list', dept: 'digital_print' },
  'jobcard': { tab: 'jobcards_list', dept: 'digital_print' },
  'jobcards_list': { tab: 'jobcards_list', dept: 'digital_print' },
  'jobcards_crm': { tab: 'jobcards_crm', dept: 'digital_print' },
  'crm': { tab: 'jobcards_crm', dept: 'digital_print' },
  'jobcards_billing': { tab: 'jobcards_billing', dept: 'digital_print' },
  'jobcards-billing': { tab: 'jobcards_billing', dept: 'digital_print' },
  'design': { tab: 'jobcards_catalogue', dept: 'digital_print' },
  'designs': { tab: 'jobcards_catalogue', dept: 'digital_print' },
  'catalogue': { tab: 'jobcards_catalogue', dept: 'digital_print' },
  'dispatch': { tab: 'jobcards_dispatch', dept: 'digital_print' },
  'jobcards_dispatch': { tab: 'jobcards_dispatch', dept: 'digital_print' },
  'inventory': { tab: 'inventory', dept: 'elite_online' },
  'store': { tab: 'inventory', dept: 'elite_online' },
  'sales': { tab: 'sales', dept: 'elite_online' },
  'catalog': { tab: 'catalog', dept: 'elite_online' },
  'returns': { tab: 'returns', dept: 'elite_online' },
  'complaints': { tab: 'eo_complaints', dept: 'elite_online' },
  'complaint': { tab: 'eo_complaints', dept: 'elite_online' },
  'users': { tab: 'admin', dept: null },
  'user-accounts': { tab: 'admin', dept: null },
  'user_accounts': { tab: 'admin', dept: null },
  'stock-ledger': { tab: 'inventory', dept: 'elite_online' },
  'stock_ledger': { tab: 'inventory', dept: 'elite_online' },
  'ee_complaints': { tab: 'ee_complaints', dept: 'elite_edition' },
  'reports': { tab: 'reports', dept: 'elite_online' },
  'communication': { tab: 'communication', dept: null },
  'chat': { tab: 'communication', dept: null },
  'workspace': { tab: 'workspace', dept: null },
  'raw_materials': { tab: 'raw_materials', dept: null },
  'raw-materials': { tab: 'raw_materials', dept: null },
  'eo-raw-materials': { tab: 'eo_raw_materials', dept: 'elite_online' },
  'eo_raw_materials': { tab: 'eo_raw_materials', dept: 'elite_online' },
  'ee-raw-materials': { tab: 'ee_raw_materials', dept: 'elite_edition' },
  'ee_raw_materials': { tab: 'ee_raw_materials', dept: 'elite_edition' },
  'ef-raw-materials': { tab: 'ef_raw_materials', dept: 'elite_fabtex' },
  'ef_raw_materials': { tab: 'ef_raw_materials', dept: 'elite_fabtex' },
  'ef_rfd': { tab: 'ef_rfd', dept: 'elite_fabtex' },
  'ef-rfd': { tab: 'ef_rfd', dept: 'elite_fabtex' },
  'ef_fabric_process': { tab: 'ef_rfd', dept: 'elite_fabtex' },
  'ef-fabric-process': { tab: 'ef_rfd', dept: 'elite_fabtex' },
  'so-raw-materials': { tab: 'so_raw_materials', dept: 'sobise' },
  'so_raw_materials': { tab: 'so_raw_materials', dept: 'sobise' },
  'ew-raw-materials': { tab: 'ew_raw_materials', dept: 'ethno_wear' },
  'ew_raw_materials': { tab: 'ew_raw_materials', dept: 'ethno_wear' },
  'yj-raw-materials': { tab: 'yj_raw_materials', dept: 'yamunaji' },
  'yj_raw_materials': { tab: 'yj_raw_materials', dept: 'yamunaji' },
  'es-raw-materials': { tab: 'es_raw_materials', dept: 'stitching' },
  'es_raw_materials': { tab: 'es_raw_materials', dept: 'stitching' },
  'es_invoices': { tab: 'es_invoices', dept: 'stitching' },
  'es-invoices': { tab: 'es_invoices', dept: 'stitching' },
  'es_finance': { tab: 'es_invoices', dept: 'stitching' },
  'es-finance': { tab: 'es_invoices', dept: 'stitching' },
  'stitching_invoices': { tab: 'es_invoices', dept: 'stitching' },
  'stitching-invoices': { tab: 'es_invoices', dept: 'stitching' },
  'stitching_finance': { tab: 'es_invoices', dept: 'stitching' },
  'stitching-finance': { tab: 'es_invoices', dept: 'stitching' },
  'eo_invoices': { tab: 'eo_invoices', dept: 'elite_online' },
  'eo_expenses': { tab: 'eo_expenses', dept: 'elite_online' },
  'exedp_dashboard': { tab: 'exedp_dashboard', dept: 'exedp' },
  'exedp_invoices': { tab: 'exedp_invoices', dept: 'exedp' },
  'exedp_finance': { tab: 'exedp_invoices', dept: 'exedp' },
  'exedp_expenses': { tab: 'exedp_expenses', dept: 'exedp' },
  'exedp': { tab: 'exedp_invoices', dept: 'exedp' },
  'voucher': { tab: 'voucher_entry', dept: null },
  'voucher_entry': { tab: 'voucher_entry', dept: null },
  'admin': { tab: 'admin', dept: null },
};

export const ALL_KNOWN_ERP_TABS = new Set([
  'dashboard', 'workspace', 'communication', 'chat', 'task_management', 'tasks', 'task', 'task-manager',
  'elite_online', 'inventory', 'catalog', 'returns', 'sales', 'reports', 'unicommerce', 'myntra', 'admin',
  'ee_dashboard', 'ee_rfd', 'ee_stitching', 'ee_invoices', 'ee_settings', 'ee_complaints', 'ee_expenses', 'ee_raw_materials',
  'ef_dashboard', 'ef_rfd', 'ef_invoices', 'ef_settings', 'ef_complaints', 'ef_expenses', 'ef_raw_materials',
  'so_dashboard', 'so_rfd', 'so_invoices', 'so_settings', 'so_complaints', 'so_expenses', 'so_raw_materials',
  'ew_dashboard', 'ew_rfd', 'ew_invoices', 'ew_settings', 'ew_complaints', 'ew_expenses', 'ew_raw_materials',
  'ew_design',
  'yj_dashboard', 'yj_invoices', 'yj_settings', 'yj_complaints', 'yj_expenses', 'yj_raw_materials', 'yj_rfd',
  'es_dashboard', 'es_invoices', 'es_finance', 'stitching_invoices', 'stitching_finance', 'es_settings', 'es_complaints', 'es_expenses', 'es_raw_materials',
  'eo_scan_pack', 'eo_complaints', 'eo_expenses', 'eo_settings', 'eo_raw_materials', 'eo_invoices',
  'exedp_dashboard', 'exedp_invoices', 'exedp_expenses',
  'raw_materials', 'job_challan', 'jobcards', 'jobcards_list', 'jobcards_catalogue', 'jobcards_tracking', 'jobcards_master',
  'jobcards_fabric', 'jobcards_raw_materials', 'jobcards_settings', 'jobcards_stitching_challan',
  'jobcards_stitching_settings', 'jobcards_printing_log', 'jobcards_fusing_log', 'jobcards_print_entry',
  'jobcards_billing', 'jobcards_costing', 'jobcards_engine', 'jobcards_split_view', 'jobcards_challan',
  'jobcards_complain', 'jobcards_complaints', 'jobcards_expense', 'jobcards_expenses', 'expense_dashboard',
  'expense_create', 'expenses', 'jobcards_qa', 'qa', 'qa_dashboard', 'jobcards_crm', 'crm_department', 'crm',
  'crm_profiles', 'crm_leads', 'jobcards_master_ai', 'master_ai_agent', 'jobcards_business_connection',
  'business_connection', 'complaint_dashboard', 'complaint_create', 'designer_screen', 'designer_module',
  'designer', 'reconciliation', 'ledger-reconciliation', 'voucher', 'voucher_entry', 'stitching_jobcards',
  'stitching_design', 'stitching_fabric', 'stitching_settings', 'stitching',
]);

export function getDepartmentForTab(tab) {
  if (!tab) return null;
  if (tab.startsWith('jobcards') || ['designer_screen', 'designer_module', 'designer', 'expense_dashboard', 'expense_create', 'expenses', 'qa', 'qa_dashboard', 'crm_department', 'crm', 'crm_profiles', 'crm_leads', 'master_ai_agent', 'business_connection', 'complaint_dashboard', 'complaint_create'].includes(tab)) return 'digital_print';
  if (tab === 'raw_materials') {
    const saved = typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department')) : '';
    return saved || 'digital_print';
  }
  if (tab.startsWith('es_') || tab.startsWith('stitching')) return 'stitching';
  if (tab.startsWith('eo_') || ['dashboard', 'inventory', 'catalog', 'returns', 'sales', 'reports', 'unicommerce', 'myntra', 'elite_online'].includes(tab)) return 'elite_online';
  if (tab.startsWith('ee_')) return 'elite_edition';
  if (tab.startsWith('ef_')) return 'elite_fabtex';
  if (tab.startsWith('so_')) return 'sobise';
  if (tab.startsWith('ew_')) return 'ethno_wear';
  if (tab.startsWith('yj_')) return 'yamunaji';
  if (tab.startsWith('exedp_')) return 'exedp';
  return null;
}

export function parseHashRoute(hashStr = '') {
  let clean = (hashStr || '').replace(/^#\/?/, '').trim();
  if (!clean && typeof window !== 'undefined' && window.location.pathname && window.location.pathname !== '/' && window.location.pathname !== '/index.html') {
    clean = window.location.pathname.replace(/^\//, '').trim();
  }
  if (!clean) return { path: '', query: {}, queryString: '' };
  const [pathPart, queryPart] = clean.split('?');
  const path = (pathPart || '').trim().toLowerCase();
  const query = {};
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    for (const [k, v] of params.entries()) {
      query[k] = v;
    }
  }
  return { path, query, queryString: queryPart ? `?${queryPart}` : '' };
}

export function resolveActiveRoute(hashStr = '') {
  const { path, query, queryString } = parseHashRoute(hashStr);
  if (!path) return { tab: null, dept: null, query, queryString, path };

  if (path === 'gst' || path === 'gst-summary' || path === 'balance-sheet') {
    const activeDept = query.dept || (typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department')) : '');
    if (activeDept === 'digital_print') return { tab: 'jobcards_billing', dept: 'digital_print', query, queryString, path };
    if (activeDept === 'stitching') return { tab: 'es_invoices', dept: 'stitching', query, queryString, path };
    if (activeDept === 'elite_edition') return { tab: 'ee_invoices', dept: 'elite_edition', query, queryString, path };
    if (activeDept === 'elite_fabtex') return { tab: 'ef_invoices', dept: 'elite_fabtex', query, queryString, path };
    if (activeDept === 'sobise') return { tab: 'so_invoices', dept: 'sobise', query, queryString, path };
    if (activeDept === 'ethno_wear') return { tab: 'ew_invoices', dept: 'ethno_wear', query, queryString, path };
    if (activeDept === 'yamunaji') return { tab: 'yj_invoices', dept: 'yamunaji', query, queryString, path };
    if (activeDept === 'exedp') return { tab: 'exedp_invoices', dept: 'exedp', query, queryString, path };
    return { tab: 'eo_invoices', dept: 'elite_online', query, queryString, path };
  }

  if (path === 'raw-materials' || path === 'raw_materials') {
    const activeDept = query.dept || (typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department')) : '');
    if (activeDept === 'elite_online') return { tab: 'eo_raw_materials', dept: 'elite_online', query, queryString, path };
    if (activeDept === 'elite_edition') return { tab: 'ee_raw_materials', dept: 'elite_edition', query, queryString, path };
    if (activeDept === 'elite_fabtex') return { tab: 'ef_raw_materials', dept: 'elite_fabtex', query, queryString, path };
    if (activeDept === 'sobise') return { tab: 'so_raw_materials', dept: 'sobise', query, queryString, path };
    if (activeDept === 'ethno_wear') return { tab: 'ew_raw_materials', dept: 'ethno_wear', query, queryString, path };
    if (activeDept === 'yamunaji') return { tab: 'yj_raw_materials', dept: 'yamunaji', query, queryString, path };
    if (activeDept === 'stitching') return { tab: 'es_raw_materials', dept: 'stitching', query, queryString, path };
    return { tab: 'raw_materials', dept: activeDept || null, query, queryString, path };
  }

  if (path === 'fabric-process' || path === 'fabric_process' || path === 'rfd') {
    const activeDept = query.dept || (typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department')) : '');
    if (activeDept === 'elite_fabtex') return { tab: 'ef_rfd', dept: 'elite_fabtex', query, queryString, path };
    if (activeDept === 'sobise') return { tab: 'so_rfd', dept: 'sobise', query, queryString, path };
    if (activeDept === 'elite_edition') return { tab: 'ee_rfd', dept: 'elite_edition', query, queryString, path };
    if (activeDept === 'ethno_wear') return { tab: 'ew_rfd', dept: 'ethno_wear', query, queryString, path };
    return { tab: 'yj_rfd', dept: 'yamunaji', query, queryString, path };
  }

  const alias = ROUTE_ALIASES[path] || ROUTE_ALIASES[path.replace(/-/g, '_')] || ROUTE_ALIASES[path.replace(/_/g, '-')];
  if (alias) {
    return { tab: alias.tab, dept: alias.dept, query, queryString, path };
  }

  if (path === 'staff-onboarding' || path === 'staff_onboarding') {
    return { tab: 'dashboard', dept: null, query, queryString, path, openStaffOnboarding: true };
  }

  const normalizedUnder = path.replace(/-/g, '_');
  if (ALL_KNOWN_ERP_TABS.has(path) || ALL_KNOWN_ERP_TABS.has(normalizedUnder)) {
    const tabName = ALL_KNOWN_ERP_TABS.has(normalizedUnder) ? normalizedUnder : path;
    const dept = getDepartmentForTab(tabName);
    return { tab: tabName, dept, query, queryString, path };
  }

  return { tab: 'not-found', dept: null, query, queryString, path, isNotFound: true };
}

export function getCanonicalHashForTab(tab, queryString = '') {
  let alias = tab;
  if (tab === 'task_management') alias = 'tasks';
  else if (tab === 'jobcards_billing') alias = 'jobcards_billing';
  else if (tab === 'ee_invoices') alias = 'finance';
  else if (tab === 'jobcards_printing_log') alias = 'printing';
  else if (tab === 'jobcards_fusing_log') alias = 'fusing';
  else if (tab === 'jobcards_fabric') alias = 'fabric';
  else if (tab === 'jobcards_challan') alias = 'challans';
  else if (tab === 'jobcards_dispatch') alias = 'dispatch';
  else if (tab === 'jobcards_list') alias = 'jobcards';
  else if (tab === 'jobcards_catalogue') alias = 'design';
  else if (tab === 'stock_ledger') alias = 'stock-ledger';
  else if (tab === 'eo_raw_materials') alias = 'eo-raw-materials';
  else if (tab === 'ee_raw_materials') alias = 'ee-raw-materials';
  else if (tab === 'ee_stitching') alias = 'ee-stitching';
  else if (tab === 'ef_raw_materials') alias = 'ef-raw-materials';
  else if (tab === 'ef_rfd') alias = 'ef-fabric-process';
  else if (tab === 'so_raw_materials') alias = 'so-raw-materials';
  else if (tab === 'ew_raw_materials') alias = 'ew-raw-materials';
  else if (tab === 'ew_design') alias = 'ew-design';
  else if (tab === 'yj_raw_materials') alias = 'yj-raw-materials';
  else if (tab === 'yj_rfd') alias = 'yj-fabric-process';
  else if (tab === 'es_raw_materials') alias = 'es-raw-materials';
  else if (tab === 'raw_materials') alias = 'raw-materials';
  return `#${alias}${queryString}`;
}
