const PDFDocument = require('pdfkit');
const db = require('../db/models');
const logger = require('../config/logger');

const COMPANY_BRANDS = {
  digital_print: {
    id: 'digital_print',
    code: 'EDP',
    name: 'Elite Digital Prints',
    aliases: ['Elite Digital Prints', 'Elite Digital Print', 'EDP', 'digital_print', 'digital_prints'],
    invoicePrefixRegex: '^EDP',
    primary: '#1d4ed8',
    dark: '#1e3a8a',
    tint: '#eff6ff',
    border: '#bfdbfe',
  },
  stitching: {
    id: 'stitching',
    code: 'ES',
    name: 'Elite Stitching',
    aliases: ['Elite Stitching', 'ES', 'stitching', 'Garment Stitching'],
    invoicePrefixRegex: '^ES',
    primary: '#10b981',
    dark: '#065f46',
    tint: '#ecfdf5',
    border: '#a7f3d0',
  },
  elite_edition: {
    id: 'elite_edition',
    code: 'EE',
    name: 'Elite Edition',
    aliases: ['Elite Edition', 'EE', 'elite_edition'],
    invoicePrefixRegex: '^EE',
    primary: '#8b5cf6',
    dark: '#5b21b6',
    tint: '#f5f3ff',
    border: '#ddd6fe',
  },
  elite_fabtex: {
    id: 'elite_fabtex',
    code: 'EF',
    name: 'Elite Fabtex',
    aliases: ['Elite Fabtex', 'EF', 'elite_fabtex', 'Fabtex'],
    invoicePrefixRegex: '^EF',
    primary: '#f59e0b',
    dark: '#92400e',
    tint: '#fffbeb',
    border: '#fde68a',
  },
  elite_online: {
    id: 'elite_online',
    code: 'EON',
    name: 'Elite Online',
    aliases: ['Elite Online', 'Elite Online (EON)', 'EON', 'elite_online'],
    invoicePrefixRegex: '^EON',
    primary: '#6366f1',
    dark: '#3730a3',
    tint: '#eef2ff',
    border: '#c7d2fe',
  },
  sobise: {
    id: 'sobise',
    code: 'SO',
    name: 'Sobise',
    aliases: ['Sobise', 'SO', 'sobise'],
    invoicePrefixRegex: '^SO',
    primary: '#e11d48',
    dark: '#881337',
    tint: '#fff1f2',
    border: '#fecdd3',
  },
  ethno_wear: {
    id: 'ethno_wear',
    code: 'EW',
    name: 'Ethno wear',
    aliases: ['Ethno wear', 'Ethnowear', 'EW', 'ethno_wear'],
    invoicePrefixRegex: '^EW',
    primary: '#8b5a2b',
    dark: '#5c3a1a',
    tint: '#fdf8f3',
    border: '#e5cfb8',
  },
  yamunaji: {
    id: 'yamunaji',
    code: 'YJ',
    name: 'Yamunaji',
    aliases: ['Yamunaji', 'YJ', 'yamunaji'],
    invoicePrefixRegex: '^YJ',
    primary: '#0ea5e9',
    dark: '#075985',
    tint: '#f0f9ff',
    border: '#bae6fd',
  },
  exedp: {
    id: 'exedp',
    code: 'EXEDP',
    name: 'EXEDP',
    aliases: ['EXEDP', 'EX-EDP', 'exedp', 'EXEDP (Elite Digital Prints - Old Data)'],
    invoicePrefixRegex: '^EXEDP',
    primary: '#475569',
    dark: '#1e293b',
    tint: '#f8fafc',
    border: '#cbd5e1',
  },
};

function resolveCompany(rawCompany) {
  const raw = String(rawCompany || 'digital_print').trim();
  const lower = raw.toLowerCase();
  const clean = lower.replace(/[\s-]+/g, '_');
  if (COMPANY_BRANDS[clean]) return COMPANY_BRANDS[clean];

  for (const b of Object.values(COMPANY_BRANDS)) {
    if (
      b.code.toLowerCase() === lower ||
      b.name.toLowerCase() === lower ||
      b.aliases.some((a) => a.toLowerCase() === lower)
    ) {
      return b;
    }
  }
  if (lower.includes('exedp') || lower.includes('ex-edp')) return COMPANY_BRANDS.exedp;
  if (lower.includes('stitch')) return COMPANY_BRANDS.stitching;
  if (lower.includes('ethno')) return COMPANY_BRANDS.ethno_wear;
  if (lower.includes('sobise')) return COMPANY_BRANDS.sobise;
  if (lower.includes('fabtex')) return COMPANY_BRANDS.elite_fabtex;
  if (lower.includes('yamuna')) return COMPANY_BRANDS.yamunaji;
  if (lower.includes('online') || lower.includes('eon')) return COMPANY_BRANDS.elite_online;
  if (lower.includes('edition')) return COMPANY_BRANDS.elite_edition;
  return COMPANY_BRANDS.digital_print;
}

