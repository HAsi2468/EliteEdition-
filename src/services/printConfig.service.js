/**
 * Print & Operations Configuration Service
 * Encapsulates PrintConfig defaults, field mutation validation, operator merging,
 * TTL caching, and system maintenance lock state away from Express HTTP handlers.
 */
const httpStatus = require('http-status').default;
const db = require('../db/models');
const logger = require('../config/logger');
const TtlCache = require('../utils/ttlCache');
const ApiError = require('../utils/ApiError');

const printConfigCache = new TtlCache({ maxEntries: 10, defaultTtlMs: 30000 });

const DEFAULT_SYSTEM_LOCK_MESSAGE =
  'System operations are temporarily paused by Administrator for routine maintenance. Please wait, operations will resume automatically.';

const INITIAL_CONFIG_DOCUMENT = {
  isConfig: true,
  categories: ['Cotton', 'Polyester', 'Silk'],
  passes: ['1 Pass', '2 Pass'],
  parties: ['Wholesale'],
  paperTypes: ['A++', 'A+', 'A'],
  rawMaterials: ['A++', 'A+', 'A', 'Grando Ink', 'Printdot Ink'],
  sublimationPanna: ['44', '60', '64'],
  sublimationQualities: ['70 GSM', '80 GSM', '90 GSM'],
  butterPanna: ['44', '60'],
  inkColors: ['C', 'M', 'Y', 'K', 'C.S.'],
  inkCanSizes: ['1 Ltr', '5 Ltr', '10 Ltr'],
};

const DEFAULT_CONFIG_ARRAYS = [
  ['paperTypes', ['A++', 'A+', 'A'], (arr) => arr.includes('Sublimation Paper')],
  ['rawMaterials', ['A++', 'A+', 'A', 'Grando Ink', 'Printdot Ink']],
  ['sublimationPanna', ['44', '60', '64']],
  ['sublimationQualities', ['70 GSM', '80 GSM', '90 GSM']],
  ['butterPanna', ['44', '60']],
  ['inkColors', ['C', 'M', 'Y', 'K', 'C.S.']],
  ['inkCanSizes', ['1 Ltr', '5 Ltr', '10 Ltr']],
  ['stitchingCategories', ['SUIT', 'KURTI', 'DUPATTA', 'TOP', 'BOTTOM', 'LEHENGA', 'STITCHING SET', 'KIDS', 'ETHNIC']],
  ['stitchingLabels', ['Elite Edition', 'Private Label', 'Custom Brand']],
  ['finishingOptions', ['Standard Finishing', 'Iron & Pack', 'Overlock', 'Embroidery Finish', 'Premium Box']],
  ['stitchingParties', ['Wholesale Party', 'Direct Client', 'Retailer']],
  ['stitchingDeliveryBy', ['Party Delivery', 'Self Pickup', 'Courier / Cargo']],
  ['expenseInCategories', ['Petty Cash Top-up', 'Client Payment / Advance', 'Scrap / Waste Sale', 'Refund / Cashback', 'Other Receipt']],
  [
    'expenseOutCategories',
    [
      'Machine Maintenance & Service',
      'Ink & Consumables',
      'Spare Parts & Repairs',
      'Paper & Transfer Film',
      'Tea & Refreshments',
      'Carriage & Freight',
      'Salary / Daily Wages',
      'Electricity & Utility',
      'Stationery & Office',
      'Other Expense',
    ],
  ],
  ['expensePaymentModes', ['Cash', 'UPI / GPay / PhonePe', 'Bank Transfer (NEFT/RTGS)', 'Cheque', 'Credit / Debit Card', 'Other']],
];

const VALID_CONFIG_FIELDS = new Set([
  'categories', 'passes', 'parties', 'widths', 'fabrics', 'designers', 'colourMatchings', 'operators',
  'complaintCategories', 'complaint_subcategory',
  'paperTypes', 'billToOptions', 'shipToOptions', 'machines',
  'machine_profile', 'temperatures', 'speeds', 'startingJobNo', 'rawMaterials',
  'sublimationPanna', 'sublimationQualities', 'butterPanna', 'inkColors', 'inkCanSizes',
  'deliveryOptions', 'lotPartyMap', 'companyName', 'companyGstin', 'companyAddress',
  'companyPhone', 'companyEmail', 'companyBankName', 'companyAccountNo', 'companyIfscCode', 'companyTerms',
  'companyState', 'companyStateCode', 'companyCity', 'companyPincode', 'companyCountry',
  'paymentDueDays', 'startingInvoiceNo', 'invoicePrefix', 'invoiceSuffix',
  'stitchingCategories', 'stitchingLabels', 'finishingOptions', 'stitchingParties', 'stitchingBillTo', 'stitchingShipTo', 'stitchingDeliveryBy',
  'expenseInCategories', 'expenseOutCategories', 'expensePaymentModes',
]);

