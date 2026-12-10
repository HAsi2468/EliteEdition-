import { formatDateDDMMYYYY } from '../utils/dateUtils';
import { normalizeCompanyId } from '../config/companiesConfig';

// Feature flags & pagination defaults
export const SHOW_TABLE_12_TAB = true;
export const SHOW_GTA_FREIGHT_RCM_TAB = true;
export const GST_PAGE_SIZE = 50;
export const GST_RATES = [0, 5, 12, 18, 28];

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i;

/** Format number in Indian Rupee locale notation. */
export const fmtINR = (val) => {
  const num = Number(val) || 0;
  return `₹ ${num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

/** Format number in Indian numeric notation without currency symbol. */
export const fmtNum = (val) => {
  const num = Number(val) || 0;
  return num.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/** Parse ISO, YYYY-MM-DD, or DD-MM-YYYY date safely at noon local time. */
export function parseDateSafe(dateVal) {
  if (!dateVal) return null;
  if (dateVal instanceof Date && !isNaN(dateVal.getTime())) return dateVal;
  const str = String(dateVal).trim();
  const ddmmyyyy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (ddmmyyyy) {
    return new Date(parseInt(ddmmyyyy[3], 10), parseInt(ddmmyyyy[2], 10) - 1, parseInt(ddmmyyyy[1], 10), 12, 0, 0);
  }
  const yyyymmdd = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (yyyymmdd) {
    return new Date(parseInt(yyyymmdd[1], 10), parseInt(yyyymmdd[2], 10) - 1, parseInt(yyyymmdd[3], 10), 12, 0, 0);
  }
  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

/** Check whether a document date sits within `[dateRange.start, dateRange.end]`. */
export function matchesDatePeriod(itemDate, dateRange) {
  if (!dateRange?.start && !dateRange?.end) return true;
  if (!itemDate) return true;
  const time = itemDate.getTime();
  if (dateRange.start && time < dateRange.start.getTime()) return false;
  if (dateRange.end && time > dateRange.end.getTime()) return false;
  return true;
}

function matchesEntityFilter(itemEntity, entityFilter) {
  if (!entityFilter || entityFilter === 'ALL') return true;
  const itemNorm = normalizeCompanyId(itemEntity);
  const filtNorm = normalizeCompanyId(entityFilter);
  const itemLower = String(itemEntity || '').toLowerCase();
  const filtLower = String(entityFilter || '').toLowerCase();
  return itemNorm === filtNorm || itemLower.includes(filtLower) || filtLower.includes(itemLower);
}

/** Normalize raw outward sales invoices into uniform GST/TDS rows. */
export function normalizeOutwardInvoices(invoices = [], companyEntity = 'Elite Digital Prints') {
  return (invoices || [])
    .filter((inv) => inv.invoiceStatus !== 'CANCELLED' && inv.status !== 'CANCELLED')
    .map((inv) => {
      const parsedDate = parseDateSafe(inv.invoiceDate || inv.date || inv.createdAt);
      const party = inv.customer?.businessName || inv.customer?.name || (typeof inv.customer === 'string' ? inv.customer : '') || inv.customerName || 'Customer';
      const gstin = (inv.customer?.gstin || inv.customerGstin || inv.billingGstin || inv.gstin || '').trim();
      const state = inv.customer?.state || inv.billingState || 'Gujarat';
      const isInterState = inv.taxType === 'IGST' || (inv.igstAmount && Number(inv.igstAmount) > 0);

      const taxable = Number(inv.taxableAmount != null ? inv.taxableAmount : (inv.subtotal != null ? inv.subtotal : (inv.grandTotal || 0) - (inv.totalTax || inv.gstAmount || 0))) || 0;
      const totalTax = Number(inv.totalTax != null ? inv.totalTax : (inv.gstAmount != null ? inv.gstAmount : 0)) || 0;

      let cgst = Number(inv.cgstAmount || 0);
      let sgst = Number(inv.sgstAmount || 0);
      let igst = Number(inv.igstAmount || 0);

      if (isInterState) {
        igst = igst || totalTax;
        cgst = 0;
        sgst = 0;
      } else if (!cgst && !sgst && totalTax > 0) {
        cgst = totalTax / 2;
        sgst = totalTax / 2;
      }

      const enableTds = !!inv.enableTds;
      const tdsAmount = Number(inv.tdsAmount || 0);
      const tdsSection = inv.tdsSection || (enableTds && tdsAmount > 0 ? '194C' : '');
      const tdsRate = inv.tdsRate != null ? Number(inv.tdsRate) : (enableTds ? 2 : 0);

      let gstRate = 5;
      if (inv.items && Array.isArray(inv.items) && inv.items.length > 0 && inv.items[0].taxRate != null) {
        gstRate = Number(inv.items[0].taxRate);
      } else if (taxable > 0 && totalTax > 0) {
        gstRate = Math.round((totalTax / taxable) * 100);
      }

      return {
        _raw: inv,
        id: inv._id || inv.id,
        invoiceNo: inv.invoiceNo || inv.invoiceNumber || 'INV',
        date: parsedDate,
        dateFormatted: parsedDate ? formatDateDDMMYYYY(parsedDate) : (inv.invoiceDate || '-'),
        partyName: party,
        gstin,
        state,
        isB2B: !!gstin && GSTIN_PATTERN.test(gstin),
        isInterState,
        taxable,
        cgst,
        sgst,
        igst,
        totalTax,
        grandTotal: Number(inv.grandTotal != null ? inv.grandTotal : inv.totalAmount || 0) || 0,
        enableTds,
        tdsAmount,
        tdsSection,
        tdsRate,
        gstRate,
        companyEntity: inv.companyEntity || companyEntity || 'Elite Digital Prints'
      };
    });
}

/** Normalize raw purchase bills into uniform ITC/TDS rows (CGST+SGST sync preserved). */
export function normalizeInwardPurchases(purchases = [], companyEntity = 'Elite Digital Prints') {
  return (purchases || [])
    .filter((pur) => pur.purchaseStatus !== 'CANCELLED' && pur.status !== 'CANCELLED')
    .map((pur) => {
      const parsedDate = parseDateSafe(pur.date || pur.billDate || pur.purchaseDate || pur.createdAt);
      const party = pur.vendor?.businessName || pur.vendor?.name || pur.vendorName || (typeof pur.vendor === 'string' ? pur.vendor : '') || 'Vendor';
      const gstin = (pur.vendor?.gstin || pur.vendorGstin || pur.gstin || '').trim();
      const state = pur.vendor?.state || pur.state || 'Gujarat';
      const isInterState = pur.taxType === 'IGST' || (pur.igstAmount && Number(pur.igstAmount) > 0);

      const taxable = Number(pur.taxableAmount != null ? pur.taxableAmount : (pur.subtotal != null ? pur.subtotal : (pur.grandTotal || pur.totalAmount || 0) - (pur.totalTax || pur.gstAmount || 0))) || 0;
      let totalTax = Number(pur.totalTax != null ? pur.totalTax : (pur.gstAmount != null ? pur.gstAmount : 0)) || 0;

      let cgst = Number(pur.cgstAmount || 0);
      let sgst = Number(pur.sgstAmount || 0);
      let igst = Number(pur.igstAmount || 0);

      if (isInterState) {
        igst = igst || totalTax;
        cgst = 0;
        sgst = 0;
        totalTax = igst;
      } else if (!cgst && !sgst && totalTax > 0) {
        cgst = Number((totalTax / 2).toFixed(2));
        sgst = Number((totalTax - cgst).toFixed(2));
      } else if (cgst > 0 && sgst > 0) {
        // Keep totalTax synchronized with cgst + sgst
        totalTax = Number((cgst + sgst).toFixed(2));
      }

      const tdsAmount = Number(pur.tdsAmount || 0);
      const tdsSection = pur.tdsSection || (tdsAmount > 0 ? '194Q' : '');
      const tdsRate = pur.tdsRate != null ? Number(pur.tdsRate) : (tdsAmount > 0 ? 0.1 : 0);

      let gstRate = Number(pur.gstRate || 5);
      if (pur.items && Array.isArray(pur.items) && pur.items.length > 0 && pur.items[0].taxRate != null) {
        gstRate = Number(pur.items[0].taxRate);
      } else if (taxable > 0 && totalTax > 0) {
        gstRate = Math.round((totalTax / taxable) * 100);
      }

      return {
        _raw: pur,
        id: pur._id || pur.id,
        purchaseNo: pur.purchaseNo || 'PUR',
        billNo: pur.billNo || pur.vendorInvoiceNo || '-',
        date: parsedDate,
        dateFormatted: parsedDate ? formatDateDDMMYYYY(parsedDate) : (pur.date || '-'),
        partyName: party,
        gstin,
        state,
        isB2B: !!gstin && GSTIN_PATTERN.test(gstin),
        isInterState,
        taxable,
        cgst,
        sgst,
        igst,
        totalTax,
        grandTotal: Number(pur.grandTotal != null ? pur.grandTotal : pur.totalAmount || 0) || 0,
        tdsAmount,
        tdsSection,
        tdsRate,
        gstRate,
        companyEntity: pur.companyEntity || companyEntity || 'Elite Digital Prints'
      };
    });
}

function applyCommonFilters(rows, { dateRange, entityFilter, partyTypeFilter, taxRateFilter }) {
  return rows.filter((row) => {
    if (!matchesDatePeriod(row.date, dateRange)) return false;
    if (!matchesEntityFilter(row.companyEntity, entityFilter)) return false;
    if (partyTypeFilter === 'B2B' && !row.isB2B) return false;
    if (partyTypeFilter === 'B2C' && row.isB2B) return false;
    if (taxRateFilter !== 'ALL' && Math.round(row.gstRate) !== Number(taxRateFilter)) return false;
    return true;
  });
}

/** Filter normalized outward sales invoices by period, entity, B2B/B2C, tax rate, and query. */
export function filterOutwardInvoices(parsedInvoices, filters) {
  const query = (filters.searchQuery || '').trim().toLowerCase();
  return applyCommonFilters(parsedInvoices, filters).filter((inv) => {
    if (!query) return true;
    return (
      inv.invoiceNo.toLowerCase().includes(query) ||
      inv.partyName.toLowerCase().includes(query) ||
      inv.gstin.toLowerCase().includes(query) ||
      (inv.tdsSection && inv.tdsSection.toLowerCase().includes(query))
    );
  });
}

/** Filter normalized inward purchases by period, entity, B2B/B2C, tax rate, and query. */
export function filterInwardPurchases(parsedPurchases, filters) {
  const query = (filters.searchQuery || '').trim().toLowerCase();
  return applyCommonFilters(parsedPurchases, filters).filter((pur) => {
    if (!query) return true;
    return (
      pur.purchaseNo.toLowerCase().includes(query) ||
      pur.billNo.toLowerCase().includes(query) ||
      pur.partyName.toLowerCase().includes(query) ||
      pur.gstin.toLowerCase().includes(query) ||
      (pur.tdsSection && pur.tdsSection.toLowerCase().includes(query))
    );
  });
}

/** Compute GSTR-3B outward vs eligible B2B ITC aggregates and Rule 88A set-off balances. */
export function computeGstAggregates(filteredInvoices, filteredPurchases) {
  const outward = filteredInvoices.reduce(
    (acc, inv) => {
      acc.taxable += inv.taxable;
      acc.cgst += inv.cgst;
      acc.sgst += inv.sgst;
      acc.igst += inv.igst;
      acc.totalTax += inv.totalTax;
      acc.grandTotal += inv.grandTotal;
      acc.tdsReceivable += inv.tdsAmount;
      if (inv.isB2B) acc.b2bCount += 1;
      else acc.b2cCount += 1;
      return acc;
    },
    { taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0, grandTotal: 0, tdsReceivable: 0, b2bCount: 0, b2cCount: 0 }
  );

  // Input tax credit is strictly eligible from registered B2B vendors with valid GSTIN
  const inward = filteredPurchases.reduce(
    (acc, pur) => {
      acc.taxable += pur.taxable;
      acc.grandTotal += pur.grandTotal;
      acc.tdsWithheld += pur.tdsAmount;
      if (pur.isB2B) {
        acc.cgst += pur.cgst;
        acc.sgst += pur.sgst;
        acc.igst += pur.igst;
        acc.totalTax += pur.totalTax;
        acc.eligibleItc += pur.totalTax;
        acc.b2bCount += 1;
      } else {
        acc.ineligibleItc += pur.totalTax;
        acc.b2cCount += 1;
      }
      return acc;
    },
    { taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0, grandTotal: 0, tdsWithheld: 0, eligibleItc: 0, ineligibleItc: 0, b2bCount: 0, b2cCount: 0 }
  );

  const cgstNet = outward.cgst - inward.cgst;
  const sgstNet = outward.sgst - inward.sgst;
  const igstNet = outward.igst - inward.igst;
  const totalGstNet = outward.totalTax - inward.totalTax;

  // Rule 88A Optimization: IGST credit offsets IGST first, then CGST, then SGST
  let remainingIgstCredit = Math.max(0, inward.igst - outward.igst);
  const netIgstPayable = Math.max(0, outward.igst - inward.igst);

  let netCgstPayable = Math.max(0, outward.cgst - inward.cgst);
  const remainingCgstCredit = Math.max(0, inward.cgst - outward.cgst);

  let netSgstPayable = Math.max(0, outward.sgst - inward.sgst);
  const remainingSgstCredit = Math.max(0, inward.sgst - outward.sgst);

  if (remainingIgstCredit > 0 && netCgstPayable > 0) {
    const offsetCgst = Math.min(remainingIgstCredit, netCgstPayable);
    netCgstPayable -= offsetCgst;
    remainingIgstCredit -= offsetCgst;
  }
  if (remainingIgstCredit > 0 && netSgstPayable > 0) {
    const offsetSgst = Math.min(remainingIgstCredit, netSgstPayable);
    netSgstPayable -= offsetSgst;
    remainingIgstCredit -= offsetSgst;
  }

  const netCashPayable = netIgstPayable + netCgstPayable + netSgstPayable;
  const netCreditCarryForward = remainingIgstCredit + remainingCgstCredit + remainingSgstCredit;

  return {
    outward,
    inward,
    cgstNet,
    sgstNet,
    igstNet,
    totalGstNet,
    netCashPayable,
    totalPayableAfterRule88A: netCashPayable,
    netCreditCarryForward,
    tdsNetCredit: outward.tdsReceivable - inward.tdsWithheld
  };
}

/** Merge outward TDS receivable and inward TDS withheld entries sorted newest-first. */
export function buildTdsLedger(filteredInvoices, filteredPurchases) {
  const list = [];

  filteredInvoices.forEach((inv) => {
    if (inv.tdsAmount > 0) {
      list.push({
        type: 'RECEIVABLE',
        source: 'INVOICE',
        docNo: inv.invoiceNo,
        docDate: inv.dateFormatted,
        rawDate: inv.date,
        partyName: inv.partyName,
        gstin: inv.gstin,
        section: inv.tdsSection || '194C',
        rate: inv.tdsRate,
        taxableAmount: inv.taxable,
        grossAmount: inv.grandTotal,
        tdsAmount: inv.tdsAmount,
        status: 'Your Tax Credit (Form 26AS)',
        itemRef: inv._raw
      });
    }
  });

  filteredPurchases.forEach((pur) => {
    if (pur.tdsAmount > 0) {
      list.push({
        type: 'WITHHELD',
        source: 'PURCHASE',
        docNo: pur.purchaseNo + (pur.billNo !== '-' ? ` (${pur.billNo})` : ''),
        docDate: pur.dateFormatted,
        rawDate: pur.date,
        partyName: pur.partyName,
        gstin: pur.gstin,
        section: pur.tdsSection || '194Q',
        rate: pur.tdsRate,
        taxableAmount: pur.taxable,
        grossAmount: pur.grandTotal,
        tdsAmount: pur.tdsAmount,
        status: 'To Pay to Govt (Challan 281)',
        itemRef: pur._raw
      });
    }
  });

  return list.sort((a, b) => {
    const ta = a.rawDate ? a.rawDate.getTime() : 0;
    const tb = b.rawDate ? b.rawDate.getTime() : 0;
    return tb - ta;
  });
}

/** Summarize outward vs inward taxable value and tax grouped by standard GST slab rates. */
export function computeRateWiseBreakdown(filteredInvoices, filteredPurchases) {
  return GST_RATES.map((r) => {
    const invForRate = filteredInvoices.filter((i) => Math.round(i.gstRate) === r);
    const purForRate = filteredPurchases.filter((p) => Math.round(p.gstRate) === r);

    const outTaxable = invForRate.reduce((s, i) => s + i.taxable, 0);
    const outTax = invForRate.reduce((s, i) => s + i.totalTax, 0);
    const inTaxable = purForRate.reduce((s, p) => s + p.taxable, 0);
    const inTax = purForRate.reduce((s, p) => s + p.totalTax, 0);

    return {
      rate: `${r}%`,
      outTaxable,
      outTax,
      inTaxable,
      inTax,
      netTax: outTax - inTax
    };
  });
}

/** Build structured sheet datasets for Excel GST & TDS export. */
export function buildGstExportSheets({ mode = 'comprehensive', companyEntity, dateRange, aggregates, filteredInvoices, filteredPurchases, tdsLedger }) {
  const entityLabel = companyEntity || 'Elite Digital Prints';
  const summaryRows = [
    [`${entityLabel.toUpperCase()} — GST & TAX REPORT`],
    ['Company:', entityLabel],
    ['Period:', dateRange.labelText],
    ['Generated On:', new Date().toLocaleString('en-IN')],
    [],
    ['1. GST SUMMARY'],
    ['Tax Type', 'Sales GST', 'Purchase GST Credit', 'Balance', 'Status'],
    ['Integrated Tax (IGST)', aggregates.outward.igst, aggregates.inward.igst, aggregates.igstNet, aggregates.igstNet > 0 ? 'Need to Pay' : 'Extra Credit'],
    ['Central Tax (CGST)', aggregates.outward.cgst, aggregates.inward.cgst, aggregates.cgstNet, aggregates.cgstNet > 0 ? 'Need to Pay' : 'Extra Credit'],
    ['State Tax (SGST)', aggregates.outward.sgst, aggregates.inward.sgst, aggregates.sgstNet, aggregates.sgstNet > 0 ? 'Need to Pay' : 'Extra Credit'],
    ['TOTAL GST', aggregates.outward.totalTax, aggregates.inward.totalTax, aggregates.totalGstNet, aggregates.totalGstNet > 0 ? 'GST TO PAY' : 'EXTRA GST CREDIT'],
    [],
    ['2. ESTIMATED GST CALCULATION'],
    ['Estimated GST to Pay to Govt:', aggregates.netCashPayable],
    ['Extra GST Credit Saved for Next Month:', aggregates.netCreditCarryForward],
    [],
    ['3. TDS SUMMARY'],
    ['TDS Cut by Customers (Your Credit):', aggregates.outward.tdsReceivable],
    ['TDS Cut from Vendors (To Pay to Govt):', aggregates.inward.tdsWithheld],
    ['Remaining TDS Balance:', aggregates.tdsNetCredit]
  ];

  let outwardRows = null;
  let table12Rows = null;
  if (mode === 'comprehensive' || mode === 'outward') {
    outwardRows = filteredInvoices.map((inv) => ({
      'Invoice No': inv.invoiceNo,
      'Invoice Date': inv.dateFormatted,
      'Party Name': inv.partyName,
      'GSTIN / UIN': inv.gstin || 'Unregistered',
      'Party Type': inv.isB2B ? 'B2B (Regular)' : 'B2C (Consumer)',
      'Place of Supply': inv.state,
      'Tax Type': inv.isInterState ? 'IGST (Inter-State)' : 'CGST+SGST (Intra-State)',
      'Taxable Value (₹)': inv.taxable,
      'GST Rate (%)': `${inv.gstRate}%`,
      'CGST (₹)': inv.cgst,
      'SGST (₹)': inv.sgst,
      'IGST (₹)': inv.igst,
      'Total GST (₹)': inv.totalTax,
      'TDS Deducted (₹)': inv.tdsAmount,
      'TDS Section': inv.tdsSection || '-',
      'TDS Rate (%)': inv.tdsRate ? `${inv.tdsRate}%` : '-',
      'Invoice Total (₹)': inv.grandTotal,
      'Operating Entity': inv.companyEntity
    }));

    const hsnMapForExport = {};
    filteredInvoices.forEach((inv) => {
      const rawItems = Array.isArray(inv._raw?.items) && inv._raw.items.length > 0
        ? inv._raw.items
        : [{ itemName: 'Textile Supply', hsnCode: '998821', qty: 0, unit: 'OTH', totalAmount: inv.taxable || 0, taxRate: inv.gstRate || 5 }];
      rawItems.forEach((it) => {
        const hsn = String(it.hsnCode || '998821').trim();
        const uqc = /meter|mtr/i.test(it.unit) ? 'MTR' : (hsn.startsWith('99') ? 'OTH' : 'MTR');
        const rate = Number(it.taxRate != null ? it.taxRate : 5);
        const key = `${hsn}_${uqc}_${rate}`;
        if (!hsnMapForExport[key]) {
          hsnMapForExport[key] = {
            HSN: hsn,
            Description: it.description || it.itemName || 'Textile Job Work / Supply',
            UQC: uqc,
            'Total Quantity': 0,
            'Total Value': 0,
            'Taxable Value': 0,
            'Rate (%)': `${rate}%`,
            'Integrated Tax Amount': 0,
            'Central Tax Amount': 0,
            'State/UT Tax Amount': 0,
            'Cess Amount': 0
          };
        }
        const lineSub = Number(it.qty || 0) * Number(it.effectivePrice ?? it.unitPrice ?? 0) - Number(it.discountAmt ?? it.discountAmount ?? 0);
        const taxable = Number(it.taxableAmount != null ? it.taxableAmount : (lineSub > 0 ? lineSub : (it.totalAmount || 0))) || 0;
        const isInter = inv.isInterState;
        const igst = isInter ? (it.taxAmount != null ? Number(it.taxAmount) : taxable * (rate / 100)) : 0;
        const cgst = !isInter ? (it.taxAmount != null ? Number(it.taxAmount) / 2 : taxable * (rate / 2 / 100)) : 0;
        const sgst = !isInter ? (it.taxAmount != null ? Number(it.taxAmount) / 2 : taxable * (rate / 2 / 100)) : 0;
        const qty = hsn.startsWith('99') && uqc === 'OTH' ? 0 : Number(it.qty || 0);

        hsnMapForExport[key]['Total Quantity'] += qty;
        hsnMapForExport[key]['Taxable Value'] += taxable;
        hsnMapForExport[key]['Integrated Tax Amount'] += igst;
        hsnMapForExport[key]['Central Tax Amount'] += cgst;
        hsnMapForExport[key]['State/UT Tax Amount'] += sgst;
        hsnMapForExport[key]['Total Value'] += taxable + igst + cgst + sgst;
      });
    });
    table12Rows = Object.values(hsnMapForExport).map((r) => ({
      ...r,
      'Total Quantity': Math.round(r['Total Quantity'] * 100) / 100,
      'Total Value': Math.round(r['Total Value'] * 100) / 100,
      'Taxable Value': Math.round(r['Taxable Value'] * 100) / 100,
      'Integrated Tax Amount': Math.round(r['Integrated Tax Amount'] * 100) / 100,
      'Central Tax Amount': Math.round(r['Central Tax Amount'] * 100) / 100,
      'State/UT Tax Amount': Math.round(r['State/UT Tax Amount'] * 100) / 100,
      'Cess Amount': 0
    }));
  }

  let inwardRows = null;
  if (mode === 'comprehensive' || mode === 'inward') {
    inwardRows = filteredPurchases.map((pur) => ({
      'Purchase No': pur.purchaseNo,
      'Vendor Bill No': pur.billNo,
      'Inward Date': pur.dateFormatted,
      'Vendor Name': pur.partyName,
      'Vendor GSTIN': pur.gstin || 'Unregistered',
      'Party Type': pur.isB2B ? 'B2B (Registered)' : 'B2C / Unregistered',
      'Origin State': pur.state,
      'Tax Type': pur.isInterState ? 'IGST (Inter-State)' : 'CGST+SGST (Intra-State)',
      'Taxable Value (₹)': pur.taxable,
      'GST Rate (%)': `${pur.gstRate}%`,
      'Input CGST (₹)': pur.cgst,
      'Input SGST (₹)': pur.sgst,
      'Input IGST (₹)': pur.igst,
      'Total Eligible ITC (₹)': pur.isB2B ? pur.totalTax : 0,
      'TDS Withheld (₹)': pur.tdsAmount,
      'TDS Section': pur.tdsSection || '-',
      'TDS Rate (%)': pur.tdsRate ? `${pur.tdsRate}%` : '-',
      'Total Bill Amount (₹)': pur.grandTotal,
      'Operating Entity': pur.companyEntity
    }));
  }

  let tdsRows = null;
  if (mode === 'comprehensive' || mode === 'tds') {
    tdsRows = tdsLedger.map((t) => ({
      Type: t.type === 'RECEIVABLE' ? 'TDS Cut by Customer' : 'TDS Cut from Vendor',
      'Doc Type': t.source,
      'Document Ref': t.docNo,
      'Document Date': t.docDate,
      'Party Name': t.partyName,
      'Party GSTIN': t.gstin || '-',
      'TDS Section': t.section,
      'TDS Rate (%)': `${t.rate}%`,
      'Amount (Without Tax) (₹)': t.taxableAmount,
      'Total Bill (₹)': t.grossAmount,
      'TDS Amount (₹)': t.tdsAmount,
      Status: t.status
    }));
  }

  const periodLabel = dateRange.labelText.replace(/[^a-zA-Z0-9_-]/g, '_');
  const fileName = `GST_Tax_Report_${(companyEntity || 'Company').replace(/[^a-zA-Z0-9]/g, '_')}_${periodLabel}.xlsx`;

  return { summaryRows, outwardRows, table12Rows, inwardRows, tdsRows, fileName };
}