function buildStrictCompanyRegexList(brand) {
  return brand.aliases.map((a) => new RegExp(`^${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i'));
}

function getCurrentFinancialYear() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1; // 1-12
  const startYear = m >= 4 ? y : y - 1;
  const endShort = String(startYear + 1).slice(-2);
  return `${startYear}-${endShort}`;
}

function getFyDateBounds(fyStr, asOnDateStr) {
  const fy = String(fyStr || getCurrentFinancialYear()).trim();
  const match = fy.match(/^(\d{4})-(\d{2,4})$/);
  const startYear = match ? parseInt(match[1], 10) : new Date().getFullYear();
  const endYear = startYear + 1;

  const fyStart = new Date(`${startYear}-04-01T00:00:00.000Z`);
  const fyEnd = new Date(`${endYear}-03-31T23:59:59.999Z`);

  let asOn = new Date();
  if (asOnDateStr && /^\d{4}-\d{2}-\d{2}$/.test(String(asOnDateStr).trim())) {
    asOn = new Date(`${String(asOnDateStr).trim()}T23:59:59.999Z`);
  } else if (asOn > fyEnd) {
    asOn = fyEnd;
  } else if (asOn < fyStart) {
    asOn = fyEnd;
  }

  const effectiveEnd = asOn < fyEnd ? asOn : fyEnd;
  const fyStartYmd = `${startYear}-04-01`;
  const effectiveEndYmd = effectiveEnd.toISOString().split('T')[0];

  return {
    financialYear: `${startYear}-${String(endYear).slice(-2)}`,
    fyStart,
    fyEnd,
    effectiveEnd,
    fyStartYmd,
    effectiveEndYmd,
  };
}

const r2 = (n) => Number((Number(n) || 0).toFixed(2));

/**
 * Core Balance Sheet & P&L computation engine (strictly isolated per company).
 */
async function computeBalanceSheetData(companyRaw, fyRaw, asOnDateRaw) {
  const brand = resolveCompany(companyRaw);
  const { financialYear, fyStart, effectiveEnd, fyStartYmd, effectiveEndYmd } = getFyDateBounds(fyRaw, asOnDateRaw);
  const aliasRegexes = buildStrictCompanyRegexList(brand);

  const invoiceCompanyFilter = {
    $or: [
      { companyEntity: { $in: aliasRegexes } },
      { invoiceNo: { $regex: brand.invoicePrefixRegex, $options: 'i' } },
    ],
  };
  const purchaseCompanyFilter = { companyEntity: { $in: aliasRegexes } };
  const expenseCompanyFilter = { companyEntity: { $in: aliasRegexes } };

  const [configDoc, fyInvoices, fyPurchases, fyExpenses, allOpenInvoices, allOpenPurchases, assetPurchases, freightBills] =
    await Promise.all([
      db.BalanceSheetConfig.findOne({ companyEntity: brand.id, financialYear }).lean(),
      // FY Invoices (non-cancelled) for P&L + GST Output + Cash Receipts
      db.BillingInvoice.find({
        ...invoiceCompanyFilter,
        invoiceStatus: { $ne: 'CANCELLED' },
        invoiceDate: { $gte: fyStart, $lte: effectiveEnd },
      })
        .select('invoiceNo invoiceDate customer.name customer.businessName subtotal discountTotal totalTax grandTotal paidAmount balanceDue tdsAmount enableTds paymentStatus')
        .lean(),
      // FY Purchases (non-contra) for P&L + GST Input + Cash Payments
      db.BillingPurchase.find({
        ...purchaseCompanyFilter,
        entryType: { $ne: 'contra' },
        date: { $gte: fyStart, $lte: effectiveEnd },
      })
        .select('purchaseNo billNo date vendorName vendor.name vendor.businessName purchaseType subtotal subtotalAmount taxableAmount totalTax gstAmount grandTotal totalAmount paidAmount balanceDue tdsAmount enableTds paymentStatus')
        .lean(),
      // FY Expenses (non-contra)
      db.Expense.find({
        ...expenseCompanyFilter,
        entryType: { $ne: 'contra' },
        date: { $gte: fyStartYmd, $lte: effectiveEndYmd },
      })
        .select('date type category title amount paymentMode paidToOrReceivedFrom status')
        .lean(),
      // All Invoices up to asOnDate for Sundry Debtors (cumulative receivables)
      db.BillingInvoice.find({
        ...invoiceCompanyFilter,
        invoiceStatus: { $ne: 'CANCELLED' },
        invoiceDate: { $lte: effectiveEnd },
      })
        .select('invoiceNo invoiceDate customer.name customer.businessName grandTotal paidAmount balanceDue paymentStatus')
        .lean(),
      // All Purchases up to asOnDate for Sundry Creditors (cumulative payables)
      db.BillingPurchase.find({
        ...purchaseCompanyFilter,
        entryType: { $ne: 'contra' },
        date: { $lte: effectiveEnd },
      })
        .select('purchaseNo billNo date vendorName vendor.name vendor.businessName grandTotal totalAmount paidAmount balanceDue paymentStatus')
        .lean(),
      // Auto-detected Asset Purchases up to asOnDate
      db.BillingPurchase.find({
        ...purchaseCompanyFilter,
        purchaseType: 'asset',
        entryType: { $ne: 'contra' },
        date: { $lte: effectiveEnd },
      })
        .select('purchaseNo billNo date vendorName itemName subtotal subtotalAmount taxableAmount grandTotal totalAmount totalTax gstAmount')
        .lean(),
      // Freight Bills in FY (if FreightBill model exists)
      db.FreightBill
        ? db.FreightBill.find({
            companyEntity: { $in: aliasRegexes },
            createdAt: { $gte: fyStart, $lte: effectiveEnd },
          })
            .select('totalAmount freightAmount amount paidAmount status vendorName transporterName')
            .lean()
            .catch(() => [])
        : Promise.resolve([]),
    ]);

  const cfg = configDoc || {
    companyEntity: brand.id,
    companyName: brand.name,
    financialYear,
    openingCapital: 0,
    retainedEarnings: 0,
    drawings: 0,
    openingStock: 0,
    closingStock: 0,
    openingCash: 0,
    openingBank: 0,
    useManualCashBank: false,
    manualClosingCash: 0,
    manualClosingBank: 0,
    fixedAssets: [],
    investments: [],
    securedLoans: [],
    unsecuredLoans: [],
    otherCurrentAssets: [],
    otherCurrentLiabilities: [],
    notes: '',
  };

  // ── 1. PROFIT & LOSS (FY) ──
  let salesRevenue = 0;
  let outputGstTotal = 0;
  let fyReceipts = 0;
  let tdsReceivable = 0;

  for (const inv of fyInvoices) {
    const grand = Number(inv.grandTotal) || 0;
    const tax = Number(inv.totalTax) || 0;
    const taxable = inv.subtotal ? Math.max(0, Number(inv.subtotal) - (Number(inv.discountTotal) || 0)) : Math.max(0, grand - tax);
    salesRevenue += taxable;
    outputGstTotal += tax;
    fyReceipts += Number(inv.paidAmount) || 0;
    if (inv.enableTds && inv.tdsAmount) tdsReceivable += Number(inv.tdsAmount) || 0;
  }

  let inventoryPurchases = 0;
  let expensePurchases = 0;
  let inputGstTotal = 0;
  let fyVendorPayments = 0;
  let tdsPayable = 0;

  for (const pur of fyPurchases) {
    const grand = Number(pur.grandTotal || pur.totalAmount) || 0;
    const tax = Number(pur.totalTax || pur.gstAmount) || 0;
    const taxable =
      Number(pur.taxableAmount) ||
      Number(pur.subtotal) ||
      Number(pur.subtotalAmount) ||
      Math.max(0, grand - tax);

    inputGstTotal += tax;
    fyVendorPayments += Number(pur.paidAmount) || 0;
    if (pur.enableTds && pur.tdsAmount) tdsPayable += Number(pur.tdsAmount) || 0;

    if (pur.purchaseType === 'expense') {
      expensePurchases += taxable;
    } else if (pur.purchaseType !== 'asset') {
      inventoryPurchases += taxable;
    }
  }

  let otherIncome = 0;
  let indirectExpenses = 0;
  const expenseByCategoryMap = new Map();

  for (const exp of fyExpenses) {
    const amt = Number(exp.amount) || 0;
    if (exp.type === 'IN') {
      otherIncome += amt;
    } else {
      indirectExpenses += amt;
      const cat = String(exp.category || 'Miscellaneous').trim();
      expenseByCategoryMap.set(cat, (expenseByCategoryMap.get(cat) || 0) + amt);
    }
  }

  let freightExpense = 0;
  for (const fb of freightBills || []) {
    freightExpense += Number(fb.totalAmount || fb.freightAmount || fb.amount) || 0;
  }

  const openingStock = Number(cfg.openingStock) || 0;
  const closingStock = Number(cfg.closingStock) || 0;

  // Depreciation from Fixed Assets
  const manualFixedAssets = (cfg.fixedAssets || []).map((a) => {
    const gross = Number(a.amount) || 0;
    const dep = Number(a.depreciation) || 0;
    return {
      name: a.name,
      category: a.category || 'Fixed Asset',
      grossValue: r2(gross),
      depreciation: r2(dep),
      netValue: r2(Math.max(0, gross - dep)),
      source: 'manual',
    };
  });
  const totalDepreciation = manualFixedAssets.reduce((s, a) => s + a.depreciation, 0);

  // Auto-detected Asset Purchases from BillingPurchase
  const autoFixedAssets = (assetPurchases || []).map((ap) => {
    const grand = Number(ap.grandTotal || ap.totalAmount) || 0;
    const tax = Number(ap.totalTax || ap.gstAmount) || 0;
    const val = Number(ap.taxableAmount) || Number(ap.subtotal) || Number(ap.subtotalAmount) || Math.max(0, grand - tax);
    return {
      name: ap.itemName || `Asset Bill #${ap.billNo || ap.purchaseNo}`,
      category: ap.vendorName || 'Asset Purchase',
      grossValue: r2(val),
      depreciation: 0,
      netValue: r2(val),
      source: 'purchase_bill',
    };
  });

  const allFixedAssets = [...manualFixedAssets, ...autoFixedAssets];
  const totalFixedAssetsNet = r2(allFixedAssets.reduce((s, a) => s + a.netValue, 0));

  const totalDirectPurchases = r2(inventoryPurchases + freightExpense);
  const grossProfit = r2(salesRevenue + closingStock - (openingStock + totalDirectPurchases));
  const totalOperatingExpenses = r2(expensePurchases + indirectExpenses + totalDepreciation);
  const netProfit = r2(grossProfit + otherIncome - totalOperatingExpenses);

  // ── 2. SUNDRY DEBTORS (Party-wise Receivables up to asOnDate) ──
  const debtorMap = new Map();
  let totalSundryDebtors = 0;

  for (const inv of allOpenInvoices) {
    const grand = Number(inv.grandTotal) || 0;
    const paid = Number(inv.paidAmount) || 0;
    const due = Math.max(0, r2(grand - paid));
    if (due > 0.01) {
      totalSundryDebtors += due;
      const partyName = String(inv.customer?.businessName || inv.customer?.name || 'Unknown Party').trim();
      const cur = debtorMap.get(partyName) || { name: partyName, invoiceCount: 0, totalBilled: 0, totalPaid: 0, balanceDue: 0 };
      cur.invoiceCount += 1;
      cur.totalBilled = r2(cur.totalBilled + grand);
      cur.totalPaid = r2(cur.totalPaid + paid);
      cur.balanceDue = r2(cur.balanceDue + due);
      debtorMap.set(partyName, cur);
    }
  }
  totalSundryDebtors = r2(totalSundryDebtors);
  const debtorsBreakdown = Array.from(debtorMap.values()).sort((a, b) => b.balanceDue - a.balanceDue);

  // ── 3. SUNDRY CREDITORS (Vendor-wise Payables up to asOnDate) ──
  const creditorMap = new Map();
  let totalSundryCreditors = 0;

  for (const pur of allOpenPurchases) {
    const grand = Number(pur.grandTotal || pur.totalAmount) || 0;
    const paid = Number(pur.paidAmount) || 0;
    const due = Math.max(0, r2(grand - paid));
    if (due > 0.01) {
      totalSundryCreditors += due;
      const vendorName = String(pur.vendorName || pur.vendor?.businessName || pur.vendor?.name || 'Unknown Vendor').trim();
      const cur = creditorMap.get(vendorName) || { name: vendorName, billCount: 0, totalBilled: 0, totalPaid: 0, balanceDue: 0 };
      cur.billCount += 1;
      cur.totalBilled = r2(cur.totalBilled + grand);
      cur.totalPaid = r2(cur.totalPaid + paid);
      cur.balanceDue = r2(cur.balanceDue + due);
      creditorMap.set(vendorName, cur);
    }
  }
  totalSundryCreditors = r2(totalSundryCreditors);
  const creditorsBreakdown = Array.from(creditorMap.values()).sort((a, b) => b.balanceDue - a.balanceDue);

  // ── 4. NET GST POSITION (Input ITC vs Output Tax) ──
  const netGstDiff = r2(outputGstTotal - inputGstTotal);
  const gstPayable = netGstDiff > 0 ? netGstDiff : 0;
  const gstInputReceivable = netGstDiff < 0 ? Math.abs(netGstDiff) : 0;

  // ── 5. CASH & BANK POSITION ──
  const openingCash = Number(cfg.openingCash) || 0;
  const openingBank = Number(cfg.openingBank) || 0;
  const computedCashBank = r2(openingCash + openingBank + fyReceipts + otherIncome - fyVendorPayments - indirectExpenses);
  const closingCashBank = cfg.useManualCashBank
    ? r2((Number(cfg.manualClosingCash) || 0) + (Number(cfg.manualClosingBank) || 0))
    : computedCashBank;

  // ── 6. MANUAL REGISTERS ──
  const sumItems = (arr) => r2((arr || []).reduce((s, x) => s + (Number(x.amount) || 0), 0));
  const totalInvestments = sumItems(cfg.investments);
  const totalSecuredLoans = sumItems(cfg.securedLoans);
  const totalUnsecuredLoans = sumItems(cfg.unsecuredLoans);
  const totalOtherCurrentAssets = sumItems(cfg.otherCurrentAssets);
  const totalOtherCurrentLiabilities = sumItems(cfg.otherCurrentLiabilities);

  // ── 7. CAPITAL ACCOUNT ──
  const openingCapital = Number(cfg.openingCapital) || 0;
  const retainedEarnings = Number(cfg.retainedEarnings) || 0;
  const drawings = Number(cfg.drawings) || 0;
  const closingCapital = r2(openingCapital + retainedEarnings + netProfit - drawings);

  // ── 8. TOTALS & AUTO-BALANCE CHECK ──
  const totalLoans = r2(totalSecuredLoans + totalUnsecuredLoans);
  const totalCurrentLiabilities = r2(totalSundryCreditors + gstPayable + tdsPayable + totalOtherCurrentLiabilities);
  const totalLiabilitiesAndCapital = r2(closingCapital + totalLoans + totalCurrentLiabilities);

  const totalCurrentAssets = r2(
    closingStock + totalSundryDebtors + closingCashBank + gstInputReceivable + tdsReceivable + totalOtherCurrentAssets
  );
  const totalAssets = r2(totalFixedAssetsNet + totalInvestments + totalCurrentAssets);

  const difference = r2(totalAssets - totalLiabilitiesAndCapital);
  const isBalanced = Math.abs(difference) < 1;

  return {
    company: {
      id: brand.id,
      code: brand.code,
      name: brand.name,
      primary: brand.primary,
      dark: brand.dark,
      tint: brand.tint,
      border: brand.border,
    },
    period: {
      financialYear,
      fyStart: fyStartYmd,
      asOnDate: effectiveEndYmd,
    },
    profitAndLoss: {
      salesRevenue: r2(salesRevenue),
      otherIncome: r2(otherIncome),
      openingStock: r2(openingStock),
      closingStock: r2(closingStock),
      inventoryPurchases: r2(inventoryPurchases),
      freightExpense: r2(freightExpense),
      grossProfit,
      expensePurchases: r2(expensePurchases),
      indirectExpenses: r2(indirectExpenses),
      depreciation: r2(totalDepreciation),
      totalOperatingExpenses,
      netProfit,
      invoiceCount: fyInvoices.length,
      purchaseCount: fyPurchases.length,
      expenseCount: fyExpenses.length,
      expenseByCategory: Array.from(expenseByCategoryMap.entries())
        .map(([category, amount]) => ({ category, amount: r2(amount) }))
        .sort((a, b) => b.amount - a.amount),
    },
    liabilitiesSide: {
      capitalAccount: {
        openingCapital: r2(openingCapital),
        retainedEarnings: r2(retainedEarnings),
        netProfit,
        drawings: r2(drawings),
        total: closingCapital,
      },
      loans: {
        secured: cfg.securedLoans || [],
        unsecured: cfg.unsecuredLoans || [],
        totalSecured: totalSecuredLoans,
        totalUnsecured: totalUnsecuredLoans,
        total: totalLoans,
      },
      currentLiabilities: {
        sundryCreditors: totalSundryCreditors,
        gstPayable: r2(gstPayable),
        tdsPayable: r2(tdsPayable),
        otherItems: cfg.otherCurrentLiabilities || [],
        otherTotal: totalOtherCurrentLiabilities,
        total: totalCurrentLiabilities,
      },
      grandTotal: totalLiabilitiesAndCapital,
    },
    assetsSide: {
      fixedAssets: {
        items: allFixedAssets,
        total: totalFixedAssetsNet,
      },
      investments: {
        items: cfg.investments || [],
        total: totalInvestments,
      },
      currentAssets: {
        closingStock: r2(closingStock),
        sundryDebtors: totalSundryDebtors,
        cashAndBank: closingCashBank,
        cashAndBankComputed: computedCashBank,
        useManualCashBank: Boolean(cfg.useManualCashBank),
        gstInputReceivable: r2(gstInputReceivable),
        tdsReceivable: r2(tdsReceivable),
        otherItems: cfg.otherCurrentAssets || [],
        otherTotal: totalOtherCurrentAssets,
        total: totalCurrentAssets,
      },
      grandTotal: totalAssets,
    },
    gstSummary: {
      outputGst: r2(outputGstTotal),
      inputGst: r2(inputGstTotal),
      netPayable: r2(gstPayable),
      netReceivable: r2(gstInputReceivable),
    },
    reconciliation: {
      totalLiabilitiesAndCapital,
      totalAssets,
      difference,
      isBalanced,
      balancedGrandTotal: r2(Math.max(totalAssets, totalLiabilitiesAndCapital)),
    },
    breakdowns: {
      debtors: debtorsBreakdown,
      creditors: creditorsBreakdown,
    },
    config: cfg,
  };
}

