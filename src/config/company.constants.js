/**
 * Master Centralized Company Registry & Scoping Constants (Backend)
 * Enforces strict multi-tenant isolation across all sister companies.
 */

const COMPANIES = [
  {
    id: 'elite_online',
    code: 'EON',
    name: 'Elite Online',
    type: 'E-Commerce Store & Operations',
    aliases: ['elite_online', 'eon', 'elite online', 'elite online store'],
  },
  {
    id: 'digital_print',
    code: 'EDP',
    name: 'Elite Digital Print',
    type: 'Digital Textile Printing',
    aliases: ['digital_print', 'edp', 'elite digital print', 'elite digital prints', 'digital print'],
  },
  {
    id: 'stitching',
    code: 'ES',
    name: 'Elite Stitching',
    type: 'Garment Stitching & Manufacturing',
    aliases: ['stitching', 'es', 'elite stitching', 'garment stitching'],
  },
  {
    id: 'elite_edition',
    code: 'EE',
    name: 'Elite Edition',
    type: 'Wholesale & Corporate Entity',
    aliases: ['elite_edition', 'ee', 'elite edition', 'wholesale'],
  },
  {
    id: 'elite_fabtex',
    code: 'EF',
    name: 'Elite Fabtex',
    type: 'Fabric & Textile Sales Entity',
    aliases: ['elite_fabtex', 'ef', 'elite fabtex', 'fabtex'],
  },
  {
    id: 'sobise',
    code: 'SO',
    name: 'Sobise',
    type: 'Fashion & Corporate Entity',
    aliases: ['sobise', 'so', 'sobise entity'],
  },
  {
    id: 'ethno_wear',
    code: 'EW',
    name: 'Ethno wear',
    type: 'Ethnic Wear & Apparel Brand',
    aliases: ['ethno_wear', 'ew', 'ethno wear', 'ethnowear', 'ethno'],
  },
  {
    id: 'yamunaji',
    code: 'YJ',
    name: 'Yamunaji',
    type: 'Textile & Corporate Sales Entity',
    aliases: ['yamunaji', 'yj', 'yamuna ji', 'yamuna'],
  },
  {
    id: 'exedp',
    code: 'EXEDP',
    name: 'EXEDP',
    type: 'Old Data Management',
    aliases: ['exedp', 'ex-edp', 'ex_edp', 'old edp', 'exedp old data'],
  },
];

const COMPANY_IDS = COMPANIES.map((c) => c.id);

function normalizeCompanyId(input) {
  if (!input) return null;
  if (typeof input === 'object') {
    input = input.id || input.companyId || input.company_id || input.code || input.companyCode || input.name || '';
  }
  if (!input) return null;
  const str = String(input).trim().toLowerCase();
  for (const c of COMPANIES) {
    if (
      c.id === str ||
      c.code.toLowerCase() === str ||
      c.name.toLowerCase() === str ||
      c.aliases.includes(str)
    ) {
      return c.id;
    }
  }
  return null;
}

function getCompanyEntityName(companyId) {
  const norm = normalizeCompanyId(companyId);
  const found = COMPANIES.find((c) => c.id === norm);
  return found ? found.name : 'Elite Online';
}

function getCompanyById(companyId) {
  const norm = normalizeCompanyId(companyId);
  return COMPANIES.find((c) => c.id === norm) || COMPANIES[0];
}

function getCompanyAliases(companyId) {
  const norm = normalizeCompanyId(companyId);
  const found = COMPANIES.find((c) => c.id === norm);
  return found ? found.aliases : [];
}

/**
 * Builds a strict MongoDB filter for a company
 * Matches both `company_id` and legacy `companyEntity` / invoice prefixes
 */
function buildCompanyFilter(companyId) {
  const canonicalId = normalizeCompanyId(companyId) || 'elite_online';
  const comp = getCompanyById(canonicalId);
  const aliases = comp.aliases;
  const name = comp.name;
  const code = comp.code;

  return {
    $or: [
      { company_id: canonicalId },
      { companyEntity: { $in: [name, ...aliases] } },
      { companyEntity: new RegExp(`^${name}$`, 'i') },
      ...(code ? [{ invoiceNo: new RegExp(`^${code}`, 'i') }] : [])
    ]
  };
}

/**
 * Resolves any company alias (e.g. 'digital_print', 'edp', 'Elite Digital Prints')
 * to the canonical stored `companyEntity` display name (e.g. 'Elite Digital Print').
 */
function resolveCanonicalCompanyEntity(input, fallback = 'Elite Digital Print') {
  const str = String(input || '').trim();
  if (!str || ['undefined', 'null'].includes(str.toLowerCase())) {
    return fallback;
  }
  if (str.toLowerCase() === 'all') {
    return 'All';
  }
  const norm = normalizeCompanyId(str);
  return norm ? getCompanyEntityName(norm) : str;
}

/**
 * Builds an alias-safe MongoDB filter matching all known `companyEntity` variants
 * for Elite Digital Print ('Elite Digital Print', 'Elite Digital Prints', 'digital_print', 'EDP', etc.).
 */
function buildEdpEntityFilter({ includeUnset = true, field = 'companyEntity' } = {}) {
  const edp = COMPANIES.find((c) => c.id === 'digital_print') || {
    name: 'Elite Digital Print',
    aliases: ['digital_print', 'edp', 'elite digital print', 'elite digital prints', 'digital print'],
  };
  const exactVariants = Array.from(new Set([
    edp.name,
    'Elite Digital Prints',
    'EDP',
    'Digital Print',
    'Digital Prints',
    ...(edp.aliases || []),
  ]));
  const orConditions = [
    { [field]: { $in: exactVariants } },
    { [field]: { $regex: /^(?:elite\s*digital\s*prints?|digital_print|digital\s*prints?|edp|elite_digital_print)$/i } },
  ];
  if (includeUnset) {
    orConditions.push(
      { [field]: { $exists: false } },
      { [field]: null },
      { [field]: '' }
    );
  }
  return { $or: orConditions };
}

module.exports = {
  COMPANIES,
  COMPANY_IDS,
  normalizeCompanyId,
  getCompanyEntityName,
  getCompanyById,
  getCompanyAliases,
  buildCompanyFilter,
  resolveCanonicalCompanyEntity,
  buildEdpEntityFilter,
};
