import { describe, it, expect } from 'vitest';
import {
  parseDateSafe,
  normalizeOutwardInvoices,
  normalizeInwardPurchases,
  filterOutwardInvoices,
  filterInwardPurchases,
  computeGstAggregates,
  buildTdsLedger,
  computeRateWiseBreakdown,
  buildGstExportSheets
} from '../models/gstAnalysis.model';

describe('gstAnalysis.model (Pure MVVM Domain Layer)', () => {
  it('parses DD-MM-YYYY, YYYY-MM-DD, and ISO dates safely', () => {
    const d1 = parseDateSafe('10-12-2026');
    expect(d1?.getFullYear()).toBe(2026);
    expect(d1?.getMonth()).toBe(11);
    expect(d1?.getDate()).toBe(10);

    const d2 = parseDateSafe('2026-12-05');
    expect(d2?.getFullYear()).toBe(2026);
    expect(d2?.getMonth()).toBe(11);
    expect(d2?.getDate()).toBe(5);

    expect(parseDateSafe('')).toBeNull();
  });

  it('normalizes invoices and excludes CANCELLED records', () => {
    const rows = normalizeOutwardInvoices([
      {
        _id: 'inv1',
        invoiceNo: 'EDP/26-27/101',
        invoiceDate: '2026-12-08',
        customer: { name: 'Alpha Fabrics', gstin: '24AAACA1234A1Z5', state: 'Gujarat' },
        taxableAmount: 10000,
        totalTax: 500,
        grandTotal: 10500,
        enableTds: true,
        tdsAmount: 200,
        companyEntity: 'Elite Digital Prints'
      },
      {
        _id: 'inv2',
        invoiceNo: 'EDP/26-27/102',
        status: 'CANCELLED',
        taxableAmount: 5000,
        totalTax: 250
      }
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].isB2B).toBe(true);
    expect(rows[0].cgst).toBe(250);
    expect(rows[0].sgst).toBe(250);
    expect(rows[0].igst).toBe(0);
    expect(rows[0].tdsSection).toBe('194C');
  });

  it('excludes unregistered purchases from eligible ITC while keeping B2B credit and syncing CGST+SGST', () => {
    const invoices = normalizeOutwardInvoices([
      {
        _id: 'o1',
        invoiceNo: 'INV-1',
        invoiceDate: '2026-12-05',
        customer: { name: 'Buyer One', gstin: '24AAACA1234A1Z5' },
        taxableAmount: 10000,
        cgstAmount: 250,
        sgstAmount: 250,
        totalTax: 500,
        grandTotal: 10500,
        companyEntity: 'Elite Digital Prints'
      }
    ]);

    const purchases = normalizeInwardPurchases([
      {
        _id: 'p1',
        purchaseNo: 'PUR-1',
        date: '2026-12-04',
        vendor: { name: 'Mill Co', gstin: '27AAACM9999B1Z1' },
        taxType: 'IGST',
        taxableAmount: 10000,
        igstAmount: 900,
        grandTotal: 10900,
        tdsAmount: 10,
        companyEntity: 'Elite Digital Prints'
      },
      {
        _id: 'p2',
        purchaseNo: 'PUR-2',
        date: '2026-12-04',
        vendor: { name: 'Cash Shop', gstin: '' },
        taxableAmount: 2000,
        cgstAmount: 50,
        sgstAmount: 50,
        grandTotal: 2100,
        companyEntity: 'Elite Digital Prints'
      }
    ]);

    const aggs = computeGstAggregates(invoices, purchases);

    // Eligible ITC only counts p1 (900 IGST); p2 (100 unregistered) goes to ineligibleItc
    expect(aggs.inward.eligibleItc).toBe(900);
    expect(aggs.inward.ineligibleItc).toBe(100);

    // Rule 88A: 900 IGST credit offsets CGST (250) + SGST (250), leaving 0 cash payable and 400 carry-forward
    expect(aggs.netCashPayable).toBe(0);
    expect(aggs.totalPayableAfterRule88A).toBe(0);
    expect(aggs.netCreditCarryForward).toBe(400);
  });

  it('filters by period, B2B/B2C, search query and builds sorted TDS ledger + rate breakdown + Excel sheets', () => {
    const invoices = normalizeOutwardInvoices([
      {
        _id: 'i1',
        invoiceNo: 'INV-10',
        invoiceDate: '2026-12-02',
        customer: { name: 'Shree Mills', gstin: '24AAACA1234A1Z5' },
        taxableAmount: 1000,
        totalTax: 50,
        grandTotal: 1050,
        enableTds: true,
        tdsAmount: 20,
        companyEntity: 'Elite Digital Prints'
      }
    ]);
    const purchases = normalizeInwardPurchases([
      {
        _id: 'p1',
        purchaseNo: 'PUR-10',
        date: '2026-12-09',
        vendor: { name: 'Yarn Corp', gstin: '24AAACB1234A1Z9' },
        taxableAmount: 2000,
        totalTax: 240,
        grandTotal: 2240,
        tdsAmount: 20,
        items: [{ taxRate: 12 }],
        companyEntity: 'Elite Digital Prints'
      }
    ]);

    const filters = {
      dateRange: {
        start: new Date(2026, 11, 1, 0, 0, 0),
        end: new Date(2026, 11, 31, 23, 59, 59),
        labelText: 'Dec 2026'
      },
      entityFilter: 'Elite Digital Prints',
      partyTypeFilter: 'B2B',
      taxRateFilter: 'ALL',
      searchQuery: ''
    };

    const filtInv = filterOutwardInvoices(invoices, filters);
    const filtPur = filterInwardPurchases(purchases, filters);
    expect(filtInv).toHaveLength(1);
    expect(filtPur).toHaveLength(1);

    const tds = buildTdsLedger(filtInv, filtPur);
    expect(tds).toHaveLength(2);
    expect(tds[0].source).toBe('PURCHASE'); // 2026-12-09 newer than 2026-12-02

    const rates = computeRateWiseBreakdown(filtInv, filtPur);
    expect(rates.find((r) => r.rate === '5%')?.outTax).toBe(50);
    expect(rates.find((r) => r.rate === '12%')?.inTax).toBe(240);

    const aggs = computeGstAggregates(filtInv, filtPur);
    const sheets = buildGstExportSheets({
      mode: 'comprehensive',
      companyEntity: 'Elite Digital Prints',
      dateRange: filters.dateRange,
      aggregates: aggs,
      filteredInvoices: filtInv,
      filteredPurchases: filtPur,
      tdsLedger: tds
    });
    expect(sheets.outwardRows).toHaveLength(1);
    expect(sheets.table12Rows).toHaveLength(1);
    expect(sheets.inwardRows).toHaveLength(1);
    expect(sheets.tdsRows).toHaveLength(2);
    expect(sheets.fileName).toContain('GST_Tax_Report_Elite_Digital_Prints');
  });
});