/**
 * GET /v1/balance-sheet?companyEntity=...&fy=2026-27&asOnDate=2026-11-28
 */
const getBalanceSheet = async (req, res) => {
  try {
    const { companyEntity, fy, asOnDate } = req.query;
    const data = await computeBalanceSheetData(companyEntity, fy, asOnDate);
    res.status(200).json({ success: true, data });
  } catch (error) {
    logger.error('getBalanceSheet error: %o', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * PUT /v1/balance-sheet/config
 * Saves company-specific Opening Capital, Fixed Assets, Loans, Stock & Cash/Bank settings for a FY.
 */
const upsertBalanceSheetConfig = async (req, res) => {
  try {
    const body = req.body || {};
    const brand = resolveCompany(body.companyEntity);
    const financialYear = String(body.financialYear || getCurrentFinancialYear()).trim();

    const sanitizeList = (arr) =>
      (Array.isArray(arr) ? arr : [])
        .filter((x) => x && String(x.name || '').trim())
        .map((x) => ({
          name: String(x.name).trim(),
          category: String(x.category || '').trim(),
          amount: Number(x.amount) || 0,
          depreciation: Number(x.depreciation) || 0,
          notes: String(x.notes || '').trim(),
        }));

    const updatePayload = {
      companyEntity: brand.id,
      companyName: brand.name,
      financialYear,
      openingCapital: Number(body.openingCapital) || 0,
      retainedEarnings: Number(body.retainedEarnings) || 0,
      drawings: Number(body.drawings) || 0,
      openingStock: Number(body.openingStock) || 0,
      closingStock: Number(body.closingStock) || 0,
      openingCash: Number(body.openingCash) || 0,
      openingBank: Number(body.openingBank) || 0,
      useManualCashBank: Boolean(body.useManualCashBank),
      manualClosingCash: Number(body.manualClosingCash) || 0,
      manualClosingBank: Number(body.manualClosingBank) || 0,
      fixedAssets: sanitizeList(body.fixedAssets),
      investments: sanitizeList(body.investments),
      securedLoans: sanitizeList(body.securedLoans),
      unsecuredLoans: sanitizeList(body.unsecuredLoans),
      otherCurrentAssets: sanitizeList(body.otherCurrentAssets),
      otherCurrentLiabilities: sanitizeList(body.otherCurrentLiabilities),
      notes: String(body.notes || '').trim(),
      updatedBy: req.user?.name || req.user?.email || 'Admin',
    };

    await db.BalanceSheetConfig.findOneAndUpdate(
      { companyEntity: brand.id, financialYear },
      { $set: updatePayload },
      { upsert: true, returnDocument: 'after' }
    );

    const refreshed = await computeBalanceSheetData(brand.id, financialYear, body.asOnDate);
    res.status(200).json({
      success: true,
      message: `Balance Sheet opening & manual entries saved for ${brand.name} (FY ${financialYear}).`,
      data: refreshed,
    });
  } catch (error) {
    logger.error('upsertBalanceSheetConfig error: %o', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * GET /v1/balance-sheet/pdf?companyEntity=...&fy=2026-27&asOnDate=2026-11-28
 * Generates a CA-ready, Tally-style Horizontal Balance Sheet + P&L Summary A4 PDF in the company's brand colour.
 */
const downloadBalanceSheetPdf = async (req, res) => {
  try {
    const { companyEntity, fy, asOnDate } = req.query;
    const bs = await computeBalanceSheetData(companyEntity, fy, asOnDate);
    const brand = bs.company;

    const fmtInr = (n) =>
      `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const doc = new PDFDocument({ size: 'A4', margin: 32, bufferPages: true });
    const fileName = `Balance_Sheet_${brand.code}_FY_${bs.period.financialYear}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    doc.pipe(res);

    const pageW = doc.page.width;
    const margin = 32;
    const contentW = pageW - margin * 2;
    const halfW = contentW / 2;

    // Top Brand Accent Strip
    doc.rect(0, 0, pageW, 8).fill(brand.primary);

    // Header
    doc.roundedRect(margin, 22, 34, 34, 6).fill(brand.primary);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(11).text(brand.code, margin, 33, { width: 34, align: 'center' });

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(16).text(brand.name.toUpperCase(), margin + 44, 22);
    doc
      .fillColor('#475569')
      .font('Helvetica')
      .fontSize(9)
      .text(`BALANCE SHEET AS ON ${bs.period.asOnDate}  |  Financial Year ${bs.period.financialYear}`, margin + 44, 42);

    // Balance Status Pill
    const statusText = bs.reconciliation.isBalanced ? 'BALANCED' : `DIFF: ${fmtInr(Math.abs(bs.reconciliation.difference))}`;
    const pillW = 130;
    const pillX = margin + contentW - pillW;
    doc.roundedRect(pillX, 24, pillW, 22, 4).fill(bs.reconciliation.isBalanced ? '#ecfdf5' : '#fffbeb');
    doc
      .fillColor(bs.reconciliation.isBalanced ? '#047857' : '#b45309')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(statusText, pillX, 31, { width: pillW, align: 'center' });

    // Two-column Table Header (Tally Horizontal Format)
    let y = 70;
    doc.rect(margin, y, contentW, 22).fill(brand.dark);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
    doc.text('LIABILITIES & CAPITAL', margin + 8, y + 7, { width: halfW - 88 });
    doc.text('AMOUNT', margin + halfW - 80, y + 7, { width: 72, align: 'right' });
    doc.text('ASSETS', margin + halfW + 8, y + 7, { width: halfW - 88 });
    doc.text('AMOUNT', margin + contentW - 80, y + 7, { width: 72, align: 'right' });

    y += 22;
    const bodyTopY = y;

    // Build Left (Liabilities) & Right (Assets) rows
    const L = bs.liabilitiesSide;
    const A = bs.assetsSide;

    const leftRows = [
      { section: true, label: 'Capital Account', amount: L.capitalAccount.total },
      { label: '  Opening Capital', amount: L.capitalAccount.openingCapital },
      ...(L.capitalAccount.retainedEarnings ? [{ label: '  Reserves & Surplus', amount: L.capitalAccount.retainedEarnings }] : []),
      { label: '  Current Period Net Profit / (Loss)', amount: L.capitalAccount.netProfit },
      ...(L.capitalAccount.drawings ? [{ label: '  Less: Drawings', amount: -L.capitalAccount.drawings }] : []),
      { section: true, label: 'Loans (Liability)', amount: L.loans.total },
      ...(L.loans.totalSecured ? [{ label: '  Secured Loans', amount: L.loans.totalSecured }] : []),
      ...(L.loans.totalUnsecured ? [{ label: '  Unsecured Loans', amount: L.loans.totalUnsecured }] : []),
      { section: true, label: 'Current Liabilities', amount: L.currentLiabilities.total },
      { label: '  Sundry Creditors (Vendor Payables)', amount: L.currentLiabilities.sundryCreditors },
      ...(L.currentLiabilities.gstPayable ? [{ label: '  GST Output Payable', amount: L.currentLiabilities.gstPayable }] : []),
      ...(L.currentLiabilities.tdsPayable ? [{ label: '  TDS Payable', amount: L.currentLiabilities.tdsPayable }] : []),
      ...(L.currentLiabilities.otherTotal ? [{ label: '  Other Current Liabilities', amount: L.currentLiabilities.otherTotal }] : []),
    ];

    const rightRows = [
      { section: true, label: 'Fixed Assets (Net)', amount: A.fixedAssets.total },
      ...A.fixedAssets.items.slice(0, 8).map((fa) => ({ label: `  ${fa.name}`, amount: fa.netValue })),
      { section: true, label: 'Investments & Deposits', amount: A.investments.total },
      ...A.investments.items.slice(0, 4).map((inv) => ({ label: `  ${inv.name}`, amount: inv.amount })),
      { section: true, label: 'Current Assets', amount: A.currentAssets.total },
      { label: '  Closing Stock', amount: A.currentAssets.closingStock },
      { label: '  Sundry Debtors (Receivables)', amount: A.currentAssets.sundryDebtors },
      { label: '  Cash & Bank Balances', amount: A.currentAssets.cashAndBank },
      ...(A.currentAssets.gstInputReceivable ? [{ label: '  GST Input Credit (ITC)', amount: A.currentAssets.gstInputReceivable }] : []),
      ...(A.currentAssets.tdsReceivable ? [{ label: '  TDS Receivable', amount: A.currentAssets.tdsReceivable }] : []),
      ...(A.currentAssets.otherTotal ? [{ label: '  Other Current Assets', amount: A.currentAssets.otherTotal }] : []),
    ];

    if (!bs.reconciliation.isBalanced) {
      if (bs.reconciliation.difference > 0) {
        leftRows.push({ section: true, label: 'Diff. in Opening Balances', amount: bs.reconciliation.difference });
      } else {
        rightRows.push({ section: true, label: 'Diff. in Opening Balances', amount: Math.abs(bs.reconciliation.difference) });
      }
    }

    const maxRows = Math.max(leftRows.length, rightRows.length);
    const rowH = 18;

    for (let i = 0; i < maxRows; i++) {
      const lr = leftRows[i];
      const rr = rightRows[i];
      if (lr) {
        if (lr.section) doc.rect(margin, y, halfW, rowH).fill(brand.tint);
        doc
          .fillColor(lr.section ? brand.dark : '#1e293b')
          .font(lr.section ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8)
          .text(lr.label, margin + 6, y + 5, { width: halfW - 92 });
        doc.text(fmtInr(lr.amount), margin + halfW - 84, y + 5, { width: 78, align: 'right' });
      }
      if (rr) {
        if (rr.section) doc.rect(margin + halfW, y, halfW, rowH).fill(brand.tint);
        doc
          .fillColor(rr.section ? brand.dark : '#1e293b')
          .font(rr.section ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8)
          .text(rr.label, margin + halfW + 6, y + 5, { width: halfW - 92 });
        doc.text(fmtInr(rr.amount), margin + contentW - 84, y + 5, { width: 78, align: 'right' });
      }
      doc.moveTo(margin, y + rowH).lineTo(margin + contentW, y + rowH).lineWidth(0.3).strokeColor('#e2e8f0').stroke();
      y += rowH;
    }

    // Outer & center divider lines
    doc.rect(margin, bodyTopY, contentW, y - bodyTopY).lineWidth(0.8).strokeColor(brand.border).stroke();
    doc.moveTo(margin + halfW, bodyTopY).lineTo(margin + halfW, y).lineWidth(0.8).strokeColor(brand.border).stroke();

    // Grand Total Row
    doc.rect(margin, y, contentW, 24).fill(brand.dark);
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9);
    doc.text('TOTAL LIABILITIES & CAPITAL', margin + 8, y + 7, { width: halfW - 96 });
    doc.text(fmtInr(bs.reconciliation.balancedGrandTotal), margin + halfW - 88, y + 7, { width: 82, align: 'right' });
    doc.text('TOTAL ASSETS', margin + halfW + 8, y + 7, { width: halfW - 96 });
    doc.text(fmtInr(bs.reconciliation.balancedGrandTotal), margin + contentW - 88, y + 7, { width: 82, align: 'right' });

    y += 38;

    // Compact P&L Summary Box
    const pl = bs.profitAndLoss;
    doc.roundedRect(margin, y, contentW, 74, 5).fillAndStroke('#f8fafc', '#cbd5e1');
    doc.fillColor(brand.dark).font('Helvetica-Bold').fontSize(9).text(`PROFIT & LOSS SUMMARY (FY ${bs.period.financialYear})`, margin + 10, y + 8);
    doc.fillColor('#334155').font('Helvetica').fontSize(8.2);
    doc.text(`Sales Revenue (Taxable): ${fmtInr(pl.salesRevenue)}`, margin + 10, y + 25);
    doc.text(`Other Income: ${fmtInr(pl.otherIncome)}`, margin + 10, y + 39);
    doc.text(`Gross Profit: ${fmtInr(pl.grossProfit)}`, margin + 10, y + 53);

    doc.text(`Inventory Purchases + Freight: ${fmtInr(pl.inventoryPurchases + pl.freightExpense)}`, margin + halfW + 6, y + 25);
    doc.text(`Operating Expenses + Dep.: ${fmtInr(pl.totalOperatingExpenses)}`, margin + halfW + 6, y + 39);
    doc.fillColor(pl.netProfit >= 0 ? '#047857' : '#b91c1c').font('Helvetica-Bold').fontSize(9);
    doc.text(`Net Profit / (Loss): ${fmtInr(pl.netProfit)}`, margin + halfW + 6, y + 53);

    // Footer Signature
    const sigY = Math.max(y + 115, doc.page.height - 65);
    doc.moveTo(margin + 10, sigY).lineTo(margin + 170, sigY).lineWidth(0.7).strokeColor('#64748b').stroke();
    doc.fillColor('#334155').font('Helvetica-Bold').fontSize(8).text('Prepared By / Accountant', margin + 10, sigY + 5, { width: 160, align: 'center' });

    doc.moveTo(margin + contentW - 180, sigY).lineTo(margin + contentW - 10, sigY).lineWidth(0.7).strokeColor('#64748b').stroke();
    doc.text(`For ${brand.name} (Auth. Signatory)`, margin + contentW - 180, sigY + 5, { width: 170, align: 'center' });

    doc.end();
  } catch (error) {
    logger.error('downloadBalanceSheetPdf error: %o', error);
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: error.message });
    }
  }
};

module.exports = {
  getBalanceSheet,
  upsertBalanceSheetConfig,
  downloadBalanceSheetPdf,
};