const COMPANY_STRING_FIELDS = [
  'companyName', 'companyGstin', 'companyAddress', 'companyPhone', 'companyEmail',
  'companyBankName', 'companyAccountNo', 'companyIfscCode', 'companyTerms',
];

const NUMERIC_SCALAR_FIELDS = {
  startingJobNo: 1,
  startingInvoiceNo: 1001,
  paymentDueDays: 30,
};

/**
 * Populates any missing default option arrays on a PrintConfig document in place.
 * @param {object} config
 * @returns {boolean} True if any default list was initialized or upgraded.
 */
function hydrateDefaultConfigArrays(config) {
  let changed = false;
  for (const [field, defaults, extraResetCheck] of DEFAULT_CONFIG_ARRAYS) {
    const current = config[field];
    if (!current || current.length === 0 || (extraResetCheck && extraResetCheck(current))) {
      config[field] = [...defaults];
      changed = true;
    }
  }
  return changed;
}

/**
 * Ensures the singleton PrintConfig document exists and contains required defaults.
 */
async function ensurePrintConfig() {
  let config = await db.PrintConfig.findOne({ isConfig: true });
  if (!config) {
    config = await db.PrintConfig.create({ ...INITIAL_CONFIG_DOCUMENT });
  }

  if (hydrateDefaultConfigArrays(config)) {
    await config.save();
    printConfigCache.clear();
  }
  return config;
}

/**
 * Fetches cached PrintConfig enriched with screen-authorized user names.
 */
async function getEnrichedPrintConfig() {
  return printConfigCache.withCache('printConfig:full', 30000, async () => {
    const config = await ensurePrintConfig();

    let autoUsers = [];
    try {
      const usersWithAccess = await db.user.find(
        {
          $or: [
            { role: 'admin' },
            { permissions: { $in: ['jobcards_printing_log', 'jobcards', 'jobcards_list', 'stitching_jobcards'] } },
          ],
        },
        { name: 1, email: 1 }
      ).lean();

      autoUsers = usersWithAccess.map((u) => (u.name || '').trim()).filter(Boolean);
    } catch (err) {
      logger.warn('Failed to fetch auto users for operators: %o', err);
    }

    const payload = config.toObject ? config.toObject() : { ...config };
    payload.operators = Array.from(new Set([...(config.operators || []), ...autoUsers]));
    payload.autoScreenUsers = autoUsers;

    if (config.complaintSubCategories) {
      if (config.complaintSubCategories instanceof Map) {
        payload.complaintSubCategories = Object.fromEntries(config.complaintSubCategories);
      } else if (typeof config.complaintSubCategories === 'object') {
        payload.complaintSubCategories = config.complaintSubCategories;
      }
    }

    return payload;
  });
}

/**
 * Applies structured company/invoicing metadata onto a PrintConfig record.
 */
function applyCompanySettings(config, companyData) {
  if (!companyData || typeof companyData !== 'object') {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Missing companyData');
  }

  for (const key of COMPANY_STRING_FIELDS) {
    if (companyData[key] !== undefined) {
      config[key] = companyData[key];
    }
  }
  if (companyData.paymentDueDays !== undefined) {
    config.paymentDueDays = Number(companyData.paymentDueDays) || 30;
  }
  if (companyData.startingInvoiceNo !== undefined) {
    config.startingInvoiceNo = Number(companyData.startingInvoiceNo) || 1001;
  }
  if (companyData.invoicePrefix !== undefined) {
    config.invoicePrefix = companyData.invoicePrefix || 'EDP-INV-';
  }
  if (companyData.invoiceSuffix !== undefined) {
    config.invoiceSuffix = companyData.invoiceSuffix || '';
  }

  return config;
}

/**
 * Validates and mutates a PrintConfig field in place according to update action rules.
 */
