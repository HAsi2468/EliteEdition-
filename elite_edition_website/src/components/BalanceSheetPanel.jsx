import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Scale,
  RefreshCw,
  FileText,
  Download,
  Settings2,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Plus,
  Trash2,
  X,
  TrendingUp,
  TrendingDown,
  Landmark,
  Wallet,
  Users,
  Building2,
  Search,
  Save,
  ExternalLink,
  Info,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { api } from '../services/api';
import { getCompanyById } from '../config/companiesConfig';
import { triggerPushNotification } from './NotificationToast';

const FY_OPTIONS = ['2024-25', '2025-26', '2026-27', '2027-28'];

function getDefaultFy() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const startYear = m >= 4 ? y : y - 1;
  const fy = `${startYear}-${String(startYear + 1).slice(-2)}`;
  return FY_OPTIONS.includes(fy) ? fy : '2026-27';
}

function getTodayYmd() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatINR(val, { showZero = true } = {}) {
  const n = Number(val) || 0;
  if (!showZero && Math.abs(n) < 0.005) return '—';
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  return `${sign}₹${abs.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDateDisplay(ymd) {
  if (!ymd) return '';
  const parts = String(ymd).split('-');
  if (parts.length !== 3) return ymd;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

const EMPTY_CONFIG_FORM = {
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

export default function BalanceSheetPanel({ companyEntity = 'Elite Digital Prints' }) {
  const company = useMemo(() => getCompanyById(companyEntity), [companyEntity]);
  const accentColor = company?.badgeColor || '#1d4ed8';
  const accentGradient = company?.gradient || `linear-gradient(135deg, ${accentColor}, #1e3a8a)`;

  const [fy, setFy] = useState(getDefaultFy);
  const [asOnDate, setAsOnDate] = useState(getTodayYmd);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [showPnL, setShowPnL] = useState(true);
  const [drilldownType, setDrilldownType] = useState(null); // 'debtors' | 'creditors' | null
  const [drilldownSearch, setDrilldownSearch] = useState('');

  const [showConfigModal, setShowConfigModal] = useState(false);
  const [configTab, setConfigTab] = useState('capital'); // 'capital' | 'assets' | 'loans' | 'other'
  const [configForm, setConfigForm] = useState(EMPTY_CONFIG_FORM);
  const [savingConfig, setSavingConfig] = useState(false);

  const fetchBalanceSheet = useCallback(async (targetFy = fy, targetDate = asOnDate) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getBalanceSheet({
        companyEntity,
        fy: targetFy,
        asOnDate: targetDate,
      });
      if (res?.success && res?.data) {
        setData(res.data);
      } else {
        throw new Error(res?.message || 'Failed to load Balance Sheet');
      }
    } catch (err) {
      setError(err?.message || 'Failed to load Balance Sheet');
    } finally {
      setLoading(false);
    }
  }, [companyEntity, fy, asOnDate]);

  useEffect(() => {
    fetchBalanceSheet(fy, asOnDate);
  }, [fetchBalanceSheet, fy, asOnDate]);

  // Close modals on Escape key
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (drilldownType) setDrilldownType(null);
        else if (showConfigModal) setShowConfigModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drilldownType, showConfigModal]);

  const handleFyChange = (nextFy) => {
    setFy(nextFy);
    // Adjust asOnDate to stay inside the chosen FY
    const startYear = parseInt(nextFy.split('-')[0], 10);
    const fyStartStr = `${startYear}-04-01`;
    const fyEndStr = `${startYear + 1}-03-31`;
    const today = getTodayYmd();
    if (today >= fyStartStr && today <= fyEndStr) {
      setAsOnDate(today);
    } else {
      setAsOnDate(fyEndStr);
    }
  };

  const openConfigModal = () => {
    const cfg = data?.config || EMPTY_CONFIG_FORM;
    setConfigForm({
      openingCapital: Number(cfg.openingCapital) || 0,
      retainedEarnings: Number(cfg.retainedEarnings) || 0,
      drawings: Number(cfg.drawings) || 0,
      openingStock: Number(cfg.openingStock) || 0,
      closingStock: Number(cfg.closingStock) || 0,
      openingCash: Number(cfg.openingCash) || 0,
      openingBank: Number(cfg.openingBank) || 0,
      useManualCashBank: Boolean(cfg.useManualCashBank),
      manualClosingCash: Number(cfg.manualClosingCash) || 0,
      manualClosingBank: Number(cfg.manualClosingBank) || 0,
      fixedAssets: (cfg.fixedAssets || []).map((x) => ({
        name: x.name || '',
        category: x.category || 'Machinery & Equipment',
        amount: Number(x.amount) || 0,
        depreciation: Number(x.depreciation) || 0,
        notes: x.notes || '',
      })),
      investments: (cfg.investments || []).map((x) => ({
        name: x.name || '',
        category: x.category || 'FD / Investment',
        amount: Number(x.amount) || 0,
        notes: x.notes || '',
      })),
      securedLoans: (cfg.securedLoans || []).map((x) => ({
        name: x.name || '',
        category: x.category || 'Bank Loan / CC',
        amount: Number(x.amount) || 0,
        notes: x.notes || '',
      })),
      unsecuredLoans: (cfg.unsecuredLoans || []).map((x) => ({
        name: x.name || '',
        category: x.category || 'Director / Partner Loan',
        amount: Number(x.amount) || 0,
        notes: x.notes || '',
      })),
      otherCurrentAssets: (cfg.otherCurrentAssets || []).map((x) => ({
        name: x.name || '',
        category: x.category || 'Deposit / Advance',
        amount: Number(x.amount) || 0,
        notes: x.notes || '',
      })),
      otherCurrentLiabilities: (cfg.otherCurrentLiabilities || []).map((x) => ({
        name: x.name || '',
        category: x.category || 'Payable / Provision',
        amount: Number(x.amount) || 0,
        notes: x.notes || '',
      })),
      notes: cfg.notes || '',
    });
    setConfigTab('capital');
    setShowConfigModal(true);
  };

  const handleSaveConfig = async (e) => {
    if (e) e.preventDefault();
    setSavingConfig(true);
    try {
      const res = await api.saveBalanceSheetConfig({
        companyEntity,
        financialYear: fy,
        asOnDate,
        ...configForm,
      });
      if (res?.success && res?.data) {
        setData(res.data);
        setShowConfigModal(false);
        triggerPushNotification(
          'Balance Sheet Updated',
          `Opening & manual entries saved for ${company?.name || companyEntity} (FY ${fy}).`,
          'success'
        );
      } else {
        throw new Error(res?.message || 'Failed to save settings');
      }
    } catch (err) {
      triggerPushNotification('Save Failed', err?.message || 'Could not save Balance Sheet settings', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      await api.downloadBalanceSheetPdf({
        companyEntity,
        fy,
        asOnDate,
        companyCode: company?.code || 'EDP',
      });
    } catch (err) {
      triggerPushNotification('PDF Export Failed', err?.message || 'Could not generate PDF', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleExportExcel = () => {
    if (!data) return;
    try {
      const wb = XLSX.utils.book_new();
      const liab = data.liabilitiesSide;
      const assets = data.assetsSide;
      const pnl = data.profitAndLoss;
      const rec = data.reconciliation;

      // Sheet 1: Balance Sheet (Horizontal)
      const leftRows = [
        ['CAPITAL ACCOUNT', liab.capitalAccount.total],
        ['  Opening Capital', liab.capitalAccount.openingCapital],
        ['  Retained Earnings / Reserves', liab.capitalAccount.retainedEarnings],
        ['  Add: Net Profit / (Loss) for FY', liab.capitalAccount.netProfit],
        ...(liab.capitalAccount.drawings ? [['  Less: Drawings', -liab.capitalAccount.drawings]] : []),
        ['LOANS (LIABILITY)', liab.loans.total],
        ...liab.loans.secured.map((l) => [`  [Secured] ${l.name}`, l.amount]),
        ...liab.loans.unsecured.map((l) => [`  [Unsecured] ${l.name}`, l.amount]),
        ['CURRENT LIABILITIES', liab.currentLiabilities.total],
        ['  Sundry Creditors (Vendor Payables)', liab.currentLiabilities.sundryCreditors],
        ...(liab.currentLiabilities.gstPayable > 0 ? [['  GST Payable (Net Output)', liab.currentLiabilities.gstPayable]] : []),
        ...(liab.currentLiabilities.tdsPayable > 0 ? [['  TDS Payable', liab.currentLiabilities.tdsPayable]] : []),
        ...liab.currentLiabilities.otherItems.map((o) => [`  ${o.name}`, o.amount]),
      ];

      const rightRows = [
        ['FIXED ASSETS (NET)', assets.fixedAssets.total],
        ...assets.fixedAssets.items.map((a) => [
          `  ${a.name}${a.depreciation ? ` (Less Dep: ${a.depreciation})` : ''}`,
          a.netValue,
        ]),
        ['INVESTMENTS', assets.investments.total],
        ...assets.investments.items.map((i) => [`  ${i.name}`, i.amount]),
        ['CURRENT ASSETS', assets.currentAssets.total],
        ['  Closing Stock', assets.currentAssets.closingStock],
        ['  Sundry Debtors (Customer Receivables)', assets.currentAssets.sundryDebtors],
        ['  Cash & Bank Balance', assets.currentAssets.cashAndBank],
        ...(assets.currentAssets.gstInputReceivable > 0
          ? [['  GST Input Tax Credit (ITC)', assets.currentAssets.gstInputReceivable]]
          : []),
        ...(assets.currentAssets.tdsReceivable > 0 ? [['  TDS Receivable', assets.currentAssets.tdsReceivable]] : []),
        ...assets.currentAssets.otherItems.map((o) => [`  ${o.name}`, o.amount]),
      ];

      if (!rec.isBalanced) {
        if (rec.difference > 0) {
          leftRows.push(['Diff. in Opening Balances', rec.difference]);
        } else {
          rightRows.push(['Diff. in Opening Balances', Math.abs(rec.difference)]);
        }
      }

      const maxLen = Math.max(leftRows.length, rightRows.length);
      const bsRows = [
        [`${data.company?.name || companyEntity} — BALANCE SHEET`],
        [`Financial Year: ${data.period?.financialYear} | As on: ${formatDateDisplay(data.period?.asOnDate)}`],
        [],
        ['LIABILITIES & CAPITAL', 'Amount (INR)', '', 'ASSETS', 'Amount (INR)'],
      ];
      for (let i = 0; i < maxLen; i++) {
        const l = leftRows[i] || ['', ''];
        const r = rightRows[i] || ['', ''];
        bsRows.push([l[0], l[1], '', r[0], r[1]]);
      }
      bsRows.push([]);
      bsRows.push(['TOTAL LIABILITIES & CAPITAL', rec.balancedGrandTotal, '', 'TOTAL ASSETS', rec.balancedGrandTotal]);

      const wsBs = XLSX.utils.aoa_to_sheet(bsRows);
      wsBs['!cols'] = [{ wch: 38 }, { wch: 18 }, { wch: 4 }, { wch: 38 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, wsBs, 'Balance Sheet');

      // Sheet 2: Profit & Loss
      const pnlRows = [
        [`${data.company?.name || companyEntity} — PROFIT & LOSS SUMMARY (FY ${data.period?.financialYear})`],
        [],
        ['Particulars', 'Amount (INR)'],
        ['Sales Revenue (Taxable)', pnl.salesRevenue],
        ['Closing Stock', pnl.closingStock],
        ['Less: Opening Stock', -pnl.openingStock],
        ['Less: Inventory / Material Purchases', -pnl.inventoryPurchases],
        ['Less: Freight & Direct Costs', -pnl.freightExpense],
        ['GROSS PROFIT / (LOSS)', pnl.grossProfit],
        ['Add: Other Income (Cash In)', pnl.otherIncome],
        ['Less: Expense Purchases', -pnl.expensePurchases],
        ['Less: Indirect Expenses', -pnl.indirectExpenses],
        ['Less: Depreciation', -pnl.depreciation],
        ['NET PROFIT / (LOSS)', pnl.netProfit],
      ];
      const wsPnl = XLSX.utils.aoa_to_sheet(pnlRows);
      wsPnl['!cols'] = [{ wch: 42 }, { wch: 20 }];
      XLSX.utils.book_append_sheet(wb, wsPnl, 'Profit & Loss');

      // Sheet 3: Sundry Debtors
      const debtorRows = [
        ['Party Name', 'Open Invoices', 'Total Billed (INR)', 'Total Paid (INR)', 'Balance Due (INR)'],
        ...(data.breakdowns?.debtors || []).map((d) => [d.name, d.invoiceCount, d.totalBilled, d.totalPaid, d.balanceDue]),
      ];
      const wsDebtors = XLSX.utils.aoa_to_sheet(debtorRows);
      wsDebtors['!cols'] = [{ wch: 34 }, { wch: 14 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, wsDebtors, 'Sundry Debtors');

      // Sheet 4: Sundry Creditors
      const creditorRows = [
        ['Vendor Name', 'Open Bills', 'Total Billed (INR)', 'Total Paid (INR)', 'Balance Payable (INR)'],
        ...(data.breakdowns?.creditors || []).map((c) => [c.name, c.billCount, c.totalBilled, c.totalPaid, c.balanceDue]),
      ];
      const wsCreditors = XLSX.utils.aoa_to_sheet(creditorRows);
      wsCreditors['!cols'] = [{ wch: 34 }, { wch: 14 }, { wch: 18 }, { wch: 18 }, { wch: 18 }];
      XLSX.utils.book_append_sheet(wb, wsCreditors, 'Sundry Creditors');

      const safeCode = String(company?.code || 'EDP').replace(/[^a-zA-Z0-9_-]/g, '_');
      XLSX.writeFile(wb, `BalanceSheet_${safeCode}_FY_${fy}.xlsx`);
      triggerPushNotification('Excel Exported', `Balance Sheet workbook downloaded for ${company?.name || companyEntity}.`, 'success');
    } catch (err) {
      triggerPushNotification('Excel Export Failed', err?.message || 'Could not export Excel', 'error');
    }
  };

  // List helpers for Opening & Manual Entries modal
  const addListRow = (key, template) => {
    setConfigForm((prev) => ({ ...prev, [key]: [...(prev[key] || []), template] }));
  };

  const updateListRow = (key, index, field, value) => {
    setConfigForm((prev) => {
      const next = [...(prev[key] || [])];
      next[index] = { ...next[index], [field]: value };
      return { ...prev, [key]: next };
    });
  };

  const removeListRow = (key, index) => {
    setConfigForm((prev) => ({
      ...prev,
      [key]: (prev[key] || []).filter((_, i) => i !== index),
    }));
  };

  const drilldownRows = useMemo(() => {
    if (!data || !drilldownType) return [];
    const list = drilldownType === 'debtors' ? data.breakdowns?.debtors || [] : data.breakdowns?.creditors || [];
    const q = drilldownSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter((row) => String(row.name || '').toLowerCase().includes(q));
  }, [data, drilldownType, drilldownSearch]);

  const liab = data?.liabilitiesSide;
  const assets = data?.assetsSide;
  const pnl = data?.profitAndLoss;
  const rec = data?.reconciliation;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* ── TOP HEADER & CONTROLS BAR ── */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
          borderRadius: '14px',
          padding: '1rem 1.25rem',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: '11px',
              background: accentGradient,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: `0 6px 18px -4px ${accentColor}66`,
              flexShrink: 0,
            }}
          >
            <Scale size={21} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Balance Sheet
              </h2>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '999px',
                  background: `${accentColor}20`,
                  color: accentColor,
                  border: `1px solid ${accentColor}44`,
                }}
              >
                {company?.name || companyEntity} ({company?.code || 'EDP'})
              </span>
              {rec && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '2px 9px',
                    borderRadius: '999px',
                    background: rec.isBalanced ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.16)',
                    color: rec.isBalanced ? '#10b981' : '#f59e0b',
                    border: rec.isBalanced ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(245, 158, 11, 0.4)',
                  }}
                >
                  {rec.isBalanced ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
                  {rec.isBalanced
                    ? 'Balanced'
                    : `Opening Diff: ${formatINR(Math.abs(rec.difference))}`}
                </span>
              )}
            </div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '2px' }}>
              Live company-isolated financial position • Auto-synced from Invoices, Purchases, GST &amp; Expenses
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          {/* FY Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>FY</span>
            <select
              value={fy}
              onChange={(e) => handleFyChange(e.target.value)}
              style={{
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '0.42rem 0.65rem',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {FY_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  FY {opt}
                </option>
              ))}
            </select>
          </div>

          {/* As-on-Date */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)' }}>As on</span>
            <input
              type="date"
              value={asOnDate}
              onChange={(e) => setAsOnDate(e.target.value)}
              style={{
                background: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '0.38rem 0.6rem',
                fontSize: '0.8rem',
                fontWeight: 600,
              }}
            />
          </div>

          <button
            type="button"
            onClick={openConfigModal}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.46rem 0.85rem',
              borderRadius: '8px',
              border: `1px solid ${accentColor}55`,
              background: `${accentColor}18`,
              color: accentColor,
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Settings2 size={15} />
            Opening &amp; Manual Entries
          </button>

          <button
            type="button"
            onClick={() => fetchBalanceSheet(fy, asOnDate)}
            disabled={loading}
            title="Refresh Balance Sheet"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.46rem 0.72rem',
              borderRadius: '8px',
              border: '1px solid var(--border-color)',
              background: 'var(--bg-surface)',
              color: 'var(--text-primary)',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            disabled={!data}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.46rem 0.78rem',
              borderRadius: '8px',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              background: 'rgba(16, 185, 129, 0.12)',
              color: '#10b981',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: data ? 'pointer' : 'not-allowed',
            }}
          >
            <Download size={14} />
            Excel
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={!data || downloadingPdf}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.46rem 0.9rem',
              borderRadius: '8px',
              border: 'none',
              background: accentGradient,
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: 700,
              cursor: data && !downloadingPdf ? 'pointer' : 'not-allowed',
              boxShadow: `0 4px 12px -2px ${accentColor}55`,
            }}
          >
            <FileText size={14} />
            {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
          </button>
        </div>
      </div>

      {/* ── ERROR STATE ── */}
      {error && (
        <div
          style={{
            padding: '0.9rem 1.1rem',
            borderRadius: '12px',
            background: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#ef4444',
            fontSize: '0.85rem',
            fontWeight: 600,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => fetchBalanceSheet(fy, asOnDate)}
            style={{
              padding: '0.3rem 0.7rem',
              borderRadius: '6px',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              background: 'transparent',
              color: '#ef4444',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* ── LOADING SKELETON ── */}
      {loading && !data ? (
        <div
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            borderRadius: '14px',
            padding: '3rem 1.5rem',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '0.9rem',
            fontWeight: 600,
          }}
        >
          Computing live Balance Sheet for {company?.name || companyEntity} (FY {fy})...
        </div>
      ) : data ? (
        <>
          {/* ── KPI STRIP ── */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))',
              gap: '0.75rem',
            }}
          >
            <KpiCard
              icon={<Building2 size={18} />}
              label="Total Assets"
              value={formatINR(assets?.grandTotal)}
              sub={`Fixed: ${formatINR(assets?.fixedAssets?.total)} • Current: ${formatINR(assets?.currentAssets?.total)}`}
              info="Source: Auto-sum of Fixed Assets (asset-type Purchases + manual Fixed Assets net of depreciation) + Investments + Current Assets (Closing Stock + Sundry Debtors + Cash & Bank + Input GST/TDS Receivable + Other Current Assets)."
              color={accentColor}
            />
            <KpiCard
              icon={<Landmark size={18} />}
              label="Liabilities & Capital"
              value={formatINR(liab?.grandTotal)}
              sub={`Capital: ${formatINR(liab?.capitalAccount?.total)} • Loans: ${formatINR(liab?.loans?.total)}`}
              info="Source: Capital Account (Opening Capital + Retained Earnings + FY Net Profit - Drawings) + Secured/Unsecured Loans + Current Liabilities (Sundry Creditors from unpaid Purchase Bills + Net GST Payable + TDS Payable + Other Liabilities)."
              color="#8b5cf6"
            />
            <KpiCard
              icon={(pnl?.netProfit || 0) >= 0 ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
              label={`Net ${(pnl?.netProfit || 0) >= 0 ? 'Profit' : 'Loss'} (FY ${fy})`}
              value={formatINR(pnl?.netProfit)}
              sub={`Sales: ${formatINR(pnl?.salesRevenue)} (${pnl?.invoiceCount || 0} bills)`}
              info={`Formula: Gross Profit + Other Income (Expense IN entries) - Operating Expenses (Indirect Expenses + Expense Purchases + Depreciation) for FY ${fy} up to ${formatDateDisplay(data.period?.asOnDate)}.`}
              color={(pnl?.netProfit || 0) >= 0 ? '#10b981' : '#ef4444'}
            />
            <KpiCard
              icon={<Wallet size={18} />}
              label="Cash & Bank Balance"
              value={formatINR(assets?.currentAssets?.cashAndBank)}
              sub={assets?.currentAssets?.useManualCashBank ? 'Manual Closing Override' : 'Auto-computed from receipts & payments'}
              info={assets?.currentAssets?.useManualCashBank
                ? 'Source: Manual Closing Cash & Bank entered in Opening & Manual Entries.'
                : 'Formula: Opening Cash & Bank + FY Invoice Receipts (paidAmount) + Expense Cash-In (IN) - FY Vendor Payments - Indirect Expenses (OUT).'}
              color="#0ea5e9"
            />
            <KpiCard
              icon={<Users size={18} />}
              label="Debtors vs Creditors"
              value={formatINR((assets?.currentAssets?.sundryDebtors || 0) - (liab?.currentLiabilities?.sundryCreditors || 0))}
              sub={`Rec: ${formatINR(assets?.currentAssets?.sundryDebtors)} | Pay: ${formatINR(liab?.currentLiabilities?.sundryCreditors)}`}
              info="Source: Cumulative unpaid Customer Tax Invoices (Sundry Debtors) minus unpaid Vendor Purchase Bills (Sundry Creditors) up to the As-On date."
              color="#f59e0b"
            />
          </div>

          {/* ── COLLAPSIBLE PROFIT & LOSS SUMMARY ── */}
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderRadius: '14px',
              overflow: 'hidden',
            }}
          >
            <div
              onClick={() => setShowPnL((v) => !v)}
              style={{
                padding: '0.78rem 1.15rem',
                background: 'var(--bg-surface)',
                borderBottom: showPnL ? '1px solid var(--border-color)' : 'none',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                <TrendingUp size={16} style={{ color: accentColor }} />
                <span style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Profit &amp; Loss Summary (FY {data.period?.financialYear} up to {formatDateDisplay(data.period?.asOnDate)})
                </span>
                <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>
                  — Feeds Net Profit directly into Capital Account
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span
                  style={{
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    color: (pnl?.netProfit || 0) >= 0 ? '#10b981' : '#ef4444',
                  }}
                >
                  Net {(pnl?.netProfit || 0) >= 0 ? 'Profit' : 'Loss'}: {formatINR(pnl?.netProfit)}
                </span>
                {showPnL ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </div>
            </div>

            {showPnL && (
              <div
                style={{
                  padding: '0.9rem 1.15rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: '0.7rem',
                }}
              >
                <MiniStat
                  label="Sales Revenue (Taxable)"
                  value={formatINR(pnl?.salesRevenue)}
                  info={`Source: Sum of taxable subtotal from ${pnl?.invoiceCount || 0} active Tax Invoices (excluding Cancelled/Draft) in FY ${fy}.`}
                  accent="#10b981"
                />
                <MiniStat
                  label="Purchases + Freight"
                  value={formatINR((pnl?.inventoryPurchases || 0) + (pnl?.freightExpense || 0))}
                  sub={`Stock Δ: ${formatINR((pnl?.closingStock || 0) - (pnl?.openingStock || 0))}`}
                  info="Source: Inventory-type Purchase Bills (taxable amount) + Freight Bills recorded in FY. Stock Δ = Closing Stock minus Opening Stock from Manual Entries."
                />
                <MiniStat
                  label="Gross Profit"
                  value={formatINR(pnl?.grossProfit)}
                  info="Formula: Sales Revenue (Taxable) + Closing Stock - Opening Stock - (Inventory Purchases + Freight)."
                  accent={(pnl?.grossProfit || 0) >= 0 ? '#10b981' : '#ef4444'}
                />
                <MiniStat
                  label="Other Income"
                  value={formatINR(pnl?.otherIncome)}
                  info="Source: Total cash/bank receipts logged as IN-type entries in the Expense & Cashbook module during this FY."
                  accent="#0ea5e9"
                />
                <MiniStat
                  label="Operating Expenses"
                  value={formatINR(pnl?.totalOperatingExpenses)}
                  sub={`Indirect: ${formatINR(pnl?.indirectExpenses)} • Dep: ${formatINR(pnl?.depreciation)}`}
                  info="Source: Expense OUT vouchers (Indirect Expenses) + Expense-type Purchase Bills + Fixed Asset Depreciation from Manual Entries."
                  accent="#f59e0b"
                />
                <MiniStat
                  label="GST Position (FY)"
                  value={
                    (data.gstSummary?.netPayable || 0) > 0
                      ? `Payable ${formatINR(data.gstSummary.netPayable)}`
                      : `ITC ${formatINR(data.gstSummary?.netReceivable)}`
                  }
                  sub={`Out: ${formatINR(data.gstSummary?.outputGst)} | In: ${formatINR(data.gstSummary?.inputGst)}`}
                  info="Source: Output GST collected on FY Tax Invoices minus Input GST (ITC) from FY Purchase Bills."
                  accent={(data.gstSummary?.netPayable || 0) > 0 ? '#ef4444' : '#10b981'}
                />
              </div>
            )}
          </div>

          {/* ── TALLY-STYLE 2-COLUMN HORIZONTAL BALANCE SHEET ── */}
          <div
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderRadius: '14px',
              overflow: 'hidden',
            }}
          >
            {/* Title Strip */}
            <div
              style={{
                background: accentGradient,
                color: '#ffffff',
                padding: '0.8rem 1.2rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.5rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.96rem', fontWeight: 800, letterSpacing: '0.02em' }}>
                  {data.company?.name || companyEntity} — Balance Sheet
                </div>
                <div style={{ fontSize: '0.75rem', opacity: 0.9 }}>
                  As on {formatDateDisplay(data.period?.asOnDate)} • Financial Year {data.period?.financialYear}
                </div>
              </div>
              <div style={{ fontSize: '0.74rem', opacity: 0.92, fontWeight: 600 }}>
                All figures in Indian Rupees (₹)
              </div>
            </div>

            {/* 2-Column Split */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))',
              }}
            >
              {/* LEFT COLUMN: LIABILITIES & CAPITAL */}
              <div style={{ borderRight: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column' }}>
                <div
                  style={{
                    padding: '0.6rem 1rem',
                    background: 'var(--bg-surface)',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                  }}
                >
                  <span>Liabilities &amp; Capital</span>
                  <span>Amount (₹)</span>
                </div>

                <div style={{ flex: 1 }}>
                  {/* 1. Capital Account */}
                  <GroupHeader title="Capital Account" amount={liab?.capitalAccount?.total} accent={accentColor} />
                  <LineItem label="Opening Capital" amount={liab?.capitalAccount?.openingCapital} />
                  <LineItem label="Retained Earnings / Reserves" amount={liab?.capitalAccount?.retainedEarnings} />
                  <LineItem
                    label={
                      (liab?.capitalAccount?.netProfit || 0) >= 0
                        ? 'Add: Net Profit for FY (from P&L)'
                        : 'Less: Net Loss for FY (from P&L)'
                    }
                    amount={liab?.capitalAccount?.netProfit}
                    valueColor={(liab?.capitalAccount?.netProfit || 0) >= 0 ? '#10b981' : '#ef4444'}
                    badge="Auto"
                  />
                  {(liab?.capitalAccount?.drawings || 0) > 0 && (
                    <LineItem
                      label="Less: Owner Drawings"
                      amount={-(liab?.capitalAccount?.drawings || 0)}
                      valueColor="#ef4444"
                    />
                  )}

                  {/* 2. Loans (Liability) */}
                  <GroupHeader title="Loans (Liability)" amount={liab?.loans?.total} accent={accentColor} />
                  {(liab?.loans?.secured || []).map((loan, i) => (
                    <LineItem key={`sec-${i}`} label={loan.name} sub={loan.category || 'Secured Loan'} amount={loan.amount} />
                  ))}
                  {(liab?.loans?.unsecured || []).map((loan, i) => (
                    <LineItem
                      key={`unsec-${i}`}
                      label={loan.name}
                      sub={loan.category || 'Unsecured Loan'}
                      amount={loan.amount}
                    />
                  ))}
                  {!(liab?.loans?.secured?.length || liab?.loans?.unsecured?.length) && (
                    <EmptySubRow text="No loans recorded (click Opening & Manual Entries to add)" />
                  )}

                  {/* 3. Current Liabilities */}
                  <GroupHeader title="Current Liabilities" amount={liab?.currentLiabilities?.total} accent={accentColor} />
                  <LineItem
                    label="Sundry Creditors (Vendor Payables)"
                    sub={`${data.breakdowns?.creditors?.length || 0} vendors with open balance — click to inspect`}
                    amount={liab?.currentLiabilities?.sundryCreditors}
                    badge="Live"
                    clickable
                    onClick={() => {
                      setDrilldownSearch('');
                      setDrilldownType('creditors');
                    }}
                  />
                  {(liab?.currentLiabilities?.gstPayable || 0) > 0 && (
                    <LineItem
                      label="GST Payable (Net Output Tax)"
                      sub={`Out ${formatINR(data.gstSummary?.outputGst)} - In ${formatINR(data.gstSummary?.inputGst)}`}
                      amount={liab?.currentLiabilities?.gstPayable}
                      badge="Live"
                    />
                  )}
                  {(liab?.currentLiabilities?.tdsPayable || 0) > 0 && (
                    <LineItem label="TDS Payable" amount={liab?.currentLiabilities?.tdsPayable} badge="Live" />
                  )}
                  {(liab?.currentLiabilities?.otherItems || []).map((item, i) => (
                    <LineItem key={`ocl-${i}`} label={item.name} sub={item.category} amount={item.amount} />
                  ))}

                  {/* Balancing Diff on Left if Assets > Liabilities */}
                  {!rec?.isBalanced && (rec?.difference || 0) > 0 && (
                    <div
                      style={{
                        padding: '0.6rem 1rem',
                        background: 'rgba(245, 158, 11, 0.1)',
                        borderTop: '1px dashed rgba(245, 158, 11, 0.45)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f59e0b' }}>
                          Diff. in Opening Balances
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          Adjust Opening Capital or Loans to balance
                        </div>
                      </div>
                      <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#f59e0b' }}>
                        {formatINR(rec.difference)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Left Grand Total */}
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    background: 'var(--bg-surface)',
                    borderTop: `2px solid ${accentColor}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontWeight: 800,
                    fontSize: '0.92rem',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span>TOTAL LIABILITIES &amp; CAPITAL</span>
                  <span style={{ color: accentColor }}>{formatINR(rec?.balancedGrandTotal)}</span>
                </div>
              </div>

              {/* RIGHT COLUMN: ASSETS */}
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div
                  style={{
                    padding: '0.6rem 1rem',
                    background: 'var(--bg-surface)',
                    borderBottom: '1px solid var(--border-color)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    letterSpacing: '0.06em',
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                  }}
                >
                  <span>Assets</span>
                  <span>Amount (₹)</span>
                </div>

                <div style={{ flex: 1 }}>
                  {/* 1. Fixed Assets */}
                  <GroupHeader title="Fixed Assets (Net Block)" amount={assets?.fixedAssets?.total} accent={accentColor} />
                  {(assets?.fixedAssets?.items || []).map((asset, i) => (
                    <LineItem
                      key={`fa-${i}`}
                      label={asset.name}
                      sub={
                        asset.depreciation > 0
                          ? `Gross ${formatINR(asset.grossValue)} − Dep ${formatINR(asset.depreciation)}`
                          : asset.category
                      }
                      amount={asset.netValue}
                      badge={asset.source === 'purchase_bill' ? 'Auto Bill' : undefined}
                    />
                  ))}
                  {!(assets?.fixedAssets?.items?.length) && (
                    <EmptySubRow text="No fixed assets recorded (auto-detects Asset Purchases or add manually)" />
                  )}

                  {/* 2. Investments */}
                  <GroupHeader title="Investments" amount={assets?.investments?.total} accent={accentColor} />
                  {(assets?.investments?.items || []).map((inv, i) => (
                    <LineItem key={`inv-${i}`} label={inv.name} sub={inv.category} amount={inv.amount} />
                  ))}
                  {!(assets?.investments?.items?.length) && <EmptySubRow text="No investments recorded" />}

                  {/* 3. Current Assets */}
                  <GroupHeader title="Current Assets" amount={assets?.currentAssets?.total} accent={accentColor} />
                  <LineItem
                    label="Closing Stock (Inventory)"
                    sub="Update in Opening & Manual Entries"
                    amount={assets?.currentAssets?.closingStock}
                  />
                  <LineItem
                    label="Sundry Debtors (Customer Receivables)"
                    sub={`${data.breakdowns?.debtors?.length || 0} parties with open balance — click to inspect`}
                    amount={assets?.currentAssets?.sundryDebtors}
                    badge="Live"
                    clickable
                    onClick={() => {
                      setDrilldownSearch('');
                      setDrilldownType('debtors');
                    }}
                  />
                  <LineItem
                    label="Cash & Bank Balance"
                    sub={
                      assets?.currentAssets?.useManualCashBank
                        ? 'Manual Closing Override'
                        : 'Opening + Receipts + Income − Payments − Expenses'
                    }
                    amount={assets?.currentAssets?.cashAndBank}
                    badge={assets?.currentAssets?.useManualCashBank ? 'Manual' : 'Live'}
                  />
                  {(assets?.currentAssets?.gstInputReceivable || 0) > 0 && (
                    <LineItem
                      label="GST Input Tax Credit (ITC)"
                      sub={`In ${formatINR(data.gstSummary?.inputGst)} - Out ${formatINR(data.gstSummary?.outputGst)}`}
                      amount={assets?.currentAssets?.gstInputReceivable}
                      badge="Live"
                    />
                  )}
                  {(assets?.currentAssets?.tdsReceivable || 0) > 0 && (
                    <LineItem label="TDS Receivable" amount={assets?.currentAssets?.tdsReceivable} badge="Live" />
                  )}
                  {(assets?.currentAssets?.otherItems || []).map((item, i) => (
                    <LineItem key={`oca-${i}`} label={item.name} sub={item.category} amount={item.amount} />
                  ))}

                  {/* Balancing Diff on Right if Liabilities > Assets */}
                  {!rec?.isBalanced && (rec?.difference || 0) < 0 && (
                    <div
                      style={{
                        padding: '0.6rem 1rem',
                        background: 'rgba(245, 158, 11, 0.1)',
                        borderTop: '1px dashed rgba(245, 158, 11, 0.45)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#f59e0b' }}>
                          Diff. in Opening Balances
                        </div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          Adjust Opening Cash/Bank, Fixed Assets, or Stock
                        </div>
                      </div>
                      <span style={{ fontSize: '0.85rem', fontWeight: 800, color: '#f59e0b' }}>
                        {formatINR(Math.abs(rec.difference))}
                      </span>
                    </div>
                  )}
                </div>

                {/* Right Grand Total */}
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    background: 'var(--bg-surface)',
                    borderTop: `2px solid ${accentColor}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontWeight: 800,
                    fontSize: '0.92rem',
                    color: 'var(--text-primary)',
                  }}
                >
                  <span>TOTAL ASSETS</span>
                  <span style={{ color: accentColor }}>{formatINR(rec?.balancedGrandTotal)}</span>
                </div>
              </div>
            </div>
          </div>

          {data.config?.notes && (
            <div
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border-color)',
                borderRadius: '10px',
                padding: '0.7rem 1rem',
                fontSize: '0.8rem',
                color: 'var(--text-muted)',
              }}
            >
              <strong style={{ color: 'var(--text-primary)' }}>CA / Audit Notes: </strong>
              {data.config.notes}
            </div>
          )}
        </>
      ) : null}

      {/* ── DRILL-DOWN MODAL (SUNDRY DEBTORS / CREDITORS) ── */}
      {drilldownType && (
        <div
          onClick={() => setDrilldownType(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.72)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '820px',
              maxHeight: '86vh',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderRadius: '14px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 24px 60px -12px rgba(0,0,0,0.6)',
            }}
          >
            <div
              style={{
                padding: '0.95rem 1.25rem',
                background: accentGradient,
                color: '#ffffff',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800 }}>
                  {drilldownType === 'debtors'
                    ? `Sundry Debtors (Customer Receivables) — ${company?.name || companyEntity}`
                    : `Sundry Creditors (Vendor Payables) — ${company?.name || companyEntity}`}
                </h3>
                <div style={{ fontSize: '0.75rem', opacity: 0.9, marginTop: '2px' }}>
                  As on {formatDateDisplay(data?.period?.asOnDate)} • {drilldownRows.length}{' '}
                  {drilldownType === 'debtors' ? 'parties' : 'vendors'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrilldownType(null)}
                style={{
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.25)',
                  borderRadius: '8px',
                  width: 32,
                  height: 32,
                  color: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '0.8rem 1.25rem', borderBottom: '1px solid var(--border-color)' }}>
              <div style={{ position: 'relative' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: '0.75rem',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  type="text"
                  value={drilldownSearch}
                  onChange={(e) => setDrilldownSearch(e.target.value)}
                  placeholder={`Search ${drilldownType === 'debtors' ? 'party' : 'vendor'} name...`}
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem 0.5rem 2.2rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    fontSize: '0.84rem',
                  }}
                />
              </div>
            </div>

            <div style={{ overflowY: 'auto', flex: 1 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-surface)', borderBottom: '1px solid var(--border-color)' }}>
                    <th style={{ textAlign: 'left', padding: '0.65rem 1rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      {drilldownType === 'debtors' ? 'Party Name' : 'Vendor Name'}
                    </th>
                    <th style={{ textAlign: 'center', padding: '0.65rem 0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      {drilldownType === 'debtors' ? 'Invoices' : 'Bills'}
                    </th>
                    <th style={{ textAlign: 'right', padding: '0.65rem 0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      Total Billed
                    </th>
                    <th style={{ textAlign: 'right', padding: '0.65rem 0.75rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      Paid
                    </th>
                    <th style={{ textAlign: 'right', padding: '0.65rem 1rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                      Balance Due
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {drilldownRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No open balances found.
                      </td>
                    </tr>
                  ) : (
                    drilldownRows.map((row, idx) => (
                      <tr
                        key={`${row.name}-${idx}`}
                        style={{ borderBottom: '1px solid var(--border-color)' }}
                      >
                        <td style={{ padding: '0.65rem 1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          {row.name}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                          {row.invoiceCount ?? row.billCount ?? 0}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', color: 'var(--text-primary)' }}>
                          {formatINR(row.totalBilled)}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', color: '#10b981' }}>
                          {formatINR(row.totalPaid)}
                        </td>
                        <td style={{ padding: '0.65rem 1rem', textAlign: 'right', fontWeight: 800, color: accentColor }}>
                          {formatINR(row.balanceDue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div
              style={{
                padding: '0.75rem 1.25rem',
                background: 'var(--bg-surface)',
                borderTop: '1px solid var(--border-color)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontWeight: 800,
                fontSize: '0.88rem',
                color: 'var(--text-primary)',
              }}
            >
              <span>Total {drilldownType === 'debtors' ? 'Receivable' : 'Payable'}</span>
              <span style={{ color: accentColor }}>
                {formatINR(drilldownRows.reduce((s, r) => s + (Number(r.balanceDue) || 0), 0))}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ── OPENING & MANUAL ENTRIES MODAL ── */}
      {showConfigModal && (
        <div
          onClick={() => setShowConfigModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.74)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: '920px',
              maxHeight: '90vh',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-color)',
              borderRadius: '14px',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 24px 60px -12px rgba(0,0,0,0.65)',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '0.95rem 1.25rem',
                background: accentGradient,
                color: '#ffffff',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800 }}>
                  Opening &amp; Manual Balance Sheet Entries — {company?.name || companyEntity}
                </h3>
                <div style={{ fontSize: '0.75rem', opacity: 0.9, marginTop: '2px' }}>
                  Saved separately for Financial Year {fy} • Company-isolated
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowConfigModal(false)}
                style={{
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.25)',
                  borderRadius: '8px',
                  width: 32,
                  height: 32,
                  color: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Section Tabs */}
            <div
              style={{
                display: 'flex',
                gap: '0.4rem',
                padding: '0.65rem 1.25rem',
                background: 'var(--bg-surface)',
                borderBottom: '1px solid var(--border-color)',
                flexWrap: 'wrap',
              }}
            >
              {[
                { id: 'capital', label: 'Capital, Stock & Cash/Bank' },
                { id: 'assets', label: `Fixed Assets & Investments (${(configForm.fixedAssets?.length || 0) + (configForm.investments?.length || 0)})` },
                { id: 'loans', label: `Loans (${(configForm.securedLoans?.length || 0) + (configForm.unsecuredLoans?.length || 0)})` },
                { id: 'other', label: `Other Assets/Liabilities & Notes` },
              ].map((t) => {
                const active = configTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setConfigTab(t.id)}
                    style={{
                      padding: '0.42rem 0.85rem',
                      borderRadius: '8px',
                      border: active ? `1px solid ${accentColor}` : '1px solid var(--border-color)',
                      background: active ? `${accentColor}20` : 'var(--bg-card)',
                      color: active ? accentColor : 'var(--text-primary)',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Form Body */}
            <form onSubmit={handleSaveConfig} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div style={{ padding: '1.15rem 1.25rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {configTab === 'capital' && (
                  <>
                    <div style={{ fontSize: '0.82rem', fontWeight: 800, color: accentColor }}>
                      Capital &amp; Equity (Opening FY {fy})
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
                      <NumberField
                        label="Opening Capital (₹)"
                        value={configForm.openingCapital}
                        onChange={(v) => setConfigForm((p) => ({ ...p, openingCapital: v }))}
                      />
                      <NumberField
                        label="Retained Earnings / Reserves (₹)"
                        value={configForm.retainedEarnings}
                        onChange={(v) => setConfigForm((p) => ({ ...p, retainedEarnings: v }))}
                      />
                      <NumberField
                        label="Owner Drawings in FY (₹)"
                        value={configForm.drawings}
                        onChange={(v) => setConfigForm((p) => ({ ...p, drawings: v }))}
                      />
                    </div>

                    <div style={{ fontSize: '0.82rem', fontWeight: 800, color: accentColor, marginTop: '0.35rem' }}>
                      Inventory Valuation (Stock)
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
                      <NumberField
                        label="Opening Stock as on 1 Apr (₹)"
                        value={configForm.openingStock}
                        onChange={(v) => setConfigForm((p) => ({ ...p, openingStock: v }))}
                      />
                      <NumberField
                        label="Closing Stock as on Date (₹)"
                        value={configForm.closingStock}
                        onChange={(v) => setConfigForm((p) => ({ ...p, closingStock: v }))}
                      />
                    </div>

                    <div style={{ fontSize: '0.82rem', fontWeight: 800, color: accentColor, marginTop: '0.35rem' }}>
                      Cash &amp; Bank Balances
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
                      <NumberField
                        label="Opening Cash in Hand (₹)"
                        value={configForm.openingCash}
                        onChange={(v) => setConfigForm((p) => ({ ...p, openingCash: v }))}
                      />
                      <NumberField
                        label="Opening Bank Balance (₹)"
                        value={configForm.openingBank}
                        onChange={(v) => setConfigForm((p) => ({ ...p, openingBank: v }))}
                      />
                    </div>

                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.55rem',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        color: 'var(--text-primary)',
                        cursor: 'pointer',
                        marginTop: '0.2rem',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={configForm.useManualCashBank}
                        onChange={(e) => setConfigForm((p) => ({ ...p, useManualCashBank: e.target.checked }))}
                      />
                      Override Closing Cash &amp; Bank with actual bank statement / physical cash balance
                    </label>

                    {configForm.useManualCashBank && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
                        <NumberField
                          label="Actual Closing Cash (₹)"
                          value={configForm.manualClosingCash}
                          onChange={(v) => setConfigForm((p) => ({ ...p, manualClosingCash: v }))}
                        />
                        <NumberField
                          label="Actual Closing Bank Balance (₹)"
                          value={configForm.manualClosingBank}
                          onChange={(v) => setConfigForm((p) => ({ ...p, manualClosingBank: v }))}
                        />
                      </div>
                    )}
                  </>
                )}

                {configTab === 'assets' && (
                  <>
                    <DynamicItemSection
                      title="Fixed Assets (Machinery, Printers, Furniture, Vehicles, Computers)"
                      items={configForm.fixedAssets}
                      accentColor={accentColor}
                      showDepreciation
                      onAdd={() =>
                        addListRow('fixedAssets', {
                          name: '',
                          category: 'Machinery & Equipment',
                          amount: 0,
                          depreciation: 0,
                        })
                      }
                      onUpdate={(i, f, v) => updateListRow('fixedAssets', i, f, v)}
                      onRemove={(i) => removeListRow('fixedAssets', i)}
                    />
                    <DynamicItemSection
                      title="Investments (Fixed Deposits, Mutual Funds, Shares)"
                      items={configForm.investments}
                      accentColor={accentColor}
                      onAdd={() => addListRow('investments', { name: '', category: 'Fixed Deposit', amount: 0 })}
                      onUpdate={(i, f, v) => updateListRow('investments', i, f, v)}
                      onRemove={(i) => removeListRow('investments', i)}
                    />
                  </>
                )}

                {configTab === 'loans' && (
                  <>
                    <DynamicItemSection
                      title="Secured Loans (Bank Term Loan, Machinery Loan, CC / OD)"
                      items={configForm.securedLoans}
                      accentColor={accentColor}
                      onAdd={() => addListRow('securedLoans', { name: '', category: 'Bank Loan', amount: 0 })}
                      onUpdate={(i, f, v) => updateListRow('securedLoans', i, f, v)}
                      onRemove={(i) => removeListRow('securedLoans', i)}
                    />
                    <DynamicItemSection
                      title="Unsecured Loans (Director / Partner / Family Loans)"
                      items={configForm.unsecuredLoans}
                      accentColor={accentColor}
                      onAdd={() => addListRow('unsecuredLoans', { name: '', category: 'Director Loan', amount: 0 })}
                      onUpdate={(i, f, v) => updateListRow('unsecuredLoans', i, f, v)}
                      onRemove={(i) => removeListRow('unsecuredLoans', i)}
                    />
                  </>
                )}

                {configTab === 'other' && (
                  <>
                    <DynamicItemSection
                      title="Other Current Assets (Security Deposits, Prepaid Expenses, Advances Given)"
                      items={configForm.otherCurrentAssets}
                      accentColor={accentColor}
                      onAdd={() => addListRow('otherCurrentAssets', { name: '', category: 'Security Deposit', amount: 0 })}
                      onUpdate={(i, f, v) => updateListRow('otherCurrentAssets', i, f, v)}
                      onRemove={(i) => removeListRow('otherCurrentAssets', i)}
                    />
                    <DynamicItemSection
                      title="Other Current Liabilities (Salary Payable, Electricity Payable, Advances Received)"
                      items={configForm.otherCurrentLiabilities}
                      accentColor={accentColor}
                      onAdd={() => addListRow('otherCurrentLiabilities', { name: '', category: 'Provision / Payable', amount: 0 })}
                      onUpdate={(i, f, v) => updateListRow('otherCurrentLiabilities', i, f, v)}
                      onRemove={(i) => removeListRow('otherCurrentLiabilities', i)}
                    />
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                        CA / Audit Notes (appears on screen &amp; PDF)
                      </label>
                      <textarea
                        rows={3}
                        value={configForm.notes}
                        onChange={(e) => setConfigForm((p) => ({ ...p, notes: e.target.value }))}
                        placeholder="Optional notes for your CA or audit review..."
                        style={{
                          width: '100%',
                          padding: '0.55rem 0.75rem',
                          borderRadius: '8px',
                          border: '1px solid var(--border-color)',
                          background: 'var(--bg-surface)',
                          color: 'var(--text-primary)',
                          fontSize: '0.82rem',
                          resize: 'vertical',
                        }}
                      />
                    </div>
                  </>
                )}
              </div>

              {/* Footer */}
              <div
                style={{
                  padding: '0.85rem 1.25rem',
                  background: 'var(--bg-surface)',
                  borderTop: '1px solid var(--border-color)',
                  display: 'flex',
                  justifyContent: 'flex-end',
                  gap: '0.6rem',
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  style={{
                    padding: '0.5rem 1rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-card)',
                    color: 'var(--text-primary)',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.5rem 1.15rem',
                    borderRadius: '8px',
                    border: 'none',
                    background: accentGradient,
                    color: '#ffffff',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: savingConfig ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Save size={15} />
                  {savingConfig ? 'Saving...' : 'Save & Recalculate Balance Sheet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── SUB-COMPONENTS ── */

function CardInfoButton({ info, label }) {
  const [open, setOpen] = useState(false);
  if (!info) return null;
  return (
    <span style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={info}
        aria-label={`Data source info for ${label}`}
        style={{
          background: open ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
          border: '1px solid var(--border-color)',
          borderRadius: '999px',
          width: '17px',
          height: '17px',
          padding: 0,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: open ? '#38bdf8' : 'var(--text-muted)',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <Info size={11} />
      </button>
      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: 'absolute',
            top: '22px',
            left: 0,
            zIndex: 60,
            width: '260px',
            maxWidth: '75vw',
            padding: '0.6rem 0.75rem',
            borderRadius: '10px',
            background: 'var(--bg-card)',
            border: '1px solid var(--border-color)',
            boxShadow: '0 12px 28px rgba(0, 0, 0, 0.38)',
            fontSize: '0.72rem',
            lineHeight: 1.45,
            color: 'var(--text-primary)',
            fontWeight: 500,
          }}
        >
          <div style={{ fontWeight: 800, color: '#38bdf8', marginBottom: '3px', fontSize: '0.73rem' }}>{label} — Data Source</div>
          <div>{info}</div>
        </div>
      )}
    </span>
  );
}

function KpiCard({ icon, label, value, sub, info, color }) {
  return (
    <div
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        padding: '0.85rem 1rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.3rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
        <span style={{ fontSize: '0.74rem', fontWeight: 700, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
          {label}
          <CardInfoButton info={info} label={label} />
        </span>
        <span style={{ color }}>{icon}</span>
      </div>
      <div style={{ fontSize: '1.12rem', fontWeight: 800, color: 'var(--text-primary)' }}>{value}</div>
      {sub && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{sub}</div>}
    </div>
  );
}

function MiniStat({ label, value, sub, info, accent }) {
  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-color)',
        borderRadius: '10px',
        padding: '0.65rem 0.85rem',
      }}
    >
      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
        {label}
        <CardInfoButton info={info} label={label} />
      </div>
      <div style={{ fontSize: '0.95rem', fontWeight: 800, color: accent || 'var(--text-primary)', marginTop: '2px' }}>
        {value}
      </div>
      {sub && <div style={{ fontSize: '0.69rem', color: 'var(--text-muted)', marginTop: '2px' }}>{sub}</div>}
    </div>
  );
}

function GroupHeader({ title, amount, accent }) {
  return (
    <div
      style={{
        padding: '0.58rem 1rem',
        background: `${accent}14`,
        borderTop: '1px solid var(--border-color)',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}
    >
      <span style={{ fontSize: '0.82rem', fontWeight: 800, color: accent }}>{title}</span>
      <span style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--text-primary)' }}>{formatINR(amount)}</span>
    </div>
  );
}

function LineItem({ label, sub, amount, badge, valueColor, clickable, onClick }) {
  return (
    <div
      onClick={clickable ? onClick : undefined}
      style={{
        padding: '0.55rem 1rem 0.55rem 1.45rem',
        borderBottom: '1px solid var(--border-color)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '0.75rem',
        cursor: clickable ? 'pointer' : 'default',
        transition: 'background 0.15s ease',
      }}
      onMouseEnter={(e) => {
        if (clickable) e.currentTarget.style.background = 'var(--bg-surface)';
      }}
      onMouseLeave={(e) => {
        if (clickable) e.currentTarget.style.background = 'transparent';
      }}
    >
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>{label}</span>
          {badge && (
            <span
              style={{
                fontSize: '0.64rem',
                fontWeight: 700,
                padding: '1px 6px',
                borderRadius: '999px',
                background: 'rgba(14, 165, 233, 0.14)',
                color: '#0ea5e9',
              }}
            >
              {badge}
            </span>
          )}
          {clickable && <ExternalLink size={12} style={{ color: 'var(--text-muted)' }} />}
        </div>
        {sub && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '1px' }}>{sub}</div>}
      </div>
      <span
        style={{
          fontSize: '0.83rem',
          fontWeight: 700,
          color: valueColor || 'var(--text-primary)',
          whiteSpace: 'nowrap',
        }}
      >
        {formatINR(amount)}
      </span>
    </div>
  );
}

function EmptySubRow({ text }) {
  return (
    <div
      style={{
        padding: '0.55rem 1rem 0.55rem 1.45rem',
        borderBottom: '1px solid var(--border-color)',
        fontSize: '0.74rem',
        fontStyle: 'italic',
        color: 'var(--text-muted)',
      }}
    >
      {text}
    </div>
  );
}

function NumberField({ label, value, onChange }) {
  return (
    <div>
      <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '0.3rem' }}>
        {label}
      </label>
      <input
        type="number"
        step="0.01"
        value={value}
        onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        style={{
          width: '100%',
          padding: '0.5rem 0.7rem',
          borderRadius: '8px',
          border: '1px solid var(--border-color)',
          background: 'var(--bg-surface)',
          color: 'var(--text-primary)',
          fontSize: '0.84rem',
          fontWeight: 600,
        }}
      />
    </div>
  );
}

function DynamicItemSection({ title, items = [], accentColor, showDepreciation = false, onAdd, onUpdate, onRemove }) {
  return (
    <div
      style={{
        background: 'var(--bg-surface)',
        border: '1px solid var(--border-color)',
        borderRadius: '10px',
        padding: '0.85rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.65rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>{title}</span>
        <button
          type="button"
          onClick={onAdd}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.3rem',
            padding: '0.32rem 0.68rem',
            borderRadius: '7px',
            border: `1px solid ${accentColor}55`,
            background: `${accentColor}18`,
            color: accentColor,
            fontSize: '0.75rem',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Plus size={13} />
          Add Row
        </button>
      </div>

      {items.length === 0 ? (
        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
          No entries added yet. Click &ldquo;Add Row&rdquo; to add one.
        </div>
      ) : (
        items.map((item, idx) => (
          <div
            key={idx}
            style={{
              display: 'grid',
              gridTemplateColumns: showDepreciation ? '2fr 1.2fr 1fr 1fr auto' : '2fr 1.3fr 1fr auto',
              gap: '0.5rem',
              alignItems: 'center',
            }}
          >
            <input
              type="text"
              placeholder="Name / Description"
              value={item.name || ''}
              onChange={(e) => onUpdate(idx, 'name', e.target.value)}
              style={{
                padding: '0.45rem 0.6rem',
                borderRadius: '7px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                fontSize: '0.8rem',
              }}
            />
            <input
              type="text"
              placeholder="Category"
              value={item.category || ''}
              onChange={(e) => onUpdate(idx, 'category', e.target.value)}
              style={{
                padding: '0.45rem 0.6rem',
                borderRadius: '7px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                fontSize: '0.8rem',
              }}
            />
            <input
              type="number"
              step="0.01"
              placeholder={showDepreciation ? 'Gross Value ₹' : 'Amount ₹'}
              value={item.amount ?? 0}
              onChange={(e) => onUpdate(idx, 'amount', e.target.value === '' ? 0 : Number(e.target.value))}
              style={{
                padding: '0.45rem 0.6rem',
                borderRadius: '7px',
                border: '1px solid var(--border-color)',
                background: 'var(--bg-card)',
                color: 'var(--text-primary)',
                fontSize: '0.8rem',
              }}
            />
            {showDepreciation && (
              <input
                type="number"
                step="0.01"
                placeholder="Depreciation ₹"
                value={item.depreciation ?? 0}
                onChange={(e) => onUpdate(idx, 'depreciation', e.target.value === '' ? 0 : Number(e.target.value))}
                style={{
                  padding: '0.45rem 0.6rem',
                  borderRadius: '7px',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-card)',
                  color: 'var(--text-primary)',
                  fontSize: '0.8rem',
                }}
              />
            )}
            <button
              type="button"
              onClick={() => onRemove(idx)}
              title="Remove row"
              style={{
                padding: '0.42rem',
                borderRadius: '7px',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                background: 'rgba(239, 68, 68, 0.12)',
                color: '#ef4444',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))
      )}
    </div>
  );
}