function applyConfigMutation(config, { action, field, value, machineName, categoryName }) {
  if (!action || !field || value === undefined) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Missing action, field, or value');
  }

  if (!VALID_CONFIG_FIELDS.has(field)) {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid field');
  }

  if (field === 'machines') {
    const machines = config.machines || [];
    if (action === 'add') {
      if (!machines.find((m) => m.name === value)) {
        machines.push({ name: value, profiles: [] });
      }
      config.machines = machines;
    } else if (action === 'remove') {
      config.machines = machines.filter((m) => m.name !== value);
    } else {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid action (use add or remove)');
    }
    return config;
  }

  if (field === 'machine_profile') {
    if (!machineName) throw new ApiError(httpStatus.BAD_REQUEST, 'Missing machineName');
    const machine = (config.machines || []).find((m) => m.name === machineName);
    if (!machine) throw new ApiError(httpStatus.BAD_REQUEST, 'Machine not found');

    if (action === 'add') {
      if (!machine.profiles.includes(value)) machine.profiles.push(value);
    } else if (action === 'remove') {
      machine.profiles = machine.profiles.filter((p) => p !== value);
    } else {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid action (use add or remove)');
    }
    return config;
  }

  if (field === 'complaint_subcategory') {
    if (!categoryName) throw new ApiError(httpStatus.BAD_REQUEST, 'Missing categoryName');
    if (!config.complaintSubCategories) config.complaintSubCategories = new Map();

    const currentSubList = config.complaintSubCategories.get(categoryName) || [];
    if (action === 'add') {
      if (!currentSubList.includes(value)) {
        config.complaintSubCategories.set(categoryName, [...currentSubList, value]);
      }
    } else if (action === 'remove') {
      config.complaintSubCategories.set(
        categoryName,
        currentSubList.filter((p) => p !== value)
      );
    } else {
      throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid action (use add or remove)');
    }
    return config;
  }

  if (Object.prototype.hasOwnProperty.call(NUMERIC_SCALAR_FIELDS, field)) {
    config[field] = Number(value) || NUMERIC_SCALAR_FIELDS[field];
    return config;
  }

  if (field === 'invoicePrefix' || field === 'invoiceSuffix' || field.startsWith('company')) {
    config[field] = value;
    return config;
  }

  if (!config[field]) config[field] = [];
  if (action === 'add') {
    if (!config[field].includes(value)) config[field].push(value);
  } else if (action === 'remove') {
    config[field] = config[field].filter((item) => item !== value);
  } else {
    throw new ApiError(httpStatus.BAD_REQUEST, 'Invalid action (use add or remove)');
  }

  return config;
}

/**
 * Applies a PrintConfig update mutation, persists the document, and invalidates caches.
 */
async function updatePrintConfigField({ action, field, value, machineName, categoryName, companyData }) {
  const config = await ensurePrintConfig();

  if (action === 'set_company' && companyData) {
    applyCompanySettings(config, companyData);
  } else {
    applyConfigMutation(config, { action, field, value, machineName, categoryName });
  }

  await config.save();
  printConfigCache.clear();
  return config;
}

/**
 * Returns the cached system maintenance lock status payload.
 */
async function getSystemLockStatus() {
  return printConfigCache.withCache('printConfig:lock', 15000, async () => {
    const config = await ensurePrintConfig();
    return {
      success: true,
      isSystemLocked: Boolean(config.isSystemLocked),
      systemLockedAt: config.systemLockedAt || null,
      systemLockedBy: config.systemLockedBy || '',
      systemLockMessage: config.systemLockMessage || DEFAULT_SYSTEM_LOCK_MESSAGE,
    };
  });
}

/**
 * Persists a maintenance lock toggle and clears PrintConfig caches.
 */
async function updateSystemLockStatus({ isSystemLocked, message, updatedBy }) {
  const config = await ensurePrintConfig();

  config.isSystemLocked = Boolean(isSystemLocked);
  config.systemLockedAt = config.isSystemLocked ? new Date() : null;
  config.systemLockedBy = updatedBy || (config.isSystemLocked ? 'Admin' : '');
  if (message && typeof message === 'string' && message.trim()) {
    config.systemLockMessage = message.trim();
  }

  await config.save();
  printConfigCache.clear();

  return {
    isSystemLocked: config.isSystemLocked,
    systemLockedAt: config.systemLockedAt,
    systemLockedBy: config.systemLockedBy,
    systemLockMessage: config.systemLockMessage,
  };
}

function clearPrintConfigCache() {
  printConfigCache.clear();
}

module.exports = {
  VALID_CONFIG_FIELDS,
  DEFAULT_SYSTEM_LOCK_MESSAGE,
  hydrateDefaultConfigArrays,
  applyCompanySettings,
  applyConfigMutation,
  ensurePrintConfig,
  getEnrichedPrintConfig,
  updatePrintConfigField,
  getSystemLockStatus,
  updateSystemLockStatus,
  clearPrintConfigCache,
};
