import React, { useState, useEffect, useRef, useMemo } from 'react';
import { api } from '../services/api';
import { loadModuleCache, saveModuleCache, getActiveCacheUserId } from '../services/erpDB';
import CatalogManagerModal from './CatalogManagerModal';
import { triggerPushNotification, triggerGlobalDataRefresh } from './NotificationToast';
import ScreenGroupRoster from './ScreenGroupRoster';
import { dispatchScreenGroupEvent } from '../services/screenGroupService';
import { formatDateDDMMYYYY } from '../utils/dateUtils';
import {
  BILLING_DEEPLINK_EVENT,
  peekBillingDeepLink,
  clearBillingDeepLink,
} from '../utils/billingDeepLink';
import {
  ERP_DEEPLINK_EVENT,
  peekErpDeepLink,
  clearErpDeepLink,
} from '../utils/erpDeepLink';
import { matchSearchQuery } from '../utils/searchUtils';
import { cleanDesignNameString } from '../utils/designUtils';
import {
  TP_JOB_AUTO_SPLIT,
  stripJobPrefix,
  extractJobDigits,
  parseJobNoTokens,
  jobsMatch,
  formatJobShortLabel,
  resolveTpRowSelectValue,
  resolveTpRowPayloadJobNo,
  computeMultiJobAllocations,
} from '../utils/challanMultiJobHelper';
import { triggerEliteAlert, triggerEliteConfirm } from './EliteModalDialog';
import { openPrintOptionsDialog } from '../utils/printService';
import DateRangePicker, { getDatePresetRange } from './DateRangePicker';
import { useFormDraft } from '../utils/useFormDraft';
import {
  RefreshCw, PlusCircle, ArrowDownToLine, ArrowUpFromLine,
  Layers, Database, Settings, Trash2, FileDown, Search, X,
  AlertTriangle, CheckCircle, AlertCircle, ChevronDown, ChevronUp, Edit, FileText,
  Check, Plus, ArrowRightLeft, Download, Eye, Receipt, Clock, Truck, Calendar
} from 'lucide-react';
import '../styles/fabricEnterprise.css';
import { SmartActionGroup } from './common/SmartActionGroup';
import InfiniteScrollPagination from './InfiniteScrollPagination';
import UnifiedFilterPopover from './common/UnifiedFilterPopover';
import QuickActionMenu from './common/QuickActionMenu';
import { EntityBrandBadge } from './common/EntityBrandBadge';
import { StandardNumericInput } from './common/StandardNumericInput';
import { ErpTh, MasterCheckboxTh, RowCheckboxTd, getRowHighlightStyle } from './common/ErpTableParts';

export default function FabricInventoryPanel({ department, onNavigateToBilling, initialTab = 'dashboard', onlyChallan = false }) {
  const defaultThisMonth = getDatePresetRange('this_month');
  const [activeTab, setActiveTab] = useState(onlyChallan ? 'challan' : initialTab);
  const currentUser = api.getCurrentUser();

  const renderJobNoBadge = (jobNoRaw) => {
    if (!jobNoRaw) return '—';
    const cleanStr = String(jobNoRaw).replace(/^#?JOB\s*NO\.?\s*-\s*/i, '').trim();
    if (!cleanStr) return '—';

    const parts = cleanStr.split(/[,/]+/).map(p => p.trim()).filter(Boolean);
    if (parts.length === 0) return '—';

    if (parts.length === 1) {
      const num = parts[0].replace(/^#?JOB-?/i, '');
      return (
        <span style={{
          display: 'inline-block',
          whiteSpace: 'nowrap',
          padding: '0.2rem 0.5rem',
          borderRadius: 4,
          fontWeight: 800,
          color: '#38bdf8',
          background: 'rgba(56,189,248,0.12)',
          border: '1px solid rgba(56,189,248,0.25)',
          fontSize: '0.78rem'
        }}>
          #{num}
        </span>
      );
    }

    const firstTwo = parts.slice(0, 2).map(p => `#${p.replace(/^#?JOB-?/i, '')}`).join(', ');
    const remainingCount = parts.length - 2;
    const fullTooltip = parts.map(p => `#${p.replace(/^#?JOB-?/i, '')}`).join(', ');

    return (
      <span
        title={`Linked Job Cards (${parts.length}): ${fullTooltip}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          whiteSpace: 'nowrap',
          padding: '0.2rem 0.5rem',
          borderRadius: 4,
          fontWeight: 800,
          color: '#38bdf8',
          background: 'rgba(56,189,248,0.12)',
          border: '1px solid rgba(56,189,248,0.25)',
          fontSize: '0.78rem',
          cursor: 'help'
        }}
      >
        <span>{firstTwo}</span>
        {remainingCount > 0 && (
          <span style={{
            background: 'rgba(56,189,248,0.25)',
            color: '#38bdf8',
            fontSize: '0.68rem',
            padding: '1px 5px',
            borderRadius: 4,
            fontWeight: 900
          }}>
            +{remainingCount}
          </span>
        )}
      </span>
    );
  };

  const normalizeFabricName = (val, pannaVal = '') => {
    if (!val) return '';
    let str = String(val).trim().toUpperCase();

    let extractedPanna = '';
    const pannaMatches = str.match(/(?:\s+(\d+))+\s*$/);
    if (pannaMatches) {
      const digits = pannaMatches[0].trim().split(/\s+/);
      extractedPanna = digits[digits.length - 1];
      str = str.replace(/(?:\s+(\d+))+\s*$/, '').trim();
    }

    let base = str;
    if (base === 'LINEN' || base === 'KOINUR LINEN' || base === 'KOHINUR LINEN' || base === 'KOHINOOR LINEN' || base.includes('KOINUR') || base.includes('KOHINOOR') || base.includes('KOHINUR')) {
      base = 'KOHINOOR LINEN';
    } else if (base === 'REYON' || base === 'RAYON' || base === 'POLY REYON' || base === 'POLY RAYON' || base.includes('REYON') || base.includes('RAYON')) {
      if (base.includes('30 SPN')) {
        base = 'POLY REYON 30 SPN';
      } else {
        base = 'POLY REYON';
      }
    } else if (base === 'CREPE' || base === 'CRAPE' || base === 'FRANCH CREPE' || base === 'FRENCH CREP' || base.includes('CREPE') || base.includes('CRAPE') || base.includes('CREP')) {
      base = 'FRENCH CREPE';
    } else if (base === 'CAMRIK' || base === 'CEMBRIC' || base === 'CEMBRIK' || base === 'CAMBRIK' || base.includes('CAMRIK') || base.includes('CEMBRIK')) {
      base = 'CAMBRIC';
    } else if (base === 'MAL' || base === 'POLY MAL' || base === 'POLYMALL' || base === 'POLY MLL' || base === 'POLLY MAL') {
      base = 'POLLY MAL';
    }

    let finalPanna = extractedPanna || (pannaVal ? String(pannaVal).trim().replace(/['"]/g, '') : '');
    if (finalPanna === '38' || finalPanna === '46' || finalPanna === '56') finalPanna = '58';
    if (!finalPanna || finalPanna.toUpperCase() === 'UNKNOWN' || isNaN(parseInt(finalPanna, 10))) {
      if (base.includes('ARMANI')) finalPanna = '44';
      else finalPanna = '58';
    }

    return `${base} ${finalPanna}`;
  };

  const getDefaultPannaForFabric = (fabricName, currentPanna = '') => {
    let clean = currentPanna ? String(currentPanna).trim().replace(/['"]/g, '') : '';
    if (clean === '46' || clean === '56') return '58';
    if (!clean || clean.toUpperCase() === 'UNKNOWN') {
      const fabUpper = String(fabricName || '').trim().toUpperCase();
      if (fabUpper.includes('ARMANI')) {
        return '44';
      }
      return '58';
    }
    return clean;
  };

  const matchesTransferFabric = (lot, selectedFabric) => {
    if (!selectedFabric) return true;
    if (!lot) return false;
    const targetNorm = normalizeFabricName(selectedFabric).toUpperCase().trim();
    const lotNorm = normalizeFabricName(lot.fabricQuality, lot.panna).toUpperCase().trim();
    if (targetNorm && lotNorm && targetNorm === lotNorm) return true;

    // Base name comparison without trailing panna
    const targetBase = targetNorm.replace(/\s+\d+.*$/, '').trim();
    const lotBase = lotNorm.replace(/\s+\d+.*$/, '').trim();
    if (targetBase && lotBase && targetBase === lotBase) return true;

    const sUpper = String(selectedFabric).trim().toUpperCase();
    const lUpper = String(lot.fabricQuality || '').trim().toUpperCase();
    if (sUpper === lUpper) return true;
    if (sUpper.includes(lUpper) || lUpper.includes(sUpper)) return true;

    return false;
  };

  const isAdmin = String(currentUser?.role || '').toLowerCase() === 'admin' || String(currentUser?.role || '').toLowerCase() === 'super_admin' || !!currentUser?.isMainAdmin || !!currentUser?.isAdmin;
  const [stock, setStock] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [fabricsList, setFabricsList] = useState([]);
  const [vendorsList, setVendorsList] = useState([]);
  const [partiesList, setPartiesList] = useState([]);
  const [widthsList, setWidthsList] = useState([]);
  const [inProgressJobCards, setInProgressJobCards] = useState([]);
  const [lotList, setLotList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [lotLoading, setLotLoading] = useState(false);

  // Challan state
  const [challans, setChallans] = useState([]);
  const [challanSortState, setChallanSortState] = useState({ columnKey: 'date', order: 'desc' });
  const [challanSearch, setChallanSearch] = useState('');
  const [challanFilters, setChallanFilters] = useState({ status: [], party: [] });
  const [challanStatusFilter, setChallanStatusFilter] = useState('All');
  const [challanVisibleCount, setChallanVisibleCount] = useState(50);
  const [challanLoadingMore, setChallanLoadingMore] = useState(false);
  // Ref to always hold latest challan filter values — prevents stale closure in setInterval
  const challanFiltersRef = useRef({ search: '', dateStart: defaultThisMonth.dateStart, dateEnd: defaultThisMonth.dateEnd, status: 'All' });
  const isSubmittingChallanRef = useRef(false);
  const [challanDatePreset, setChallanDatePreset] = useState('this_month');
  const [challanDateStart, setChallanDateStart] = useState(defaultThisMonth.dateStart);
  const [challanDateEnd, setChallanDateEnd] = useState(defaultThisMonth.dateEnd);
  const [customChallanDateStart, setCustomChallanDateStart] = useState('');
  const [customChallanDateEnd, setCustomChallanDateEnd] = useState('');
  const [isChallanOpen, setIsChallanOpen] = useState(false);
  const [editingChallan, setEditingChallan] = useState(null);
  const [challanMobileTab, setChallanMobileTab] = useState('info'); // 'info' | 'tp'
  const [challanLotLoading, setChallanLotLoading] = useState(false);
  const [challanDeleteTarget, setChallanDeleteTarget] = useState(null);
  const [viewChallanModal, setViewChallanModal] = useState(null);
  const [challanJobSearch, setChallanJobSearch] = useState('');
  const [challanJobShowAllParties, setChallanJobShowAllParties] = useState(false);
  const [challanJobIncludeAllStages, setChallanJobIncludeAllStages] = useState(false);
  const [challanJobSearchLoading, setChallanJobSearchLoading] = useState(false);
  const fetchedChallanPartyJobsRef = useRef(new Set());
  const fetchedChallanSearchTermsRef = useRef(new Set());

  const [pendingQrChallanJob, setPendingQrChallanJob] = useState('');

  useEffect(() => {
    const applyDeepLink = (dl) => {
      if (!dl || (dl.docType !== 'challan' && dl.moduleKey !== 'fabric')) return;
      setActiveTab('challan');
      setChallanDatePreset('all');
      setChallanDateStart('');
      setChallanDateEnd('');
      if (dl.action === 'open_challan' && (dl.jobNo || dl.recordRef)) {
        const targetJob = String(dl.jobNo || dl.recordRef).trim();
        if (dl.doc && dl.doc._id) {
          setInProgressJobCards(prev => (prev.some(c => c._id === dl.doc._id) ? prev : [dl.doc, ...prev]));
        }
        setIsChallanOpen(true);
        setPendingQrChallanJob(targetJob);
      } else if (dl.docNumber || dl.recordRef) {
        setChallanSearch(String(dl.docNumber || dl.recordRef).replace(/^Challan\s*#/i, '').trim());
      }
      if (dl.doc && dl.doc._id && dl.action !== 'open_challan') {
        setViewChallanModal(dl.doc);
      }
      clearBillingDeepLink(dl.docId || dl.docNumber || dl.recordRef || dl.jobNo);
      clearErpDeepLink(dl.docId || dl.docNumber || dl.recordRef || dl.jobNo);
    };
    const pending = peekBillingDeepLink() || peekErpDeepLink('fabric');
    if (pending) applyDeepLink(pending);
    const onDeepLink = (e) => applyDeepLink(e?.detail || peekBillingDeepLink() || peekErpDeepLink('fabric'));
    window.addEventListener(BILLING_DEEPLINK_EVENT, onDeepLink);
    window.addEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
    return () => {
      window.removeEventListener(BILLING_DEEPLINK_EVENT, onDeepLink);
      window.removeEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
    };
  }, []);

  useEffect(() => {
    if (!pendingQrChallanJob || !isChallanOpen) return;
    if (inProgressJobCards.length === 0) return;
    const jobToFill = pendingQrChallanJob;
    setPendingQrChallanJob('');
    handleChallanJobChange(jobToFill);
  }, [pendingQrChallanJob, isChallanOpen, inProgressJobCards.length]);
  const [selectedChallanMap, setSelectedChallanMap] = useState({});
  const selectedChallanIds = Object.keys(selectedChallanMap);
  const [availableLots, setAvailableLots] = useState([]);
  const [billToOptions, setBillToOptions] = useState([]);
  const [shipToOptions, setShipToOptions] = useState([]);
  const [deliveryByOptions, setDeliveryByOptions] = useState([]);
  const [lotPartyMap, setLotPartyMap] = useState({});

  const emptyTpRows = () => [{ tpNo: 1, tpMeter: '', freshMtr: '', westMtr: '', lotNo: '' }];
  const [challanForm, setChallanForm] = useState({
    date: new Date().toISOString().split('T')[0],
    partyName: '',
    lotNo: '',
    vendorChallanNo: '',
    deliveryBy: '',
    fabricName: '',
    shortagePct: '',
    jobNo: '',
    designNo: '',
    colour: '',
    panna: '',
    pcs: '',
    billTo: '',
    shipTo: '',
    tpDetails: emptyTpRows(),
    notes: '',
  });

  // Stock Adjustment (SA) state
  const [stockAdjustments, setStockAdjustments] = useState([]);
  const [saSearch, setSaSearch] = useState('');
  const [saDatePreset, setSaDatePreset] = useState('all');
  const [saDateStart, setSaDateStart] = useState('');
  const [saDateEnd, setSaDateEnd] = useState('');
  const [customSaDateStart, setCustomSaDateStart] = useState('');
  const [customSaDateEnd, setCustomSaDateEnd] = useState('');
  const [isSaFormOpen, setIsSaFormOpen] = useState(false);
  const [saDeleteTarget, setSaDeleteTarget] = useState(null);
  const [saAvailableLots, setSaAvailableLots] = useState([]);
  const [editingSa, setEditingSa] = useState(null);
  const [saForm, setSaForm] = useState({
    date: new Date().toISOString().split('T')[0],
    partyName: '',
    vendorChallanNo: '',
    adjustmentType: 'RETURN_REJECTED',
    fabricQuality: '',
    panna: '',
    lotNo: '',
    reason: 'Fabric Return / Rejection',
    notes: '',
    tpDetails: [{ tpNo: 1, tpMeter: '', lotNo: '' }]
  });

  // Lot Transfer state
  const [selectedChallanHistory, setSelectedChallanHistory] = useState(null);
  const [lotTransfers, setLotTransfers] = useState([]);
  const [transferSearch, setTransferSearch] = useState('');
  const [transferDatePreset, setTransferDatePreset] = useState('all');
  const [transferDateStart, setTransferDateStart] = useState('');
  const [transferDateEnd, setTransferDateEnd] = useState('');
  const [customTransferDateStart, setCustomTransferDateStart] = useState('');
  const [customTransferDateEnd, setCustomTransferDateEnd] = useState('');
  const [isTransferFormOpen, setIsTransferFormOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    date: new Date().toISOString().split('T')[0],
    fabricQuality: '',
    panna: '58',
    sourceLotNo: '',
    destLotNo: '',
    partyName: '',
    qty: '',
    notes: '',
  });

  const { clearDraft: clearTransferDraft } = useFormDraft('fabric_lot_transfer', transferForm, setTransferForm, isTransferFormOpen);

  // Stock Dashboard Date Range & Filtered Stock state
  const [stockDatePreset, setStockDatePreset] = useState('this_month');
  const [stockDateStart, setStockDateStart] = useState(defaultThisMonth.dateStart);
  const [stockDateEnd, setStockDateEnd] = useState(defaultThisMonth.dateEnd);
  const [customStockDateStart, setCustomStockDateStart] = useState('');
  const [customStockDateEnd, setCustomStockDateEnd] = useState('');

  const openQuickTransfer = (targetLot) => {
    const rawDeficit = Math.abs(targetLot.currentStock || 0);
    const targetParty = targetLot.outwardTxs?.find(o => o.partyName)?.partyName || targetLot.vendorName || '';
    setTransferForm({
      date: new Date().toISOString().split('T')[0],
      fabricQuality: targetLot.fabricQuality || '',
      panna: targetLot.panna || '58',
      sourceLotNo: '',
      destLotNo: String(targetLot.lotNo),
      partyName: targetParty,
      qty: rawDeficit > 0 ? String(rawDeficit.toFixed(2)) : '',
      notes: `Deficit Clearance for Lot #${targetLot.lotNo}`
    });
    setIsTransferFormOpen(true);
    setActiveTab('lotTransfer');
  };

  // Compute date-filtered stock dynamically when date range is selected
  const displayStock = React.useMemo(() => {
    if (!stockDateStart && !stockDateEnd) return stock;

    const map = new Map();
    if (Array.isArray(stock)) {
      stock.forEach(s => {
        const fName = String(s.fabricQuality || '').trim().toUpperCase();
        if (!fName) return;
        map.set(fName, {
          fabricQuality: fName,
          totalInward: (!stockDateStart && !stockDateEnd) ? Math.max(0, Number(s.totalInward) || 0) : 0,
          totalOutward: (!stockDateStart && !stockDateEnd) ? Math.max(0, Number(s.totalOutward) || 0) : 0,
          currentStock: Math.max(0, Number(s.currentStock) || 0)
        });
      });
    }
    transactions.forEach(t => {
      if (!t.date) return;
      const tDate = t.date.slice(0, 10);
      if (stockDateStart && tDate < stockDateStart) return;
      if (stockDateEnd && tDate > stockDateEnd) return;

      const fName = String(t.fabricQuality || '').trim().toUpperCase();
      if (!fName) return;

      if (!map.has(fName)) {
        map.set(fName, { fabricQuality: fName, totalInward: 0, totalOutward: 0, currentStock: 0 });
      }
      if (stockDateStart || stockDateEnd) {
        const item = map.get(fName);
        const qty = Number(t.qty || 0);
        if (t.type === 'INWARD') {
          if (qty >= 0) item.totalInward += qty;
          else item.totalOutward += Math.abs(qty);
        } else {
          if (qty >= 0) item.totalOutward += qty;
          else item.totalInward += Math.abs(qty);
        }
      }
    });

    map.forEach(item => {
      const baseStockItem = Array.isArray(stock) ? stock.find(s => String(s.fabricQuality || '').trim().toUpperCase() === item.fabricQuality) : null;
      item.totalInward = Math.max(0, Number(item.totalInward) || 0);
      item.totalOutward = Math.max(0, Number(item.totalOutward) || 0);
      item.currentStock = baseStockItem ? Math.max(0, Number(baseStockItem.currentStock) || 0) : Math.max(0, item.totalInward - item.totalOutward);
    });

    const result = Array.from(map.values());
    return result.length > 0 ? result : stock;
  }, [stock, transactions, stockDateStart, stockDateEnd]);

  const fabricStats = React.useMemo(() => {
    const totalInward = (displayStock || []).reduce((a, i) => a + (i.totalInward || 0), 0);
    const totalOutward = (displayStock || []).reduce((a, i) => a + (i.totalOutward || 0), 0);
    const netAvailable = (displayStock || []).reduce((a, i) => a + (i.currentStock || 0), 0);
    const lowStockCount = (displayStock || []).filter(i => i.currentStock > 0 && i.currentStock <= 50).length;
    const outOfStockCount = (displayStock || []).filter(i => i.currentStock <= 0).length;
    return { totalInward, totalOutward, netAvailable, lowStockCount, outOfStockCount, totalKinds: (displayStock || []).length };
  }, [displayStock]);

  // Download PDF Report for Stock & Fabric Consumption with Advance Print Settings
  const handleDownloadStockPDF = async () => {
    const listToExport = displayStock && displayStock.length > 0 ? displayStock : stock;
    if (!listToExport || listToExport.length === 0) {
      triggerEliteAlert('No Data', 'No stock data available to export.', 'warning');
      return;
    }

    const totRec = listToExport.reduce((a, i) => a + (i.totalInward || 0), 0);
    const totUsed = listToExport.reduce((a, i) => a + (i.totalOutward || 0), 0);
    const totNet = listToExport.reduce((a, i) => a + (i.currentStock || 0), 0);

    const dateRangeStr = stockDateStart && stockDateEnd
      ? `${stockDateStart} to ${stockDateEnd}`
      : stockDateStart
        ? `From ${stockDateStart}`
        : 'All Time';

    const htmlContent = `
      <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 20px; color: #1e293b; background: #ffffff;">
        <style>
          .header { text-align: center; border-bottom: 3px solid #4f46e5; padding-bottom: 14px; margin-bottom: 20px; }
          .company { font-size: 24px; font-weight: 900; color: #1e1b4b; text-transform: uppercase; letter-spacing: 1px; }
          .subtitle { font-size: 15px; font-weight: 800; color: #4f46e5; margin-top: 4px; }
          .meta { font-size: 11px; color: #64748b; margin-top: 6px; font-weight: 600; }
          .summary-bar { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 24px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px 18px; }
          .kpi { flex: 1; text-align: center; }
          .kpi-title { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 800; letter-spacing: 0.5px; }
          .kpi-value { font-size: 18px; font-weight: 900; margin-top: 4px; }
          .green { color: #047857; }
          .red { color: #b91c1c; }
          .blue { color: #0369a1; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
          th { background: #1e293b; color: #ffffff; text-align: left; padding: 10px 14px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 800; }
          td { padding: 10px 14px; border-bottom: 1px solid #e2e8f0; }
          tr:nth-child(even) { background: #f8fafc; }
          .status-badge { padding: 3px 10px; border-radius: 12px; font-size: 10px; font-weight: 800; display: inline-block; }
          .badge-ok { background: #d1fae5; color: #047857; border: 1px solid #a7f3d0; }
          .badge-low { background: #fef3c7; color: #b45309; border: 1px solid #fde68a; }
          .badge-empty { background: #ffe4e6; color: #be123c; border: 1px solid #fecdd3; }
          .footer { margin-top: 36px; font-size: 10px; color: #94a3b8; text-align: center; border-top: 1px solid #e2e8f0; padding-top: 10px; font-weight: 600; }
        </style>
        <div class="header">
          <div class="company">Elite Digital Prints</div>
          <div class="subtitle">Fabric Stock & Consumption Report</div>
          <div class="meta">Generated: ${new Date().toLocaleString('en-IN')} | Date Filter: ${dateRangeStr}</div>
        </div>

        <div class="summary-bar">
          <div class="kpi"><div class="kpi-title">Total Fabrics</div><div class="kpi-value">${listToExport.length}</div></div>
          <div class="kpi"><div class="kpi-title">Total Received</div><div class="kpi-value green">${totRec.toFixed(2)} mtr</div></div>
          <div class="kpi"><div class="kpi-title">Total Used</div><div class="kpi-value red">${totUsed.toFixed(2)} mtr</div></div>
          <div class="kpi"><div class="kpi-title">Net Available Stock</div><div class="kpi-value blue">${totNet.toFixed(2)} mtr</div></div>
        </div>

        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Fabric Quality</th>
              <th style="text-align: right;">Total Received (Inward)</th>
              <th style="text-align: right;">Total Used (Outward)</th>
              <th style="text-align: right;">Net Available Stock</th>
              <th style="text-align: center;">Stock Status</th>
            </tr>
          </thead>
          <tbody>
            ${listToExport.map((item, index) => {
      const cur = Number(item.currentStock || 0);
      const statusClass = cur <= 0 ? 'badge-empty' : cur <= 50 ? 'badge-low' : 'badge-ok';
      const statusText = cur <= 0 ? 'Out of Stock' : cur <= 50 ? 'Low Stock' : 'In Stock';
      return `
                <tr>
                  <td>${index + 1}</td>
                  <td style="font-weight: 800; color: #0f172a;">${item.fabricQuality}</td>
                  <td style="text-align: right; font-weight: 700; color: #047857;">${Number(item.totalInward || 0).toFixed(2)} m</td>
                  <td style="text-align: right; font-weight: 700; color: #b91c1c;">${Number(item.totalOutward || 0).toFixed(2)} m</td>
                  <td style="text-align: right; font-weight: 900; color: #0369a1; background: #f0f9ff;">${cur.toFixed(2)} m</td>
                  <td style="text-align: center;"><span class="status-badge ${statusClass}">${statusText}</span></td>
                </tr>
              `;
    }).join('')}
          </tbody>
        </table>

        <div class="footer">
          This is a computer-generated report from Elite Digital Prints ERP System.
        </div>
      </div>
    `;

    await openPrintOptionsDialog({
      title: 'Fabric Stock & Consumption Report',
      content: htmlContent,
      defaultSettings: {
        paperSize: 'A4',
        orientation: 'portrait',
        margin: 'default'
      }
    });
  };

  const fileInputRef = useRef(null);

  const handleExportCsv = () => {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    const itemsMap = new Map();

    // 1. Gather combinations from transactions
    transactions.forEach(t => {
      const fName = String(t.fabricQuality || '').trim().toUpperCase();
      const pVal = String(t.panna || '').trim();
      if (!fName) return;

      const key = `${fName}|||${pVal}`;
      if (!itemsMap.has(key)) {
        itemsMap.set(key, { fabricQuality: fName, panna: pVal, openingStock: 0, inwardQty: 0, outwardQty: 0, currentStock: 0 });
      }

      const item = itemsMap.get(key);
      const qty = Number(t.qty || 0);
      const tDate = new Date(t.date);
      const isPrev = tDate < startOfMonth;
      const isAdj = t.notes && t.notes.includes('Adjustment');

      if (isPrev) {
        if (t.type === 'INWARD') {
          item.openingStock += qty;
        } else {
          item.openingStock -= qty;
        }
      } else {
        if (t.type === 'INWARD') {
          if (!isAdj) item.inwardQty += qty;
        } else {
          if (!isAdj) item.outwardQty += qty;
        }
      }
    });

    // 2. Add configured fabrics from fabricsList if not present
    fabricsList.forEach(f => {
      const fName = String(f || '').trim().toUpperCase();
      if (!fName) return;
      const widths = widthsList.length > 0 ? widthsList : [''];
      widths.forEach(w => {
        const pVal = String(w || '').trim();
        const key = `${fName}|||${pVal}`;
        if (!itemsMap.has(key)) {
          itemsMap.set(key, { fabricQuality: fName, panna: pVal, openingStock: 0, inwardQty: 0, outwardQty: 0, currentStock: 0 });
        }
      });
    });

    // 3. Compute final currentStock and format as CSV
    const rows = [];
    itemsMap.forEach(item => {
      let totalIn = 0;
      let totalOut = 0;
      transactions.forEach(t => {
        if (String(t.fabricQuality || '').trim().toUpperCase() === item.fabricQuality &&
          String(t.panna || '').trim() === item.panna) {
          if (t.type === 'INWARD') totalIn += Number(t.qty || 0);
          else totalOut += Number(t.qty || 0);
        }
      });
      item.currentStock = totalIn - totalOut;
      rows.push(item);
    });

    // Generate CSV string
    const headers = ['Fabric Quality', 'Panna', 'Opening Stock', 'Inward Qty', 'Outward Qty', 'Current Stock', 'Date', 'Challan No', 'Vendor Name', 'Job No', 'Party Name', 'Notes'];
    const csvContent = [
      headers.join(','),
      ...rows.map(r => [
        `"${r.fabricQuality}"`,
        `"${r.panna}"`,
        r.openingStock.toFixed(2),
        r.inwardQty.toFixed(2),
        r.outwardQty.toFixed(2),
        r.currentStock.toFixed(2),
        '""', // Date
        '""', // Challan No
        '""', // Vendor Name
        '""', // Job No
        '""', // Party Name
        '""'  // Notes
      ].join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `fabric-stock-${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleImportCsv = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const text = evt.target.result;
        const lines = text.split(/\r?\n/);
        if (lines.length < 2) {
          triggerEliteAlert('Import Warning', 'CSV file is empty.', 'warning');
          return;
        }

        const rows = [];

        for (let i = 1; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;

          const cols = [];
          let insideQuote = false;
          let currentWord = '';
          for (let j = 0; j < line.length; j++) {
            const char = line[j];
            if (char === '"') {
              insideQuote = !insideQuote;
            } else if (char === ',' && !insideQuote) {
              cols.push(currentWord.trim());
              currentWord = '';
            } else {
              currentWord += char;
            }
          }
          cols.push(currentWord.trim());

          const fabricQuality = cols[0];
          const panna = cols[1];
          const openingStock = cols[2];
          const inwardQty = cols[3];
          const outwardQty = cols[4];
          const currentStock = cols[5];
          const date = cols[6];
          const challanNo = cols[7];
          const vendorName = cols[8];
          const jobNo = cols[9];
          const partyName = cols[10];
          const notes = cols[11];

          if (!fabricQuality) continue;

          rows.push({
            fabricQuality,
            panna,
            openingStock: openingStock !== undefined && openingStock !== '' ? parseFloat(openingStock) : 0,
            inwardQty: inwardQty !== undefined && inwardQty !== '' ? parseFloat(inwardQty) : 0,
            outwardQty: outwardQty !== undefined && outwardQty !== '' ? parseFloat(outwardQty) : 0,
            currentStock: currentStock !== undefined && currentStock !== '' ? parseFloat(currentStock) : 0,
            date: date || '',
            challanNo: challanNo || '',
            vendorName: vendorName || '',
            jobNo: jobNo || '',
            partyName: partyName || '',
            notes: notes || ''
          });
        }

        if (rows.length === 0) {
          triggerEliteAlert('Import Warning', 'No valid rows found in CSV.', 'warning');
          return;
        }

        setLoading(true);
        const res = await api.importFabricStock(rows);
        if (res.success) {
          triggerEliteAlert('Stock Imported', res.message || 'Fabric stock imported successfully.', 'success');
          fetchData();
        } else {
          triggerEliteAlert('Import Failed', res.error || 'Failed to import fabric stock.', 'error');
        }
      } catch (err) {
        triggerEliteAlert('CSV Parse Error', 'Error parsing CSV: ' + err.message, 'error');
      } finally {
        setLoading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  // Panna-wise stock & requirement
  const [pannaStock, setPannaStock] = useState([]);
  const [requirement, setRequirement] = useState([]);
  const [reqLoading, setReqLoading] = useState(false);
  const [expandedFabric, setExpandedFabric] = useState(null);
  const [stockSortOrder, setStockSortOrder] = useState('highToLow');

  // Search / filter state
  const [inwardSearch, setInwardSearch] = useState('');
  const [outwardSearch, setOutwardSearch] = useState('');

  const [inwardDatePreset, setInwardDatePreset] = useState('all');
  const [inwardDateStart, setInwardDateStart] = useState('');
  const [inwardDateEnd, setInwardDateEnd] = useState('');
  const [customInwardDateStart, setCustomInwardDateStart] = useState('');
  const [customInwardDateEnd, setCustomInwardDateEnd] = useState('');
  const [inwardSortBy, setInwardSortBy] = useState('date');
  const [inwardSortOrder, setInwardSortOrder] = useState('desc');
  const [selectedInwardMap, setSelectedInwardMap] = useState({});

  const [outwardDatePreset, setOutwardDatePreset] = useState('all');
  const [outwardDateStart, setOutwardDateStart] = useState('');
  const [outwardDateEnd, setOutwardDateEnd] = useState('');
  const [customOutwardDateStart, setCustomOutwardDateStart] = useState('');
  const [customOutwardDateEnd, setCustomOutwardDateEnd] = useState('');
  const [outwardSortBy, setOutwardSortBy] = useState('date');
  const [outwardSortOrder, setOutwardSortOrder] = useState('desc');
  const [selectedOutwardMap, setSelectedOutwardMap] = useState({});

  // Lot-Wise Management state
  const [lotSearch, setLotSearch] = useState('');
  const [lotFilters, setLotFilters] = useState({ status: [], fabric: [], vendor: [] });
  const [lotStatusFilter, setLotStatusFilter] = useState('All');
  const [lotDatePreset, setLotDatePreset] = useState('all');
  const [lotDateStart, setLotDateStart] = useState('');
  const [lotDateEnd, setLotDateEnd] = useState('');
  const [customLotDateStart, setCustomLotDateStart] = useState('');
  const [customLotDateEnd, setCustomLotDateEnd] = useState('');
  const [expandedLotNo, setExpandedLotNo] = useState(null);
  const [lotPdfLoading, setLotPdfLoading] = useState(false);
  const [lotDownloadingNo, setLotDownloadingNo] = useState(null);

  const handleDownloadSingleLotPdf = async (lot) => {
    if (!lot || !lot.lotNo) return;
    try {
      setLotDownloadingNo(lot.lotNo);
      await api.downloadSingleLotPdf(
        lot.lotNo,
        `Fabric_Lot_${lot.lotNo}_Statement_${new Date().toISOString().split('T')[0]}.pdf`
      );
    } catch (err) {
      alert('Failed to download Lot PDF statement: ' + err.message);
    } finally {
      setLotDownloadingNo(null);
    }
  };

  // PDF download filter state
  const [pdfFilter, setPdfFilter] = useState({
    dateStart: '',
    dateEnd: '',
    fabricQuality: ''
  });
  const [isPdfFilterOpen, setIsPdfFilterOpen] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);

  // Combined Multi-Report Modal state
  const [isCombinedModalOpen, setIsCombinedModalOpen] = useState(false);
  const [combinedDateStart, setCombinedDateStart] = useState(() => new Date().toISOString().split('T')[0]);
  const [combinedDateEnd, setCombinedDateEnd] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedCombinedReports, setSelectedCombinedReports] = useState(['challan', 'inward', 'lotwise', 'stock', 'machine', 'expense', 'invoice']);
  const [combinedLoading, setCombinedLoading] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState(null); // { id, type, label }

  // Editing transaction
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [editingOutwardTransaction, setEditingOutwardTransaction] = useState(null);

  // Modals
  const [isInwardOpen, setIsInwardOpen] = useState(false);
  const [inwardError, setInwardError] = useState('');
  const [isOutwardOpen, setIsOutwardOpen] = useState(false);
  const [isManagerOpen, setIsManagerOpen] = useState(false);

  // Inward TP (Roll-wise Details) state
  const [inwardTpModalTransaction, setInwardTpModalTransaction] = useState(null);
  const [inwardTpRows, setInwardTpRows] = useState([]);
  const [syncInwardQty, setSyncInwardQty] = useState(false);
  const [inwardBulkPasteOpen, setInwardBulkPasteOpen] = useState(false);
  const [inwardBulkPasteText, setInwardBulkPasteText] = useState('');
  const [inwardTpSaving, setInwardTpSaving] = useState(false);
  const [showRollRemarks, setShowRollRemarks] = useState(false);
  const tpListRef = useRef(null);
  const prevTpLenRef = useRef(0);

  useEffect(() => {
    if (inwardTpRows.length > prevTpLenRef.current && tpListRef.current) {
      setTimeout(() => {
        if (tpListRef.current) {
          tpListRef.current.scrollTop = tpListRef.current.scrollHeight;
        }
      }, 50);
    }
    prevTpLenRef.current = inwardTpRows.length;
  }, [inwardTpRows.length]);

  // Form states
  const [inwardForm, setInwardForm] = useState({
    challanNo: '', vendorName: '', fabricQuality: '', panna: '', qty: '', shortagePct: '', shortageMtr: '', shortageMode: 'pct', date: new Date().toISOString().split('T')[0], notes: ''
  });
  const [outwardForm, setOutwardForm] = useState({
    jobNo: '', challanNo: '', partyName: '', fabricQuality: '', panna: '', lotNo: '', qty: '', date: new Date().toISOString().split('T')[0], notes: ''
  });

  // Real-time Duplicate Inward Match (Option B: Vendor + Challan No + Fabric Quality + Panna, or all parameters if Challan is absent)
  const duplicateInwardMatch = useMemo(() => {
    if (!isInwardOpen) return null;
    const vName = (inwardForm.vendorName || '').trim().toLowerCase();
    const cNo = (inwardForm.challanNo || '').trim().toLowerCase();
    const rawFab = (inwardForm.fabricQuality || '').trim();
    if (!vName || !rawFab) return null;
    const cleanFab = (normalizeFabricName(rawFab, inwardForm.panna) || rawFab).trim().toLowerCase();
    const pWidth = (inwardForm.panna ? String(inwardForm.panna).replace(/['"]/g, '').trim() : '').toLowerCase();
    const enteredQty = parseFloat(inwardForm.qty);
    const enteredDate = inwardForm.date ? new Date(inwardForm.date).toISOString().split('T')[0] : '';

    return (transactions || []).find(tx => {
      if (tx.type !== 'INWARD') return false;
      if (editingTransaction && (tx._id === editingTransaction._id || tx.lotNo === editingTransaction.lotNo)) return false;

      const txVendor = (tx.vendorName || '').trim().toLowerCase();
      if (txVendor !== vName) return false;

      const txChallan = (tx.challanNo || '').trim().toLowerCase();
      const txFabric = (normalizeFabricName(tx.fabricQuality, tx.panna) || tx.fabricQuality || '').trim().toLowerCase();
      const txPanna = (tx.panna ? String(tx.panna).replace(/['"]/g, '').trim() : '').toLowerCase();
      const txQty = parseFloat(tx.qty);
      const txDate = tx.date ? new Date(tx.date).toISOString().split('T')[0] : '';

      // Option B: If challan number is provided, check Vendor + Challan No + Fabric Quality (+ Panna)
      if (cNo && txChallan && cNo !== '-' && cNo !== 'na' && cNo !== 'n/a') {
        if (txChallan === cNo && txFabric === cleanFab) {
          if (pWidth && txPanna && pWidth !== txPanna) return false;
          return true;
        }
      } else if (!cNo || cNo === '-' || cNo === 'na' || cNo === 'n/a') {
        // Fallback: If Challan No is absent, check all parameters (Vendor, Fabric, Panna, Qty, Date)
        if (txFabric === cleanFab && (!pWidth || !txPanna || pWidth === txPanna)) {
          if (!isNaN(enteredQty) && enteredQty > 0 && Math.abs(txQty - enteredQty) < 0.01) {
            if (enteredDate && txDate && enteredDate === txDate) {
              return true;
            }
          }
        }
      }
      return false;
    });
  }, [isInwardOpen, inwardForm.vendorName, inwardForm.challanNo, inwardForm.fabricQuality, inwardForm.panna, inwardForm.qty, inwardForm.date, transactions, editingTransaction]);

  const CHALLAN_JOB_SELECT_FIELDS = 'jobNo,designNo,designName,colors,colourMatching,panna,fabric,party,billTo,shipTo,printStatus,printMtr,fusingStatus,fusingMtr,freshMtr,deliveredMtr,deliveryStatus,totalMtr,consumption,totalWastageMtr,fabricWastageMtr,fabricFaultMtr,fusingFaultMtr,printFaultMtr,genuineFaultMtr,date,created_date_time';

  const mergeJobCardsIntoState = (incoming = []) => {
    if (!Array.isArray(incoming) || incoming.length === 0) return;
    setInProgressJobCards(prev => {
      const byId = new Map();
      prev.forEach(item => {
        if (item?._id) byId.set(String(item._id), item);
      });
      let changed = false;
      incoming.forEach(item => {
        if (!item?._id) return;
        const k = String(item._id);
        byId.set(k, byId.has(k) ? { ...byId.get(k), ...item } : item);
        changed = true;
      });
      if (!changed) return prev;
      return Array.from(byId.values()).sort((a, b) => {
        const numA = parseInt(extractJobDigits(a.jobNo), 10) || 0;
        const numB = parseInt(extractJobDigits(b.jobNo), 10) || 0;
        if (numB !== numA) return numB - numA;
        return new Date(b.created_date_time || b.date || 0) - new Date(a.created_date_time || a.date || 0);
      });
    });
  };

  const fetchActiveJobCards = async () => {
    try {
      const jRes = await api.getJobCards({
        skipStats: 'true',
        limit: 5000,
        select: CHALLAN_JOB_SELECT_FIELDS
      });
      if (jRes && jRes.data) mergeJobCardsIntoState(jRes.data);
    } catch (e) {
      console.warn('Failed to fetch job cards for fabric dropdown', e);
    }
  };

  const fetchData = async (isSilent = false) => {
    const fabCacheKey = `fabric:${getActiveCacheUserId() || 'anon'}:${department || 'default'}`;
    let cachedFab = null;
    let hadWarmFabric = stock.length > 0 || transactions.length > 0;
    if (!isSilent && !hadWarmFabric) {
      cachedFab = await loadModuleCache(fabCacheKey);
      if (cachedFab && (Array.isArray(cachedFab.stock) || Array.isArray(cachedFab.transactions))) {
        if (cachedFab.fabricsList) setFabricsList(cachedFab.fabricsList);
        if (cachedFab.partiesList) setPartiesList(cachedFab.partiesList);
        if (cachedFab.widthsList) setWidthsList(cachedFab.widthsList);
        if (cachedFab.billToOptions) setBillToOptions(cachedFab.billToOptions);
        if (cachedFab.shipToOptions) setShipToOptions(cachedFab.shipToOptions);
        if (cachedFab.deliveryByOptions) setDeliveryByOptions(cachedFab.deliveryByOptions);
        if (cachedFab.lotPartyMap) setLotPartyMap(cachedFab.lotPartyMap);
        if (cachedFab.vendorsList) setVendorsList(cachedFab.vendorsList);
        if (Array.isArray(cachedFab.stock)) setStock(cachedFab.stock);
        if (Array.isArray(cachedFab.transactions)) setTransactions(cachedFab.transactions);
        if (Array.isArray(cachedFab.pannaStock)) setPannaStock(cachedFab.pannaStock);
        if (Array.isArray(cachedFab.lotTransfers)) setLotTransfers(cachedFab.lotTransfers);
        hadWarmFabric = true;
      }
    }
    if (!isSilent && !hadWarmFabric) setLoading(true);
    setError('');
    try {
      const [
        cfgRes,
        vRes,
        stockRes,
        transRes,
        pannaRes,
        ltRes
      ] = await Promise.allSettled([
        api.getPrintConfig(),
        api.getFabricVendors(),
        api.getFabricStock({ department }),
        api.getFabricTransactions({ department }),
        api.getFabricStockByPanna({ department }),
        api.getLotTransfers()
      ]);

      const nextSnapshot = { ...(cachedFab || {}) };
      if (cfgRes.status === 'fulfilled' && cfgRes.value) {
        const cfg = cfgRes.value;
        if (Array.isArray(cfg.fabrics)) {
          setFabricsList(cfg.fabrics);
          nextSnapshot.fabricsList = cfg.fabrics;
        } else if (cfg.fabrics) {
          const fabricKeys = Object.keys(cfg.fabrics);
          setFabricsList(fabricKeys);
          nextSnapshot.fabricsList = fabricKeys;
        }
        if (cfg.parties) {
          setPartiesList(cfg.parties);
          nextSnapshot.partiesList = cfg.parties;
        }
        if (cfg.widths) {
          const defaultWidths = ['58', '44', '36'];
          const cleanWidths = cfg.widths.map(w => String(w).replace(/['"]/g, '')).filter(Boolean);
          const combined = Array.from(new Set([...defaultWidths, ...cleanWidths]));
          setWidthsList(combined);
          nextSnapshot.widthsList = combined;
        } else {
          setWidthsList(['58', '44', '36']);
          nextSnapshot.widthsList = ['58', '44', '36'];
        }
        if (cfg.billToOptions) {
          setBillToOptions(cfg.billToOptions);
          nextSnapshot.billToOptions = cfg.billToOptions;
        }
        if (cfg.shipToOptions) {
          setShipToOptions(cfg.shipToOptions);
          nextSnapshot.shipToOptions = cfg.shipToOptions;
        }
        if (Array.isArray(cfg.deliveryOptions) && cfg.deliveryOptions.length > 0) {
          setDeliveryByOptions(cfg.deliveryOptions);
          nextSnapshot.deliveryByOptions = cfg.deliveryOptions;
        }
        if (cfg.lotPartyMap) {
          setLotPartyMap(cfg.lotPartyMap);
          nextSnapshot.lotPartyMap = cfg.lotPartyMap;
        }
      }

      if (vRes.status === 'fulfilled' && vRes.value) {
        setVendorsList(vRes.value);
        nextSnapshot.vendorsList = vRes.value;
      }

      if (stockRes.status === 'fulfilled' && stockRes.value?.success) {
        const nextStock = stockRes.value.data || [];
        setStock(nextStock);
        nextSnapshot.stock = nextStock;
      }

      if (transRes.status === 'fulfilled' && transRes.value?.success) {
        const nextTrans = transRes.value.data || [];
        setTransactions(nextTrans);
        nextSnapshot.transactions = nextTrans;
      }

      if (pannaRes.status === 'fulfilled' && pannaRes.value?.success) {
        const nextPanna = pannaRes.value.data || [];
        setPannaStock(nextPanna);
        nextSnapshot.pannaStock = nextPanna;
      }

      if (ltRes.status === 'fulfilled' && ltRes.value?.success) {
        const nextLt = ltRes.value.data || [];
        setLotTransfers(nextLt);
        nextSnapshot.lotTransfers = nextLt;
      }

      if ((stockRes.status === 'fulfilled' && stockRes.value?.success) || (transRes.status === 'fulfilled' && transRes.value?.success)) {
        saveModuleCache(fabCacheKey, nextSnapshot);
      }

      // Preload active job cards in background without blocking screen render
      if (inProgressJobCards.length === 0) {
        setTimeout(() => {
          fetchActiveJobCards();
        }, 150);
      }
    } catch (err) {
      if (!isSilent) setError(err.message || 'Failed to load fabric inventory data.');
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  // Flexible job card lookup helper (prefers exact prefix-stripped match, then digit match)
  const findMatchingJobCard = (val) => {
    if (!val) return null;
    const strippedVal = stripJobPrefix(val).toUpperCase();
    if (!strippedVal) return null;

    const exact = inProgressJobCards.find(j => j?.jobNo && stripJobPrefix(j.jobNo).toUpperCase() === strippedVal);
    if (exact) return exact;

    return inProgressJobCards.find(j => j?.jobNo && jobsMatch(j.jobNo, val)) || null;
  };

  // fetch requirement from job cards
  const fetchRequirement = async (isSilent = false) => {
    const silent = typeof isSilent === 'boolean' ? isSilent : false;
    if (!silent) setReqLoading(true);
    try {
      const res = await api.getFabricRequirement({ department });
      if (res && res.success) {
        const nextData = res.data || [];
        setRequirement(prev => {
          // Avoid triggering unnecessary re-renders if payload is identical
          if (JSON.stringify(prev) === JSON.stringify(nextData)) {
            return prev;
          }
          return nextData;
        });
      }
    } catch (e) {
      console.warn('Failed to fetch requirement', e);
    } finally {
      if (!silent) setReqLoading(false);
    }
  };

  const fetchStockAdjustments = async () => {
    try {
      const res = await api.getStockAdjustments();
      if (res && res.success) setStockAdjustments(res.data || []);
    } catch (e) {
      console.warn('Failed to fetch stock adjustments', e);
    }
  };

  useEffect(() => {
    fetchData(false);
    if (activeTab === 'requirement') {
      fetchRequirement(false);
    }
    // Defer adjustments fetch so main stock displays immediately
    const adjTimer = setTimeout(() => {
      fetchStockAdjustments();
    }, 300);

    const intervalId = setInterval(() => {
      // Pause polling if browser tab is hidden
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchData(true);
      if (activeTab === 'requirement') {
        fetchRequirement(true);
      }
      fetchStockAdjustments();
    }, 120000); // 120s auto-sync interval

    const handleDataRefresh = () => {
      fetchData(true);
      fetchRequirement(true);
      fetchChallans(); // Uses ref — always reads current search/date values
      fetchStockAdjustments();
    };
    window.addEventListener('elite-data-refresh', handleDataRefresh);

    return () => {
      clearTimeout(adjTimer);
      clearInterval(intervalId);
      window.removeEventListener('elite-data-refresh', handleDataRefresh);
    };
  }, [department]);

  // When user switches to requirement tab, trigger an immediate refresh
  useEffect(() => {
    if (activeTab === 'requirement') {
      fetchRequirement(false);
    }
  }, [activeTab]);

  // On-demand loader: ensure active job cards are loaded whenever Outward/Challan modals are opened
  useEffect(() => {
    if ((isInwardOpen || isOutwardOpen || isChallanOpen || activeTab === 'challan' || activeTab === 'challans') && inProgressJobCards.length === 0) {
      fetchActiveJobCards();
    }
  }, [isInwardOpen, isOutwardOpen, isChallanOpen, activeTab, inProgressJobCards.length]);

  // ─── Fetch ALL lots (no filter) — client side will filter by fabric ───
  const fetchAllLots = async () => {
    setLotLoading(true);
    try {
      const res = await api.getFabricLotStock({});
      if (res && res.success) setLotList(res.data || []);
    } catch (e) {
      console.warn('Failed to fetch lot stock', e);
    } finally {
      setLotLoading(false);
    }
  };

  // Re-fetch lots whenever outward modal opens
  useEffect(() => {
    if (isOutwardOpen) fetchAllLots();
  }, [isOutwardOpen]);

  const handleLotNoChange = (e) => {
    const val = e.target.value;
    setOutwardForm(prev => {
      const updated = { ...prev, lotNo: val };
      const lot = lotList.find(l => String(l.lotNo) === String(val));
      if (lot && lot.panna) updated.panna = lot.panna;
      return updated;
    });
  };

  const handleInwardSubmit = async (e) => {
    e.preventDefault();
    setInwardError('');
    if (loading) return; // Prevent double submissions

    const numQty = parseFloat(inwardForm.qty);
    if (isNaN(numQty) || numQty <= 0) {
      const msg = 'Please enter a valid positive quantity (> 0 meters).';
      setInwardError(msg);
      triggerEliteAlert('Validation Error', msg, 'warning');
      return;
    }
    if (numQty > 1000000) {
      const msg = 'Inward quantity cannot exceed 1,000,000 meters.';
      setInwardError(msg);
      triggerEliteAlert('Validation Error', msg, 'warning');
      return;
    }
    if (!inwardForm.fabricQuality || !String(inwardForm.fabricQuality).trim()) {
      const msg = 'Please select or specify Fabric Quality.';
      setInwardError(msg);
      triggerEliteAlert('Validation Error', msg, 'warning');
      return;
    }

    if (duplicateInwardMatch) {
      const msg = `⚠️ Duplicate Inward Blocked: Lot #${duplicateInwardMatch.lotNo} already exists for Vendor "${duplicateInwardMatch.vendorName}", Challan #${duplicateInwardMatch.challanNo || 'N/A'}, Fabric "${duplicateInwardMatch.fabricQuality}" (${duplicateInwardMatch.panna || 'Standard'}" - ${duplicateInwardMatch.qty}m on ${duplicateInwardMatch.date ? new Date(duplicateInwardMatch.date).toLocaleDateString('en-GB') : 'N/A'}). Duplicate entries are not permitted.`;
      setInwardError(msg);
      triggerEliteAlert('Duplicate Inward Blocked', msg, 'warning');
      return;
    }
    setLoading(true);
    const cleanFabric = normalizeFabricName(inwardForm.fabricQuality, inwardForm.panna);
    const payload = { ...inwardForm, fabricQuality: cleanFabric || inwardForm.fabricQuality, department: department || 'digital_print' };
    try {
      if (editingTransaction) {
        await api.updateFabricTransaction(editingTransaction._id, payload);
        triggerPushNotification('🧵 Fabric Transaction Updated', 'Inward fabric transaction updated.', 'info');
      } else {
        await api.createFabricInward(payload);
        triggerPushNotification('🧵 Fabric Inward Added', `${inwardForm.qty || ''}M of ${cleanFabric || inwardForm.fabricQuality} inward recorded!`, 'success');
      }
      setIsInwardOpen(false);
      setEditingTransaction(null);
      setInwardError('');
      setInwardForm({ challanNo: '', vendorName: '', fabricQuality: '', panna: '', qty: '', shortagePct: '', date: new Date().toISOString().split('T')[0], notes: '' });
      triggerGlobalDataRefresh('fabric');
      fetchData();
    } catch (err) {
      const errMsg = err.message || 'Failed to record fabric inward. Please check your inputs.';
      setInwardError(errMsg);
      triggerEliteAlert('Inward Error', errMsg, 'danger');
      triggerPushNotification('Inward Failed', errMsg, 'danger');
    } finally {
      setLoading(false);
    }
  };

  const handleOutwardSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;

    const numOutQty = parseFloat(outwardForm.qty);
    if (isNaN(numOutQty) || numOutQty <= 0) {
      triggerEliteAlert('Validation Error', 'Please enter a valid positive quantity (> 0 meters).', 'warning');
      return;
    }
    if (!outwardForm.fabricQuality || !String(outwardForm.fabricQuality).trim()) {
      triggerEliteAlert('Validation Error', 'Please select or specify Fabric Quality.', 'warning');
      return;
    }

    setLoading(true);
    const cleanFabric = normalizeFabricName(outwardForm.fabricQuality, outwardForm.panna);
    const payload = { ...outwardForm, fabricQuality: cleanFabric || outwardForm.fabricQuality, department: department || 'digital_print' };
    try {
      if (editingOutwardTransaction) {
        await api.updateFabricTransaction(editingOutwardTransaction._id, payload);
        triggerPushNotification('📦 Outward Transaction Updated', `Outward transaction for Job #${outwardForm.jobNo} updated.`, 'info');
      } else {
        await api.createFabricOutward(payload);
        triggerPushNotification('📦 Fabric Outward Recorded', `${outwardForm.qty || ''}M fabric outward recorded for Job #${outwardForm.jobNo}.`, 'success');
      }
      setIsOutwardOpen(false);
      setEditingOutwardTransaction(null);
      setOutwardForm({ jobNo: '', partyName: '', fabricQuality: '', panna: '', lotNo: '', qty: '', date: new Date().toISOString().split('T')[0], notes: '' });
      triggerGlobalDataRefresh('fabric');
      fetchData();
    } catch (err) {
      triggerEliteAlert('Outward Error', err.message || 'Failed to record fabric outward.', 'danger');
    } finally {
      setLoading(false);
      isSubmittingChallanRef.current = false;
    }
  };

  const startEditOutward = (t) => {
    setEditingOutwardTransaction(t);
    setOutwardForm({
      jobNo: t.jobNo || '',
      partyName: t.partyName || '',
      fabricQuality: t.fabricQuality || '',
      panna: t.panna || '58',
      lotNo: t.lotNo ? String(t.lotNo) : '',
      qty: t.qty != null ? String(t.qty) : '',
      date: t.date ? new Date(t.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      notes: t.notes || ''
    });
    setIsOutwardOpen(true);
  };

  const handleTransferSubmit = async (e) => {
    e.preventDefault();
    if (!transferForm.sourceLotNo || !transferForm.destLotNo || !transferForm.qty) {
      triggerEliteAlert('Validation Error', 'Please select both Source Lot, Destination Lot, and enter Transfer Quantity.', 'warning');
      return;
    }
    const transferQty = parseFloat(transferForm.qty);
    if (isNaN(transferQty) || transferQty <= 0) {
      triggerEliteAlert('Validation Error', 'Transfer quantity must be greater than 0.', 'warning');
      return;
    }
    if (String(transferForm.sourceLotNo) === String(transferForm.destLotNo)) {
      triggerEliteAlert('Validation Error', 'Source Lot and Destination Lot must be different.', 'warning');
      return;
    }

    const srcLot = lotRecords.find(l => String(l.lotNo) === String(transferForm.sourceLotNo));
    if (srcLot && transferQty > srcLot.currentStock) {
      const proceed = await triggerEliteConfirm({
        title: 'Source Lot Stock Warning',
        message: `Source Lot #${transferForm.sourceLotNo} currently has only ${srcLot.currentStock.toFixed(2)}m available. Transferring ${transferQty.toFixed(2)}m will leave it in negative deficit. Do you want to proceed?`,
        confirmText: 'Yes, Proceed',
        type: 'warning'
      });
      if (!proceed) return;
    }

    setLoading(true);
    const effFabric = transferForm.fabricQuality || (srcLot && (normalizeFabricName(srcLot.fabricQuality, srcLot.panna) || srcLot.fabricQuality)) || '';
    const effPanna = transferForm.panna || (srcLot && srcLot.panna) || '58';
    const cleanFabric = normalizeFabricName(effFabric, effPanna);
    const resolvedParty = (transferForm.partyName || srcLot?.outwardTxs?.find(o => o.partyName)?.partyName || srcLot?.vendorName || '').trim();
    const payload = {
      ...transferForm,
      fabricQuality: cleanFabric || effFabric,
      panna: effPanna,
      partyName: resolvedParty,
      department: department || 'digital_print'
    };
    try {
      const res = await api.createLotTransfer(payload);
      if (res.success) {
        triggerPushNotification('🔄 Lot Transfer Complete', res.message || `Transferred ${transferForm.qty}m to Lot #${transferForm.destLotNo}`, 'success');
        setIsTransferFormOpen(false);
        clearTransferDraft();
        setTransferForm({
          date: new Date().toISOString().split('T')[0],
          fabricQuality: '',
          panna: '58',
          sourceLotNo: '',
          destLotNo: '',
          partyName: '',
          qty: '',
          notes: '',
        });
        triggerGlobalDataRefresh('fabric');
        fetchData();
      } else {
        triggerEliteAlert('Transfer Failed', res.error || 'Failed to create lot transfer', 'error');
      }
    } catch (err) {
      triggerEliteAlert('Transfer Error', 'Error creating lot transfer: ' + err.message, 'error');
    } finally {
      setLoading(false);
      isSubmittingChallanRef.current = false;
    }
  };

  const [autoTransferLoading, setAutoTransferLoading] = useState(false);

  const handleAutoLotTransfer = async () => {
    const negLots = lotRecords.filter(l => l.currentStock < 0);
    const negCount = negLots.length;
    if (negCount === 0) {
      triggerEliteAlert('Inventory Clean', 'No negative deficit lots found. Inventory stock balances are clean!', 'success');
      return;
    }

    const totalDeficit = negLots.reduce((sum, l) => sum + Math.abs(l.currentStock), 0);

    const confirmed = await triggerEliteConfirm({
      title: 'Auto Rebalance Lots',
      message: `Found ${negCount} negative stock lots with a total deficit of ${totalDeficit.toFixed(2)} mtr.\n\nDo you want to automatically transfer stock from matching positive lots to eliminate these deficits?`,
      confirmText: 'Run Auto Rebalance',
      type: 'warning'
    });
    if (!confirmed) return;

    setAutoTransferLoading(true);
    try {
      const res = await api.autoLotTransfer();
      if (res.success) {
        triggerPushNotification('⚡ Auto Lot Rebalance Complete', res.message || 'Deficit lots rebalanced successfully!', 'success');
        triggerGlobalDataRefresh('fabric');
        fetchData();
      } else {
        triggerEliteAlert('Rebalance Error', res.error || 'Failed to auto-rebalance lot stock.', 'error');
      }
    } catch (err) {
      triggerEliteAlert('Rebalance Error', 'Error running auto lot transfer: ' + err.message, 'error');
    } finally {
      setAutoTransferLoading(false);
    }
  };

  const handleDeleteTransfer = async (transfer) => {
    if (!transfer || !transfer.transferRefId) return;
    const confirmed = await triggerEliteConfirm({
      title: 'Undo Lot Transfer',
      message: `Are you sure you want to undo/delete this lot transfer (${transfer.transferRefId}) of ${transfer.qty} mtr from Lot #${transfer.sourceLotNo} to Lot #${transfer.destLotNo}?\n\nThis will reverse the transfer and restore the original lot balances.`,
      confirmText: 'Undo Transfer',
      type: 'danger'
    });
    if (!confirmed) return;

    try {
      const res = await api.deleteLotTransfer(transfer.transferRefId);
      if (res && res.success) {
        triggerPushNotification('Lot Transfer Reverted', res.message || 'Transfer undone successfully.', 'success');
        triggerGlobalDataRefresh('fabric');
        fetchData();
      } else {
        triggerEliteAlert('Error', res?.error || 'Failed to delete lot transfer.', 'error');
      }
    } catch (err) {
      triggerEliteAlert('Error', 'Failed to delete lot transfer: ' + err.message, 'error');
    }
  };

  const startEditInward = (t) => {
    setEditingTransaction(t);
    setInwardForm({
      challanNo: t.challanNo || '',
      vendorName: t.vendorName || '',
      fabricQuality: t.fabricQuality || '',
      panna: t.panna || '',
      qty: t.qty || '',
      shortagePct: t.shortagePct != null ? String(t.shortagePct) : '',
      shortageMtr: t.shortageMtr != null ? String(t.shortageMtr) : '',
      shortageMode: t.shortageMode || (t.shortageMtr != null && !t.shortagePct ? 'mtr' : 'pct'),
      date: t.date ? new Date(t.date).toISOString().split('T')[0] : '',
      notes: t.notes || ''
    });
    setIsInwardOpen(true);
  };

  const closeInwardModal = () => {
    setIsInwardOpen(false);
    setEditingTransaction(null);
    setInwardError('');
    setInwardForm({ challanNo: '', vendorName: '', fabricQuality: '', panna: '', qty: '', shortagePct: '', shortageMtr: '', shortageMode: 'pct', date: new Date().toISOString().split('T')[0], notes: '' });
  };

  // ── Inward TP / Roll-wise Details Handlers ──
  const openInwardTpModal = (t) => {
    setInwardTpModalTransaction(t);
    const existingTps = Array.isArray(t.tpDetails) && t.tpDetails.length > 0
      ? t.tpDetails.map((r, i) => ({
        id: Date.now() + i + Math.random(),
        tpNo: r.tpNo || (i + 1),
        tpMeter: r.tpMeter != null ? String(r.tpMeter) : '',
        notes: r.notes || ''
      }))
      : Array.from({ length: 5 }, (_, i) => ({
        id: Date.now() + i + Math.random(),
        tpNo: i + 1,
        tpMeter: '',
        notes: ''
      }));
    setInwardTpRows(existingTps);
    setSyncInwardQty(false);
    setInwardBulkPasteOpen(false);
    setInwardBulkPasteText('');
    const hasNotes = existingTps.some(r => r.notes && r.notes.trim());
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    setShowRollRemarks(isMobile ? Boolean(hasNotes) : true);
  };

  const closeInwardTpModal = () => {
    setInwardTpModalTransaction(null);
    setInwardTpRows([]);
    setInwardBulkPasteOpen(false);
    setInwardBulkPasteText('');
    setInwardTpSaving(false);
  };

  const addInwardTpRows = (count = 1) => {
    setInwardTpRows(prev => {
      const currentLen = prev.length;
      const newRows = Array.from({ length: count }, (_, idx) => ({
        id: Date.now() + idx + Math.random(),
        tpNo: currentLen + idx + 1,
        tpMeter: '',
        notes: ''
      }));
      return [...prev, ...newRows];
    });
  };

  const removeInwardTpRow = (index) => {
    setInwardTpRows(prev => {
      const filtered = prev.filter((_, i) => i !== index);
      return filtered.map((row, i) => ({
        ...row,
        tpNo: i + 1
      }));
    });
  };

  const updateInwardTpRow = (index, field, value) => {
    setInwardTpRows(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      return updated;
    });
  };

  const applyInwardBulkPaste = () => {
    if (!inwardBulkPasteText.trim()) return;
    const rawTokens = inwardBulkPasteText
      .split(/[\n,\t\r\s]+/)
      .map(s => s.trim())
      .filter(Boolean);
    const parsedMeters = rawTokens
      .map(v => parseFloat(v))
      .filter(v => !isNaN(v) && v > 0);
    if (parsedMeters.length === 0) {
      triggerEliteAlert('Bulk Paste', 'No valid meter numbers found. Please paste numbers separated by commas, spaces, or line breaks.', 'warning');
      return;
    }
    setInwardTpRows(prev => {
      const nonEmpty = prev.filter(r => r.tpMeter !== '' && parseFloat(r.tpMeter) > 0);
      const startTpNo = nonEmpty.length + 1;
      const pastedRows = parsedMeters.map((m, idx) => ({
        id: Date.now() + idx + Math.random(),
        tpNo: startTpNo + idx,
        tpMeter: String(m),
        notes: ''
      }));
      return [...nonEmpty, ...pastedRows];
    });
    setInwardBulkPasteText('');
    setInwardBulkPasteOpen(false);
    triggerEliteAlert('Success', `Imported ${parsedMeters.length} TP roll values!`, 'success');
  };

  const handleSaveInwardTps = async () => {
    if (!inwardTpModalTransaction) return;
    setInwardTpSaving(true);
    try {
      const validRows = inwardTpRows.filter(r => r.tpMeter !== '' && !isNaN(parseFloat(r.tpMeter)));
      const cleanedTps = validRows.map((r, idx) => ({
        tpNo: Number(r.tpNo) || idx + 1,
        tpMeter: parseFloat(r.tpMeter),
        notes: r.notes ? r.notes.trim() : ''
      }));
      const sumMeters = cleanedTps.reduce((acc, r) => acc + (r.tpMeter || 0), 0);
      const totalTpCount = cleanedTps.length;

      const payload = {
        tpDetails: cleanedTps,
        totalTp: totalTpCount
      };

      if (syncInwardQty && sumMeters > 0) {
        payload.qty = Number(sumMeters.toFixed(2));
      }

      await api.updateFabricTransaction(inwardTpModalTransaction._id, payload);
      triggerPushNotification(
        '📦 TP Details Saved',
        `Lot #${inwardTpModalTransaction.lotNo}: ${totalTpCount} TPs (${sumMeters.toFixed(2)} Mtr) recorded.${syncInwardQty ? ' Total Qty updated.' : ''}`,
        'success'
      );
      closeInwardTpModal();
      fetchData(true);
    } catch (err) {
      triggerEliteAlert('Error', 'Failed to save TP details: ' + (err.message || 'Unknown error'), 'error');
    } finally {
      setInwardTpSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteFabricTransaction(deleteTarget.id);
      setDeleteTarget(null);
      fetchData();
    } catch (err) {
      alert('Failed to delete: ' + err.message);
    }
  };

  const handleDownloadPdf = async () => {
    setPdfLoading(true);
    try {
      await api.downloadFabricLedgerPdf(pdfFilter);
      setIsPdfFilterOpen(false);
    } catch (err) {
      alert('Failed to generate PDF: ' + err.message);
    } finally {
      setPdfLoading(false);
    }
  };

  // ── Modal scroll lock & smooth reset helper ──
  useEffect(() => {
    if (isChallanOpen || isInwardOpen || isOutwardOpen || isSaFormOpen || isTransferFormOpen || !!inwardTpModalTransaction) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isChallanOpen, isInwardOpen, isOutwardOpen, isSaFormOpen, isTransferFormOpen, inwardTpModalTransaction]);

  useEffect(() => {
    const handleOpenModal = (event) => {
      resetChallanForm();
      setEditingChallan(null);
      if (event && event.detail) {
        const d = event.detail;
        const totalMtrVal = parseFloat(d.totalMtr) || parseFloat(d.pcs) || '';
        setChallanForm(prev => ({
          ...prev,
          date: d.date ? String(d.date).split('T')[0] : new Date().toISOString().split('T')[0],
          partyName: d.party || d.partyName || d.customerName || '',
          billTo: d.party || d.partyName || d.customerName || '',
          jobNo: d.jobNo || '',
          fabricName: d.fabric || d.fabricName || '',
          designNo: cleanDesignNameString(d.designNo || d.designName || ''),
          lotNo: d.lotNo || '',
          vendorChallanNo: d.partyChallan || d.vendorChallanNo || '',
          tpDetails: totalMtrVal ? [{ id: 1, tpNo: 1, tpMeter: String(totalMtrVal), lotNo: '' }] : emptyTpRows()
        }));
      }
      setIsChallanOpen(true);
    };
    window.addEventListener('open-new-challan', handleOpenModal);
    return () => window.removeEventListener('open-new-challan', handleOpenModal);
  }, []);

  const closeChallanModal = () => {
    setIsChallanOpen(false);
    setEditingChallan(null);
    setChallanMobileTab('info');
    resetChallanForm();
    document.body.style.overflow = '';

    const executeScrollTop = () => {
      window.scrollTo(0, 0);
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
      const selectors = '.main-content, .app-container, .content-area, .dashboard-container, .table-responsive, section, main, .panel-body';
      document.querySelectorAll(selectors).forEach(c => {
        if (c) {
          c.scrollTop = 0;
          if (typeof c.scrollTo === 'function') c.scrollTo(0, 0);
        }
      });
    };

    executeScrollTop();
    requestAnimationFrame(executeScrollTop);
    setTimeout(executeScrollTop, 50);
    setTimeout(executeScrollTop, 150);
  };

  // ── Challan helpers ────────────────────────────────────────────────────
  const resetChallanForm = () => {
    setChallanForm({
      date: new Date().toISOString().split('T')[0],
      partyName: '', lotNo: '', vendorChallanNo: '', deliveryBy: '', fabricName: '', shortagePct: '', shortageMtr: '', shortageMode: 'pct',
      jobNo: '', designNo: '', colour: '', panna: '', pcs: '', billTo: '', shipTo: '',
      tpDetails: emptyTpRows(), notes: '', createdBy: '',
    });
    setAvailableLots([]);
    setChallanJobSearch('');
    setChallanJobShowAllParties(false);
    setChallanJobIncludeAllStages(false);
  };

  const fetchChallans = async () => {
    try {
      // Always read from ref so stale closures (e.g. setInterval) get current filter values
      const { search, dateStart, dateEnd, status } = challanFiltersRef.current;
      const res = await api.getFabricChallans({
        dateStart,
        dateEnd,
        search,
        status
      });
      if (res.success) setChallans(res.data || []);
    } catch (e) {
      console.warn('Failed to fetch challans', e);
    }
  };

  // Keep ref in sync with state so fetchChallans always reads current values.
  // Debounce search input: wait 400ms after user stops typing before firing API.
  // Date changes fire immediately (no delay). Cleanup cancels stale requests.
  const effectiveChallanStatus = challanFilters.status && challanFilters.status.length > 0
    ? challanFilters.status.join(',')
    : (challanStatusFilter !== 'All' ? challanStatusFilter : 'All');

  useEffect(() => {
    challanFiltersRef.current = { search: challanSearch, dateStart: challanDateStart, dateEnd: challanDateEnd, status: effectiveChallanStatus };
    setChallanVisibleCount(50);
    // No debounce for date/status filter changes, only for text search
    const delay = challanSearch !== challanFiltersRef.current.search ? 400 : 0;
    const debounceTimer = setTimeout(() => {
      fetchChallans();
    }, challanSearch ? 400 : 0); // Instant clear when search is emptied, 400ms delay while typing
    return () => clearTimeout(debounceTimer); // Cancel previous timer on next keystroke
  }, [challanDateStart, challanDateEnd, challanSearch, effectiveChallanStatus]);

  const getVendorShortForm = (name) => {
    if (!name) return '';
    const u = name.toUpperCase().trim();
    if (u.includes('AVSAR')) return 'AV';
    if (u.includes('ELITE')) return 'EL';
    if (u.includes('FABTEX')) return 'FT';
    if (u.includes('MAHAGAURI')) return 'MG';
    if (u.includes('OEQUAL') || u.includes('OE')) return 'OE';
    if (u.includes('OZONE')) return 'OZ';
    if (u.includes('YAMUNAJI')) return 'YM';
    return u.substring(0, 2);
  };

  // When Lot No changes — auto-fill vendor challans, fabric, shortage, panna
  const handleChallanLotChange = async (val) => {
    const lotsList = String(val)
      .split(/[,\s&]+/)
      .map(x => x.trim())
      .filter(Boolean);
    const defaultLot = lotsList[0] || '';

    // Auto-fill partyName if mapped in lotPartyMap
    let mappedParty = '';
    for (const lotStr of lotsList) {
      if (lotPartyMap[lotStr]) {
        mappedParty = lotPartyMap[lotStr];
        break;
      }
    }

    setChallanForm(prev => {
      const updatedTps = prev.tpDetails.map(tp => {
        if (!tp.lotNo || (!tp.isCustomLot && lotsList.length > 0 && !lotsList.includes(String(tp.lotNo)))) {
          return { ...tp, lotNo: defaultLot };
        }
        return tp;
      });

      return {
        ...prev,
        lotNo: val,
        partyName: mappedParty || prev.partyName,
        tpDetails: updatedTps
      };
    });
    if (!val) return;

    if (lotsList.length === 0) return;

    setChallanLotLoading(true);
    try {
      // Fetch details for all selected lots concurrently
      const promises = lotsList.map(lot => api.getFabricLotInfo(lot).catch(() => null));
      const results = await Promise.all(promises);

      const validResults = results.filter(r => r && r.success && r.data);
      if (validResults.length > 0) {
        // Collect all vendor challans with their vendor short prefix
        const vendorChallans = validResults
          .map(r => {
            const shortName = getVendorShortForm(r.data.vendorName);
            const vNo = r.data.vendorChallanNo || '';
            if (shortName && vNo) {
              const cleanNo = vNo.replace(/^[A-Za-z0-9]{2,3}-/i, '');
              return `${shortName}-${cleanNo}`;
            }
            return vNo;
          })
          .filter(Boolean);

        // Remove duplicates and join with commas
        const uniqueChallans = [...new Set(vendorChallans)].join(', ');

        // Collect fabricName, shortage, panna from first valid response
        const first = validResults[0].data;

        setChallanForm(prev => ({
          ...prev,
          vendorChallanNo: uniqueChallans || prev.vendorChallanNo,
          fabricName: first.fabricName || prev.fabricName,
          shortagePct: first.shortagePct != null ? String(first.shortagePct) : prev.shortagePct,
          panna: prev.panna || first.panna || '',
        }));
      }
    } catch (e) {
      console.warn('Failed to fetch multiple lot info', e);
    } finally {
      setChallanLotLoading(false);
    }
  };

  const handleJobNoChange = async (e) => {
    const val = e.target.value;
    const rawTokens = parseJobNoTokens(val);
    const matchedJobs = rawTokens.map(token => findMatchingJobCard(token)).filter(Boolean);

    if (matchedJobs.length > 0) {
      const primaryJob = matchedJobs[0];

      setOutwardForm(prev => ({
        ...prev,
        jobNo: val,
        partyName: primaryJob.party || prev.partyName,
        fabricQuality: primaryJob.fabric || prev.fabricQuality,
        panna: primaryJob.panna || prev.panna,
        lotNo: prev.lotNo
      }));
    } else {
      setOutwardForm(prev => ({ ...prev, jobNo: val }));
    }
    fetchAllLots();
  };

  const toggleOutwardJobPill = (jobNoToToggle) => {
    const currentTokens = String(outwardForm.jobNo || '').split(',').map(s => s.trim()).filter(Boolean);
    let updatedTokens;

    const existsIndex = currentTokens.findIndex(tok => {
      const j1 = findMatchingJobCard(tok);
      const j2 = findMatchingJobCard(jobNoToToggle);
      return (j1 && j2 && j1._id === j2._id) || tok.toUpperCase() === jobNoToToggle.toUpperCase();
    });

    if (existsIndex >= 0) {
      updatedTokens = currentTokens.filter((_, idx) => idx !== existsIndex);
    } else {
      updatedTokens = [...currentTokens, jobNoToToggle];
    }

    const newVal = updatedTokens.join(', ');
    handleJobNoChange({ target: { value: newVal } });
  };

  // When Job No changes — handles single or multiple comma-separated Job Nos (old or new)
  const handleChallanJobChange = async (val, options = {}) => {
    const { fromPicker = false } = options;
    const rawTokens = parseJobNoTokens(val);
    const matchedJobs = [];
    const seenIds = new Set();
    for (const token of rawTokens) {
      const m = findMatchingJobCard(token);
      if (m && !seenIds.has(m._id)) {
        seenIds.add(m._id);
        matchedJobs.push(m);
      }
    }

    if (matchedJobs.length > 0) {
      const combinedDesigns = cleanDesignNameString(Array.from(new Set(matchedJobs.map(j => j.designNo || j.designName).filter(Boolean))).join(', '));
      const combinedColors = Array.from(new Set(matchedJobs.map(j => j.colors || j.colourMatching).filter(Boolean))).join(', ');
      const primaryJob = matchedJobs[0];

      // ── Workflow Pipeline Validation (only gate picker clicks; never swallow user typing) ──
      const pStatus = (primaryJob.printStatus || '').toLowerCase();
      const pMtr = parseFloat(primaryJob.printMtr || 0);
      const isPrintDone = pStatus.includes('done') || pMtr > 0;

      const freshMtr = parseFloat(primaryJob.freshMtr || 0);
      const fusedMtr = parseFloat(primaryJob.fusingMtr || primaryJob.freshMtr || 0);
      const deliveredMtr = parseFloat(primaryJob.deliveredMtr || 0);
      const remainingFresh = Math.max(0, freshMtr - deliveredMtr);

      if (fromPicker && !challanJobIncludeAllStages && !isAdmin) {
        if (!isPrintDone) {
          triggerEliteAlert(
            'Printing Stage Incomplete',
            `Cannot link Job #${primaryJob.jobNo}: This Job Card is still in Printing stage (Status: ${primaryJob.printStatus || 'Printing Pending'}). Please complete Printing first.`,
            'warning'
          );
          return;
        }
        if (freshMtr <= 0 && fusedMtr <= 0) {
          triggerEliteAlert(
            'Fusing Stage Incomplete',
            `Cannot link Job #${primaryJob.jobNo}: This Job Card has not completed Fusing yet (0m fresh fused). Only fused goods can be dispatched via Delivery Challan.`,
            'warning'
          );
          return;
        }
      }

      // If fresh fused quantities available, auto-set TP meter to remaining fresh meters if empty
      const defaultMtr = remainingFresh > 0 ? remainingFresh : '';

      setChallanForm(prev => {
        const prevTp = Array.isArray(prev.tpDetails) ? prev.tpDetails : [];
        const needsTpUpdate = prevTp.length <= 1 && (!prevTp[0]?.tpMeter || prevTp[0]?.tpMeter === '0' || prevTp[0]?.tpMeter === '');
        const syncedTps = prevTp.map((tp) => {
          // Stamp initial job onto untagged TP rows before adding a second job, and keep any valid typed/matched token
          if (!tp.jobNo) {
            return { ...tp, jobNo: primaryJob.jobNo, designNo: primaryJob.designNo || '' };
          }
          if (
            tp.jobNo !== TP_JOB_AUTO_SPLIT &&
            !matchedJobs.some(mj => jobsMatch(mj.jobNo, tp.jobNo)) &&
            !rawTokens.some(tok => jobsMatch(tok, tp.jobNo))
          ) {
            return { ...tp, jobNo: primaryJob.jobNo, designNo: primaryJob.designNo || '' };
          }
          return tp;
        });
        return {
          ...prev,
          // Preserve exact typed text on manual input so old/partial job numbers are never erased
          jobNo: val,
          designNo: combinedDesigns || prev.designNo,
          colour: combinedColors || prev.colour,
          panna: primaryJob.panna || prev.panna,
          fabricName: primaryJob.fabric || prev.fabricName,
          partyName: prev.partyName || primaryJob.party || '',
          billTo: prev.billTo || primaryJob.billTo || '',
          shipTo: prev.shipTo || primaryJob.shipTo || '',
          tpDetails: needsTpUpdate && defaultMtr ? [{
            id: 1,
            tpNo: 1,
            tpMeter: String(defaultMtr),
            lotNo: prev.lotNo || '',
            jobNo: primaryJob.jobNo,
            designNo: primaryJob.designNo || ''
          }] : syncedTps
        };
      });

      if (remainingFresh > 0) {
        triggerPushNotification(
          '📦 Fresh Fused Batch Ready',
          `Job #${primaryJob.jobNo}: ${remainingFresh.toFixed(1)}m available fresh fabric ready for Delivery Challan (${freshMtr.toFixed(1)}m fresh - ${deliveredMtr.toFixed(1)}m delivered).`,
          'info'
        );
      }

      // Fetch lot numbers that have this fabric
      if (primaryJob.fabric) {
        try {
          const res = await api.getFabricLotStock({ fabricQuality: primaryJob.fabric, panna: primaryJob.panna });
          if (res.success && res.data) {
            setAvailableLots(res.data);
          }
        } catch (e) {
          console.warn('Failed to fetch lot stock for fabric', e);
        }
      }
    } else {
      setChallanForm(prev => ({ ...prev, jobNo: val }));
      setAvailableLots([]);
    }
  };

  useEffect(() => {
    if (!isChallanOpen) return;
    const pName = String(challanForm.partyName || '').trim();
    if (!pName) return;
    const pKey = pName.toUpperCase();
    if (fetchedChallanPartyJobsRef.current.has(pKey)) return;
    fetchedChallanPartyJobsRef.current.add(pKey);
    api.getJobCards({
      party: pName,
      skipStats: 'true',
      limit: 500,
      select: CHALLAN_JOB_SELECT_FIELDS
    }).then(res => {
      if (res?.data?.length) mergeJobCardsIntoState(res.data);
    }).catch(() => {});
  }, [isChallanOpen, challanForm.partyName]);

  useEffect(() => {
    if (!isChallanOpen) return;
    const queries = [];
    const sTerm = challanJobSearch.trim();
    if (sTerm.length >= 2) {
      queries.push(sTerm);
    }
    const typedTokens = parseJobNoTokens(challanForm.jobNo);
    typedTokens.forEach((tok) => {
      const cleanTok = stripJobPrefix(tok);
      if (cleanTok.length >= 2 && !findMatchingJobCard(tok)) {
        const digits = extractJobDigits(tok);
        queries.push(digits && digits.length >= 2 ? digits : cleanTok);
      }
    });

    const pendingQueries = [...new Set(queries.map(q => q.trim()).filter(Boolean))]
      .filter(q => !fetchedChallanSearchTermsRef.current.has(q.toUpperCase()))
      .slice(0, 3);

    if (pendingQueries.length === 0) return;

    const timer = setTimeout(async () => {
      setChallanJobSearchLoading(true);
      try {
        const results = await Promise.all(
          pendingQueries.map((q) => {
            fetchedChallanSearchTermsRef.current.add(q.toUpperCase());
            return api.getJobCards({
              search: q,
              skipStats: 'true',
              limit: 50,
              select: CHALLAN_JOB_SELECT_FIELDS
            }).catch(() => null);
          })
        );
        const mergedDocs = results.flatMap(r => (r && Array.isArray(r.data) ? r.data : []));
        if (mergedDocs.length > 0) {
          mergeJobCardsIntoState(mergedDocs);
        }
      } finally {
        setChallanJobSearchLoading(false);
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [isChallanOpen, challanJobSearch, challanForm.jobNo, inProgressJobCards.length]);

  useEffect(() => {
    if (!isChallanOpen || !challanForm.jobNo) return;
    const tokens = parseJobNoTokens(challanForm.jobNo);
    if (tokens.length === 0) return;
    const matched = [];
    const seen = new Set();
    tokens.forEach((t) => {
      const m = findMatchingJobCard(t);
      if (m && !seen.has(m._id)) {
        seen.add(m._id);
        matched.push(m);
      }
    });
    if (matched.length === 0) return;
    const combinedDesigns = cleanDesignNameString(Array.from(new Set(matched.map(j => j.designNo || j.designName).filter(Boolean))).join(', '));
    const combinedColors = Array.from(new Set(matched.map(j => j.colors || j.colourMatching).filter(Boolean))).join(', ');
    const primary = matched[0];
    setChallanForm((prev) => {
      const nextDesign = combinedDesigns || prev.designNo;
      const nextColour = combinedColors || prev.colour;
      const nextPanna = prev.panna || primary.panna || '';
      const nextFabric = prev.fabricName || primary.fabric || '';
      const nextParty = prev.partyName || primary.party || '';
      if (
        nextDesign === prev.designNo &&
        nextColour === prev.colour &&
        nextPanna === prev.panna &&
        nextFabric === prev.fabricName &&
        nextParty === prev.partyName
      ) {
        return prev;
      }
      return {
        ...prev,
        designNo: nextDesign,
        colour: nextColour,
        panna: nextPanna,
        fabricName: nextFabric,
        partyName: nextParty,
      };
    });
  }, [isChallanOpen, challanForm.jobNo, inProgressJobCards]);

  useEffect(() => {
    if (isChallanOpen && challanForm.fabricName) {
      api.getFabricLotStock({ fabricQuality: challanForm.fabricName, panna: challanForm.panna || undefined })
        .then(res => {
          if (res.success && res.data) setAvailableLots(res.data);
        }).catch(() => { });
    }
  }, [isChallanOpen, challanForm.fabricName, challanForm.panna]);

  // Toggle job card pill selection for Challan form (always preserves already-typed old jobs)
  const toggleChallanJobPill = (jobNoToToggle) => {
    const currentTokens = parseJobNoTokens(challanForm.jobNo);
    let updatedTokens;

    const existsIndex = currentTokens.findIndex(tok => jobsMatch(tok, jobNoToToggle));

    if (existsIndex >= 0) {
      updatedTokens = currentTokens.filter((_, idx) => idx !== existsIndex);
    } else {
      updatedTokens = [...currentTokens, jobNoToToggle];
    }

    const newVal = updatedTokens
      .map(tok => findMatchingJobCard(tok)?.jobNo || tok)
      .join(', ');
    handleChallanJobChange(newVal, { fromPicker: true });
  };

  // Re-sync all details from current Job Card into Challan form
  const handleResyncChallanFromJobCard = async () => {
    if (!challanForm.jobNo) {
      alert('Please enter or select a Job No first.');
      return;
    }
    const rawTokens = parseJobNoTokens(challanForm.jobNo);
    let matchedJobs = rawTokens.map(tok => findMatchingJobCard(tok)).filter(Boolean);

    if (matchedJobs.length === 0 && rawTokens.length > 0) {
      try {
        const cleanNo = rawTokens[0].replace(/\D/g, '');
        const res = await api.getJobCards({ search: cleanNo || rawTokens[0], limit: 20 });
        if (res && res.data && res.data.length > 0) {
          matchedJobs = res.data.filter(j => {
            const jNum = String(j.jobNo || '').replace(/\D/g, '');
            return jNum === cleanNo || String(j.jobNo).toUpperCase() === rawTokens[0].toUpperCase();
          });
          if (matchedJobs.length === 0) matchedJobs = [res.data[0]];
        }
      } catch (e) {
        console.warn('API job card fetch failed:', e);
      }
    }

    if (matchedJobs.length > 0) {
      const combinedJobNo = Array.from(new Set(matchedJobs.map(j => j.jobNo))).join(', ');
      const combinedDesigns = cleanDesignNameString(Array.from(new Set(matchedJobs.map(j => j.designNo || j.designName).filter(Boolean))).join(', '));
      const combinedColors = Array.from(new Set(matchedJobs.map(j => j.colors || j.colourMatching).filter(Boolean))).join(', ');
      const primaryJob = matchedJobs[0];

      setChallanForm(prev => ({
        ...prev,
        jobNo: prev.jobNo?.includes(',') ? prev.jobNo : (combinedJobNo || prev.jobNo),
        designNo: combinedDesigns || prev.designNo,
        colour: combinedColors || prev.colour,
        panna: primaryJob.panna || prev.panna,
        fabricName: primaryJob.fabric || prev.fabricName,
        partyName: primaryJob.party || prev.partyName,
        billTo: primaryJob.billTo || prev.billTo || '',
        shipTo: primaryJob.shipTo || prev.shipTo || '',
      }));

      triggerPushNotification('🔄 Challan Synced from Job Card', `Pulled latest details for Job #${primaryJob.jobNo}: Design "${combinedDesigns || '—'}", Colour "${combinedColors || '—'}", Fabric "${primaryJob.fabric || '—'}"`, 'success');
    } else {
      alert(`Could not find Job Card details for "${challanForm.jobNo}". Please verify Job No.`);
    }
  };

  // TP detail update
  const updateTpRow = (index, field, value) => {
    setChallanForm(prev => {
      const tpDetails = [...prev.tpDetails];
      const currentRow = { ...tpDetails[index] };
      currentRow[field] = value;
      tpDetails[index] = currentRow;
      return { ...prev, tpDetails };
    });
  };

  const addTpRow = (forcedJobNo = null, prefillMeter = '') => {
    setChallanForm(prev => {
      const prevTp = Array.isArray(prev.tpDetails) ? prev.tpDetails : [];
      if (prevTp.length >= 30) return prev;
      const nextNo = prevTp.length + 1;
      const lots = String(prev.lotNo || '')
        .split(',')
        .map(s => s.trim())
        .filter(s => s.length > 0);
      const defaultLot = lots[0] || '';
      const rawTokens = parseJobNoTokens(prev.jobNo);
      const candidateJob = forcedJobNo
        ? (findMatchingJobCard(forcedJobNo)?.jobNo || forcedJobNo)
        : (rawTokens[0] ? (findMatchingJobCard(rawTokens[0])?.jobNo || rawTokens[0]) : '');
      const candidateDesign = candidateJob ? (findMatchingJobCard(candidateJob)?.designNo || '') : '';
      return {
        ...prev,
        tpDetails: [
          ...prevTp,
          { tpNo: nextNo, tpMeter: prefillMeter !== '' ? String(prefillMeter) : '', lotNo: defaultLot, jobNo: candidateJob, designNo: candidateDesign }
        ]
      };
    });
    setChallanMobileTab('tp');
  };

  const fillRemainingMtrForJob = (targetJobNo, remMtr) => {
    const val = Math.max(0, Number(remMtr || 0));
    if (val <= 0.01) return;
    const roundedStr = String(Number(val.toFixed(2)));
    setChallanForm(prev => {
      const prevTp = Array.isArray(prev.tpDetails) ? [...prev.tpDetails] : [];
      const emptyIdx = prevTp.findIndex(r => (!r.tpMeter || parseFloat(r.tpMeter) <= 0) && (!r.jobNo || jobsMatch(r.jobNo, targetJobNo)));
      const matchedCard = findMatchingJobCard(targetJobNo);
      const canonicalJob = matchedCard?.jobNo || targetJobNo;
      const designNo = matchedCard?.designNo || '';
      if (emptyIdx >= 0) {
        prevTp[emptyIdx] = { ...prevTp[emptyIdx], jobNo: canonicalJob, designNo, tpMeter: roundedStr };
        return { ...prev, tpDetails: prevTp };
      }
      if (prevTp.length >= 30) return prev;
      const lots = String(prev.lotNo || '').split(',').map(s => s.trim()).filter(Boolean);
      return {
        ...prev,
        tpDetails: [
          ...prevTp,
          { tpNo: prevTp.length + 1, tpMeter: roundedStr, lotNo: lots[0] || '', jobNo: canonicalJob, designNo }
        ]
      };
    });
    setChallanMobileTab('tp');
  };

  const removeTpRow = (index) => {
    setChallanForm(prev => {
      const filtered = prev.tpDetails.filter((_, i) => i !== index);
      const reindexed = filtered.map((r, i) => ({ ...r, tpNo: i + 1 }));
      return { ...prev, tpDetails: reindexed };
    });
  };

  // Computed totals from tpDetails
  const challanTotalMtr = challanForm.tpDetails.reduce((sum, r) => sum + (parseFloat(r.tpMeter) || 0), 0);
  const challanTotalTp = challanForm.tpDetails.filter(r => (parseFloat(r.tpMeter) > 0)).length;

  const handleChallanSubmit = async (e, forceAdminOverride = false) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmittingChallanRef.current) return;
    isSubmittingChallanRef.current = true;
    setLoading(true);
    const cleanFabric = normalizeFabricName(challanForm.fabricName, challanForm.panna);
    try {
      // ── Workflow Pipeline Validation ──
      const currentUser = api.getCurrentUser() || {};
      const isAdmin = currentUser.role === 'admin' || currentUser.isAdmin === true || currentUser.isMainAdmin === true;

      const rawTokens = parseJobNoTokens(challanForm.jobNo);

      const matchedJobs = rawTokens.map(tok => findMatchingJobCard(tok)).filter(Boolean);

      // ── Client-side Lot Stock Validation (Prevent Negative Lot Stock) ──
      const selectedLots = String(challanForm.lotNo || '')
        .split(/[,\s&]+/)
        .map(x => x.trim())
        .filter(Boolean);

      if (selectedLots.length > 0 && !editingChallan) {
        const availableLotsStock = selectedLots.reduce((sum, lotNo) => {
          const lotStockItem = lotRecords.find(l => String(l.lotNo) === lotNo) || availableLots.find(l => String(l.lotNo) === lotNo);
          return sum + (lotStockItem ? (lotStockItem.currentStock || 0) : 0);
        }, 0);

        const dispatchedMtr = challanTotalMtr > 0 ? challanTotalMtr : (parseFloat(challanForm.totalMtr) || 0);

        let totalFresh = 0;
        let totalWest = 0;
        matchedJobs.forEach(j => {
          const fresh = parseFloat(j.freshMtr || 0);
          const waste = parseFloat(
            j.totalWastageMtr ||
            j.fabricWastageMtr ||
            ((parseFloat(j.fabricFaultMtr) || 0) +
              (parseFloat(j.fusingFaultMtr) || 0) +
              (parseFloat(j.printFaultMtr) || 0) +
              (parseFloat(j.genuineFaultMtr) || 0)) ||
            0
          );
          const fused = parseFloat(j.fusingMtr || 0);
          totalFresh += fresh > 0 ? fresh : (fused > 0 && waste === 0 ? fused : 0);
          totalWest += waste;
        });

        let propWasteMtr = 0;
        if (totalFresh > 0 && totalWest > 0) {
          const ratio = Math.min(1.0, dispatchedMtr / totalFresh);
          propWasteMtr = parseFloat((ratio * totalWest).toFixed(2));
        }

        const fabricWithWaste = dispatchedMtr + propWasteMtr;
        let shortageVal = 0;
        if (challanForm.shortageMode === 'mtr') {
          shortageVal = parseFloat(challanForm.shortageMtr) || 0;
        } else if (challanForm.shortagePct !== '' && challanForm.shortagePct != null) {
          const p = parseFloat(challanForm.shortagePct) || 0;
          shortageVal = (fabricWithWaste * p) / 100;
        }
        const totalRequiredRaw = fabricWithWaste + shortageVal;

        // If total required exceeds available stock in selected lot(s) by more than 2.0m tolerance
        if (totalRequiredRaw > (availableLotsStock + 2.0)) {
          setLoading(false);
          const deficit = (totalRequiredRaw - availableLotsStock).toFixed(2);
          await triggerEliteAlert(
            '❌ Insufficient Fabric in Lot',
            `Cannot create Delivery Challan!\n\nTotal fabric required with wastage & shortage (${totalRequiredRaw.toFixed(2)}m) exceeds available stock in selected Lot(s) #${selectedLots.join(', #')} (${availableLotsStock.toFixed(2)}m)!\n\n• Available in Selected Lot(s): ${availableLotsStock.toFixed(2)} mtr\n• Required Raw Meters: ${totalRequiredRaw.toFixed(2)} mtr (Dispatched: ${dispatchedMtr.toFixed(2)}m${propWasteMtr > 0 ? ` + Westage: ${propWasteMtr.toFixed(2)}m` : ''} + Shortage: ${shortageVal.toFixed(2)}m)\n• Deficit: ${deficit} mtr\n\nPlease select an additional lot or reduce meter quantity so the lot stock does not go negative.`,
            'error'
          );
          return;
        }
      }

      let needsOverride = false;
      let overrideReasons = [];

      for (const j of matchedJobs) {
        const pStatus = (j.printStatus || '').toLowerCase();
        const pMtr = parseFloat(j.printMtr || 0);
        const isPrintDone = pStatus.includes('done') || pMtr > 0;

        const fStatus = (j.fusingStatus || '').toLowerCase();
        const freshMtr = parseFloat(j.freshMtr || 0);
        const fusedMtr = parseFloat(j.fusingMtr || j.freshMtr || 0);
        const deliveredMtr = parseFloat(j.deliveredMtr || 0);
        const availableFresh = Math.max(0, freshMtr - deliveredMtr);

        if (!isPrintDone) {
          if (!isAdmin) {
            setLoading(false);
            await triggerEliteAlert(
              'Printing Stage Incomplete',
              `Job Card #${j.jobNo} is still in Printing (${j.printStatus || 'Printing Pending'}). Production flow requires Printing to be done before creating a Delivery Challan.`,
              'warning'
            );
            return;
          } else {
            needsOverride = true;
            overrideReasons.push(`• Job #${j.jobNo}: Printing is not completed (${j.printStatus || 'Pending'}).`);
          }
        } else if (freshMtr <= 0 && fusedMtr <= 0) {
          if (!isAdmin) {
            setLoading(false);
            const sendForApproval = await triggerEliteConfirm({
              title: '🛡️ Submit for Admin Approval?',
              message: `Job Card #${j.jobNo} has not completed Fusing yet (0m fresh fused). Production flow requires Fusing before dispatching.\n\nWould you like to submit this Delivery Challan to the Admin Review & Approvals Queue for authorization?`,
              confirmText: 'Yes, Submit for Approval',
              cancelText: 'Cancel'
            });
            if (sendForApproval) {
              setLoading(true);
              try {
                const effectiveTotalMtr = challanTotalMtr > 0
                  ? challanTotalMtr
                  : (parseFloat(challanForm.totalMtr) || parseFloat(challanForm.pcs) || 0);
                const creatorName = challanForm.createdBy || currentUser.fullName || currentUser.name || currentUser.username || 'HASI';
                const payload = {
                  ...challanForm,
                  totalMtr: effectiveTotalMtr,
                  createdBy: creatorName,
                  submitForApproval: true
                };
                await api.createFabricChallan(payload);
                setLoading(false);
                setIsCombinedModalOpen(false);
                triggerPushNotification(
                  '🛡️ Submitted to Admin Approval Queue',
                  `Delivery Challan for Job #${j.jobNo} (${effectiveTotalMtr}m) submitted to Admin Review & Approvals Queue.`,
                  'info'
                );
                return;
              } catch (subErr) {
                setLoading(false);
                triggerEliteAlert('Submission Failed', subErr.message, 'error');
                return;
              }
            }
            return;
          } else {
            needsOverride = true;
            overrideReasons.push(`• Job #${j.jobNo}: Fusing has not started (0m fused).`);
          }
        }
      }

      // Check available fresh fused quantity across all matched jobs combined
      const totalFreshMtr = matchedJobs.reduce((sum, j) => sum + parseFloat(j.freshMtr || 0), 0);
      const totalDeliveredMtr = matchedJobs.reduce((sum, j) => sum + parseFloat(j.deliveredMtr || 0), 0);
      // When editing an existing challan, credit back its own dispatched meters so they are not double-counted
      const editChallanPrevMtr = editingChallan
        ? (parseFloat(editingChallan.totalMtr) || parseFloat(editingChallan.pcs) || 0)
        : 0;
      const effectiveDeliveredMtr = Math.max(0, totalDeliveredMtr - editChallanPrevMtr);
      const totalAvailableFresh = Math.max(0, totalFreshMtr - effectiveDeliveredMtr);

      if (totalFreshMtr > 0 && challanTotalMtr > (totalAvailableFresh + 2.0)) {
        const isMulti = matchedJobs.length > 1;
        const jobDisplay = isMulti
          ? `Combined Jobs (${matchedJobs.map(j => j.jobNo).join(', ')})`
          : `Job #${matchedJobs[0].jobNo}`;

        if (!isAdmin) {
          setLoading(false);
          const sendForApproval = await triggerEliteConfirm({
            title: '🛡️ Submit for Admin Approval?',
            message: `Requested Challan quantity (${challanTotalMtr.toFixed(1)}m) exceeds available fresh fused fabric (${totalAvailableFresh.toFixed(1)}m available: ${totalFreshMtr.toFixed(1)}m fresh fused - ${totalDeliveredMtr.toFixed(1)}m already delivered) for ${jobDisplay}.\n\nWould you like to submit this Delivery Challan to the Admin Review & Approvals Queue for authorization?`,
            confirmText: 'Yes, Submit for Approval',
            cancelText: 'Cancel & Adjust Meters'
          });
          if (sendForApproval) {
            setLoading(true);
            try {
              const effectiveTotalMtr = challanTotalMtr > 0
                ? challanTotalMtr
                : (parseFloat(challanForm.totalMtr) || parseFloat(challanForm.pcs) || 0);
              const creatorName = challanForm.createdBy || currentUser.fullName || currentUser.name || currentUser.username || 'HASI';
              const payload = {
                ...challanForm,
                totalMtr: effectiveTotalMtr,
                createdBy: creatorName,
                submitForApproval: true
              };
              await api.createFabricChallan(payload);
              setLoading(false);
              setIsCombinedModalOpen(false);
              triggerPushNotification(
                '🛡️ Submitted to Admin Approval Queue',
                `Delivery Challan for ${jobDisplay} (${effectiveTotalMtr}m) submitted to Admin Review & Approvals Queue.`,
                'info'
              );
              return;
            } catch (subErr) {
              setLoading(false);
              triggerEliteAlert('Submission Failed', subErr.message, 'error');
              return;
            }
          }
          return;
        } else {
          needsOverride = true;
          overrideReasons.push(`• ${jobDisplay}: Requested ${challanTotalMtr.toFixed(1)}m exceeds available fresh fused quantity (${totalAvailableFresh.toFixed(1)}m).`);
        }
      }

      if (needsOverride && !forceAdminOverride) {
        setLoading(false);
        const confirmed = await triggerEliteConfirm({
          title: '⚠️ Admin Workflow Override',
          message: `The following Job Card stage requirements were not met:\n\n${overrideReasons.join('\n')}\n\nAs an Administrator, do you want to override the pipeline and generate this Delivery Challan anyway?`,
          confirmText: 'Yes, Override & Create',
          cancelText: 'Cancel'
        });
        if (!confirmed) return;
        return handleChallanSubmit(e, true);
      }

      // Compute effective totalMtr: prefer the sum of TP rows; fall back to the
      // manually-entered totalMtr field, then to pcs — prevents saving 0 when the
      // TP rows were not filled in (old challans, event-opened challans, etc.)
      const effectiveTotalMtr = challanTotalMtr > 0
        ? challanTotalMtr
        : (parseFloat(challanForm.totalMtr) || parseFloat(challanForm.pcs) || 0);

      const creatorName = challanForm.createdBy || currentUser.fullName || currentUser.name || currentUser.username || 'HASI';

      const payload = {
        ...challanForm,
        fabricName: cleanFabric || challanForm.fabricName,
        totalMtr: effectiveTotalMtr,
        totalTp: challanTotalTp,
        createdBy: creatorName,
        adminOverride: forceAdminOverride || (isAdmin && needsOverride),
        tpDetails: challanForm.tpDetails
          .filter(r => (r.tpMeter !== '' && r.tpMeter != null && parseFloat(r.tpMeter) > 0))
          .map((r, i) => {
            const resolvedJobNo = resolveTpRowPayloadJobNo(r.jobNo, challanSelectedJobs);
            const resolvedJobCard = resolvedJobNo ? findMatchingJobCard(resolvedJobNo) : null;
            return {
              tpNo: i + 1,
              tpMeter: parseFloat(r.tpMeter) || 0,
              freshMtr: r.freshMtr !== '' && r.freshMtr != null ? (parseFloat(r.freshMtr) || 0) : undefined,
              westMtr: r.westMtr !== '' && r.westMtr != null ? (parseFloat(r.westMtr) || 0) : undefined,
              lotNo: r.lotNo || (challanForm.lotNo ? String(challanForm.lotNo).split(/[,\s&]+/)[0] : '') || '',
              jobNo: resolvedJobNo || '',
              designNo: r.designNo || resolvedJobCard?.designNo || resolvedJobCard?.designName || ''
            };
          }),
      };
      if (editingChallan) {
        await api.updateFabricChallan(editingChallan._id, payload);
      } else {
        const createRes = await api.createFabricChallan(payload);
        const newNo = createRes?.data?.challanNo || createRes?.challanNo || 'EDP';
        dispatchScreenGroupEvent('jobcards_fabric', 'New Delivery Challan Created 🚚', `Delivery Challan EDP-${newNo} for ${challanForm.partyName || 'Party'} (${challanTotalMtr.toFixed(2)} mtr) was created and dispatched to Fabric Group.`, 'challan');
      }
      closeChallanModal();
      triggerGlobalDataRefresh('fabric');
      fetchData();
      fetchChallans();
    } catch (err) {
      const currentUser = api.getCurrentUser() || {};
      const isAdmin = currentUser.role === 'admin' || currentUser.isAdmin === true || currentUser.isMainAdmin === true;
      if (isAdmin && !forceAdminOverride && (err.message?.includes('Workflow Validation') || err.message?.includes('stageError') || err.message?.includes('Printing') || err.message?.includes('Fusing'))) {
        const confirmed = await triggerEliteConfirm({
          title: '⚠️ Admin Override Required',
          message: `${err.message}\n\nDo you want to override and create this Challan as Admin?`,
          confirmText: 'Yes, Override & Create',
          cancelText: 'Cancel'
        });
        if (confirmed) {
          return handleChallanSubmit(e, true);
        }
      } else {
        triggerEliteAlert('Challan Error', err.message || 'Failed to save Challan.', 'error');
      }
    } finally {
      setLoading(false);
      isSubmittingChallanRef.current = false;
    }
  };

  const startEditChallan = (c) => {
    setEditingChallan(c);
    const hasMultiHeader = parseJobNoTokens(c.jobNo).length > 1;
    const tpRows = c.tpDetails && c.tpDetails.length > 0
      ? c.tpDetails.map((r, idx) => ({
        tpNo: idx + 1,
        tpMeter: String(r.tpMeter != null ? r.tpMeter : (parseFloat(r.freshMtr) || '')),
        freshMtr: r.freshMtr != null ? String(r.freshMtr) : '',
        westMtr: r.westMtr != null ? String(r.westMtr) : '',
        lotNo: r.lotNo || '',
        jobNo: r.jobNo || (hasMultiHeader ? TP_JOB_AUTO_SPLIT : (c.jobNo || '')),
        designNo: r.designNo || ''
      }))
      : emptyTpRows();
    setChallanForm({
      date: c.date ? new Date(c.date).toISOString().split('T')[0] : '',
      partyName: c.partyName || '',
      lotNo: c.lotNo != null ? String(c.lotNo) : '',
      vendorChallanNo: c.vendorChallanNo || '',
      deliveryBy: c.deliveryBy || '',
      fabricName: c.fabricName || '',
      shortagePct: c.shortagePct != null ? String(c.shortagePct) : '',
      shortageMtr: c.shortageMtr != null ? String(c.shortageMtr) : '',
      shortageMode: c.shortageMode || (c.shortageMtr != null && !c.shortagePct ? 'mtr' : 'pct'),
      jobNo: c.jobNo || '',
      designNo: c.designNo || '',
      colour: c.colour || '',
      panna: c.panna || '',
      pcs: c.pcs != null ? String(c.pcs) : '',
      billTo: c.billTo || '',
      shipTo: c.shipTo || '',
      tpDetails: tpRows,
      notes: c.notes || '',
      createdBy: c.createdBy || c.createdByName || '',
    });

    if (c.fabricName) {
      api.getFabricLotStock({ fabricQuality: c.fabricName, panna: c.panna }).then(res => {
        if (res.success && res.data) setAvailableLots(res.data);
      }).catch(() => { });
    } else {
      setAvailableLots([]);
    }

    setIsChallanOpen(true);
  };

  const handleReconcileChallans = async () => {
    const confirmed = await triggerEliteConfirm({
      title: '🔄 Reconcile Delivery Challans',
      message: 'This will inspect all Delivery Challans, link them to the Outward Fabric stock ledger, and ensure stock is correctly deducted. Continue?',
      confirmText: 'Run Reconciliation',
      cancelText: 'Cancel'
    });
    if (!confirmed) return;
    setLoading(true);
    try {
      const res = await api.reconcileFabricChallans();
      if (res.success) {
        triggerEliteAlert(
          'Reconciliation Complete',
          `Checked ${res.stats?.totalChallans || 0} challans.\nLinked: ${res.stats?.linkedCount || 0}\nCreated: ${res.stats?.createdOutwardCount || 0}`,
          'success'
        );
        fetchChallans();
        fetchData();
      }
    } catch (err) {
      triggerEliteAlert('Reconciliation Error', err.message || 'Failed to reconcile challans.', 'error');
    } finally {
      setLoading(false);
      isSubmittingChallanRef.current = false;
    }
  };

  const handleChallanDelete = async () => {
    if (!challanDeleteTarget) return;
    try {
      await api.deleteFabricChallan(challanDeleteTarget.id);
      setChallanDeleteTarget(null);
      triggerGlobalDataRefresh('fabric');
      fetchData();
      fetchChallans();
    } catch (err) {
      triggerEliteAlert('Delete Failed', 'Failed to delete challan: ' + err.message, 'error');
    }
  };

  const handleDownloadChallanPdf = async (id, challanNo) => {
    try {
      await api.downloadFabricChallanPdf(id, challanNo);
    } catch (err) {
      triggerEliteAlert('Download Failed', 'Failed to download PDF: ' + err.message, 'error');
    }
  };

  // Create Bill / Tax Invoice directly from a Delivery Challan
  const handleCreateBillFromChallan = async (ch) => {
    if (!ch) return;
    const challanList = Array.isArray(ch) ? ch : [ch];
    const alreadyBilled = challanList.filter(c => c && (c.status === 'INVOICED' || c.billingStatus === 'INVOICED' || c.isBilled || Boolean(c.invoiceNo)));
    if (alreadyBilled.length > 0) {
      const details = alreadyBilled.map(c => `EDP-${c.challanNo}${c.invoiceNo ? ` (Invoice #${c.invoiceNo})` : ''}`).join(', ');
      triggerEliteAlert('Already Billed', `Cannot generate bill: The following challan(s) are already billed:\n${details}\n\nA delivery challan cannot be billed a 2nd time.`, 'warning');
      return;
    }
    if (onNavigateToBilling) {
      onNavigateToBilling(ch);
      return;
    }
    try {
      const mtr = parseFloat(ch.totalMtr || 0) || parseFloat(ch.pcs || 0) || 1;
      const party = ch.billTo || ch.partyName || 'Client';
      const defaultRate = '25';

      // Look up saved customer to map Contact Person Name, Business Name, Phone, GSTIN, Address
      let contactPersonName = party;
      let businessName = party;
      let phone = ch.phone || '';
      let gstin = ch.gstin || '';
      let billingAddress = ch.address || '';
      let customerId = null;

      try {
        const custRes = await api.getBillingCustomers();
        const customerList = (custRes && custRes.data && Array.isArray(custRes.data)) ? custRes.data : Array.isArray(custRes) ? custRes : [];
        const pLower = party.trim().toLowerCase();
        const matched = customerList.find(c => {
          const bLower = (c.businessName || '').trim().toLowerCase();
          const nLower = (c.name || '').trim().toLowerCase();
          return (bLower && bLower === pLower) ||
            (nLower && nLower === pLower) ||
            (bLower && (bLower.startsWith(pLower) || pLower.startsWith(bLower))) ||
            (nLower && (nLower.startsWith(pLower) || pLower.startsWith(nLower)));
        });
        if (matched) {
          contactPersonName = matched.name || party;
          businessName = matched.businessName || party;
          phone = matched.phone || phone;
          gstin = matched.gstin || gstin;
          billingAddress = matched.billingAddress || billingAddress;
          customerId = matched._id;
        }
      } catch (e) {
        console.warn('Customer lookup warning:', e);
      }

      // Dynamic Item Name mapping based on Panna (36", 44", 58")
      const pannaStr = String(ch.panna || '').trim();
      let itemName = 'DIGITAL PRINT JOB WORK 58"';
      if (pannaStr.includes('36')) {
        itemName = 'DIGITAL PRINT JOB WORK 36"';
      } else if (pannaStr.includes('44')) {
        itemName = 'DIGITAL PRINT JOB WORK 44"';
      } else if (pannaStr.includes('58')) {
        itemName = 'DIGITAL PRINT JOB WORK 58"';
      } else if (pannaStr) {
        itemName = `DIGITAL PRINT JOB WORK ${pannaStr.replace(/['"]/g, '')}"`;
      }

      const rateInput = window.prompt(
        `🧾 CREATE BILL / INVOICE FROM CHALLAN #EDP-${ch.challanNo}\n\nParty (Billed To): ${businessName} ${contactPersonName !== businessName ? `(${contactPersonName})` : ''}\nItem: ${itemName}\nFabric: ${ch.fabricName || 'Fabric'}\nTotal Meters: ${mtr.toFixed(2)} mtr\n\nEnter Rate per Meter (₹):`,
        defaultRate
      );

      if (rateInput === null) return;
      const unitPrice = parseFloat(rateInput);
      if (isNaN(unitPrice) || unitPrice < 0) {
        alert('Please enter a valid numeric rate per meter.');
        return;
      }

      const taxableAmount = Math.round((mtr * unitPrice) * 100) / 100;
      const taxRate = 18;
      const taxAmount = Math.round((taxableAmount * 0.18) * 100) / 100;
      const grandTotal = Math.round(taxableAmount + taxAmount);

      const payload = {
        customer: {
          customerId: customerId || undefined,
          name: contactPersonName,
          businessName: businessName,
          phone: phone,
          gstin: gstin,
          billingAddress: billingAddress,
          state: 'Gujarat',
          stateCode: '24'
        },
        partyName: businessName || contactPersonName,
        challanNo: `EDP-${ch.challanNo}`,
        ourChallanNo: `EDP-${ch.challanNo}`,
        jobNo: ch.jobNo || '',
        date: new Date().toISOString().split('T')[0],
        items: [{
          itemName: itemName,
          description: `${ch.fabricName || 'Fabric'} Delivery Challan #EDP-${ch.challanNo}${ch.jobNo ? ` | Job #${ch.jobNo}` : ''}${ch.designNo ? ` | Design: ${ch.designNo}` : ''}`,
          hsnCode: '998821',
          qty: mtr,
          unit: 'Meters',
          unitPrice: unitPrice,
          taxRate: taxRate,
          taxableAmount: taxableAmount,
          taxAmount: taxAmount,
          totalAmount: grandTotal
        }],
        subtotal: taxableAmount,
        subTotal: taxableAmount,
        taxRate: taxRate,
        totalTax: taxAmount,
        grandTotal: grandTotal,
        status: 'Unpaid',
        paymentStatus: 'Unpaid',
        notes: `Auto-generated from Delivery Challan #EDP-${ch.challanNo}`
      };

      const res = await api.createBillingInvoice(payload);
      if (res && res.success) {
        const invNo = res.data?.invoiceNo || '';
        triggerPushNotification('🧾 Tax Bill Created', `Invoice ${invNo} generated for Challan #EDP-${ch.challanNo} (Total: ₹${grandTotal.toLocaleString('en-IN')})!`, 'success');
        triggerGlobalDataRefresh('billing');
        const openBilling = await triggerEliteConfirm({
          title: 'Tax Bill Created',
          message: `Tax Bill "${invNo}" created successfully for ₹${grandTotal.toLocaleString('en-IN')}.\n\nOpen Billing & Invoicing to view/print it?`,
          confirmText: 'Open Billing',
          cancelText: 'Stay Here',
          type: 'success'
        });
        if (openBilling) {
          window.dispatchEvent(new CustomEvent('elite-navigate-tab', { detail: 'billing' }));
        }
      } else {
        triggerEliteAlert('Billing Error', res?.error || 'Failed to create bill', 'error');
      }
    } catch (err) {
      triggerEliteAlert('Billing Error', 'Error creating bill: ' + (err.message || err), 'error');
    }
  };

  // Stock Adjustment (SA) Helpers
  const handleSaFabricChange = (e) => {
    const fName = e.target.value;
    setSaForm(prev => ({ ...prev, fabricQuality: fName, lotNo: '' }));
    if (fName) {
      api.getFabricLotStock({ fabricQuality: fName }).then(res => {
        if (res && res.success) setSaAvailableLots(res.data || []);
      }).catch(() => { });
    } else {
      setSaAvailableLots([]);
    }
  };

  const addSaTpRow = () => {
    setSaForm(prev => ({
      ...prev,
      tpDetails: [...prev.tpDetails, { tpNo: prev.tpDetails.length + 1, tpMeter: '', lotNo: prev.lotNo || '' }]
    }));
  };

  const removeSaTpRow = (idx) => {
    setSaForm(prev => ({
      ...prev,
      tpDetails: prev.tpDetails.filter((_, i) => i !== idx).map((r, i) => ({ ...r, tpNo: i + 1 }))
    }));
  };

  const updateSaTpRow = (idx, field, val) => {
    setSaForm(prev => {
      const updated = [...prev.tpDetails];
      updated[idx] = { ...updated[idx], [field]: val };
      return { ...prev, tpDetails: updated };
    });
  };

  const handleEditSa = (sa) => {
    setEditingSa(sa);
    setSaForm({
      date: sa.date ? new Date(sa.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
      partyName: sa.partyName || '',
      vendorChallanNo: sa.vendorChallanNo || '',
      adjustmentType: sa.adjustmentType || 'RETURN_REJECTED',
      fabricQuality: sa.fabricQuality || '',
      panna: sa.panna || '',
      lotNo: sa.lotNo || '',
      reason: sa.reason || 'Fabric Return / Rejection',
      notes: sa.notes || '',
      tpDetails: sa.tpDetails && sa.tpDetails.length > 0 ? sa.tpDetails : [{ tpNo: 1, tpMeter: sa.totalMtr || '', lotNo: sa.lotNo || '' }]
    });
    if (sa.fabricQuality) {
      api.getFabricLotStock({ fabricQuality: sa.fabricQuality }).then(res => {
        if (res && res.success) setSaAvailableLots(res.data || []);
      }).catch(() => { });
    }
    setIsSaFormOpen(true);
  };

  const handleSaLotChange = (e) => {
    const selectedLotNo = e.target.value;
    const foundLot = saAvailableLots.find(l => String(l.lotNo) === String(selectedLotNo));

    let rawChallan = foundLot?.vendorChallanNo || '';
    const vName = foundLot?.vendorName || saForm.partyName || '';

    if (rawChallan && vName) {
      const shortName = getVendorShortForm(vName);
      if (shortName && !/^[A-Za-z0-9]{2,4}-/.test(rawChallan)) {
        rawChallan = `${shortName}-${rawChallan}`;
      }
    }

    setSaForm(prev => ({
      ...prev,
      lotNo: selectedLotNo,
      vendorChallanNo: rawChallan || prev.vendorChallanNo,
      partyName: prev.partyName || foundLot?.vendorName || ''
    }));
  };

  const handleCreateSaSubmit = async (e) => {
    e.preventDefault();
    if (!saForm.fabricQuality) {
      alert('Please select a Fabric Quality.');
      return;
    }
    const calculatedTotalMtr = saForm.tpDetails.reduce((sum, r) => sum + (parseFloat(r.tpMeter) || 0), 0);
    if (calculatedTotalMtr <= 0) {
      alert('Please enter return meters for at least one TP / Roll.');
      return;
    }
    setLoading(true);
    try {
      const payload = {
        ...saForm,
        totalMtr: calculatedTotalMtr,
        totalTp: saForm.tpDetails.length
      };

      let res;
      if (editingSa) {
        res = await api.updateStockAdjustment(editingSa._id, payload);
        triggerPushNotification('✏️ Stock Return Updated', `Stock Adjustment ${editingSa.saNo} updated successfully.`, 'success');
      } else {
        res = await api.createStockAdjustment(payload);
        triggerPushNotification('📦 Stock Return / Adjustment Saved', `Stock Adjustment ${res.data.saNo} recorded successfully.`, 'success');
      }

      setIsSaFormOpen(false);
      setEditingSa(null);
      setSaForm({
        date: new Date().toISOString().split('T')[0],
        partyName: '',
        vendorChallanNo: '',
        adjustmentType: 'RETURN_REJECTED',
        fabricQuality: '',
        panna: '',
        lotNo: '',
        reason: 'Fabric Return / Rejection',
        notes: '',
        tpDetails: [{ tpNo: 1, tpMeter: '', lotNo: '' }]
      });
      triggerGlobalDataRefresh('fabric');
      fetchData();
      fetchStockAdjustments();
    } catch (err) {
      alert('Failed to save Stock Adjustment: ' + err.message);
    } finally {
      setLoading(false);
      isSubmittingChallanRef.current = false;
    }
  };

  const handleDeleteSa = async () => {
    if (!saDeleteTarget) return;
    try {
      await api.deleteStockAdjustment(saDeleteTarget._id);
      setSaDeleteTarget(null);
      triggerGlobalDataRefresh('fabric');
      fetchData();
      fetchStockAdjustments();
    } catch (err) {
      alert('Failed to delete Stock Adjustment: ' + err.message);
    }
  };

  const handleDownloadSaPdf = async (id, saNo) => {
    try {
      await api.downloadStockAdjustmentPdf(id, saNo);
    } catch (err) {
      alert('Failed to download SA PDF: ' + err.message);
    }
  };

  const allInwardLots = transactions
    .filter(t => t.type === 'INWARD' && t.lotNo != null)
    .map(t => Number(t.lotNo))
    .filter(lot => !isNaN(lot));
  const maxLotNo = allInwardLots.length > 0 ? Math.max(...allInwardLots) : 0;
  const nextLotNo = maxLotNo + 1;

  // Filtered transaction lists
  const inwardTx = transactions.filter(t => {
    if (t.type !== 'INWARD') return false;
    if (inwardDateStart && t.date < inwardDateStart) return false;
    if (inwardDateEnd && t.date > inwardDateEnd + 'T23:59:59') return false;
    return matchSearchQuery(t, inwardSearch, ['fabricQuality', 'vendorName', 'challanNo', 'lotNo', 'notes']);
  }).sort((a, b) => {
    let valA = a[inwardSortBy];
    let valB = b[inwardSortBy];
    if (inwardSortBy === 'date') {
      valA = new Date(a.date);
      valB = new Date(b.date);
    }
    if (valA < valB) return inwardSortOrder === 'asc' ? -1 : 1;
    if (valA > valB) return inwardSortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  const outwardTx = transactions.filter(t => {
    if (t.type !== 'OUTWARD') return false;
    if (outwardDateStart && t.date < outwardDateStart) return false;
    if (outwardDateEnd && t.date > outwardDateEnd + 'T23:59:59') return false;
    return matchSearchQuery(t, outwardSearch, ['fabricQuality', 'partyName', 'jobNo', 'challanNo', 'lotNo', 'notes']);
  }).sort((a, b) => {
    let valA = a[outwardSortBy];
    let valB = b[outwardSortBy];
    if (outwardSortBy === 'date') {
      valA = new Date(a.date);
      valB = new Date(b.date);
    }
    if (valA < valB) return outwardSortOrder === 'asc' ? -1 : 1;
    if (valA > valB) return outwardSortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  const inputStyle = {
    width: '100%', padding: '0.5rem', borderRadius: '4px',
    border: '1px solid var(--border-light)', background: 'var(--nav-bg)',
    color: 'var(--text-primary)', boxSizing: 'border-box'
  };

  const labelStyle = {
    display: 'block', fontSize: '0.75rem', marginBottom: '0.3rem', fontWeight: 600
  };

  const tabs = [
    { id: 'dashboard', label: 'Stock Overview', icon: Database },
    { id: 'inward', label: 'Inward Register', icon: ArrowDownToLine },
    { id: 'lotwise', label: 'Lot Wise Details', icon: Layers },
    { id: 'lotTransfer', label: 'Lot Transfer', icon: ArrowRightLeft },
    { id: 'stockAdjustment', label: 'Stock Adjustment', icon: RefreshCw },
    { id: 'requirement', label: 'Fabric Requirements', icon: AlertTriangle },
  ];

  // Group all transactions by Lot No for Lot-Wise Management View
  const lotMap = new Map();
  const seenTxIds = new Set();
  transactions.forEach(t => {
    if (t.lotNo == null || t.lotNo === '') return;
    const txKey = t._id ? String(t._id) : `${t.type}-${t.challanNo || ''}-${t.lotNo}-${t.qty}-${t.date}`;
    if (seenTxIds.has(txKey)) return;
    seenTxIds.add(txKey);

    const lotNoKey = String(t.lotNo).trim();
    if (!lotMap.has(lotNoKey)) {
      lotMap.set(lotNoKey, {
        lotNo: lotNoKey,
        fabricQuality: t.fabricQuality || '',
        panna: t.panna || '58',
        vendorName: t.vendorName || '',
        vendorChallanNo: t.type === 'INWARD' ? (t.challanNo || '') : '',
        totalInward: 0,
        totalOutward: 0,
        inwardTxs: [],
        outwardTxs: [],
        firstDate: t.date
      });
    }
    const item = lotMap.get(lotNoKey);
    const qty = Number(t.qty || 0);

    if (t.type === 'INWARD') {
      item.totalInward += qty;
      if (t.challanNo) item.vendorChallanNo = t.challanNo;
      if (t.vendorName) item.vendorName = t.vendorName;
      if (t.fabricQuality) item.fabricQuality = t.fabricQuality;
      // Inward transaction defines the physical roll's true Panna width
      if (t.panna) item.panna = t.panna;
      item.inwardTxs.push(t);
    } else if (t.type === 'OUTWARD') {
      item.totalOutward += qty;
      item.outwardTxs.push(t);
      if (t.fabricQuality && !item.fabricQuality) item.fabricQuality = t.fabricQuality;
      if (t.panna && !item.panna) item.panna = t.panna;
      if (t.vendorName && !item.vendorName) item.vendorName = t.vendorName;
    }

    if (t.date) {
      if (!item.firstDate || new Date(t.date) < new Date(item.firstDate)) item.firstDate = t.date;
      if (!item.lastDate || new Date(t.date) > new Date(item.lastDate)) item.lastDate = t.date;
    }
  });

  const lotRecords = Array.from(lotMap.values()).map(l => {
    const rawStock = l.totalInward - l.totalOutward;
    // Real-Time Safeguard: Only positive stock between 0 and 5m (0 < rawStock <= 5) converts to 0! Negative stock (< 0) is preserved as true deficit.
    const netStock = (rawStock > 0 && rawStock <= 5.0) ? 0 : rawStock;
    return {
      ...l,
      currentStock: netStock
    };
  }).sort((a, b) => {
    const numA = parseInt(a.lotNo, 10);
    const numB = parseInt(b.lotNo, 10);
    if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
    return b.lotNo.localeCompare(a.lotNo);
  });

  const dateFilteredLots = React.useMemo(() => {
    if (!lotDateStart && !lotDateEnd) return lotRecords;

    return lotRecords.filter(l => {
      const hasMatchingInward = (l.inwardTxs || []).some(tx => {
        if (!tx.date) return false;
        const d = String(tx.date).slice(0, 10);
        if (lotDateStart && d < lotDateStart) return false;
        if (lotDateEnd && d > lotDateEnd) return false;
        return true;
      });

      const hasMatchingOutward = (l.outwardTxs || []).some(tx => {
        if (!tx.date) return false;
        const d = String(tx.date).slice(0, 10);
        if (lotDateStart && d < lotDateStart) return false;
        if (lotDateEnd && d > lotDateEnd) return false;
        return true;
      });

      return hasMatchingInward || hasMatchingOutward;
    });
  }, [lotRecords, lotDateStart, lotDateEnd]);

  const filteredLots = dateFilteredLots.filter(l => {
    if (lotFilters.status && lotFilters.status.length > 0) {
      const hasInStock = lotFilters.status.includes('InStock');
      const hasExhausted = lotFilters.status.includes('Exhausted');
      if (hasInStock && !hasExhausted && l.currentStock <= 0) return false;
      if (hasExhausted && !hasInStock && l.currentStock > 0) return false;
    } else if (lotStatusFilter !== 'All') {
      if (lotStatusFilter === 'InStock' && l.currentStock <= 0) return false;
      if (lotStatusFilter === 'Exhausted' && l.currentStock > 0) return false;
    }
    if (lotFilters.fabric && lotFilters.fabric.length > 0) {
      if (!lotFilters.fabric.includes(l.fabricQuality)) return false;
    }
    if (lotFilters.vendor && lotFilters.vendor.length > 0) {
      if (!lotFilters.vendor.includes(l.vendorName)) return false;
    }
    if (!lotSearch) return true;
    const s = lotSearch.toLowerCase();
    return String(l.lotNo).toLowerCase().includes(s) ||
      (l.fabricQuality || '').toLowerCase().includes(s) ||
      (l.vendorName || '').toLowerCase().includes(s) ||
      l.outwardTxs.some(ot => (ot.partyName || '').toLowerCase().includes(s) || (ot.jobNo || '').toLowerCase().includes(s));
  });

  const lotFilterCategories = React.useMemo(() => [
    {
      id: 'status',
      name: 'Stock Status',
      multi: true,
      options: [
        { value: 'InStock', label: 'In-Stock Only' },
        { value: 'Exhausted', label: 'Exhausted Only' }
      ]
    },
    {
      id: 'fabric',
      name: 'Fabric Quality',
      multi: true,
      options: Array.from(new Set(dateFilteredLots.map(l => l.fabricQuality).filter(Boolean))).sort().map(f => ({ value: f, label: f }))
    },
    {
      id: 'vendor',
      name: 'Vendor',
      multi: true,
      options: Array.from(new Set(dateFilteredLots.map(l => l.vendorName).filter(Boolean))).sort().map(v => ({ value: v, label: v }))
    }
  ], [dateFilteredLots]);

  const challanFilterCategories = React.useMemo(() => [
    {
      id: 'status',
      name: 'Status',
      multi: true,
      options: [
        { value: 'PENDING', label: 'Pending' },
        { value: 'INVOICED', label: 'Invoiced' }
      ]
    },
    {
      id: 'party',
      name: 'Party / Customer',
      multi: true,
      options: Array.from(new Set(challans.map(c => c.partyName || c.billTo).filter(Boolean))).sort().map(p => ({ value: p, label: p }))
    }
  ], [challans]);

  const availableTransferFabrics = React.useMemo(() => {
    const set = new Set();
    (fabricsList || []).forEach(f => {
      if (f) set.add(normalizeFabricName(f) || f);
    });
    (lotRecords || []).forEach(l => {
      const norm = normalizeFabricName(l.fabricQuality, l.panna);
      if (norm) set.add(norm);
      else if (l.fabricQuality) set.add(l.fabricQuality);
    });
    return Array.from(set).filter(Boolean).sort();
  }, [fabricsList, lotRecords]);

  const sourceLotOptions = React.useMemo(() => {
    return (lotRecords || [])
      .filter(l => matchesTransferFabric(l, transferForm.fabricQuality))
      .filter(l => l.currentStock > 0);
  }, [lotRecords, transferForm.fabricQuality]);

  const destLotOptions = React.useMemo(() => {
    const list = (lotRecords || [])
      .filter(l => matchesTransferFabric(l, transferForm.fabricQuality))
      .filter(l => String(l.lotNo) !== String(transferForm.sourceLotNo));
    return list.sort((a, b) => {
      if (a.currentStock < 0 && b.currentStock >= 0) return -1;
      if (a.currentStock >= 0 && b.currentStock < 0) return 1;
      return a.currentStock - b.currentStock;
    });
  }, [lotRecords, transferForm.fabricQuality, transferForm.sourceLotNo]);

  // Parse lot numbers from the comma-separated lotNo field
  const parseSelectedLots = (lotNoStr) => {
    if (!lotNoStr) return [];
    return String(lotNoStr)
      .split(/[,\s&]+/)
      .map(x => x.trim())
      .filter(Boolean);
  };

  const selectedLotsList = parseSelectedLots(challanForm.lotNo);

  // Calculate sum of available meters from the selected lots (searching both lotRecords and availableLots)
  const selectedLotsTotalStock = selectedLotsList.reduce((sum, lotNo) => {
    const lotStockItem = lotRecords.find(l => String(l.lotNo) === lotNo) || availableLots.find(l => String(l.lotNo) === lotNo);
    return sum + (lotStockItem ? (lotStockItem.currentStock || 0) : 0);
  }, 0);

  const activeJob = findMatchingJobCard(challanForm.jobNo);
  const jobMtrNeeded = activeJob ? parseFloat(activeJob.totalMtr) || 0 : 0;

  // Fusing department output metrics for the selected job card(s)
  const challanFusingStats = React.useMemo(() => {
    if (!challanForm.jobNo) return null;
    const rawTokens = parseJobNoTokens(challanForm.jobNo);
    const matched = [];
    const seenM = new Set();
    rawTokens.forEach(tok => {
      const m = findMatchingJobCard(tok);
      if (m && !seenM.has(m._id)) {
        seenM.add(m._id);
        matched.push(m);
      }
    });
    if (matched.length === 0) return null;

    let totalFresh = 0;
    let totalWest = 0;
    let totalFused = 0;
    let totalDelivered = 0;
    let hasAnyData = false;

    matched.forEach(j => {
      const fresh = parseFloat(j.freshMtr || 0);
      const waste = parseFloat(
        j.totalWastageMtr ||
        j.fabricWastageMtr ||
        ((parseFloat(j.fabricFaultMtr) || 0) +
          (parseFloat(j.fusingFaultMtr) || 0) +
          (parseFloat(j.printFaultMtr) || 0) +
          (parseFloat(j.genuineFaultMtr) || 0)) ||
        0
      );
      const fused = parseFloat(j.fusingMtr || 0);
      const delivered = parseFloat(j.deliveredMtr || 0);

      if (fresh > 0 || waste > 0 || fused > 0) {
        hasAnyData = true;
      }

      const calculatedItemTotal = (fresh > 0 || waste > 0) ? (fresh + waste) : fused;
      totalFresh += fresh > 0 ? fresh : (fused > 0 && waste === 0 ? fused : 0);
      totalWest += waste;
      totalFused += calculatedItemTotal;
      totalDelivered += delivered;
    });

    const editChallanPrevMtr = editingChallan
      ? (parseFloat(editingChallan.totalMtr) || parseFloat(editingChallan.pcs) || 0)
      : 0;
    const effectiveDelivered = Math.max(0, totalDelivered - editChallanPrevMtr);
    const availableMtr = Math.max(0, totalFresh - effectiveDelivered);

    return {
      hasData: hasAnyData,
      freshMtr: totalFresh,
      westMtr: totalWest,
      totalMtr: totalFused,
      deliveredMtr: totalDelivered,
      availableMtr,
      jobsCount: matched.length,
      jobLabels: matched.map(j => `#${j.jobNo}`).join(', ')
    };
  }, [challanForm.jobNo, inProgressJobCards, editingChallan]);

  // Specific list of Job Cards attached to current challan
  const challanSelectedJobs = React.useMemo(() => {
    if (!challanForm.jobNo) return [];
    const rawTokens = parseJobNoTokens(challanForm.jobNo);
    const seen = new Set();
    const result = [];
    for (const tok of rawTokens) {
      const matched = findMatchingJobCard(tok);
      const jNo = matched ? String(matched.jobNo) : tok;
      if (!seen.has(jNo.toUpperCase())) {
        seen.add(jNo.toUpperCase());
        const dNo = matched ? (matched.designNo || matched.designName || '') : '';
        const color = matched ? (matched.colors || matched.colourMatching || '') : '';
        result.push({
          jobNo: jNo,
          designNo: dNo,
          color,
          label: formatJobShortLabel(jNo, dNo),
          matched
        });
      }
    }
    return result;
  }, [challanForm.jobNo, inProgressJobCards]);

  // Per-Job dispatch allocation summary (tracks how many meters of each selected job are in TPs vs pending)
  const challanMultiJobAllocations = React.useMemo(
    () => computeMultiJobAllocations(challanSelectedJobs, challanForm.tpDetails, editingChallan),
    [challanSelectedJobs, challanForm.tpDetails, editingChallan]
  );

  // Proportional lot stock fulfillment calculation (including fusing waste & shortage)
  const challanStockFulfillment = React.useMemo(() => {
    if (selectedLotsList.length === 0) return null;
    const dispatchedMtr = challanTotalMtr > 0 ? challanTotalMtr : (parseFloat(challanForm.totalMtr) || 0);

    let proportionalWasteMtr = 0;
    if (challanFusingStats && challanFusingStats.freshMtr > 0 && challanFusingStats.westMtr > 0) {
      const baseFresh = challanFusingStats.freshMtr;
      const ratio = Math.min(1.0, dispatchedMtr / baseFresh);
      proportionalWasteMtr = parseFloat((ratio * challanFusingStats.westMtr).toFixed(2));
    }

    const fabricWithWasteMtr = dispatchedMtr + proportionalWasteMtr;
    let shortageMtrVal = 0;
    if (challanForm.shortageMode === 'mtr') {
      shortageMtrVal = parseFloat(challanForm.shortageMtr) || 0;
    } else if (challanForm.shortagePct !== '' && challanForm.shortagePct != null) {
      const p = parseFloat(challanForm.shortagePct) || 0;
      shortageMtrVal = (fabricWithWasteMtr * p) / 100;
    }
    const effectiveTakenMtr = fabricWithWasteMtr + shortageMtrVal;
    const hasStock = selectedLotsTotalStock > 0;
    const realPct = hasStock ? Math.round((effectiveTakenMtr / selectedLotsTotalStock) * 100) : (effectiveTakenMtr > 0 ? 999 : 0);
    const fillWidth = Math.min(100, realPct);
    const isOver = !editingChallan && effectiveTakenMtr > (selectedLotsTotalStock + 2.0);
    let balance = selectedLotsTotalStock - effectiveTakenMtr;
    if (Math.abs(balance) < 0.01) balance = 0;
    const deficit = isOver ? Math.abs(balance) : 0;

    return {
      dispatchedMtr,
      proportionalWasteMtr,
      fabricWithWasteMtr,
      shortageMtrVal,
      effectiveTakenMtr,
      hasStock,
      realPct,
      fillWidth,
      isOver,
      balance,
      deficit
    };
  }, [selectedLotsList, selectedLotsTotalStock, challanTotalMtr, challanForm.totalMtr, challanForm.shortageMode, challanForm.shortageMtr, challanForm.shortagePct, challanFusingStats, editingChallan]);

  return (
    <div className="fabric-container">
      {/* ── TIER 1: UNIFIED GLASS SCREEN HEADER ── */}
      {!onlyChallan && (
        <>
          <div className="glass-screen-header">
            <div className="glass-title-capsule">
              <Database size={20} color="#38bdf8" />
              <span style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.02em' }}>
                {department === 'stitching' ? 'Elite Stitching Fabric' : 'Fabric Management'}
              </span>
              <EntityBrandBadge entityId={department === 'stitching' ? 'stitching' : 'digital_print'} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setIsInwardOpen(true)}
                className="glass-btn-primary"
                style={{
                  background: 'linear-gradient(135deg, rgba(2, 132, 199, 0.9), rgba(37, 99, 235, 0.85))',
                  boxShadow: '0 4px 14px rgba(2, 132, 199, 0.35)',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.84rem',
                  padding: '0.55rem 1.1rem',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  cursor: 'pointer'
                }}
              >
                <PlusCircle size={15} /> Inward Fabric
              </button>
              <button
                type="button"
                onClick={() => setIsCombinedModalOpen(true)}
                className="glass-subtab-btn"
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.9rem', fontSize: '0.84rem' }}
              >
                <FileDown size={14} color="#38bdf8" /> PDF Report
              </button>
              <QuickActionMenu />
            </div>
          </div>

          {/* ── TIER 2: SUB-SCREENS BUTTONS ── */}
          <div className="glass-subtabs-bar" style={{ marginTop: '0.75rem' }}>
            {tabs.map(tab => {
              const TabIcon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`glass-subtab-btn ${isActive ? 'active' : ''}`}
                >
                  {TabIcon && <TabIcon size={14} />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* ── TIER 3: HORIZONTAL CALCULATION CARDS SCROLL TRACK ── */}
          <div className="glass-scroll-track" style={{ marginTop: '0.85rem' }}>
            <div className="glass-calc-card">
              <span className="glass-calc-title">All Fabric Qualities</span>
              <span className="glass-calc-value" style={{ color: '#ffffff' }}>{fabricStats.totalKinds}</span>
              <span className="glass-calc-sub">Catalog qualities (all)</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Total Received</span>
              <span className="glass-calc-value" style={{ color: '#34d399' }}>
                {fabricStats.totalInward.toFixed(1)} M
              </span>
              <span className="glass-calc-sub">All-time inward volume</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Total Dispatched</span>
              <span className="glass-calc-value" style={{ color: '#38bdf8' }}>
                {fabricStats.totalOutward.toFixed(1)} M
              </span>
              <span className="glass-calc-sub">All-time delivered</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Godown Balance</span>
              <span className="glass-calc-value" style={{ color: '#ffffff' }}>
                {fabricStats.netAvailable.toFixed(1)} M
              </span>
              <span className="glass-calc-sub">All-time net stock</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Low Stock (&le;50M)</span>
              <span className="glass-calc-value" style={{ color: '#fbbf24' }}>
                {fabricStats.lowStockCount}
              </span>
              <span className="glass-calc-sub">Qualities need restock</span>
            </div>

            <div className="glass-calc-card">
              <span className="glass-calc-title">Out of Stock</span>
              <span className="glass-calc-value" style={{ color: '#f87171' }}>
                {fabricStats.outOfStockCount}
              </span>
              <span className="glass-calc-sub">Qualities at 0 mtr</span>
            </div>
          </div>
        </>
      )}

      {error && <div style={{ color: 'red', padding: '1rem', background: '#ffebeb', borderRadius: '8px' }}>{error}</div>}

      {/* Main Content Area */}
      <div className={onlyChallan ? '' : 'glass-panel fabric-content-panel'}>

        {/* Dashboard Tab */}
        {activeTab === 'dashboard' && (
          <div>
            <div className="fabric-stock-header-row" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                <Layers size={20} color="var(--primary, #0284c7)" />
                <span>Current Fabric Stock</span>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: 'rgba(56, 189, 248, 0.14)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
                  {(stockDateStart || stockDateEnd) ? 'Filtered Period' : 'All Periods'}
                </span>
              </h2>

              <div className="fabric-filter-controls" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <DateRangePicker
                  preset={stockDatePreset}
                  onChange={({ preset: p, dateStart: ds, dateEnd: de }) => {
                    setStockDatePreset(p);
                    setStockDateStart(ds || '');
                    setStockDateEnd(de || '');
                  }}
                  customStart={customStockDateStart}
                  customEnd={customStockDateEnd}
                  onCustomChange={(s, e) => {
                    setCustomStockDateStart(s);
                    setCustomStockDateEnd(e);
                    setStockDateStart(s);
                    setStockDateEnd(e);
                  }}
                />

                <button
                  type="button"
                  onClick={handleDownloadStockPDF}
                  style={{
                    background: '#059669', color: '#ffffff', border: 'none',
                    padding: '0.45rem 1rem', borderRadius: '8px', fontWeight: 700,
                    fontSize: '0.82rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem',
                    boxShadow: '0 2px 6px rgba(5, 150, 105, 0.25)'
                  }}
                >
                  <Download size={15} /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const rows = [
                      ['Fabric Quality', 'Total Inward (m)', 'Total Outward (m)', 'System Stock (m)', 'Physical Count (m)', 'Variance (m)'],
                      ...(displayStock || []).map(i => [
                        `"${String(i.fabricQuality || '').replace(/"/g, '""')}"`,
                        Number(i.totalInward || 0).toFixed(2),
                        Number(i.totalOutward || 0).toFixed(2),
                        Number(i.currentStock || 0).toFixed(2),
                        '',
                        ''
                      ])
                    ].map(r => r.join(',')).join('\n');
                    const blob = new Blob([rows], { type: 'text/csv;charset=utf-8;' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `fabric-physical-reconciliation-${new Date().toISOString().slice(0, 10)}.csv`;
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  title="Export Physical vs System Stock Reconciliation Sheet"
                  style={{
                    background: 'rgba(14, 165, 233, 0.16)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.35)',
                    padding: '0.45rem 0.9rem', borderRadius: '8px', fontWeight: 700,
                    fontSize: '0.82rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem'
                  }}
                >
                  📋 Reconcile Sheet
                </button>

                <div className="fabric-sort-group" style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', background: 'rgba(255, 255, 255, 0.06)', padding: '3px 6px', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.14)', backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' }}>
                  <span style={{ fontSize: '0.74rem', color: 'rgba(255, 255, 255, 0.72)', fontWeight: 700, whiteSpace: 'nowrap', paddingRight: '2px' }}>Sort:</span>
                  <button
                    type="button"
                    onClick={() => setStockSortOrder('highToLow')}
                    style={{
                      padding: '0.3rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      border: stockSortOrder === 'highToLow' ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid transparent',
                      cursor: 'pointer',
                      background: stockSortOrder === 'highToLow' ? 'rgba(56, 189, 248, 0.22)' : 'transparent',
                      color: stockSortOrder === 'highToLow' ? '#38bdf8' : 'rgba(255, 255, 255, 0.7)',
                      boxShadow: stockSortOrder === 'highToLow' ? '0 2px 6px rgba(56, 189, 248, 0.25)' : 'none',
                      transition: 'all 0.15s'
                    }}
                  >
                    High to Low
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockSortOrder('lowToHigh')}
                    style={{
                      padding: '0.3rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      border: stockSortOrder === 'lowToHigh' ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid transparent',
                      cursor: 'pointer',
                      background: stockSortOrder === 'lowToHigh' ? 'rgba(56, 189, 248, 0.22)' : 'transparent',
                      color: stockSortOrder === 'lowToHigh' ? '#38bdf8' : 'rgba(255, 255, 255, 0.7)',
                      boxShadow: stockSortOrder === 'lowToHigh' ? '0 2px 6px rgba(56, 189, 248, 0.25)' : 'none',
                      transition: 'all 0.15s'
                    }}
                  >
                    Low to High
                  </button>
                  <button
                    type="button"
                    onClick={() => setStockSortOrder('nameAsc')}
                    style={{
                      padding: '0.3rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      borderRadius: '6px',
                      border: stockSortOrder === 'nameAsc' ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid transparent',
                      cursor: 'pointer',
                      background: stockSortOrder === 'nameAsc' ? 'rgba(56, 189, 248, 0.22)' : 'transparent',
                      color: stockSortOrder === 'nameAsc' ? '#38bdf8' : 'rgba(255, 255, 255, 0.7)',
                      boxShadow: stockSortOrder === 'nameAsc' ? '0 2px 6px rgba(56, 189, 248, 0.25)' : 'none',
                      transition: 'all 0.15s'
                    }}
                  >
                    Name (A-Z)
                  </button>
                </div>
              </div>
            </div>

            {/* Summary Bar & Yield Reconciliation */}
            {displayStock.length > 0 && (() => {
              const totalInward = displayStock.reduce((a, i) => a + (i.totalInward || 0), 0);
              const totalOutward = displayStock.reduce((a, i) => a + (i.totalOutward || 0), 0);
              const netAvailable = displayStock.reduce((a, i) => a + (i.currentStock || 0), 0);
              const lowStockItems = displayStock.filter(i => i.currentStock > 0 && i.currentStock <= 50);
              const outOfStockItems = displayStock.filter(i => i.currentStock <= 0);
              const deliveryYieldPct = totalInward > 0 ? ((totalOutward / totalInward) * 100).toFixed(1) : '0';

              return (
                <div style={{ marginBottom: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div style={{
                    padding: '1rem',
                    background: 'rgba(255, 255, 255, 0.08)',
                    backdropFilter: 'blur(16px)',
                    WebkitBackdropFilter: 'blur(16px)',
                    borderRadius: '12px',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))',
                    gap: '0.75rem',
                    border: '1px solid rgba(255, 255, 255, 0.14)',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.25)'
                  }}>
                    <div style={{ padding: '0.65rem 0.85rem', background: 'rgba(255, 255, 255, 0.06)', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                      <span style={{ color: 'rgba(255, 255, 255, 0.72)', fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 800, letterSpacing: '0.5px' }}>
                        {(stockDateStart || stockDateEnd) ? 'Filtered Fabrics' : 'Shown Fabrics'}
                      </span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#ffffff', marginTop: '3px' }}>{displayStock.length}</div>
                    </div>
                    <div style={{ padding: '0.65rem 0.85rem', background: 'rgba(52, 211, 153, 0.14)', borderRadius: '10px', border: '1px solid rgba(52, 211, 153, 0.35)' }}>
                      <span style={{ color: '#34d399', fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 800, letterSpacing: '0.5px' }}>Total Received</span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#34d399', marginTop: '3px' }}>{totalInward.toFixed(2)} <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>mtr</span></div>
                    </div>
                    <div style={{ padding: '0.65rem 0.85rem', background: 'rgba(248, 113, 113, 0.14)', borderRadius: '10px', border: '1px solid rgba(248, 113, 113, 0.35)' }}>
                      <span style={{ color: '#f87171', fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 800, letterSpacing: '0.5px' }}>Total Used</span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#f87171', marginTop: '3px' }}>{totalOutward.toFixed(2)} <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>mtr</span></div>
                    </div>
                    <div style={{ padding: '0.65rem 0.85rem', background: 'rgba(56, 189, 248, 0.14)', borderRadius: '10px', border: '1px solid rgba(56, 189, 248, 0.35)' }}>
                      <span style={{ color: '#38bdf8', fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 800, letterSpacing: '0.5px' }}>Net Available</span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#38bdf8', marginTop: '3px' }}>{netAvailable.toFixed(2)} <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>mtr</span></div>
                    </div>
                    <div style={{ padding: '0.65rem 0.85rem', background: 'rgba(45, 212, 191, 0.14)', borderRadius: '10px', border: '1px solid rgba(45, 212, 191, 0.35)' }}>
                      <span style={{ color: '#2dd4bf', fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 800, letterSpacing: '0.5px' }}>Dispatched Yield</span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#2dd4bf', marginTop: '3px' }}>{deliveryYieldPct}%</div>
                    </div>
                    <div style={{ padding: '0.65rem 0.85rem', background: lowStockItems.length + outOfStockItems.length > 0 ? 'rgba(244, 63, 94, 0.14)' : 'rgba(52, 211, 153, 0.14)', borderRadius: '10px', border: `1px solid ${lowStockItems.length + outOfStockItems.length > 0 ? 'rgba(244, 63, 94, 0.35)' : 'rgba(52, 211, 153, 0.35)'}` }}>
                      <span style={{ color: lowStockItems.length + outOfStockItems.length > 0 ? '#fb7185' : '#34d399', fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 800, letterSpacing: '0.5px' }}>Low Stock Alert</span>
                      <div style={{ fontSize: '1.3rem', fontWeight: 800, color: lowStockItems.length + outOfStockItems.length > 0 ? '#fb7185' : '#34d399', marginTop: '3px' }}>{lowStockItems.length + outOfStockItems.length} Qualities</div>
                    </div>
                  </div>

                  {/* Critical Low Stock Warning Banner */}
                  {(lowStockItems.length > 0 || outOfStockItems.length > 0) && (
                    <div style={{ padding: '0.85rem 1.1rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.18)', border: '1px solid rgba(239, 68, 68, 0.38)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', display: 'flex', alignItems: 'flex-start', gap: '0.75rem', boxShadow: '0 4px 16px rgba(0,0,0,0.25)' }}>
                      <AlertTriangle size={18} color="#f87171" style={{ flexShrink: 0, marginTop: '2px' }} />
                      <div style={{ flex: 1, minWidth: 200, fontSize: '0.82rem', color: '#fca5a5', lineHeight: 1.5 }}>
                        <strong style={{ color: '#ffffff' }}>⚠️ Critical Stock Alert:</strong> {outOfStockItems.length > 0 && <span><strong>{outOfStockItems.length}</strong> out-of-stock quality ({outOfStockItems.slice(0, 3).map(x => x.fabricQuality).join(', ')})</span>} {lowStockItems.length > 0 && <span>• <strong>{lowStockItems.length}</strong> low-stock (&le;50m) qualities. Notify client partners to dispatch grey fabric for upcoming job cards.</span>}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Fabric Quality Cards with Panna breakdown */}
            {loading && displayStock.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {[...Array(4)].map((_, i) => (
                  <div key={i} style={{ padding: '1.25rem', background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', animation: 'pulse 1.5s infinite' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      <div style={{ width: '160px', height: '16px', background: '#e2e8f0', borderRadius: '4px' }} />
                      <div style={{ width: '220px', height: '12px', background: '#f1f5f9', borderRadius: '4px' }} />
                    </div>
                    <div style={{ width: '80px', height: '28px', background: '#e2e8f0', borderRadius: '6px' }} />
                  </div>
                ))}
              </div>
            ) : displayStock.length === 0 && !loading ? (
              <p style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>No stock data found.</p>
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {[...displayStock].sort((a, b) => {
                const stockA = Number(a.currentStock || 0);
                const stockB = Number(b.currentStock || 0);
                if (stockSortOrder === 'highToLow') return stockB - stockA;
                if (stockSortOrder === 'lowToHigh') return stockA - stockB;
                return String(a.fabricQuality || '').localeCompare(String(b.fabricQuality || ''));
              }).map((item, idx) => {
                const isLow = item.currentStock <= 50;
                const isEmpty = item.currentStock <= 0;
                const isExpanded = expandedFabric === item.fabricQuality;
                // Get panna-wise rows for this fabric
                const pannaRows = pannaStock.filter(p =>
                  p.fabricQuality.toLowerCase().trim() === item.fabricQuality.toLowerCase().trim()
                );
                return (
                  <div key={idx} style={{
                    background: isEmpty ? '#fef2f2' : isLow ? '#fffbeb' : '#ffffff',
                    border: `1px solid ${isEmpty ? '#fecaca' : isLow ? '#fde68a' : '#e2e8f0'}`,
                    borderRadius: '12px',
                    boxShadow: '0 2px 6px rgba(0,0,0,0.03)',
                    overflow: 'hidden'
                  }}>
                    {/* Header row */}
                    <div
                      onClick={() => setExpandedFabric(isExpanded ? null : item.fabricQuality)}
                      style={{ display: 'flex', alignItems: 'center', padding: '0.9rem 1.1rem', cursor: 'pointer', gap: '0.75rem', flexWrap: 'wrap' }}
                    >
                      <div style={{ flex: 1, minWidth: '180px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>{item.fabricQuality}</span>
                          {isLow && !isEmpty && (
                            <span style={{ fontSize: '0.65rem', background: '#fef3c7', color: '#92400e', border: '1px solid #fde68a', borderRadius: '4px', padding: '2px 6px', fontWeight: 800 }}>LOW</span>
                          )}
                          {isEmpty && (
                            <span style={{ fontSize: '0.65rem', background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca', borderRadius: '4px', padding: '2px 6px', fontWeight: 800 }}>EMPTY</span>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: '0.85rem', marginTop: '0.35rem', fontSize: '0.75rem', color: '#64748b', flexWrap: 'wrap' }}>
                          <span>In: <strong style={{ color: '#16a34a' }}>{Number(item.totalInward || 0).toFixed(2)} mtr</strong></span>
                          <span>Out: <strong style={{ color: '#dc2626' }}>{Number(item.freshOutward || (item.totalOutward - (item.totalShortage || 0)) || item.totalOutward).toFixed(2)} mtr</strong></span>
                          {item.totalShortage > 0 && (
                            <span>Shortage: <strong style={{ color: '#d97706' }}>+{Number(item.totalShortage).toFixed(2)} mtr</strong></span>
                          )}
                          <span>Net Out: <strong style={{ color: '#b91c1c' }}>{Number(item.totalOutward || 0).toFixed(2)} mtr</strong></span>
                          {pannaRows.length > 0 && (
                            <span style={{ background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px', color: '#475569' }}>
                              {pannaRows.length} width{pannaRows.length !== 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginLeft: 'auto' }}>
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: isEmpty ? '#dc2626' : isLow ? '#d97706' : '#0284c7' }}>
                            {Number(item.currentStock || 0).toFixed(2)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '-3px' }}>mtr available</div>
                        </div>
                        <div style={{ color: '#94a3b8' }}>
                          {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                        </div>
                      </div>
                    </div>

                    {/* Panna-wise breakdown (collapsible) */}
                    {isExpanded && pannaRows.length > 0 && (
                      <div style={{ borderTop: '1px solid #f1f5f9', padding: '0.5rem 1rem 1rem' }}>
                        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                          <table style={{ width: '100%', minWidth: '380px', borderCollapse: 'collapse', marginTop: '0.5rem', fontSize: '0.82rem' }}>
                            <thead>
                              <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                                <th style={{ textAlign: 'left', padding: '0.45rem 0.5rem', color: '#64748b', fontWeight: 700 }}>Panna (Width)</th>
                                <th style={{ textAlign: 'right', padding: '0.45rem 0.5rem', color: '#64748b', fontWeight: 700 }}>Inward (mtr)</th>
                                <th style={{ textAlign: 'right', padding: '0.45rem 0.5rem', color: '#64748b', fontWeight: 700 }}>Outward (mtr)</th>
                                <th style={{ textAlign: 'right', padding: '0.45rem 0.5rem', color: '#64748b', fontWeight: 700 }}>Available (mtr)</th>
                                <th style={{ textAlign: 'center', padding: '0.45rem 0.5rem', color: '#64748b', fontWeight: 700 }}>Lots</th>
                              </tr>
                            </thead>
                            <tbody>
                              {pannaRows.map((p, pi) => {
                                const rowIsLow = p.currentStock <= 50;
                                const rowIsEmpty = p.currentStock <= 0;
                                return (
                                  <tr key={pi} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                    <td style={{ padding: '0.5rem 0.5rem', fontWeight: 700 }}>
                                      <span style={{ background: '#f8fafc', border: '1px solid #e2e8f0', color: '#0f172a', borderRadius: '4px', padding: '2px 8px', fontSize: '0.78rem' }}>
                                        {p.panna && p.panna !== 'Unknown' ? String(p.panna).replace(/['"]/g, '') : '—'}
                                      </span>
                                    </td>
                                    <td style={{ textAlign: 'right', padding: '0.5rem', color: '#16a34a', fontWeight: 700 }}>+{Number(p.totalInward || 0).toFixed(2)}</td>
                                    <td style={{ textAlign: 'right', padding: '0.5rem', color: '#dc2626', fontWeight: 700 }}>-{Number(p.totalOutward || 0).toFixed(2)}</td>
                                    <td style={{ textAlign: 'right', padding: '0.5rem', fontWeight: 800, color: rowIsEmpty ? '#dc2626' : rowIsLow ? '#d97706' : '#0284c7' }}>
                                      {Number(p.currentStock || 0).toFixed(2)}
                                    </td>
                                    <td style={{ textAlign: 'center', padding: '0.5rem' }}>
                                      <span style={{ background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '20px', padding: '2px 8px', fontSize: '0.75rem', fontWeight: 700 }}>{p.lotCount}</span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                    {isExpanded && pannaRows.length === 0 && (
                      <div style={{ padding: '0.75rem 1.2rem 1rem', color: 'var(--text-muted)', fontSize: '0.85rem', borderTop: '1px solid var(--border-light)' }}>
                        No panna-wise breakdown available. Set Panna when adding Inward.
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Lot-Wise Management Tab */}
        {activeTab === 'lotwise' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', margin: 0 }}>
                  <Layers size={22} color="var(--primary)" />
                  Lot Wise Details
                </h2>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Track inward receipts, outward dispatches, and net available stock for every fabric lot.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {isAdmin && (
                  <button
                    onClick={handleAutoLotTransfer}
                    disabled={autoTransferLoading}
                    className="btn-primary"
                    style={{ gap: '0.4rem', padding: '0.5rem 1rem', fontSize: '0.85rem', background: 'linear-gradient(135deg, #059669 0%, #047857 100%)', border: 'none' }}
                    title="Auto-rebalance negative lots using matching Fabric Quality, Panna, and Vendor"
                  >
                    <RefreshCw size={16} className={autoTransferLoading ? 'spin-loader' : ''} />
                    {autoTransferLoading ? 'Rebalancing...' : '⚡ Auto-Rebalance All Deficits'}
                  </button>
                )}

                <button
                  onClick={async () => {
                    try {
                      setLotPdfLoading(true);
                      await api.downloadFabricLotWisePdf(
                        lotDateStart,
                        lotDateEnd,
                        `Fabric_LotWise_Management_Report_${lotDateStart || 'all'}_to_${lotDateEnd || 'all'}.pdf`
                      );
                    } catch (err) {
                      alert('Failed to download Lot Report PDF: ' + err.message);
                    } finally {
                      setLotPdfLoading(false);
                    }
                  }}
                  disabled={lotPdfLoading}
                  className="btn-primary"
                  style={{ gap: '0.4rem', padding: '0.5rem 1rem', fontSize: '0.85rem', background: 'linear-gradient(135deg, #7c3aed 0%, #4c1d95 100%)', border: 'none' }}
                >
                  <FileDown size={16} className={lotPdfLoading ? 'spin-loader' : ''} />
                  {lotPdfLoading ? 'Generating PDF...' : 'Download Lot Report (PDF)'}
                </button>
              </div>
            </div>

            {/* Lot Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
              <div style={{ padding: '1rem', background: 'rgba(255,255,255,0.04)', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>
                  Total Lots Tracked {(lotDateStart || lotDateEnd) ? '(Filtered)' : ''}
                </span>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.2rem', color: 'var(--text-primary)' }}>{dateFilteredLots.length}</div>
              </div>
              <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.06)', borderRadius: '8px', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                <span style={{ color: 'var(--success)', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>In-Stock Lots</span>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.2rem', color: 'var(--success)' }}>
                  {dateFilteredLots.filter(l => l.currentStock > 0).length}
                </div>
              </div>
              <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.06)', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                <span style={{ color: '#f87171', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>Exhausted / Deficit Lots</span>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.2rem', color: '#ef4444' }}>
                  {dateFilteredLots.filter(l => l.currentStock <= 0).length}
                </div>
              </div>
              <div style={{ padding: '1rem', background: 'rgba(56, 189, 248, 0.06)', borderRadius: '8px', border: '1px solid rgba(56, 189, 248, 0.2)' }}>
                <span style={{ color: '#38bdf8', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>Positive Lot Stock (Gross)</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '0.2rem', color: '#38bdf8' }}>
                  {Number(dateFilteredLots.reduce((acc, l) => acc + Math.max(0, l.currentStock), 0)).toFixed(2)} <span style={{ fontSize: '0.75rem' }}>mtr</span>
                </div>
              </div>
              <div style={{ padding: '1rem', background: 'rgba(167, 139, 250, 0.06)', borderRadius: '8px', border: '1px solid rgba(167, 139, 250, 0.2)' }}>
                <span style={{ color: '#c4b5fd', fontSize: '0.75rem', textTransform: 'uppercase', fontWeight: 600 }}>Net Available Stock</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, marginTop: '0.2rem', color: '#c4b5fd' }}>
                  {Number(dateFilteredLots.reduce((acc, l) => acc + (l.currentStock || 0), 0)).toFixed(2)} <span style={{ fontSize: '0.75rem' }}>mtr</span>
                </div>
              </div>
            </div>

            {/* Filter Bar */}
            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '0.6rem', flex: 1, minWidth: '280px', flexWrap: 'wrap', alignItems: 'center' }}>
                <div style={{ position: 'relative', flex: 1, minWidth: '190px' }}>
                  <Search size={15} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder="Search Lot #, Fabric Quality, Vendor, or Party Name..."
                    value={lotSearch}
                    onChange={e => setLotSearch(e.target.value)}
                    style={{ width: '100%', paddingLeft: '2.2rem', paddingRight: '0.75rem', paddingTop: '0.45rem', paddingBottom: '0.45rem', fontSize: '0.85rem' }}
                  />
                  {lotSearch && (
                    <X size={14} onClick={() => setLotSearch('')} style={{ position: 'absolute', right: '0.65rem', top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', color: 'var(--text-muted)' }} />
                  )}
                </div>

                <UnifiedFilterPopover
                  categories={lotFilterCategories}
                  activeFilters={lotFilters}
                  onChange={setLotFilters}
                  placeholder="Filters"
                />

                <DateRangePicker
                  preset={lotDatePreset}
                  onChange={({ preset: p, dateStart: ds, dateEnd: de }) => {
                    setLotDatePreset(p);
                    setLotDateStart(ds || '');
                    setLotDateEnd(de || '');
                  }}
                  customStart={customLotDateStart}
                  customEnd={customLotDateEnd}
                  onCustomChange={(s, e) => {
                    setCustomLotDateStart(s);
                    setCustomLotDateEnd(e);
                    setLotDateStart(s);
                    setLotDateEnd(e);
                  }}
                />

                {(lotDateStart || lotDateEnd || lotDatePreset !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setLotDatePreset('all');
                      setLotDateStart('');
                      setLotDateEnd('');
                      setCustomLotDateStart('');
                      setCustomLotDateEnd('');
                    }}
                    style={{
                      background: 'rgba(239, 68, 68, 0.1)',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      color: '#ef4444',
                      borderRadius: '8px',
                      padding: '0.45rem 0.65rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem'
                    }}
                    title="Reset Date Filter to All Time"
                  >
                    <X size={13} /> Clear Date
                  </button>
                )}
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Showing <strong>{filteredLots.length}</strong> of <strong>{dateFilteredLots.length}</strong> lots
                {(lotDateStart || lotDateEnd) && ` (filtered from ${lotRecords.length})`}
              </div>
            </div>

            {/* Lot Cards List */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {filteredLots.map(lot => {
                const isExpanded = expandedLotNo === lot.lotNo;
                const isLow = lot.currentStock <= 50 && lot.currentStock > 0;
                const isEmpty = lot.currentStock <= 0;
                const statusLabel = isEmpty ? 'EXHAUSTED' : isLow ? 'LOW STOCK' : 'IN STOCK';
                const statusBg = isEmpty ? 'rgba(239,68,68,0.12)' : isLow ? 'rgba(245,158,11,0.12)' : 'rgba(16,185,129,0.12)';
                const statusBorder = isEmpty ? 'rgba(239,68,68,0.3)' : isLow ? 'rgba(245,158,11,0.3)' : 'rgba(16,185,129,0.3)';
                const statusColor = isEmpty ? '#ef4444' : isLow ? '#f59e0b' : 'var(--success)';

                return (
                  <div
                    key={lot.lotNo}
                    style={{
                      background: 'rgba(255,255,255,0.02)',
                      border: isExpanded ? '1px solid var(--primary)' : '1px solid var(--border-light)',
                      borderRadius: '8px',
                      overflow: 'hidden',
                      transition: 'all 0.2s ease'
                    }}
                  >
                    {/* Header Summary Row */}
                    <div
                      onClick={() => setExpandedLotNo(isExpanded ? null : lot.lotNo)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.9rem 1.25rem',
                        cursor: 'pointer',
                        background: isExpanded ? 'rgba(124, 58, 237, 0.05)' : 'transparent',
                        flexWrap: 'wrap',
                        gap: '1rem'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', minWidth: '220px' }}>
                        <span style={{
                          background: 'linear-gradient(135deg, var(--primary) 0%, #4c1d95 100%)',
                          color: '#ffffff',
                          fontWeight: 800,
                          fontSize: '0.9rem',
                          padding: '4px 12px',
                          borderRadius: '6px',
                          boxShadow: '0 2px 6px rgba(0,0,0,0.2)'
                        }}>
                          Lot #{lot.lotNo}
                        </span>

                        <div>
                          <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                            {lot.fabricQuality || 'Unspecified Fabric'}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'flex', gap: '0.75rem', marginTop: '2px' }}>
                            <span>Panna: <strong>{String(lot.panna || '').replace(/['"]/g, '')}"</strong></span>
                            {lot.vendorName && <span>Vendor: <strong>{lot.vendorName}</strong></span>}
                            {lot.vendorChallanNo && <span>Vendor Ch: <strong>{lot.vendorChallanNo}</strong></span>}
                          </div>
                        </div>
                      </div>

                      {/* Stock Totals & Status */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
                        <div style={{ textAlign: 'right', fontSize: '0.82rem' }}>
                          <div style={{ color: 'var(--success)', fontWeight: 600 }}>Inward: +{Number(lot.totalInward || 0).toFixed(2)} mtr</div>
                          <div style={{ color: 'var(--danger)', fontWeight: 600 }}>Outward: -{Number(lot.totalOutward || 0).toFixed(2)} mtr</div>
                        </div>

                        <div style={{ textAlign: 'right', minWidth: '130px' }}>
                          <div style={{ fontSize: '1.3rem', fontWeight: 800, color: statusColor }}>
                            {Number(lot.currentStock || 0).toFixed(2)} <span style={{ fontSize: '0.75rem' }}>mtr</span>
                          </div>
                          <span style={{
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            color: statusColor,
                            background: statusBg,
                            border: `1px solid ${statusBorder}`,
                            padding: '2px 8px',
                            borderRadius: '10px',
                            display: 'inline-block',
                            marginTop: '2px'
                          }}>
                            {statusLabel}
                          </span>
                          {lot.totalInward > 0 && (() => {
                            const usagePct = Math.min(100, Math.round(((lot.totalOutward || 0) / lot.totalInward) * 100));
                            const pColor = usagePct >= 100 ? '#ef4444' : usagePct >= 85 ? '#f59e0b' : '#10b981';
                            return (
                              <div style={{ marginTop: '5px', width: '120px' }} title={`Dispatched: ${(lot.totalOutward || 0).toFixed(1)}m of ${lot.totalInward.toFixed(1)}m Inward (${usagePct}% used)`}>
                                <div style={{ width: '100%', height: '6px', background: '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                                  <div style={{ width: `${usagePct}%`, height: '100%', background: pColor, borderRadius: '3px', transition: 'width 0.3s ease' }} />
                                </div>
                                <div style={{ fontSize: '0.65rem', color: '#64748b', marginTop: '1px', textAlign: 'center', fontWeight: 600 }}>
                                  {usagePct}% Dispatched
                                </div>
                              </div>
                            );
                          })()}
                        </div>

                        {lot.currentStock < 0 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openQuickTransfer(lot);
                            }}
                            className="btn-primary"
                            style={{
                              background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
                              color: '#ffffff',
                              fontSize: '0.78rem',
                              padding: '0.35rem 0.75rem',
                              gap: '0.35rem',
                              border: 'none',
                              boxShadow: '0 2px 6px rgba(220,38,38,0.3)',
                              flexShrink: 0
                            }}
                            title="Transfer stock from another lot to clear this negative deficit"
                          >
                            <ArrowRightLeft size={14} /> Clear Deficit ({Math.abs(lot.currentStock).toFixed(2)}m)
                          </button>
                        )}

                        {/* Download Single Lot PDF Button */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadSingleLotPdf(lot);
                          }}
                          disabled={lotDownloadingNo === lot.lotNo}
                          className="btn-secondary"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            padding: '0.35rem 0.7rem',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            borderRadius: '6px',
                            background: 'rgba(56, 189, 248, 0.1)',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            color: '#38bdf8',
                            cursor: 'pointer',
                            flexShrink: 0
                          }}
                          title={`Download Inward & Outward Statement PDF for Lot #${lot.lotNo}`}
                        >
                          <FileDown size={14} className={lotDownloadingNo === lot.lotNo ? 'spin-loader' : ''} />
                          <span>{lotDownloadingNo === lot.lotNo ? 'PDF...' : 'PDF'}</span>
                        </button>

                        <button
                          className="btn-icon"
                          style={{ padding: '0.35rem', color: 'var(--text-muted)' }}
                          title={isExpanded ? 'Collapse History' : 'View Inward & Outward Breakdown'}
                        >
                          {isExpanded ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                        </button>
                      </div>
                    </div>

                    {/* Detailed History Breakdown Drawer */}
                    {isExpanded && (
                      <div style={{ borderTop: '1px solid var(--border-light)', padding: '1.25rem', background: 'rgba(0,0,0,0.15)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                          <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            Detailed breakdown of all receipts and dispatches for <strong>Lot #{lot.lotNo}</strong>
                          </div>
                          <button
                            onClick={() => handleDownloadSingleLotPdf(lot)}
                            disabled={lotDownloadingNo === lot.lotNo}
                            className="btn-secondary"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              padding: '0.4rem 0.9rem',
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              borderRadius: '6px',
                              background: 'rgba(56, 189, 248, 0.12)',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                              color: '#38bdf8',
                              cursor: 'pointer'
                            }}
                            title={`Download full PDF statement for Lot #${lot.lotNo}`}
                          >
                            <FileDown size={15} className={lotDownloadingNo === lot.lotNo ? 'spin-loader' : ''} />
                            <span>{lotDownloadingNo === lot.lotNo ? 'Generating PDF...' : `Download Lot #${lot.lotNo} Statement (PDF)`}</span>
                          </button>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>

                          {/* Inward Transactions Box */}
                          <div style={{ background: 'rgba(16, 185, 129, 0.03)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: '8px', padding: '1rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                              <h4 style={{ margin: 0, fontSize: '0.88rem', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                <ArrowDownToLine size={16} /> Inward Receipts ({lot.inwardTxs.length})
                              </h4>
                              <span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--success)' }}>
                                Total: +{Number(lot.totalInward || 0).toFixed(2)} mtr
                              </span>
                            </div>

                            {lot.inwardTxs.length === 0 ? (
                              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>No inward transactions logged.</div>
                            ) : (
                              <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse' }}>
                                  <thead>
                                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: 'var(--text-muted)', textAlign: 'left' }}>
                                      <th style={{ padding: '0.35rem' }}>Date</th>
                                      <th style={{ padding: '0.35rem' }}>Vendor</th>
                                      <th style={{ padding: '0.35rem' }}>Challan</th>
                                      <th style={{ padding: '0.35rem', textAlign: 'right' }}>Qty (mtr)</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {lot.inwardTxs.map((inTx, iIdx) => {
                                      const isLotTransferIn = Boolean(
                                        inTx.notes && (
                                          /Lot Transfer/i.test(inTx.notes) ||
                                          /Auto Lot.*Rebalance/i.test(inTx.notes) ||
                                          /\[Ref:\s*LT-/i.test(inTx.notes)
                                        )
                                      );
                                      const srcLotMatch = inTx.notes && (
                                        inTx.notes.match(/(?:from Lot|Lot #(\d+)\s*->)\s*#?\s*(\d+)/i) ||
                                        inTx.notes.match(/Lot #(\d+)\s*->/i)
                                      );
                                      const srcLotNum = srcLotMatch ? (srcLotMatch[1] || srcLotMatch[2]) : (inTx.partyName?.match(/Lot #(\d+)/i)?.[1] || inTx.vendorName?.match(/Lot #(\d+)/i)?.[1] || null);
                                      const inRefIdMatch = inTx.notes && inTx.notes.match(/\[Ref:\s*([^\]]+)\]/i);
                                      const inRefId = inRefIdMatch ? inRefIdMatch[1] : null;

                                      let inTransferReason = '';
                                      if (isLotTransferIn && inTx.notes) {
                                        const noteParts = inTx.notes.split('|');
                                        if (noteParts.length > 1) {
                                          inTransferReason = noteParts.slice(1).join(' • ').replace(/\[Ref:\s*[^\]]+\]/i, '').trim();
                                        }
                                      }

                                      const displayInChallan = inTx.challanNo || inRefId || (isLotTransferIn && srcLotNum ? `LT-#${srcLotNum}` : '—');
                                      const matchedSrcLot = srcLotNum ? lotRecords.find(l => String(l.lotNo) === String(srcLotNum)) : null;
                                      const srcChallan = matchedSrcLot?.vendorChallanNo || matchedSrcLot?.inwardTxs?.find(i => i.challanNo && !String(i.challanNo).startsWith('LT-'))?.challanNo || '';
                                      const srcChallanStr = srcChallan ? ` (${srcChallan})` : '';

                                      const displayVendor = isLotTransferIn
                                        ? (inTx.partyName && inTx.partyName.includes('(')
                                          ? inTx.partyName
                                          : (inTx.vendorName && inTx.vendorName.includes('(')
                                            ? inTx.vendorName
                                            : (srcLotNum ? `Lot #${srcLotNum}${srcChallanStr}` : 'Lot Transfer')))
                                        : (inTx.vendorName || inTx.partyName || matchedSrcLot?.vendorName || lot.vendorName || '—');

                                      return (
                                        <tr key={inTx._id || iIdx} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                          <td style={{ padding: '0.35rem' }}>{formatDateDDMMYYYY(inTx.date)}</td>
                                          <td style={{ padding: '0.35rem' }}>
                                            <div style={{ fontWeight: 700, color: isLotTransferIn ? '#10b981' : 'var(--text-primary)' }}>{displayVendor}</div>
                                            {isLotTransferIn && (
                                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '2px', fontSize: '0.68rem', color: '#10b981', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.25)', padding: '1px 5px', borderRadius: '4px', fontWeight: 600 }}>
                                                <ArrowRightLeft size={10} /> Transfer In
                                              </div>
                                            )}
                                          </td>
                                          <td style={{ padding: '0.35rem' }}>
                                            <div style={{ fontWeight: 600, color: isLotTransferIn ? '#a78bfa' : 'inherit' }}>{displayInChallan}</div>
                                            {isLotTransferIn && inTransferReason && (
                                              <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: '1px', lineHeight: 1.2 }}>
                                                {inTransferReason}
                                              </div>
                                            )}
                                          </td>
                                          <td style={{ padding: '0.35rem', textAlign: 'right', fontWeight: 700, color: 'var(--success)' }}>
                                            +{Number(inTx.qty || 0).toFixed(2)}
                                            {isLotTransferIn && (
                                              <span style={{ fontSize: '0.65rem', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', padding: '1px 5px', borderRadius: '4px', marginLeft: '4px', border: '1px solid rgba(16, 185, 129, 0.3)', fontWeight: 600 }}>Transfer</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>

                          {/* Outward Dispatches Box */}
                          <div style={{ background: 'rgba(239, 68, 68, 0.03)', border: '1px solid rgba(239, 68, 68, 0.15)', borderRadius: '8px', padding: '1rem' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                              <h4 style={{ margin: 0, fontSize: '0.88rem', color: '#f87171', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                <ArrowUpFromLine size={16} /> Outward Dispatches ({lot.outwardTxs.length})
                              </h4>
                              <span style={{ fontWeight: 700, fontSize: '0.85rem', color: '#ef4444' }}>
                                Total: -{Number(lot.totalOutward || 0).toFixed(2)} mtr
                              </span>
                            </div>

                            {lot.outwardTxs.length === 0 ? (
                              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>No outward dispatches against this lot.</div>
                            ) : (
                              <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', fontSize: '0.78rem', borderCollapse: 'collapse' }}>
                                  <thead>
                                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)', color: 'var(--text-muted)', textAlign: 'left' }}>
                                      <th style={{ padding: '0.35rem' }}>Date</th>
                                      <th style={{ padding: '0.35rem' }}>Party Name</th>
                                      <th style={{ padding: '0.35rem' }}>Challan No.</th>
                                      <th style={{ padding: '0.35rem', textAlign: 'right' }}>Qty (mtr)</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {lot.outwardTxs.map((outTx, oIdx) => {
                                      const isLotTransfer = Boolean(
                                        outTx.notes && (
                                          /Lot Transfer/i.test(outTx.notes) ||
                                          /Auto Lot.*Rebalance/i.test(outTx.notes) ||
                                          /\[Ref:\s*LT-/i.test(outTx.notes)
                                        )
                                      );
                                      const destLotMatch = outTx.notes && (
                                        outTx.notes.match(/(?:to Lot|-> Lot|->\s*Lot|Transfer to Lot)\s*#?\s*(\d+)/i) ||
                                        outTx.notes.match(/Lot #\d+\s*->\s*Lot #?(\d+)/i)
                                      );
                                      const destLotNum = destLotMatch ? (destLotMatch[1] || destLotMatch[2]) : (outTx.partyName?.match(/Lot #(\d+)/i)?.[1] || null);
                                      const refIdMatch = outTx.notes && outTx.notes.match(/\[Ref:\s*([^\]]+)\]/i);
                                      const refId = refIdMatch ? refIdMatch[1] : null;

                                      let transferReason = '';
                                      if (isLotTransfer && outTx.notes) {
                                        const noteParts = outTx.notes.split('|');
                                        if (noteParts.length > 1) {
                                          transferReason = noteParts.slice(1).join(' • ').replace(/\[Ref:\s*[^\]]+\]/i, '').trim();
                                        }
                                      }

                                      const displayChallan = outTx.challanNo
                                        || (outTx.notes && outTx.notes.match(/(EDP-\d+|Challan\s*#?\s*\d+)/i)?.[0])
                                        || refId
                                        || outTx.jobNo
                                        || (isLotTransfer && destLotNum ? `LT-#${destLotNum}` : '—');

                                      const matchedDestLot = destLotNum ? lotRecords.find(l => String(l.lotNo) === String(destLotNum)) : null;
                                      const destChallan = matchedDestLot?.vendorChallanNo || matchedDestLot?.inwardTxs?.find(i => i.challanNo && !String(i.challanNo).startsWith('LT-'))?.challanNo || '';
                                      const destChallanStr = destChallan ? ` (${destChallan})` : '';

                                      const fallbackParty = outTx.partyName
                                        || matchedDestLot?.outwardTxs?.find(o => o.partyName)?.partyName
                                        || (matchedDestLot?.vendorName && matchedDestLot.vendorName !== lot.vendorName ? matchedDestLot.vendorName : '')
                                        || lot.outwardTxs?.find(o => o.partyName && !o.notes?.includes('Lot Transfer'))?.partyName
                                        || outTx.vendorName
                                        || lot.vendorName
                                        || '';

                                      const displayParty = isLotTransfer
                                        ? (outTx.partyName && outTx.partyName.includes('(')
                                          ? outTx.partyName
                                          : (destLotNum ? `Lot #${destLotNum}${destChallanStr}` : (outTx.partyName || 'Lot Transfer')))
                                        : (outTx.partyName || fallbackParty || '—');

                                      return (
                                        <tr key={outTx._id || oIdx} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                          <td style={{ padding: '0.35rem' }}>{formatDateDDMMYYYY(outTx.date)}</td>
                                          <td style={{ padding: '0.35rem' }}>
                                            <div style={{ fontWeight: 700, color: isLotTransfer ? '#38bdf8' : 'var(--text-primary)' }}>
                                              {displayParty}
                                            </div>
                                            {isLotTransfer && (
                                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', marginTop: '2px', fontSize: '0.68rem', color: '#38bdf8', background: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(56, 189, 248, 0.25)', padding: '1px 5px', borderRadius: '4px', fontWeight: 600 }}>
                                                <ArrowRightLeft size={10} /> Transfer Out
                                              </div>
                                            )}
                                          </td>
                                          <td style={{ padding: '0.35rem' }}>
                                            <div style={{ fontWeight: 600, color: isLotTransfer ? '#a78bfa' : 'inherit' }}>
                                              {displayChallan}
                                            </div>
                                            {isLotTransfer && transferReason && (
                                              <div style={{ fontSize: '0.67rem', color: 'var(--text-muted)', marginTop: '1px', lineHeight: 1.2 }}>
                                                {transferReason}
                                              </div>
                                            )}
                                          </td>
                                          <td style={{ padding: '0.35rem', textAlign: 'right', fontWeight: 700, color: 'var(--danger)' }}>
                                            -{Number(outTx.qty || 0).toFixed(2)}
                                            {isLotTransfer && (
                                              <span style={{ fontSize: '0.65rem', background: 'rgba(167, 139, 250, 0.15)', color: '#c4b5fd', padding: '1px 5px', borderRadius: '4px', marginLeft: '4px', border: '1px solid rgba(167, 139, 250, 0.3)', fontWeight: 600 }}>Transfer</span>
                                            )}
                                            {(outTx.notes || '').includes('+2% French Crepe Applied') && (
                                              <span style={{ fontSize: '0.65rem', background: 'rgba(124, 58, 237, 0.15)', color: '#8b5cf6', padding: '1px 4px', borderRadius: '4px', marginLeft: '4px', border: '1px solid rgba(124, 58, 237, 0.3)' }}>+2%</span>
                                            )}
                                            {(outTx.notes || '').includes('Remnant Stock Auto-Clear') && (
                                              <span style={{ fontSize: '0.65rem', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', padding: '1px 4px', borderRadius: '4px', marginLeft: '4px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>Cleared (≤5m)</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>

                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredLots.length === 0 && (
                <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                  No lot records found matching your filters.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Lot Transfer Tab */}
        {activeTab === 'lotTransfer' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', margin: 0 }}>
                  <ArrowRightLeft size={22} color="var(--primary)" />
                  Fabric Lot Transfer & Deficit Rebalancing
                </h2>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Transfer stock meters between lots to eliminate negative balances and keep lot stock clean.
                </p>
              </div>

              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {isAdmin && (
                  <button
                    onClick={handleAutoLotTransfer}
                    disabled={autoTransferLoading}
                    className="btn-primary"
                    style={{ gap: '0.4rem', padding: '0.55rem 1.1rem', fontSize: '0.85rem', background: 'linear-gradient(135deg, #059669 0%, #047857 100%)', border: 'none' }}
                    title="Auto-rebalance negative lots using matching Fabric Quality, Panna, and Vendor"
                  >
                    <RefreshCw size={16} className={autoTransferLoading ? 'spin-loader' : ''} />
                    {autoTransferLoading ? 'Rebalancing...' : '⚡ Auto-Rebalance All Deficits'}
                  </button>
                )}

                <button
                  onClick={() => {
                    setTransferForm({
                      date: new Date().toISOString().split('T')[0],
                      fabricQuality: '',
                      panna: '58',
                      sourceLotNo: '',
                      destLotNo: '',
                      qty: '',
                      notes: '',
                    });
                    setIsTransferFormOpen(true);
                  }}
                  className="btn-primary"
                  style={{ gap: '0.4rem', padding: '0.55rem 1.1rem', fontSize: '0.85rem' }}
                >
                  <PlusCircle size={16} /> New Lot Transfer
                </button>
              </div>
            </div>

            {/* Transfer Summary Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
              <div style={{ padding: '1rem', background: 'rgba(255,255,255,0.04)', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem', textTransform: 'uppercase', fontWeight: 600 }}>Total Transfers Done</span>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.2rem', color: 'var(--text-primary)' }}>{lotTransfers.length}</div>
              </div>
              <div style={{ padding: '1rem', background: 'rgba(124, 58, 237, 0.06)', borderRadius: '8px', border: '1px solid rgba(124, 58, 237, 0.2)' }}>
                <span style={{ color: '#a78bfa', fontSize: '0.78rem', textTransform: 'uppercase', fontWeight: 600 }}>Total Meters Transferred</span>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.2rem', color: '#c4b5fd' }}>
                  {lotTransfers.reduce((sum, t) => sum + (t.qty || 0), 0).toFixed(2)} mtr
                </div>
              </div>
              <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.06)', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                <span style={{ color: '#f87171', fontSize: '0.78rem', textTransform: 'uppercase', fontWeight: 600 }}>Negative Lots Remaining</span>
                <div style={{ fontSize: '1.5rem', fontWeight: 800, marginTop: '0.2rem', color: '#ef4444' }}>
                  {lotRecords.filter(l => l.currentStock < 0).length} Lots
                </div>
              </div>
            </div>

            {/* Filter Bar */}
            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
                <Search size={16} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search by fabric, lot #, or notes..."
                  value={transferSearch}
                  onChange={e => setTransferSearch(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem 0.75rem 0.5rem 2.2rem', fontSize: '0.85rem', boxSizing: 'border-box' }}
                />
              </div>
              <DateRangePicker
                preset={transferDatePreset}
                onChange={({ preset: p, dateStart: ds, dateEnd: de }) => {
                  setTransferDatePreset(p);
                  setTransferDateStart(ds || '');
                  setTransferDateEnd(de || '');
                }}
                customStart={customTransferDateStart}
                customEnd={customTransferDateEnd}
                onCustomChange={(s, e) => {
                  setCustomTransferDateStart(s);
                  setCustomTransferDateEnd(e);
                  setTransferDateStart(s);
                  setTransferDateEnd(e);
                }}
              />
            </div>

            {/* Transfers Table */}
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(255,255,255,0.03)', borderBottom: '1px solid var(--border-light)' }}>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left', color: 'var(--text-muted)' }}>Date</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left', color: 'var(--text-muted)' }}>Fabric Quality</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left', color: 'var(--text-muted)' }}>Party / Client</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>From Lot (Source)</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>To Lot (Destination)</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'right', color: 'var(--text-muted)' }}>Transferred Qty</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left', color: 'var(--text-muted)' }}>Notes / Reason</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {lotTransfers.filter(t => {
                    if (transferDateStart && new Date(t.date) < new Date(transferDateStart)) return false;
                    if (transferDateEnd && new Date(t.date) > new Date(transferDateEnd + 'T23:59:59')) return false;
                    if (!transferSearch) return true;
                    const s = transferSearch.toLowerCase();
                    return (t.fabricQuality || '').toLowerCase().includes(s) ||
                      (t.partyName || '').toLowerCase().includes(s) ||
                      (t.vendorName || '').toLowerCase().includes(s) ||
                      String(t.sourceLotNo || '').includes(s) ||
                      String(t.destLotNo || '').includes(s) ||
                      (t.notes || '').toLowerCase().includes(s);
                  }).map((t, idx) => {
                    const matchedDest = lotRecords.find(l => String(l.lotNo) === String(t.destLotNo));
                    const matchedSrc = lotRecords.find(l => String(l.lotNo) === String(t.sourceLotNo));
                    const displayTransferParty = t.partyName || matchedDest?.outwardTxs?.find(o => o.partyName)?.partyName || matchedSrc?.outwardTxs?.find(o => o.partyName)?.partyName || t.vendorName || matchedSrc?.vendorName || '—';

                    return (
                      <tr key={t.transferRefId || idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                        <td style={{ padding: '0.75rem 1rem' }}>{formatDateDDMMYYYY(t.date)}</td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>{t.fabricQuality}</td>
                        <td style={{ padding: '0.75rem 1rem' }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{displayTransferParty}</span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                          <span style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', padding: '2px 8px', borderRadius: '6px', fontWeight: 700 }}>
                            Lot #{t.sourceLotNo || '—'}{matchedSrc?.vendorChallanNo ? ` (${matchedSrc.vendorChallanNo})` : ''}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                          <span style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', padding: '2px 8px', borderRadius: '6px', fontWeight: 700 }}>
                            Lot #{t.destLotNo || '—'}{matchedDest?.vendorChallanNo ? ` (${matchedDest.vendorChallanNo})` : ''}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 800, color: '#a78bfa' }}>
                          {Number(t.qty || 0).toFixed(2)} mtr
                        </td>
                        <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>{t.notes || '—'}</td>
                        <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                          <button
                            onClick={() => handleDeleteTransfer(t)}
                            className="btn-icon"
                            title="Undo / Delete Lot Transfer"
                            style={{ color: '#ef4444', padding: '0.3rem' }}
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {lotTransfers.length === 0 && (
                    <tr>
                      <td colSpan="8" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                        No lot transfers performed yet. Click "New Lot Transfer" to move stock between lots.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Inward Tab */}
        {activeTab === 'inward' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <h2>Inward Transactions</h2>
                {maxLotNo > 0 && (
                  <span style={{
                    fontSize: '0.85rem',
                    color: 'var(--success)',
                    background: 'rgba(16, 185, 129, 0.08)',
                    border: '1px solid rgba(16, 185, 129, 0.15)',
                    padding: '3px 10px',
                    borderRadius: '12px',
                    marginLeft: '12px',
                    fontWeight: 600
                  }}>
                    Latest Lot: #{maxLotNo}
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder="Search fabric, vendor, lot..."
                    value={inwardSearch}
                    onChange={e => setInwardSearch(e.target.value)}
                    style={{ ...inputStyle, width: '200px', paddingLeft: '1.8rem' }}
                  />
                </div>
                <DateRangePicker
                  preset={inwardDatePreset}
                  onChange={({ preset: p, dateStart: ds, dateEnd: de }) => {
                    setInwardDatePreset(p);
                    setInwardDateStart(ds || '');
                    setInwardDateEnd(de || '');
                  }}
                  customStart={customInwardDateStart}
                  customEnd={customInwardDateEnd}
                  onCustomChange={(s, e) => {
                    setCustomInwardDateStart(s);
                    setCustomInwardDateEnd(e);
                    setInwardDateStart(s);
                    setInwardDateEnd(e);
                  }}
                />

                <button className="btn-primary" onClick={() => { fetchData(); setEditingTransaction(null); setInwardForm({ challanNo: '', vendorName: '', fabricQuality: '', panna: '', qty: '', shortagePct: '', date: new Date().toISOString().split('T')[0], notes: '' }); setIsInwardOpen(true); }}>
                  <PlusCircle size={16} /> New Inward
                </button>
              </div>
            </div>
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <MasterCheckboxTh
                      allSelected={inwardTx.length > 0 && inwardTx.every(t => !!selectedInwardMap[t._id])}
                      someSelected={inwardTx.some(t => !!selectedInwardMap[t._id])}
                      onToggleAll={e => {
                        if (e.target.checked) {
                          setSelectedInwardMap(inwardTx.reduce((acc, t) => { acc[t._id] = true; return acc; }, {}));
                        } else {
                          setSelectedInwardMap({});
                        }
                      }}
                      totalCount={inwardTx.length}
                    />
                    <ErpTh columnKey="date" sortState={{ columnKey: inwardSortBy, order: inwardSortOrder }} onSortChange={({ columnKey, order }) => { setInwardSortBy(columnKey); setInwardSortOrder(order || 'asc'); }}>Date</ErpTh>
                    <ErpTh columnKey="lotNo" sortState={{ columnKey: inwardSortBy, order: inwardSortOrder }} onSortChange={({ columnKey, order }) => { setInwardSortBy(columnKey); setInwardSortOrder(order || 'asc'); }}>Lot No</ErpTh>
                    <ErpTh columnKey="challanNo" sortState={{ columnKey: inwardSortBy, order: inwardSortOrder }} onSortChange={({ columnKey, order }) => { setInwardSortBy(columnKey); setInwardSortOrder(order || 'asc'); }}>Challan No</ErpTh>
                    <ErpTh columnKey="vendorName" sortState={{ columnKey: inwardSortBy, order: inwardSortOrder }} onSortChange={({ columnKey, order }) => { setInwardSortBy(columnKey); setInwardSortOrder(order || 'asc'); }}>Vendor</ErpTh>
                    <ErpTh columnKey="fabricQuality" sortState={{ columnKey: inwardSortBy, order: inwardSortOrder }} onSortChange={({ columnKey, order }) => { setInwardSortBy(columnKey); setInwardSortOrder(order || 'asc'); }}>Fabric Quality</ErpTh>
                    <ErpTh hideSort>Panna</ErpTh>
                    <ErpTh columnKey="qty" sortState={{ columnKey: inwardSortBy, order: inwardSortOrder }} onSortChange={({ columnKey, order }) => { setInwardSortBy(columnKey); setInwardSortOrder(order || 'asc'); }} align="right">Qty (mtr)</ErpTh>
                    <ErpTh hideSort>Shortage %</ErpTh>
                    <ErpTh hideSort>Notes</ErpTh>
                    <ErpTh hideSort align="center">Action</ErpTh>
                  </tr>
                </thead>
                <tbody>
                  {inwardTx.map(t => {
                    const isTransfer = t.notes && (/Lot Transfer/i.test(t.notes) || /Auto Lot.*Rebalance/i.test(t.notes) || /\[Ref:\s*LT-/i.test(t.notes));
                    const refIdMatch = t.notes && t.notes.match(/\[Ref:\s*([^\]]+)\]/i);
                    const srcLotMatch = t.notes && (
                      t.notes.match(/(?:from Lot|Lot #(\d+)\s*->)\s*#?\s*(\d+)/i) ||
                      t.notes.match(/Lot #(\d+)\s*->/i)
                    );
                    const srcLotNum = srcLotMatch ? (srcLotMatch[1] || srcLotMatch[2]) : (t.partyName?.match(/Lot #(\d+)/i)?.[1] || t.vendorName?.match(/Lot #(\d+)/i)?.[1] || null);
                    const displayChallan = t.challanNo || refIdMatch?.[1] || (isTransfer && srcLotNum ? `LT-#${srcLotNum}` : '-');
                    const displayVendor = isTransfer
                      ? (srcLotNum ? `Lot #${srcLotNum}` : (t.vendorName?.startsWith('Lot #') ? t.vendorName : (t.partyName?.startsWith('Lot #') ? t.partyName : 'Lot Transfer')))
                      : (t.vendorName || t.partyName || '-');

                    return (
                      <tr key={t._id} style={{ background: getRowHighlightStyle(!!selectedInwardMap[t._id]) }}>
                        <RowCheckboxTd
                          checked={!!selectedInwardMap[t._id]}
                          onChange={e => {
                            setSelectedInwardMap(prev => {
                              const next = { ...prev };
                              if (e.target.checked) next[t._id] = true;
                              else delete next[t._id];
                              return next;
                            });
                          }}
                        />
                        <td>{formatDateDDMMYYYY(t.date)}</td>
                        <td><span style={{ fontWeight: 600 }}>#{t.lotNo}</span></td>
                        <td>
                          <span style={{ fontWeight: isTransfer ? 700 : 'normal', color: isTransfer ? '#a78bfa' : 'inherit' }}>{displayChallan}</span>
                        </td>
                        <td>
                          <div>{displayVendor}</div>
                          {isTransfer && (
                            <span style={{ fontSize: '0.68rem', color: '#10b981', background: 'rgba(16, 185, 129, 0.1)', padding: '1px 5px', borderRadius: '4px', fontWeight: 700, border: '1px solid rgba(16, 185, 129, 0.25)', display: 'inline-block', marginTop: '2px' }}>
                              🔄 Transfer {srcLotNum ? `← #${srcLotNum}` : ''}
                            </span>
                          )}
                        </td>
                        <td>{t.fabricQuality}</td>
                        <td>{t.panna || '-'}</td>
                        <td style={{ color: 'var(--success)', fontWeight: 600 }}>
                          <div>
                            +{Number(t.qty || 0).toFixed(2)}
                            {isTransfer && (
                              <span style={{ fontSize: '0.68rem', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', padding: '1px 5px', borderRadius: '4px', marginLeft: '6px', border: '1px solid rgba(16, 185, 129, 0.3)', display: 'inline-block' }}>Transfer</span>
                            )}
                          </div>
                          {Array.isArray(t.tpDetails) && t.tpDetails.length > 0 && (
                            <div
                              onClick={() => openInwardTpModal(t)}
                              title="Click to view/edit TP details"
                              style={{
                                fontSize: '0.69rem',
                                color: '#0284c7',
                                fontWeight: 600,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                marginTop: '2px',
                                background: '#f0f9ff',
                                padding: '1px 5px',
                                borderRadius: '4px',
                                border: '1px solid #bae6fd',
                                cursor: 'pointer'
                              }}
                            >
                              <Layers size={11} /> {t.tpDetails.length} TPs ({t.tpDetails.reduce((a, b) => a + (Number(b.tpMeter) || 0), 0).toFixed(1)}m)
                            </div>
                          )}
                        </td>
                        <td>{t.shortagePct != null ? `${t.shortagePct}%` : '-'}</td>
                        <td>{t.notes}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn-icon"
                            title={Array.isArray(t.tpDetails) && t.tpDetails.length > 0 ? `TP Details (${t.tpDetails.length} Rolls / TPs)` : "Add TP Details (Roll-wise meters)"}
                            style={{
                              color: Array.isArray(t.tpDetails) && t.tpDetails.length > 0 ? '#0369a1' : '#0284c7',
                              background: Array.isArray(t.tpDetails) && t.tpDetails.length > 0 ? 'rgba(2, 132, 199, 0.12)' : 'rgba(2, 132, 199, 0.05)',
                              border: `1px solid ${Array.isArray(t.tpDetails) && t.tpDetails.length > 0 ? 'rgba(2, 132, 199, 0.35)' : 'rgba(2, 132, 199, 0.2)'}`,
                              borderRadius: '6px',
                              marginRight: '0.45rem',
                              padding: '3px 8px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              cursor: 'pointer',
                              fontSize: '0.74rem',
                              fontWeight: 700
                            }}
                            onClick={() => openInwardTpModal(t)}
                          >
                            <Layers size={13} />
                            <span>{Array.isArray(t.tpDetails) && t.tpDetails.length > 0 ? `${t.tpDetails.length} TP` : '+ TP'}</span>
                          </button>
                          <button
                            className="btn-icon"
                            title="Edit"
                            style={{ color: 'var(--primary)', marginRight: '0.5rem' }}
                            onClick={() => startEditInward(t)}
                          >
                            <Edit size={15} />
                          </button>
                          <button
                            className="btn-icon"
                            title="Delete"
                            style={{ color: 'var(--danger)' }}
                            onClick={() => setDeleteTarget({ id: t._id, type: 'INWARD', label: `Lot #${t.lotNo} — ${t.fabricQuality} (${t.qty} mtr)` })}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {inwardTx.length === 0 && (
                    <tr><td colSpan="11" style={{ textAlign: 'center' }}>No inward transactions found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Showing {inwardTx.length} of {transactions.filter(t => t.type === 'INWARD').length} inward records
            </div>
          </div>
        )}

        {/* Outward Tab */}
        {activeTab === 'outward' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h2>Outward Transactions</h2>
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ position: 'relative' }}>
                  <Search size={14} style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder="Search fabric, party, job, lot..."
                    value={outwardSearch}
                    onChange={e => setOutwardSearch(e.target.value)}
                    style={{ ...inputStyle, width: '200px', paddingLeft: '1.8rem' }}
                  />
                </div>
                <DateRangePicker
                  preset={outwardDatePreset}
                  onChange={({ preset: p, dateStart: ds, dateEnd: de }) => {
                    setOutwardDatePreset(p);
                    setOutwardDateStart(ds || '');
                    setOutwardDateEnd(de || '');
                  }}
                  customStart={customOutwardDateStart}
                  customEnd={customOutwardDateEnd}
                  onCustomChange={(s, e) => {
                    setCustomOutwardDateStart(s);
                    setCustomOutwardDateEnd(e);
                    setOutwardDateStart(s);
                    setOutwardDateEnd(e);
                  }}
                />

                <button className="btn-primary" onClick={() => { fetchData(); setOutwardForm({ jobNo: '', challanNo: '', partyName: '', fabricQuality: '', panna: '', lotNo: '', qty: '', date: new Date().toISOString().split('T')[0], notes: '' }); setIsOutwardOpen(true); }} style={{ background: 'var(--danger)', borderColor: 'var(--danger)' }}>
                  <PlusCircle size={16} /> New Outward
                </button>
              </div>
            </div>
            <div className="table-responsive">
              <table className="data-table">
                <thead>
                  <tr>
                    <MasterCheckboxTh
                      allSelected={outwardTx.length > 0 && outwardTx.every(t => !!selectedOutwardMap[t._id])}
                      someSelected={outwardTx.some(t => !!selectedOutwardMap[t._id])}
                      onToggleAll={e => {
                        if (e.target.checked) {
                          setSelectedOutwardMap(outwardTx.reduce((acc, t) => { acc[t._id] = true; return acc; }, {}));
                        } else {
                          setSelectedOutwardMap({});
                        }
                      }}
                      totalCount={outwardTx.length}
                    />
                    <ErpTh columnKey="date" sortState={{ columnKey: outwardSortBy, order: outwardSortOrder }} onSortChange={({ columnKey, order }) => { setOutwardSortBy(columnKey); setOutwardSortOrder(order || 'asc'); }}>Date</ErpTh>
                    <ErpTh columnKey="jobNo" sortState={{ columnKey: outwardSortBy, order: outwardSortOrder }} onSortChange={({ columnKey, order }) => { setOutwardSortBy(columnKey); setOutwardSortOrder(order || 'asc'); }}>Job Card No</ErpTh>
                    <ErpTh columnKey="challanNo" sortState={{ columnKey: outwardSortBy, order: outwardSortOrder }} onSortChange={({ columnKey, order }) => { setOutwardSortBy(columnKey); setOutwardSortOrder(order || 'asc'); }}>Challan No</ErpTh>
                    <ErpTh columnKey="partyName" sortState={{ columnKey: outwardSortBy, order: outwardSortOrder }} onSortChange={({ columnKey, order }) => { setOutwardSortBy(columnKey); setOutwardSortOrder(order || 'asc'); }}>Party</ErpTh>
                    <ErpTh columnKey="fabricQuality" sortState={{ columnKey: outwardSortBy, order: outwardSortOrder }} onSortChange={({ columnKey, order }) => { setOutwardSortBy(columnKey); setOutwardSortOrder(order || 'asc'); }}>Fabric Quality</ErpTh>
                    <ErpTh columnKey="lotNo" sortState={{ columnKey: outwardSortBy, order: outwardSortOrder }} onSortChange={({ columnKey, order }) => { setOutwardSortBy(columnKey); setOutwardSortOrder(order || 'asc'); }}>Lot No</ErpTh>
                    <ErpTh hideSort>Panna</ErpTh>
                    <ErpTh columnKey="qty" sortState={{ columnKey: outwardSortBy, order: outwardSortOrder }} onSortChange={({ columnKey, order }) => { setOutwardSortBy(columnKey); setOutwardSortOrder(order || 'asc'); }} align="right">Qty (mtr)</ErpTh>
                    <ErpTh hideSort>Notes</ErpTh>
                    <ErpTh hideSort>Logged By</ErpTh>
                    <ErpTh hideSort align="center">Action</ErpTh>
                  </tr>
                </thead>
                <tbody>
                  {outwardTx.map(t => {
                    const isTransfer = t.notes && (/Lot Transfer/i.test(t.notes) || /Auto Lot.*Rebalance/i.test(t.notes) || /\[Ref:\s*LT-/i.test(t.notes));
                    const refIdMatch = t.notes && t.notes.match(/\[Ref:\s*([^\]]+)\]/i);
                    const destLotMatch = t.notes && (
                      t.notes.match(/(?:to Lot|-> Lot|->\s*Lot|Transfer to Lot)\s*#?\s*(\d+)/i) ||
                      t.notes.match(/Lot #\d+\s*->\s*Lot #?(\d+)/i)
                    );
                    const destLotNum = destLotMatch ? (destLotMatch[1] || destLotMatch[2]) : (t.partyName?.match(/Lot #(\d+)/i)?.[1] || null);
                    const displayChallan = t.challanNo || refIdMatch?.[1] || (isTransfer && destLotNum ? `LT-#${destLotNum}` : '-');
                    const displayParty = isTransfer
                      ? (destLotNum ? `Lot #${destLotNum}` : (t.partyName?.startsWith('Lot #') ? t.partyName : 'Lot Transfer'))
                      : (t.partyName || '-');

                    return (
                      <tr key={t._id} style={{ background: getRowHighlightStyle(!!selectedOutwardMap[t._id]) }}>
                        <RowCheckboxTd
                          checked={!!selectedOutwardMap[t._id]}
                          onChange={e => {
                            setSelectedOutwardMap(prev => {
                              const next = { ...prev };
                              if (e.target.checked) next[t._id] = true;
                              else delete next[t._id];
                              return next;
                            });
                          }}
                        />
                        <td>{formatDateDDMMYYYY(t.date)}</td>
                        <td>
                          {isTransfer ? (
                            <span style={{ fontSize: '0.72rem', color: '#3b82f6', background: 'rgba(59, 130, 246, 0.1)', padding: '2px 6px', borderRadius: '4px', fontWeight: 700, border: '1px solid rgba(59, 130, 246, 0.25)', display: 'inline-block' }}>
                              🔄 Transfer {destLotNum ? `→ #${destLotNum}` : ''}
                            </span>
                          ) : renderJobNoBadge(t.jobNo)}
                        </td>
                        <td>
                          <span style={{ fontWeight: isTransfer ? 700 : 'normal', color: isTransfer ? '#a78bfa' : 'inherit' }}>{displayChallan}</span>
                        </td>
                        <td>{displayParty}</td>
                        <td>{t.fabricQuality}</td>
                        <td>{t.lotNo ? `#${t.lotNo}` : '-'}</td>
                        <td>{t.panna || '-'}</td>
                        <td style={{ color: 'var(--danger)', fontWeight: 600 }}>
                          -{Number(t.qty || 0).toFixed(2)}
                          {isTransfer && (
                            <span style={{ fontSize: '0.68rem', background: 'rgba(167, 139, 250, 0.15)', color: '#c4b5fd', padding: '2px 6px', borderRadius: '4px', marginLeft: '6px', border: '1px solid rgba(167, 139, 250, 0.3)', display: 'inline-block' }}>Transfer</span>
                          )}
                          {(t.notes || '').includes('+2% French Crepe Applied') && (
                            <span style={{ fontSize: '0.68rem', background: 'rgba(124, 58, 237, 0.15)', color: '#8b5cf6', padding: '2px 6px', borderRadius: '4px', marginLeft: '6px', border: '1px solid rgba(124, 58, 237, 0.3)', display: 'inline-block' }}>+2%</span>
                          )}
                          {(t.notes || '').includes('Remnant Stock Auto-Clear') && (
                            <span style={{ fontSize: '0.68rem', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', padding: '2px 6px', borderRadius: '4px', marginLeft: '6px', border: '1px solid rgba(239, 68, 68, 0.3)', display: 'inline-block' }}>Cleared (≤5m)</span>
                          )}
                        </td>
                        <td>
                          {(() => {
                            const notes = t.notes || '';
                            if (notes.startsWith('Auto: EDP-') || notes.startsWith('Auto: Job ')) {
                              const parts = notes.split('|');
                              if (parts.length >= 2) {
                                const header = parts[0].trim();
                                const badges = parts.slice(1).map(p => p.trim());
                                return (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                                    <span style={{ fontWeight: 700, color: 'var(--primary)', fontSize: '0.8rem' }}>
                                      {header}
                                    </span>
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                      {badges.map((badge, bIdx) => (
                                        <span key={bIdx} style={{
                                          fontSize: '0.7rem',
                                          fontWeight: 600,
                                          color: bIdx === 0 ? '#38bdf8' : '#34d399',
                                          background: bIdx === 0 ? 'rgba(14, 165, 233, 0.08)' : 'rgba(16, 185, 129, 0.08)',
                                          border: bIdx === 0 ? '1px solid rgba(14, 165, 233, 0.15)' : '1px solid rgba(16, 185, 129, 0.15)',
                                          padding: '2px 6px',
                                          borderRadius: '4px',
                                          display: 'inline-block',
                                          marginTop: '2px',
                                          whiteSpace: 'nowrap'
                                        }}>
                                          {badge}
                                        </span>
                                      ))}
                                    </div>
                                  </div>
                                );
                              }
                            }
                            return t.notes || '—';
                          })()}
                        </td>
                        <td>
                          <span style={{ padding: '0.2rem 0.5rem', borderRadius: '6px', background: 'rgba(124, 58, 237, 0.12)', color: '#a78bfa', fontWeight: 700, fontSize: '0.75rem', border: '1px solid rgba(124, 58, 237, 0.25)' }}>
                            {t.createdByName || t.createdBy || 'HASI'}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button
                            className="btn-icon"
                            title="View Audit History"
                            style={{ color: '#fbbf24', marginRight: '0.5rem' }}
                            onClick={() => setSelectedChallanHistory(t)}
                          >
                            <Clock size={15} />
                          </button>
                          <button
                            className="btn-icon"
                            title="Edit Outward Transaction"
                            style={{ color: 'var(--primary)', marginRight: '0.5rem' }}
                            onClick={() => startEditOutward(t)}
                          >
                            <Edit size={15} />
                          </button>
                          <button
                            className="btn-icon"
                            title="Delete"
                            style={{ color: 'var(--danger)' }}
                            onClick={() => setDeleteTarget({ id: t._id, type: 'OUTWARD', label: `Job ${t.jobNo} — ${t.fabricQuality} (${t.qty} mtr)` })}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {outwardTx.length === 0 && (
                    <tr><td colSpan="12" style={{ textAlign: 'center' }}>No outward transactions found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <div style={{ marginTop: '0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Showing {outwardTx.length} of {transactions.filter(t => t.type === 'OUTWARD').length} outward records
            </div>
          </div>
        )}

        {/* ── Requirement Tab ── */}
        {activeTab === 'requirement' && (
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.3rem' }}>
                  <AlertTriangle size={20} color="#f59e0b" /> Fabric Requirement
                </h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0 }}>
                  Calculated from all <strong>In Progress</strong> job cards. Click a row to see job-wise breakdown.
                </p>
              </div>
              <button className="btn-secondary" onClick={() => fetchRequirement(false)} disabled={reqLoading}>
                <RefreshCw size={15} className={reqLoading ? 'spin-loader' : ''} />
                {reqLoading ? 'Calculating...' : 'Refresh'}
              </button>
            </div>

            {/* Summary chips */}
            {requirement.length > 0 && (
              <div style={{ display: 'flex', gap: '1rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
                <div style={{ padding: '0.5rem 1rem', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.3)', borderRadius: '6px', fontSize: '0.85rem' }}>
                  <CheckCircle size={13} style={{ color: 'var(--success)', marginRight: '4px', verticalAlign: 'middle' }} />
                  <strong>{requirement.filter(r => r.status === 'Sufficient').length}</strong> Sufficient
                </div>
                <div style={{ padding: '0.5rem 1rem', background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.3)', borderRadius: '6px', fontSize: '0.85rem' }}>
                  <AlertCircle size={13} style={{ color: '#f59e0b', marginRight: '4px', verticalAlign: 'middle' }} />
                  <strong>{requirement.filter(r => r.status === 'Short').length}</strong> Short
                </div>
                <div style={{ padding: '0.5rem 1rem', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '6px', fontSize: '0.85rem' }}>
                  <AlertTriangle size={13} style={{ color: 'var(--danger)', marginRight: '4px', verticalAlign: 'middle' }} />
                  <strong>{requirement.filter(r => r.status === 'No Stock').length}</strong> No Stock
                </div>
                <div style={{ padding: '0.5rem 1rem', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-light)', borderRadius: '6px', fontSize: '0.85rem' }}>
                  Total Needed: <strong>{Number(requirement.reduce((a, r) => a + (r.totalMtrRequired || 0), 0)).toFixed(2)} mtr</strong>
                </div>
                <div style={{ padding: '0.5rem 1rem', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--border-light)', borderRadius: '6px', fontSize: '0.85rem' }}>
                  Total Shortfall: <strong style={{ color: 'var(--danger)' }}>{Number(requirement.reduce((a, r) => a + (r.shortfall || 0), 0)).toFixed(2)} mtr</strong>
                </div>
              </div>
            )}

            {reqLoading && (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                <RefreshCw size={24} className="spin-loader" style={{ margin: '0 auto 0.5rem', display: 'block' }} />
                Calculating requirement from job cards...
              </div>
            )}

            {!reqLoading && requirement.length === 0 && (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                <AlertTriangle size={40} style={{ opacity: 0.3, display: 'block', margin: '0 auto 1rem' }} />
                <p>No fabric requirement found.</p>
                <p style={{ fontSize: '0.85rem' }}>Add Job Cards with "In Progress" status and set the Fabric + Total Meters fields.</p>
              </div>
            )}

            {!reqLoading && requirement.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {requirement.map((req) => {
                  const reqKey = `${req.fabricQuality}_${req.panna}`;
                  const isExpanded = expandedFabric === reqKey;
                  const statusColor = req.status === 'Sufficient' ? 'var(--success)' : req.status === 'Short' ? '#f59e0b' : 'var(--danger)';
                  const statusBg = req.status === 'Sufficient' ? 'rgba(34,197,94,0.08)' : req.status === 'Short' ? 'rgba(245,158,11,0.08)' : 'rgba(239,68,68,0.08)';
                  const StatusIcon = req.status === 'Sufficient' ? CheckCircle : req.status === 'Short' ? AlertCircle : AlertTriangle;

                  return (
                    <div key={reqKey} style={{ background: statusBg, border: `1px solid ${statusColor}40`, borderRadius: 'var(--radius-md)', overflow: 'hidden' }}>
                      {/* Main row */}
                      <div
                        onClick={() => setExpandedFabric(isExpanded ? null : reqKey)}
                        style={{ display: 'flex', alignItems: 'center', padding: '1rem 1.2rem', cursor: 'pointer', gap: '1rem' }}
                      >
                        <StatusIcon size={20} style={{ color: statusColor, flexShrink: 0 }} />
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{req.fabricQuality}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem', display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                            <span>Panna: <strong>{req.panna !== 'Unknown' ? String(req.panna).replace(/['"]/g, '') : '—'}</strong></span>
                            <span>{req.jobs.length} job card{req.jobs.length !== 1 ? 's' : ''}</span>
                          </div>
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1.5rem', textAlign: 'center' }}>
                          <div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>REQUIRED</div>
                            <div style={{ fontWeight: 700, fontSize: '1rem' }}>{Number(req.totalMtrRequired || 0).toFixed(2)} <span style={{ fontSize: '0.7rem' }}>mtr</span></div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>IN STOCK</div>
                            <div style={{ fontWeight: 700, fontSize: '1rem', color: req.currentStock > 0 ? 'var(--success)' : 'var(--danger)' }}>
                              {Number(req.currentStock || 0).toFixed(2)} <span style={{ fontSize: '0.7rem' }}>mtr</span>
                            </div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>SHORTFALL</div>
                            <div style={{ fontWeight: 700, fontSize: '1rem', color: req.shortfall > 0 ? 'var(--danger)' : 'var(--success)' }}>
                              {req.shortfall > 0 ? `-${Number(req.shortfall || 0).toFixed(2)}` : '✓'} <span style={{ fontSize: '0.7rem' }}>{req.shortfall > 0 ? 'mtr' : ''}</span>
                            </div>
                          </div>
                        </div>
                        <div style={{ color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
                          {isExpanded ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                        </div>
                      </div>

                      {/* Progress bar */}
                      <div style={{ height: '3px', background: 'rgba(255,255,255,0.06)' }}>
                        <div style={{
                          height: '100%',
                          width: `${Math.min(100, req.totalMtrRequired > 0 ? (req.currentStock / req.totalMtrRequired) * 100 : 0)}%`,
                          background: statusColor,
                          transition: 'width 0.5s ease'
                        }} />
                      </div>

                      {/* Job breakdown (collapsible) */}
                      {isExpanded && (
                        <div style={{ borderTop: '1px solid var(--border-light)', padding: '0 1.2rem 1rem' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: '0.75rem', fontSize: '0.82rem' }}>
                            <thead>
                              <tr style={{ borderBottom: '1px solid var(--border-light)' }}>
                                <th style={{ textAlign: 'left', padding: '0.4rem 0.5rem', color: 'var(--text-muted)', fontWeight: 600 }}>Job No</th>
                                <th style={{ textAlign: 'left', padding: '0.4rem 0.5rem', color: 'var(--text-muted)', fontWeight: 600 }}>Party</th>
                                <th style={{ textAlign: 'left', padding: '0.4rem 0.5rem', color: 'var(--text-muted)', fontWeight: 600 }}>Date</th>
                                <th style={{ textAlign: 'right', padding: '0.4rem 0.5rem', color: 'var(--text-muted)', fontWeight: 600 }}>Net Required</th>
                              </tr>
                            </thead>
                            <tbody>
                              {req.jobs.map((job, ji) => (
                                <tr key={ji} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                                  <td style={{ padding: '0.45rem 0.5rem', fontWeight: 600, color: 'var(--primary)' }}>{job.jobNo}</td>
                                  <td style={{ padding: '0.45rem 0.5rem' }}>{job.party || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.5rem', color: 'var(--text-muted)' }}>{job.date || '—'}</td>
                                  <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontWeight: 600 }}>
                                    {job.remainingMtr > 0 ? `${Number(job.remainingMtr).toFixed(2)} mtr` : (job.totalMtr > 0 ? `${Number(job.totalMtr).toFixed(2)} mtr` : '—')}
                                    {job.printedMtr > 0 && (
                                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                                        ({Number(job.printedMtr).toFixed(1)}m printed of {Number(job.totalMtr).toFixed(1)}m)
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Stock Adjustment (SA) Tab ── */}
      {activeTab === 'stockAdjustment' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div>
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <RefreshCw size={20} className="text-purple-400" /> Stock Adjustment & Fabric Return (SA)
              </h2>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Return rejected fabric to vendors & adjust stock with auto-assigned SA-01 voucher numbers.
              </span>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              {!isSaFormOpen && (
                <>
                  <div style={{ position: 'relative' }}>
                    <Search size={14} style={{ position: 'absolute', left: '0.5rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                    <input
                      type="text"
                      placeholder="Search voucher, party, fabric, lot..."
                      value={saSearch}
                      onChange={e => setSaSearch(e.target.value)}
                      style={{ ...inputStyle, width: '220px', paddingLeft: '1.8rem' }}
                    />
                  </div>
                  <DateRangePicker
                    preset={saDatePreset}
                    onChange={({ preset: p, dateStart: ds, dateEnd: de }) => {
                      setSaDatePreset(p);
                      setSaDateStart(ds || '');
                      setSaDateEnd(de || '');
                    }}
                    customStart={customSaDateStart}
                    customEnd={customSaDateEnd}
                    onCustomChange={(s, e) => {
                      setCustomSaDateStart(s);
                      setCustomSaDateEnd(e);
                      setSaDateStart(s);
                      setSaDateEnd(e);
                    }}
                  />
                </>
              )}

              <button
                className="btn-primary"
                onClick={() => {
                  if (isSaFormOpen) {
                    setIsSaFormOpen(false);
                    setEditingSa(null);
                  } else {
                    setEditingSa(null);
                    setSaForm({
                      date: new Date().toISOString().split('T')[0],
                      partyName: '',
                      vendorChallanNo: '',
                      adjustmentType: 'RETURN_REJECTED',
                      fabricQuality: '',
                      panna: '',
                      lotNo: '',
                      reason: 'Fabric Return / Rejection',
                      notes: '',
                      tpDetails: [{ tpNo: 1, tpMeter: '', lotNo: '' }]
                    });
                    setIsSaFormOpen(true);
                  }
                }}
                style={{ background: isSaFormOpen ? 'var(--secondary)' : 'linear-gradient(135deg, #7c3aed 0%, #4c1d95 100%)' }}
              >
                {isSaFormOpen ? <X size={16} /> : <PlusCircle size={16} />}
                {isSaFormOpen ? 'Back to SA Register' : 'New Fabric Return (SA)'}
              </button>
            </div>
          </div>

          {/* Form Mode */}
          {isSaFormOpen ? (
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-light)', borderRadius: '12px', padding: '1.5rem', marginTop: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', borderBottom: '1px solid var(--border-light)', paddingBottom: '0.75rem' }}>
                <h3 style={{ margin: 0, color: 'var(--primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  {editingSa ? <Edit size={18} /> : <PlusCircle size={18} />}
                  {editingSa ? `Edit Stock Return Voucher (${(editingSa.saNo || '').replace(/^SA-/i, 'RE-')})` : 'Issue Stock Return Voucher (Auto Return #: RE-01...)'}
                </h3>
                <span style={{ fontSize: '0.78rem', background: 'rgba(124, 58, 237, 0.15)', color: '#8b5cf6', padding: '3px 10px', borderRadius: '6px', fontWeight: 700, border: '1px solid rgba(124, 58, 237, 0.3)' }}>
                  No Job Card Needed
                </span>
              </div>

              <form onSubmit={handleCreateSaSubmit}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.2rem' }}>
                  <div>
                    <label style={labelStyle}>Date *</label>
                    <input
                      type="date"
                      value={saForm.date}
                      onChange={e => setSaForm(prev => ({ ...prev, date: e.target.value }))}
                      style={inputStyle}
                      required
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>Party / Vendor Name *</label>
                    <input
                      type="text"
                      list="saPartyOptions"
                      placeholder="Type or select Party / Vendor..."
                      value={saForm.partyName}
                      onChange={e => setSaForm(prev => ({ ...prev, partyName: e.target.value }))}
                      style={inputStyle}
                      required
                    />
                    <datalist id="saPartyOptions">
                      {Array.from(new Set([...partiesList, ...vendorsList.map(v => v.vendorName || v)])).map((p, idx) => (
                        <option key={idx} value={p} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label style={labelStyle}>Vendor Challan No (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. VC-10492 / Bill No..."
                      value={saForm.vendorChallanNo}
                      onChange={e => setSaForm(prev => ({ ...prev, vendorChallanNo: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>Adjustment Type</label>
                    <select
                      value={saForm.adjustmentType}
                      onChange={e => setSaForm(prev => ({ ...prev, adjustmentType: e.target.value }))}
                      style={inputStyle}
                    >
                      <option value="RETURN_REJECTED">Fabric Return / Rejected Outward (Deducts Stock)</option>
                      <option value="STOCK_DEDUCTION">Stock Deduction / Loss (Deducts Stock)</option>
                      <option value="STOCK_ADDITION">Stock Addition / Adjustment (Adds Stock)</option>
                    </select>
                  </div>

                  <div>
                    <label style={labelStyle}>Fabric Quality *</label>
                    <select
                      value={saForm.fabricQuality}
                      onChange={handleSaFabricChange}
                      style={inputStyle}
                      required
                    >
                      <option value="">Select Fabric Quality…</option>
                      {fabricsList.map((f, idx) => (
                        <option key={idx} value={f}>{f}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={labelStyle}>Panna (Width)</label>
                    <select
                      value={saForm.panna}
                      onChange={e => setSaForm(prev => ({ ...prev, panna: e.target.value }))}
                      style={inputStyle}
                    >
                      <option value="">Select Panna…</option>
                      {widthsList.map((w, idx) => (
                        <option key={idx} value={w}>{w}"</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={labelStyle}>Lot No *</label>
                    <select
                      value={saForm.lotNo}
                      onChange={handleSaLotChange}
                      style={inputStyle}
                    >
                      <option value="">Select Lot No…</option>
                      {saAvailableLots.map((l, idx) => (
                        <option key={idx} value={l.lotNo}>
                          Lot #{l.lotNo} ({l.currentStock} mtr avail)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={labelStyle}>Reason / Remark</label>
                    <input
                      type="text"
                      placeholder="e.g. Defective Fabric Return, Quality Rejection..."
                      value={saForm.reason}
                      onChange={e => setSaForm(prev => ({ ...prev, reason: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>Additional Notes</label>
                    <input
                      type="text"
                      placeholder="Additional notes or remarks..."
                      value={saForm.notes}
                      onChange={e => setSaForm(prev => ({ ...prev, notes: e.target.value }))}
                      style={inputStyle}
                    />
                  </div>
                </div>

                {/* TP / Rolls Entry Grid */}
                <div style={{ background: 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '8px', border: '1px solid var(--border-light)', marginBottom: '1.2rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                      TP / Roll Details ({saForm.tpDetails.length} Rolls)
                    </span>
                    <button type="button" onClick={addSaTpRow} className="btn-secondary" style={{ padding: '0.2rem 0.6rem', fontSize: '0.78rem' }}>
                      <Plus size={14} /> Add Roll Row
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {saForm.tpDetails.map((tp, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '80px 1fr 1fr 40px', gap: '0.75rem', alignItems: 'center' }}>
                        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)' }}>TP-{tp.tpNo}</span>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Return Meters (mtr)..."
                          value={tp.tpMeter}
                          onChange={e => updateSaTpRow(idx, 'tpMeter', e.target.value)}
                          style={inputStyle}
                          required
                        />
                        <input
                          type="text"
                          placeholder="Lot No (optional)..."
                          value={tp.lotNo || saForm.lotNo}
                          onChange={e => updateSaTpRow(idx, 'lotNo', e.target.value)}
                          style={inputStyle}
                        />
                        {saForm.tpDetails.length > 1 && (
                          <button type="button" onClick={() => removeSaTpRow(idx)} style={{ background: 'none', border: 'none', color: 'var(--danger)', cursor: 'pointer', padding: '0.3rem' }}>
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      Total Rolls: <strong>{saForm.tpDetails.length}</strong>
                    </span>
                    <span style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--primary)' }}>
                      Total Return Meters: {saForm.tpDetails.reduce((sum, r) => sum + (parseFloat(r.tpMeter) || 0), 0).toFixed(2)} mtr
                    </span>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                  <button type="button" onClick={() => { setIsSaFormOpen(false); setEditingSa(null); }} className="btn-secondary">
                    Cancel
                  </button>
                  <button type="submit" className="btn-primary" disabled={loading} style={{ background: 'linear-gradient(135deg, #7c3aed 0%, #4c1d95 100%)' }}>
                    {loading ? 'Saving...' : editingSa ? 'Update SA Voucher' : 'Save & Issue SA Voucher'}
                  </button>
                </div>
              </form>
            </div>
          ) : (
            /* Register Table Mode */
            <div className="table-responsive" style={{ marginTop: '1rem' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Voucher #</th>
                    <th>Date</th>
                    <th>Party / Vendor</th>
                    <th>Vendor Challan</th>
                    <th>Fabric Quality</th>
                    <th>Lot No(s)</th>
                    <th>Type</th>
                    <th style={{ textAlign: 'center' }}>TP / Rolls</th>
                    <th style={{ textAlign: 'right' }}>Total Return (mtr)</th>
                    <th>Reason</th>
                    <th style={{ textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {(() => {
                    const filteredSa = stockAdjustments.filter(sa => {
                      if (saDateStart && new Date(sa.date) < new Date(saDateStart)) return false;
                      if (saDateEnd && new Date(sa.date) > new Date(saDateEnd + 'T23:59:59')) return false;
                      if (!saSearch) return true;
                      const s = saSearch.toLowerCase();
                      return (sa.saNo || '').toLowerCase().includes(s) ||
                        (sa.partyName || '').toLowerCase().includes(s) ||
                        (sa.vendorChallanNo || '').toLowerCase().includes(s) ||
                        (sa.fabricQuality || '').toLowerCase().includes(s) ||
                        (sa.lotNo || '').toLowerCase().includes(s) ||
                        (sa.reason || '').toLowerCase().includes(s);
                    });

                    if (filteredSa.length === 0) {
                      return (
                        <tr>
                          <td colSpan="11" style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                            No stock adjustment / fabric return records found. Click <strong>"New Fabric Return (SA)"</strong> to create one.
                          </td>
                        </tr>
                      );
                    }

                    return filteredSa.map((sa, idx) => (
                      <tr key={idx}>
                        <td style={{ fontWeight: 700, color: 'var(--primary)' }}>{(sa.saNo || '').replace(/^SA-/i, 'RE-')}</td>
                        <td style={{ color: 'var(--text-muted)' }}>
                          {formatDateDDMMYYYY(sa.date)}
                        </td>
                        <td style={{ fontWeight: 600 }}>{sa.partyName || '—'}</td>
                        <td style={{ color: 'var(--text-muted)' }}>{sa.vendorChallanNo || '—'}</td>
                        <td>{sa.fabricQuality}{sa.panna ? ` (${sa.panna}")` : ''}</td>
                        <td>{sa.lotNo ? `#${sa.lotNo}` : '—'}</td>
                        <td>
                          <span style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '4px',
                            background: sa.adjustmentType === 'STOCK_ADDITION' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                            color: sa.adjustmentType === 'STOCK_ADDITION' ? '#10b981' : '#f87171',
                            border: `1px solid ${sa.adjustmentType === 'STOCK_ADDITION' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`
                          }}>
                            {sa.adjustmentType === 'RETURN_REJECTED' ? 'Return / Rejected' : sa.adjustmentType}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center', fontWeight: 600 }}>{sa.totalTp || (sa.tpDetails ? sa.tpDetails.length : 1)}</td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: sa.adjustmentType === 'STOCK_ADDITION' ? 'var(--success)' : 'var(--danger)' }}>
                          {sa.adjustmentType === 'STOCK_ADDITION' ? '+' : '-'}{Number(sa.totalMtr || 0).toFixed(2)} mtr
                        </td>
                        <td style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{sa.reason || '—'}</td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center' }}>
                            <button
                              onClick={() => handleDownloadSaPdf(sa._id, sa.saNo)}
                              className="btn-icon"
                              title="Download Printable SA Voucher PDF"
                              style={{ color: '#8b5cf6' }}
                            >
                              <FileDown size={16} />
                            </button>
                            <button
                              onClick={() => handleEditSa(sa)}
                              className="btn-icon"
                              title="Edit Stock Adjustment Voucher"
                              style={{ color: 'var(--primary)' }}
                            >
                              <Edit size={16} />
                            </button>
                            <button
                              onClick={() => setSaDeleteTarget(sa)}
                              className="btn-icon"
                              title="Delete SA Voucher & Restore Stock"
                              style={{ color: 'var(--danger)' }}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            </div>
          )}

          {/* Delete SA Confirmation Modal */}
          {saDeleteTarget && (
            <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100 }}>
              <div style={{ background: 'var(--card-bg)', border: '1px solid var(--border-light)', borderRadius: '12px', padding: '1.5rem', maxWidth: '420px', width: '90%' }}>
                <h3 style={{ margin: 0, color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <AlertCircle size={20} /> Delete Stock Adjustment {saDeleteTarget.saNo}?
                </h3>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: '0.75rem 0 1.25rem' }}>
                  Deleting this Stock Adjustment voucher will revert all corresponding lot outward/inward dispatches and restore lot stock balances.
                </p>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                  <button className="btn-secondary" onClick={() => setSaDeleteTarget(null)}>Cancel</button>
                  <button className="btn-primary" style={{ background: 'var(--danger)' }} onClick={handleDeleteSa}>Confirm Delete</button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Challan Tab ── */}
      {activeTab === 'challan' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>

          {/* Header Banner & Metrics Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
            <div className="glass-panel" style={{ padding: '0.9rem 1.1rem', borderLeft: '4px solid #38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Total Challans</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: 'var(--text-primary)', marginTop: 2 }}>{challans.length} <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>records</span></div>
              </div>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(56,189,248,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FileText size={18} color="#38bdf8" />
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '0.9rem 1.1rem', borderLeft: '4px solid #34d399', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Invoiced & Billed</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#34d399', marginTop: 2 }}>
                  {challans.filter(c => c.status === 'INVOICED').length} <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>billed</span>
                </div>
              </div>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(52,211,153,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <CheckCircle size={18} color="#34d399" />
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '0.9rem 1.1rem', borderLeft: '4px solid #fbbf24', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Pending Invoice</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#fbbf24', marginTop: 2 }}>
                  {challans.filter(c => c.status !== 'INVOICED').length} <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>pending</span>
                </div>
              </div>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(251,191,36,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Clock size={18} color="#fbbf24" />
              </div>
            </div>

            <div className="glass-panel" style={{ padding: '0.9rem 1.1rem', borderLeft: '4px solid #a78bfa', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700, textTransform: 'uppercase' }}>Total Dispatched Mtr</span>
                <div style={{ fontSize: '1.4rem', fontWeight: 900, color: '#a78bfa', marginTop: 2 }}>
                  {challans.reduce((sum, c) => sum + (parseFloat(c.totalMtr) || 0), 0).toFixed(2)} <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>mtr</span>
                </div>
              </div>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'rgba(167,139,250,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Receipt size={18} color="#a78bfa" />
              </div>
            </div>
          </div>

          {/* Action Toolbar & Filters */}
          <div className="glass-panel" style={{ padding: '1rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                📜 Fabric Dispatch Challans Register
              </h2>
              <ScreenGroupRoster screenId="jobcards_fabric" />
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
              {selectedChallanIds.length > 0 && (
                <button
                  className="btn-primary"
                  style={{ background: 'linear-gradient(135deg,#7c3aed,#6366f1)', fontSize: '0.78rem', padding: '0.45rem 0.9rem', display: 'inline-flex', alignItems: 'center', gap: '6px', boxShadow: '0 4px 12px rgba(124, 58, 237, 0.3)' }}
                  onClick={() => {

                    const selected = Object.values(selectedChallanMap);
                    const alreadyBilled = selected.filter(c => c && (c.status === 'INVOICED' || c.billingStatus === 'INVOICED' || c.isBilled || Boolean(c.invoiceNo)));
                    if (alreadyBilled.length > 0) {
                      const details = alreadyBilled.map(c => `EDP-${c.challanNo}${c.invoiceNo ? ` (Invoice #${c.invoiceNo})` : ''}`).join(', ');
                      alert(`⚠️ Cannot merge or create bill: The following selected challan(s) are already billed:\n${details}\n\nA delivery challan cannot be billed a 2nd time.`);
                      return;
                    }
                    const normalizeKey = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                    const customerKeys = new Set(selected.map(c => normalizeKey(c.billTo || c.partyName)).filter(Boolean));
                    const partyNameKeys = new Set(selected.map(c => normalizeKey(c.partyName || c.billTo)).filter(Boolean));

                    if (customerKeys.size > 1 && partyNameKeys.size > 1) {
                      const partyList = [...new Set(selected.map(c => c.billTo || c.partyName).filter(Boolean))].join(', ');
                      alert(`Cannot merge Challans from different customers. Selected Challans belong to multiple customers: ${partyList}`);
                      return;
                    }
                    if (onNavigateToBilling) onNavigateToBilling(selected);
                  }}
                >
                  <Receipt size={14} /> Merge & Create Invoice ({selectedChallanIds.length}/10)
                </button>
              )}
              {/* Search */}
              <div style={{ position: 'relative' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input type="text" placeholder="Search challan no, party, job, fabric..." value={challanSearch} onChange={e => setChallanSearch(e.target.value)} style={{ ...inputStyle, width: '230px', paddingLeft: '2rem' }} />
              </div>
              <UnifiedFilterPopover
                categories={challanFilterCategories}
                activeFilters={challanFilters}
                onChange={setChallanFilters}
                placeholder="Filters"
              />
              <DateRangePicker
                preset={challanDatePreset}
                onChange={({ preset: p, dateStart: ds, dateEnd: de }) => {
                  setChallanDatePreset(p);
                  setChallanDateStart(ds);
                  setChallanDateEnd(de);
                }}
                customStart={customChallanDateStart}
                customEnd={customChallanDateEnd}
                onCustomChange={(s, e) => {
                  setCustomChallanDateStart(s);
                  setCustomChallanDateEnd(e);
                }}
              />
              <button className="btn-primary" onClick={() => { resetChallanForm(); setEditingChallan(null); setIsChallanOpen(true); }} style={{ padding: '0.45rem 1rem', fontSize: '0.85rem', fontWeight: 800 }}>
                <PlusCircle size={16} /> New Challan
              </button>
              {currentUser?.role === 'admin' && (
                <button
                  type="button"
                  className="btn-secondary"
                  title="Reconcile unlinked challans with fabric outward stock ledger"
                  onClick={handleReconcileChallans}
                  style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <RefreshCw size={14} /> Reconcile Outwards
                </button>
              )}
            </div>
          </div>

          {/* Bulk Challans Selection Action Bar */}
          {Object.keys(selectedChallanMap).length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.65rem 1.1rem', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid #38bdf8', borderRadius: '10px', boxShadow: '0 4px 14px rgba(56, 189, 248, 0.2)', marginBottom: '0.8rem' }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle size={16} color="#38bdf8" />
                <span>{Object.keys(selectedChallanMap).length} Delivery Challan{Object.keys(selectedChallanMap).length > 1 ? 's' : ''} Selected</span>
              </div>
              <div style={{ display: 'flex', gap: '0.6rem' }}>
                <button
                  onClick={async () => {
                    const ids = Object.keys(selectedChallanMap);
                    if (ids.length === 0) return;
                    try {
                      await api.downloadBulkFabricChallanPdf(ids, `Combined_Fabric_Challans_${ids.length}_Items.pdf`);
                      triggerPushNotification('📥 Combined Challans PDF Downloaded', `${ids.length} Fabric Challans merged into 1 single multi-page PDF document.`, 'success');
                    } catch (e) {
                      alert('Error downloading combined PDF: ' + e.message);
                    }
                  }}
                  className="btn-primary"
                  style={{ padding: '0.45rem 1.1rem', fontSize: '0.82rem', background: 'linear-gradient(135deg, #10b981, #059669)', border: 'none', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <FileDown size={15} />
                  Download Combined PDF ({Object.keys(selectedChallanMap).length})
                </button>
                <button
                  onClick={() => handleCreateBillFromChallan(Object.values(selectedChallanMap))}
                  className="btn-primary"
                  style={{ padding: '0.45rem 1.1rem', fontSize: '0.82rem', background: 'linear-gradient(135deg, #7c3aed, #6366f1)', border: 'none', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <Receipt size={15} />
                  Create Bill ({Object.keys(selectedChallanMap).length})
                </button>
                <button
                  onClick={() => setSelectedChallanMap({})}
                  className="btn-secondary"
                  style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}
                >
                  Clear Selection
                </button>
              </div>
            </div>
          )}

          {/* Table Container */}
          <div className="table-responsive-wrapper" style={{ padding: 0, border: '1px solid var(--border-light)' }}>
            <div className="table-responsive" style={{ width: '100%' }}>
              {(() => {
                const filteredChallans = challans.filter(c => {
                  if (challanFilters.party && challanFilters.party.length > 0) {
                    const p = c.partyName || c.billTo;
                    if (!challanFilters.party.includes(p)) return false;
                  }
                  return true;
                }).sort((a, b) => {
                  if (!challanSortState.columnKey || !challanSortState.order) return 0;
                  const { columnKey, order } = challanSortState;
                  const mult = order === 'asc' ? 1 : -1;
                  let valA = a[columnKey];
                  let valB = b[columnKey];
                  if (columnKey === 'totalMtr' || columnKey === 'totalRolls') {
                    return ((Number(valA) || 0) - (Number(valB) || 0)) * mult;
                  }
                  if (columnKey === 'date') {
                    return (new Date(valA || 0).getTime() - new Date(valB || 0).getTime()) * mult;
                  }
                  if (columnKey === 'challanNo' || columnKey === 'lotNo' || columnKey === 'jobNo') {
                    return String(valA || '').localeCompare(String(valB || ''), undefined, { numeric: true }) * mult;
                  }
                  return String(valA || '').localeCompare(String(valB || '')) * mult;
                });
                const displayedChallans = filteredChallans.slice(0, challanVisibleCount);

                return (
                  <table className="data-table" style={{ width: '100%', minWidth: '950px', fontSize: '0.8rem', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'linear-gradient(135deg, rgba(30,41,59,0.9), rgba(15,23,42,0.9))', borderBottom: '1px solid var(--border-light)' }}>
                        <MasterCheckboxTh
                          style={{ position: 'sticky', left: 0, zIndex: 22, background: 'rgba(20,29,44,0.95)' }}
                          allChecked={displayedChallans.length > 0 && displayedChallans.every(c => !!selectedChallanMap[c._id])}
                          indeterminate={displayedChallans.some(c => !!selectedChallanMap[c._id]) && !displayedChallans.every(c => !!selectedChallanMap[c._id])}
                          onChange={e => {
                            if (e.target.checked) {
                              setSelectedChallanMap(prev => {
                                const copy = { ...prev };
                                displayedChallans.forEach(c => { copy[c._id] = c; });
                                return copy;
                              });
                            } else {
                              setSelectedChallanMap({});
                            }
                          }}
                        />
                        <ErpTh columnKey="challanNo" sortState={challanSortState} onSortChange={setChallanSortState} width="95px" style={{ position: 'sticky', left: 42, zIndex: 22, background: 'rgba(20,29,44,0.95)', boxShadow: '2px 0 6px rgba(0,0,0,0.15)' }}>Ch. No</ErpTh>
                        <ErpTh columnKey="status" sortState={challanSortState} onSortChange={setChallanSortState} width="90px">Status</ErpTh>
                        <ErpTh columnKey="date" sortState={challanSortState} onSortChange={setChallanSortState} width="95px">Date</ErpTh>
                        <ErpTh columnKey="billTo" sortState={challanSortState} onSortChange={setChallanSortState}>Bill To / Party</ErpTh>
                        <ErpTh columnKey="lotNo" sortState={challanSortState} onSortChange={setChallanSortState} width="80px">Lot No</ErpTh>
                        <ErpTh columnKey="fabricQuality" sortState={challanSortState} onSortChange={setChallanSortState}>Fabric</ErpTh>
                        <ErpTh columnKey="jobNo" sortState={challanSortState} onSortChange={setChallanSortState} width="110px">Job No</ErpTh>
                        <ErpTh columnKey="panna" sortState={challanSortState} onSortChange={setChallanSortState} align="center" width="60px">Panna</ErpTh>
                        <ErpTh columnKey="totalRolls" sortState={challanSortState} onSortChange={setChallanSortState} align="center" width="45px">TP</ErpTh>
                        <ErpTh columnKey="totalMtr" sortState={challanSortState} onSortChange={setChallanSortState} align="right" width="105px">Total Mtr</ErpTh>
                        <ErpTh hideSort align="center" width="200px" style={{ position: 'sticky', right: 0, zIndex: 22, background: 'linear-gradient(135deg, rgba(30,41,59,0.95), rgba(15,23,42,0.95))', boxShadow: '-2px 0 6px rgba(0,0,0,0.2)' }}>Actions</ErpTh>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedChallans.length === 0 && (
                        <tr><td colSpan={12} style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>No challans found matching filters. Click "New Challan" to create one.</td></tr>
                      )}
                      {displayedChallans.map(ch => (
                        <tr key={ch._id} style={{ borderBottom: '1px solid var(--border-light)', transition: 'background-color 0.15s', background: getRowHighlightStyle(!!selectedChallanMap[ch._id]) }}>
                          <RowCheckboxTd
                            style={{ position: 'sticky', left: 0, zIndex: 11, background: 'var(--bg-card, #ffffff)' }}
                            checked={!!selectedChallanMap[ch._id]}
                            onChange={e => {
                              if (e.target.checked) {
                                setSelectedChallanMap(prev => ({ ...prev, [ch._id]: ch }));
                              } else {
                                setSelectedChallanMap(prev => {
                                  const copy = { ...prev };
                                  delete copy[ch._id];
                                  return copy;
                                });
                              }
                            }}
                          />
                          <td style={{ padding: '0.6rem 0.5rem', whiteSpace: 'nowrap', position: 'sticky', left: 42, zIndex: 11, background: 'var(--bg-card, #ffffff)', boxShadow: '2px 0 6px rgba(0,0,0,0.05)' }}>
                            <span style={{ padding: '0.2rem 0.5rem', borderRadius: 4, fontWeight: 900, color: '#38bdf8', background: 'rgba(56,189,248,0.12)', border: '1px solid rgba(56,189,248,0.25)', fontSize: '0.78rem' }}>
                              EDP-{ch.challanNo}
                            </span>
                          </td>
                          <td style={{ padding: '0.6rem 0.5rem' }}>
                            {ch.status === 'INVOICED' ? (
                              <span
                                title={ch.invoiceNo ? `Tax Invoice #${ch.invoiceNo}` : 'Invoiced'}
                                style={{
                                  background: 'rgba(52,211,153,0.15)',
                                  color: '#34d399',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  border: '1px solid rgba(52,211,153,0.3)',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                INVOICED {ch.invoiceNo ? `(${ch.invoiceNo})` : ''}
                              </span>
                            ) : (
                              <span style={{ background: 'rgba(251,191,36,0.15)', color: '#fbbf24', fontSize: '0.68rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', border: '1px solid rgba(251,191,36,0.3)' }}>
                                PENDING
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '0.6rem 0.5rem', whiteSpace: 'nowrap', color: 'var(--text-muted)' }}>{formatDateDDMMYYYY(ch.date)}</td>
                          <td style={{ padding: '0.6rem 0.5rem', fontWeight: 700, color: '#a78bfa' }}>{ch.billTo || ch.partyName || '—'}</td>
                          <td style={{ padding: '0.6rem 0.5rem', maxWidth: '220px' }}>
                            {ch.lotNo != null && String(ch.lotNo).trim() !== '' ? (
                              <div>
                                <span
                                  title={`#${ch.lotNo}`}
                                  style={{
                                    display: 'inline-block',
                                    maxWidth: '200px',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                    verticalAlign: 'middle',
                                    background: 'rgba(16,185,129,0.12)',
                                    color: '#10b981',
                                    padding: '2px 8px',
                                    borderRadius: 6,
                                    fontWeight: 700,
                                    fontSize: '0.75rem',
                                    border: '1px solid rgba(16,185,129,0.25)'
                                  }}
                                >
                                  #{ch.lotNo}
                                </span>
                                {(() => {
                                  const lotInfo = lotRecords.find(l => String(l.lotNo) === String(ch.lotNo));
                                  if (!lotInfo || !lotInfo.totalInward) return null;
                                  const totalIn = lotInfo.totalInward;
                                  const totalOut = lotInfo.totalOutward;
                                  const usagePct = Math.min(100, Math.round((totalOut / totalIn) * 100));
                                  const pColor = usagePct >= 100 ? '#ef4444' : usagePct >= 85 ? '#f59e0b' : '#10b981';
                                  return (
                                    <div style={{ marginTop: '3px', width: '100%', maxWidth: '140px' }} title={`Lot #${ch.lotNo}: ${totalOut.toFixed(1)}m dispatched of ${totalIn.toFixed(1)}m inward (${usagePct}% used)`}>
                                      <div style={{ width: '100%', height: '5px', background: '#e2e8f0', borderRadius: '3px', overflow: 'hidden' }}>
                                        <div style={{ width: `${usagePct}%`, height: '100%', background: pColor, borderRadius: '3px', transition: 'width 0.3s ease' }} />
                                      </div>
                                      <div style={{ fontSize: '0.65rem', color: '#64748b', marginTop: '1px', fontWeight: 600 }}>
                                        {usagePct}% used ({lotInfo.currentStock.toFixed(0)}m left)
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            ) : '—'}
                          </td>
                          <td style={{ padding: '0.6rem 0.5rem', color: 'var(--text-primary)', whiteSpace: 'nowrap' }}>{ch.fabricName || '—'}</td>
                          <td style={{ padding: '0.6rem 0.5rem', whiteSpace: 'nowrap' }}>
                            {renderJobNoBadge(ch.jobNo)}
                          </td>
                          <td style={{ padding: '0.6rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>{ch.panna || '—'}</td>
                          <td style={{ padding: '0.6rem 0.5rem', textAlign: 'center', fontWeight: 800, color: 'var(--text-primary)' }}>{ch.totalTp}</td>
                          <td style={{ padding: '0.6rem 0.5rem', textAlign: 'right', fontWeight: 900, color: '#10b981', whiteSpace: 'nowrap', fontSize: '0.88rem' }}>{parseFloat(ch.totalMtr || 0).toFixed(2)} mtr</td>
                          <td style={{ padding: '0.5rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap', position: 'sticky', right: 0, zIndex: 11, background: 'var(--bg-card, #ffffff)', boxShadow: '-2px 0 6px rgba(0,0,0,0.06)' }}>
                            {(() => {
                              const challanActions = [
                                {
                                  id: 'view',
                                  icon: Eye,
                                  label: 'View',
                                  tooltip: 'View Delivery Challan',
                                  variant: 'default',
                                  color: '#38bdf8',
                                  onClick: () => setViewChallanModal(ch),
                                  isPrimary: true
                                },
                                ...((ch.status !== 'INVOICED' && !ch.isBilled && !ch.invoiceNo) ? [
                                  {
                                    id: 'bill',
                                    icon: Receipt,
                                    label: 'Create Bill',
                                    tooltip: 'Create Tax Invoice / Bill',
                                    variant: 'purple',
                                    color: '#a78bfa',
                                    onClick: () => handleCreateBillFromChallan(ch),
                                    isPrimary: true
                                  }
                                ] : [
                                  {
                                    id: 'bill',
                                    icon: CheckCircle,
                                    label: ch.invoiceNo ? `Billed #${ch.invoiceNo}` : 'Billed',
                                    tooltip: `Already Billed in Invoice #${ch.invoiceNo || ''}`,
                                    variant: 'success',
                                    color: '#10b981',
                                    onClick: () => {
                                      alert(`Challan EDP-${ch.challanNo} is already billed in Invoice #${ch.invoiceNo || 'N/A'}. A delivery challan cannot be billed a 2nd time.`);
                                    },
                                    isPrimary: false
                                  }
                                ]),
                                {
                                  id: 'download',
                                  icon: FileDown,
                                  label: 'Download PDF',
                                  tooltip: 'Download Challan PDF',
                                  variant: 'success',
                                  color: '#34d399',
                                  onClick: () => handleDownloadChallanPdf(ch._id, ch.challanNo),
                                  isPrimary: false
                                },
                                ...(ch.status !== 'INVOICED' ? [
                                  {
                                    id: 'edit',
                                    icon: Edit,
                                    label: 'Edit',
                                    tooltip: 'Edit Challan',
                                    variant: 'primary',
                                    color: 'var(--primary)',
                                    onClick: () => startEditChallan(ch),
                                    isPrimary: false
                                  },
                                  {
                                    id: 'delete',
                                    icon: Trash2,
                                    label: 'Delete',
                                    tooltip: 'Delete Challan',
                                    variant: 'danger',
                                    color: '#f87171',
                                    onClick: () => setChallanDeleteTarget({ id: ch._id, label: `Challan EDP-${ch.challanNo}` }),
                                    isPrimary: false
                                  }
                                ] : [])
                              ];

                              return <SmartActionGroup actions={challanActions} maxInlineMobile={2} align="center" />;
                            })()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>

          {/* Infinite Scroll & Chunking Dock */}
          <InfiniteScrollPagination
            hasMore={challans.length > challanVisibleCount}
            loading={false}
            loadingMore={challanLoadingMore}
            onLoadMore={() => {
              if (challanLoadingMore || challans.length <= challanVisibleCount) return;
              setChallanLoadingMore(true);
              setTimeout(() => {
                setChallanVisibleCount(c => Math.min(challans.length, c + 50));
                setChallanLoadingMore(false);
              }, 120);
            }}
            page={Math.ceil(challanVisibleCount / 50)}
            pages={Math.max(1, Math.ceil(challans.length / 50))}
            total={challans.length}
            currentCount={Math.min(challanVisibleCount, challans.length)}
            itemName="challans"
            onLoadAll={() => setChallanVisibleCount(challans.length)}
          />
        </div>
      )}

      {/* ── Challan Delete Confirm ── */}
      {challanDeleteTarget && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, padding: '12px', background: 'rgba(0,0,0,0.6)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div role="dialog" aria-modal="true" className="glass-panel" style={{ width: 'min(100%, 380px)', maxWidth: 'calc(100vw - 24px)', padding: '1.5rem', textAlign: 'center', boxSizing: 'border-box' }}>
            <AlertTriangle size={36} style={{ color: 'var(--danger)', marginBottom: '1rem' }} />
            <p style={{ marginBottom: '1.5rem' }}>Delete <strong>{challanDeleteTarget.label}</strong>?</p>
            <div style={{ display: 'flex', gap: '1rem' }}>
              <button className="btn-secondary" style={{ flex: 1 }} onClick={() => setChallanDeleteTarget(null)}>Cancel</button>
              <button className="btn-danger" style={{ flex: 1 }} onClick={handleChallanDelete}>Delete</button>
            </div>
          </div>
        </div>
      )}

      {/* ── Challan View Modal (White & Blue Theme) ── */}
      {viewChallanModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}>
          <div style={{ width: '100%', maxWidth: '650px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '16px', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)', color: '#0f172a' }}>
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.85rem', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ margin: 0, color: '#2563eb', fontWeight: 800, fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  📄 Delivery Challan EDP-{viewChallanModal.challanNo}
                </h3>
                <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 600 }}>
                  Date: {formatDateDDMMYYYY(viewChallanModal.date)}
                </span>
              </div>
              <button onClick={() => setViewChallanModal(null)} style={{ background: '#f1f5f9', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.4rem', cursor: 'pointer', color: '#475569' }}>
                <X size={18} />
              </button>
            </div>

            {/* Details Grid - White & Blue */}
            <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', fontSize: '0.85rem', marginBottom: '1.25rem', background: '#f8fafc', padding: '1.1rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
              <div><span style={{ color: '#64748b', fontWeight: 600 }}>Billed To:</span> <strong style={{ color: '#2563eb', fontWeight: 800 }}>{viewChallanModal.billTo || viewChallanModal.partyName || '—'}</strong></div>
              <div><span style={{ color: '#64748b', fontWeight: 600 }}>Party / Delivery:</span> <strong style={{ color: '#0f172a', fontWeight: 700 }}>{viewChallanModal.partyName || '—'}</strong></div>
              <div><span style={{ color: '#64748b', fontWeight: 600 }}>Job No:</span> <strong style={{ color: '#1d4ed8', fontWeight: 800 }}>#{viewChallanModal.jobNo || '—'}</strong></div>
              <div><span style={{ color: '#64748b', fontWeight: 600 }}>Design / Name:</span> <strong style={{ color: '#0f172a' }}>{viewChallanModal.designNo || '—'}</strong></div>
              <div><span style={{ color: '#64748b', fontWeight: 600 }}>Fabric Quality:</span> <strong style={{ color: '#0f172a' }}>{viewChallanModal.fabricName || '—'}</strong> ({viewChallanModal.panna || '58'}")</div>
              <div><span style={{ color: '#64748b', fontWeight: 600 }}>Lot No:</span> <strong style={{ color: '#0f172a' }}>{viewChallanModal.lotNo ? `#${viewChallanModal.lotNo}` : '—'}</strong></div>
              <div><span style={{ color: '#64748b', fontWeight: 600 }}>Delivery By:</span> <strong style={{ color: '#0f172a' }}>{viewChallanModal.deliveryBy || '—'}</strong></div>
              {viewChallanModal.vendorChallanNo && <div><span style={{ color: '#64748b', fontWeight: 600 }}>Vendor Ch:</span> <strong style={{ color: '#0f172a' }}>{viewChallanModal.vendorChallanNo}</strong></div>}
              {viewChallanModal.pcs && <div><span style={{ color: '#64748b', fontWeight: 600 }}>PCS:</span> <strong style={{ color: '#0f172a' }}>{viewChallanModal.pcs} pcs</strong></div>}
            </div>

            {/* TP Details List - Full Breakdown with Assigned Lot & Percentage */}
            {viewChallanModal.tpDetails && viewChallanModal.tpDetails.length > 0 && (() => {
              const activeTps = viewChallanModal.tpDetails.filter(tp => (parseFloat(tp.tpMeter) || 0) > 0 || (parseFloat(tp.freshMtr) || 0) > 0);
              const displayList = activeTps.length > 0 ? activeTps : viewChallanModal.tpDetails;
              const totalRolls = displayList.length;
              const hasDetailedMeters = displayList.some(tp => (parseFloat(tp.freshMtr) || 0) > 0 || (parseFloat(tp.westMtr) || 0) > 0);
              const sumFresh = displayList.reduce((acc, r) => acc + (parseFloat(r.freshMtr) || 0), 0);
              const sumWest = displayList.reduce((acc, r) => acc + (parseFloat(r.westMtr) || 0), 0);
              const sumMtr = displayList.reduce((acc, r) => acc + (parseFloat(r.tpMeter) || 0), 0) || parseFloat(viewChallanModal.totalMtr || 0);

              return (
                <div style={{ marginBottom: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#1e40af', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>📦 TP / Roll Breakdown</span>
                      <span style={{ background: '#dbeafe', color: '#1d4ed8', padding: '2px 8px', borderRadius: '12px', fontSize: '0.75rem', fontWeight: 800 }}>
                        {totalRolls} Rolls
                      </span>
                    </div>
                    <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 700 }}>
                      Avg: {totalRolls > 0 ? (sumMtr / totalRolls).toFixed(1) : 0} m/roll
                    </span>
                  </div>

                  <div style={{ maxHeight: '280px', overflowY: 'auto', border: '1.5px solid #bfdbfe', borderRadius: '10px', boxShadow: '0 2px 6px rgba(0,0,0,0.04)' }}>
                    <table style={{ width: '100%', fontSize: '0.84rem', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: '#eff6ff', borderBottom: '1.5px solid #bfdbfe', textAlign: 'left', color: '#1e40af', position: 'sticky', top: 0, zIndex: 2 }}>
                          <th style={{ padding: '0.6rem 0.75rem', fontWeight: '800' }}>TP #</th>
                          <th style={{ padding: '0.6rem 0.75rem', fontWeight: '800' }}>Assigned Lot</th>
                          {hasDetailedMeters && <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: '800', color: '#059669' }}>Fresh Mtr</th>}
                          {hasDetailedMeters && <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: '800', color: '#d97706' }}>West Mtr</th>}
                          <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: '800' }}>Total Mtr</th>
                          <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right', fontWeight: '800' }}>Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayList.map((tp, idx) => {
                          const mtrVal = parseFloat(tp.tpMeter) || ((parseFloat(tp.freshMtr) || 0) + (parseFloat(tp.westMtr) || 0));
                          const sharePct = sumMtr > 0 ? ((mtrVal / sumMtr) * 100).toFixed(1) : '0.0';
                          const assignedLot = tp.lotNo || viewChallanModal.lotNo || '—';

                          return (
                            <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9', background: idx % 2 === 0 ? '#ffffff' : '#f8fafc', transition: 'background 0.15s ease' }}>
                              <td style={{ padding: '0.55rem 0.75rem' }}>
                                <span style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  padding: '2px 8px',
                                  borderRadius: '6px',
                                  background: '#e0f2fe',
                                  border: '1px solid #bae6fd',
                                  color: '#0369a1',
                                  fontWeight: 800,
                                  fontSize: '0.8rem'
                                }}>
                                  TP-{idx + 1}
                                </span>
                              </td>
                              <td style={{ padding: '0.55rem 0.75rem', fontWeight: '700', color: '#334155' }}>
                                {assignedLot !== '—' ? (
                                  <span style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    padding: '2px 7px',
                                    borderRadius: '5px',
                                    background: '#f1f5f9',
                                    border: '1px solid #cbd5e1',
                                    color: '#0f172a',
                                    fontSize: '0.76rem',
                                    fontWeight: 700
                                  }}>
                                    Lot #{String(assignedLot).replace(/^#/, '')}
                                  </span>
                                ) : (
                                  <span style={{ color: '#94a3b8' }}>—</span>
                                )}
                              </td>
                              {hasDetailedMeters && (
                                <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right', fontWeight: '800', color: '#059669', fontSize: '0.86rem' }}>
                                  {(parseFloat(tp.freshMtr) || 0).toFixed(2)}m
                                </td>
                              )}
                              {hasDetailedMeters && (
                                <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right', fontWeight: '800', color: '#d97706', fontSize: '0.86rem' }}>
                                  {(parseFloat(tp.westMtr) || 0).toFixed(2)}m
                                </td>
                              )}
                              <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right', fontWeight: '800', color: '#16a34a', fontSize: '0.88rem' }}>
                                {mtrVal.toFixed(2)} mtr
                              </td>
                              <td style={{ padding: '0.55rem 0.75rem', textAlign: 'right', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                                {sharePct}%
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr style={{ background: '#f8fafc', borderTop: '2px solid #e2e8f0', fontWeight: 800 }}>
                          <td colSpan={2} style={{ padding: '0.6rem 0.75rem', color: '#1e40af' }}>
                            Total Breakdown ({totalRolls} Rolls)
                          </td>
                          {hasDetailedMeters && (
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', color: '#059669', fontSize: '0.88rem' }}>
                              {sumFresh.toFixed(2)}m
                            </td>
                          )}
                          {hasDetailedMeters && (
                            <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', color: '#d97706', fontSize: '0.88rem' }}>
                              {sumWest.toFixed(2)}m
                            </td>
                          )}
                          <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', color: '#16a34a', fontSize: '0.92rem' }}>
                            {sumMtr.toFixed(2)} mtr
                          </td>
                          <td style={{ padding: '0.6rem 0.75rem', textAlign: 'right', color: '#64748b', fontSize: '0.8rem' }}>
                            100%
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              );
            })()}

            {/* Summary Totals - Light Blue Theme (Accurate Dynamic Rolls & Meters) */}
            {(() => {
              const activeTps = (viewChallanModal.tpDetails || []).filter(tp => (parseFloat(tp.tpMeter) || 0) > 0);
              const computedRolls = activeTps.length > 0 ? activeTps.length : (viewChallanModal.totalTp || 0);
              const computedMtr = activeTps.length > 0
                ? activeTps.reduce((sum, r) => sum + (parseFloat(r.tpMeter) || 0), 0)
                : parseFloat(viewChallanModal.totalMtr || 0);

              return (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.85rem 1.1rem', background: '#eff6ff', borderRadius: '10px', border: '1px solid #bfdbfe', marginBottom: '1.25rem' }}>
                  <span style={{ fontSize: '0.88rem', fontWeight: 700, color: '#1e40af' }}>Total Outward Quantity:</span>
                  <span style={{ fontSize: '1.15rem', fontWeight: 900, color: '#1d4ed8' }}>
                    {computedMtr.toFixed(2)} mtr ({computedRolls} Rolls)
                  </span>
                </div>
              );
            })()}

            {/* Action Buttons - White & Blue Theme */}
            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', flexWrap: 'wrap', alignItems: 'center' }}>
              <button onClick={() => setViewChallanModal(null)} style={{ padding: '0.6rem 1.1rem', borderRadius: '8px', border: '1px solid #cbd5e1', backgroundColor: '#f8fafc', color: '#475569', fontWeight: '600', cursor: 'pointer' }}>
                Close
              </button>
              {(viewChallanModal && (viewChallanModal.status === 'INVOICED' || viewChallanModal.billingStatus === 'INVOICED' || viewChallanModal.isBilled || Boolean(viewChallanModal.invoiceNo))) ? (
                <div style={{ padding: '0.55rem 1rem', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid #10b981', color: '#059669', fontWeight: '700', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                  <CheckCircle size={15} /> Billed: {viewChallanModal.invoiceNo ? `Invoice #${viewChallanModal.invoiceNo}` : 'Invoiced'}
                </div>
              ) : (
                <button onClick={() => { setViewChallanModal(null); handleCreateBillFromChallan(viewChallanModal); }} style={{ padding: '0.6rem 1.1rem', borderRadius: '8px', border: 'none', backgroundColor: '#2563eb', color: '#ffffff', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px', boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)' }}>
                  <Receipt size={15} /> Create Bill
                </button>
              )}
              <button onClick={() => handleDownloadChallanPdf(viewChallanModal._id, viewChallanModal.challanNo)} style={{ padding: '0.6rem 1.1rem', borderRadius: '8px', border: 'none', backgroundColor: '#0284c7', color: '#ffffff', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px', boxShadow: '0 4px 12px rgba(2, 132, 199, 0.25)' }}>
                <FileDown size={15} /> Download PDF
              </button>
              <button onClick={() => { setViewChallanModal(null); startEditChallan(viewChallanModal); }} style={{ padding: '0.6rem 1.1rem', borderRadius: '8px', border: '1px solid #2563eb', backgroundColor: '#ffffff', color: '#2563eb', fontWeight: '700', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                <Edit size={15} /> Edit Challan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Challan Form Modal (Responsive 2-Column Desktop + Mobile Tabbed Flow — DARK GLASS THEME) ── */}
      {isChallanOpen && (
        <div className="challan-modal-overlay">
          <div className="challan-modal-box">

            {/* Modal Header Bar */}
            <div className="challan-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: '36px', height: '36px', minWidth: '36px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid rgba(56, 189, 248, 0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#38bdf8' }}>
                  <FileText size={20} />
                </div>
                <div>
                  <h2 style={{ fontSize: '1.15rem', fontWeight: 800, margin: 0, color: '#ffffff', lineHeight: 1.2 }}>
                    {editingChallan ? `Edit Fabric Challan EDP-${editingChallan.challanNo}` : 'New Fabric Challan Dispatch'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={closeChallanModal}
                style={{ background: 'rgba(255, 255, 255, 0.1)', border: '1px solid rgba(255, 255, 255, 0.2)', color: '#ffffff', borderRadius: '8px', width: '32px', height: '32px', minWidth: '32px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'all 0.15s', fontSize: '1.1rem', fontWeight: 700, padding: 0 }}
              >
                ✕
              </button>
            </div>

            {/* Mobile Tab Switcher (Visible on Mobile/Tablet <= 860px) */}
            <div className="challan-mobile-tabs-bar">
              <button
                type="button"
                className={`challan-mobile-tab-btn ${challanMobileTab === 'info' ? 'active' : ''}`}
                onClick={() => setChallanMobileTab('info')}
              >
                <FileText size={15} />
                <span>1. Challan Info</span>
              </button>
              <button
                type="button"
                className={`challan-mobile-tab-btn ${challanMobileTab === 'tp' ? 'active' : ''}`}
                onClick={() => setChallanMobileTab('tp')}
              >
                <Layers size={15} />
                <span>2. TP Meters</span>
                {challanTotalTp > 0 && (
                  <span className="challan-tab-badge">
                    {challanTotalTp}
                  </span>
                )}
              </button>
            </div>

            {/* Modal Form Body */}
            <form onSubmit={handleChallanSubmit} className="challan-modal-form">

              {/* LEFT COLUMN: Metadata, Job & Lot Details */}
              <div className={`challan-col-left ${challanMobileTab !== 'info' ? 'tab-hidden' : ''}`}>

                {/* Section Header: Basic & Party */}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 120px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Date</label>
                    <input type="date" required value={challanForm.date} onChange={e => setChallanForm({ ...challanForm, date: e.target.value })} style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }} />
                  </div>
                  <div style={{ flex: '1.8 1 180px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Party Name</label>
                    <input type="text" list="challan-parties" value={challanForm.partyName} onChange={e => setChallanForm({ ...challanForm, partyName: e.target.value })} style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }} placeholder="Select or type party..." />
                    <datalist id="challan-parties">
                      {partiesList.map((p, i) => <option key={i} value={typeof p === 'string' ? p : p.name} />)}
                    </datalist>
                  </div>
                </div>

                {/* Job Selection & Interactive Pills */}
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>
                      Job No(s)
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {challanForm.partyName && (
                        <span style={{ fontSize: '0.7rem', color: '#38bdf8', fontWeight: 700 }}>
                          Party: {challanForm.partyName}
                        </span>
                      )}
                      {challanForm.jobNo && (
                        <button
                          type="button"
                          onClick={handleResyncChallanFromJobCard}
                          style={{
                            background: 'rgba(56, 189, 248, 0.15)',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            borderRadius: '6px',
                            color: '#38bdf8',
                            fontSize: '0.68rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            padding: '3px 8px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                          title="Sync latest design, colour, fabric & party details from this Job Card"
                        >
                          <RefreshCw size={11} /> Sync from Job Card
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    type="text"
                    value={challanForm.jobNo}
                    onChange={e => handleChallanJobChange(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }}
                    placeholder="Type any old or new Job No(s), e.g. 3552, 3400..."
                  />

                  {/* Job Card Finder Toolbar + Interactive Multi-Select Pills (Old & New) */}
                  <div style={{ marginTop: '0.45rem', display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                    <div style={{ position: 'relative', flex: '1 1 150px', minWidth: '140px' }}>
                      <input
                        type="text"
                        value={challanJobSearch}
                        onChange={e => setChallanJobSearch(e.target.value)}
                        placeholder="🔍 Find old/new Job # or Design..."
                        style={{
                          width: '100%',
                          padding: '0.3rem 0.55rem',
                          fontSize: '0.73rem',
                          background: 'rgba(15, 23, 42, 0.85)',
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          borderRadius: '7px',
                          color: '#e2e8f0',
                          boxSizing: 'border-box'
                        }}
                      />
                    </div>
                    {challanForm.partyName && (
                      <button
                        type="button"
                        onClick={() => setChallanJobShowAllParties(v => !v)}
                        style={{
                          padding: '0.26rem 0.5rem',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          borderRadius: '7px',
                          border: `1px solid ${challanJobShowAllParties ? 'rgba(56, 189, 248, 0.5)' : 'rgba(148, 163, 184, 0.3)'}`,
                          background: challanJobShowAllParties ? 'rgba(56, 189, 248, 0.18)' : 'rgba(15, 23, 42, 0.7)',
                          color: challanJobShowAllParties ? '#7dd3fc' : '#94a3b8',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap'
                        }}
                        title="Switch between current Party jobs and All Parties"
                      >
                        {challanJobShowAllParties ? '🌐 All Parties' : `👤 ${challanForm.partyName}`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setChallanJobIncludeAllStages(v => !v)}
                      style={{
                        padding: '0.26rem 0.5rem',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        borderRadius: '7px',
                        border: `1px solid ${challanJobIncludeAllStages ? 'rgba(245, 158, 11, 0.5)' : 'rgba(148, 163, 184, 0.3)'}`,
                        background: challanJobIncludeAllStages ? 'rgba(245, 158, 11, 0.16)' : 'rgba(15, 23, 42, 0.7)',
                        color: challanJobIncludeAllStages ? '#fcd34d' : '#94a3b8',
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                      }}
                      title="Include older or historical Job Cards whose Fusing status wasn't logged"
                    >
                      {challanJobIncludeAllStages ? '📜 All / Old Included' : '🔥 Fused Only'}
                    </button>
                  </div>

                  <div style={{ marginTop: '0.35rem', display: 'flex', flexWrap: 'wrap', gap: '0.3rem', maxHeight: '125px', overflowY: 'auto' }}>
                    {(() => {
                      const searchQuery = challanJobSearch.trim().toLowerCase();
                      const includeUnfused = challanJobIncludeAllStages || searchQuery.length > 0;
                      const currentTokens = parseJobNoTokens(challanForm.jobNo);

                      const matchedList = inProgressJobCards.filter(j => {
                        if (!j?.jobNo) return false;
                        const isCurrentlySelected = currentTokens.some(t => jobsMatch(t, j.jobNo));
                        const fStatus = (j.fusingStatus || '').toLowerCase();
                        const fMtr = parseFloat(j.fusingMtr || j.freshMtr || 0);
                        const isDone = fStatus.includes('done') || fMtr > 0;
                        if (!isDone && !includeUnfused && !isCurrentlySelected) return false;
                        if (
                          !challanJobShowAllParties &&
                          challanForm.partyName &&
                          !isCurrentlySelected &&
                          (!j.party || j.party.toLowerCase().trim() !== challanForm.partyName.toLowerCase().trim())
                        ) {
                          return false;
                        }
                        if (searchQuery) {
                          const hay = `${j.jobNo || ''} ${j.designNo || ''} ${j.designName || ''} ${j.party || ''} ${j.colors || ''}`.toLowerCase();
                          if (!hay.includes(searchQuery)) return false;
                        }
                        return true;
                      });

                      if (challanJobSearchLoading && matchedList.length === 0) {
                        return (
                          <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontStyle: 'italic', padding: '0.2rem 0.3rem' }}>
                            Searching older Job Cards on server...
                          </div>
                        );
                      }

                      if (matchedList.length === 0) {
                        return (
                          <div style={{ fontSize: '0.72rem', color: '#64748b', fontStyle: 'italic', padding: '0.2rem 0.3rem' }}>
                            {searchQuery
                              ? `No Job Cards matching "${challanJobSearch}". You can still type "${challanJobSearch}" directly above.`
                              : challanForm.partyName
                                ? `No Fusing-completed job cards found for ${challanForm.partyName}. Click "🔥 Fused Only" to include older jobs.`
                                : 'No Fusing-completed job cards available.'}
                          </div>
                        );
                      }

                      return matchedList.slice(0, 120).map(j => {
                        const isSelected = currentTokens.some(t => jobsMatch(t, j.jobNo));
                        const fMtr = parseFloat(j.fusingMtr || j.freshMtr || 0);
                        const dMtr = parseFloat(j.deliveredMtr || 0);
                        const avail = Math.max(0, fMtr - dMtr);
                        const isDone = (j.fusingStatus || '').toLowerCase().includes('done') || fMtr > 0;

                        return (
                          <button
                            key={j._id}
                            type="button"
                            onClick={() => toggleChallanJobPill(j.jobNo)}
                            title={`${j.jobNo}${j.designNo ? ` • ${j.designNo}` : ''}${j.party ? ` • ${j.party}` : ''} — ${isDone ? `Fused: ${fMtr.toFixed(1)}m${avail > 0 ? ` (${avail.toFixed(1)}m available)` : ''}` : `Stage: ${j.fusingStatus || j.printStatus || 'Old / Pending'}`}`}
                            style={{
                              padding: '0.22rem 0.55rem',
                              fontSize: '0.72rem',
                              borderRadius: '10px',
                              border: `1px solid ${isSelected ? '#38bdf8' : (isDone ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.38)')}`,
                              background: isSelected ? 'rgba(56, 189, 248, 0.25)' : (isDone ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.1)'),
                              color: isSelected ? '#ffffff' : (isDone ? '#34d399' : '#fcd34d'),
                              cursor: 'pointer',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <span>{isSelected ? '✓ ' : '+ '} {j.jobNo}</span>
                            {j.designNo && (
                              <span style={{ fontSize: '0.62rem', opacity: 0.78, fontWeight: 600 }}>
                                ({j.designNo})
                              </span>
                            )}
                            <span style={{ fontSize: '0.62rem', opacity: isSelected ? 0.95 : 0.9, fontWeight: 800 }}>
                              {isDone ? `🔥 ${fMtr > 0 ? `${fMtr.toFixed(0)}m` : 'Done'}` : '📜 Old'}
                            </span>
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>

                {/* Design Name/No, Colour & Panna */}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ flex: '2 1 180px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>
                      Design No / Name
                    </label>
                    <input
                      type="text"
                      value={challanForm.designNo}
                      onChange={e => setChallanForm({ ...challanForm, designNo: e.target.value })}
                      style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }}
                      placeholder="e.g. ED-709, Floral Design..."
                    />
                  </div>
                  <div style={{ flex: '1.2 1 120px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>
                      Colour / Matching
                    </label>
                    <input
                      type="text"
                      value={challanForm.colour}
                      onChange={e => setChallanForm({ ...challanForm, colour: e.target.value })}
                      style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }}
                      placeholder="e.g. Red, Blue, Matching 1..."
                    />
                  </div>
                  <div style={{ flex: '0 0 85px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>
                      Panna
                    </label>
                    <input
                      type="text"
                      value={challanForm.panna}
                      onChange={e => setChallanForm({ ...challanForm, panna: e.target.value })}
                      style={{ width: '100%', padding: '0.5rem 0.4rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box', textAlign: 'center' }}
                      placeholder='58"'
                    />
                  </div>
                </div>

                {/* Bill To & Ship To */}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 140px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Bill To</label>
                    <select
                      value={challanForm.billTo}
                      onChange={e => setChallanForm({ ...challanForm, billTo: e.target.value })}
                      style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }}
                    >
                      <option value="">-- Select Bill To --</option>
                      {billToOptions.map((opt, i) => (
                        <option key={i} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                  <div style={{ flex: '1 1 140px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Ship To</label>
                    <select
                      value={challanForm.shipTo}
                      onChange={e => setChallanForm({ ...challanForm, shipTo: e.target.value })}
                      style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }}
                    >
                      <option value="">-- Select Ship To --</option>
                      {shipToOptions.map((opt, i) => (
                        <option key={i} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Lot No & Available Lot Chips */}
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Lot No {challanLotLoading && <span style={{ color: '#64748b', fontSize: '0.7rem' }}>Loading…</span>}</label>
                  <input
                    type="text"
                    list="challan-lot-options"
                    value={challanForm.lotNo}
                    onChange={e => handleChallanLotChange(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }}
                    placeholder="Select or type e.g. 252, 280, 291..."
                  />
                  <datalist id="challan-lot-options">
                    {(() => {
                      const sorted = [...availableLots].sort((a, b) => {
                        const numA = parseInt(a.lotNo, 10);
                        const numB = parseInt(b.lotNo, 10);
                        if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
                        return String(b.lotNo).localeCompare(String(a.lotNo));
                      });
                      return sorted.map((l, i) => (
                        <option key={i} value={String(l.lotNo)}>
                          Lot #{l.lotNo} — {l.fabricQuality} ({l.panna ? String(l.panna).replace(/['"]/g, '') : '58'}) [{l.currentStock ? `${parseFloat(l.currentStock).toFixed(2)}m` : ''}]
                        </option>
                      ));
                    })()}
                  </datalist>

                  {/* Available Lot Buttons Chips */}
                  {availableLots.length > 0 ? (
                    <div style={{ marginTop: '0.35rem', display: 'flex', flexWrap: 'wrap', gap: '0.25rem', maxHeight: '90px', overflowY: 'auto' }}>
                      {(() => {
                        const sortedLots = [...availableLots].sort((a, b) => {
                          const numA = parseInt(a.lotNo, 10);
                          const numB = parseInt(b.lotNo, 10);
                          if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
                          return String(b.lotNo).localeCompare(String(a.lotNo));
                        });
                        return sortedLots.slice(0, 35).map((lot, idx) => {
                          const selectedList = String(challanForm.lotNo || '').split(/[,\s&]+/).map(s => s.trim()).filter(Boolean);
                          const isSelected = selectedList.includes(String(lot.lotNo));
                          const formattedStock = lot.currentStock != null ? parseFloat(lot.currentStock).toFixed(2) : '0.00';
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => {
                                let newLotStr;
                                if (isSelected) {
                                  newLotStr = selectedList.filter(x => x !== String(lot.lotNo)).join(', ');
                                } else {
                                  newLotStr = [...selectedList, String(lot.lotNo)].join(', ');
                                }
                                handleChallanLotChange(newLotStr);
                              }}
                              style={{
                                padding: '0.18rem 0.5rem',
                                fontSize: '0.7rem',
                                borderRadius: '10px',
                                border: isSelected ? '1px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.14)',
                                background: isSelected ? 'rgba(56, 189, 248, 0.25)' : 'rgba(11, 17, 32, 0.85)',
                                color: isSelected ? '#ffffff' : '#cbd5e1',
                                cursor: 'pointer',
                                fontWeight: 700,
                                transition: 'all 0.15s ease'
                              }}
                            >
                              {isSelected ? '✓ ' : '+ '} Lot #{lot.lotNo} ({formattedStock}m)
                            </button>
                          );
                        });
                      })()}
                    </div>
                  ) : (
                    challanForm.fabricName ? (
                      <div style={{ marginTop: '0.35rem', fontSize: '0.74rem', color: '#64748b', fontStyle: 'italic' }}>
                        No in-stock lots found for {challanForm.fabricName}
                      </div>
                    ) : null
                  )}

                  {/* DYNAMIC PROPER LOT STOCK PROGRESS BAR */}
                  {selectedLotsList.length > 0 && (
                    <div style={{
                      marginTop: '0.65rem',
                      padding: '0.75rem 0.9rem',
                      background: 'rgba(11, 17, 32, 0.82)',
                      border: challanTotalMtr > selectedLotsTotalStock ? '1px solid rgba(239, 68, 68, 0.45)' : '1px solid rgba(255, 255, 255, 0.12)',
                      borderRadius: '10px',
                      boxShadow: '0 4px 12px rgba(0,0,0,0.25)'
                    }}>
                      {/* Mathematical Progress Calculations (Including Shortage) */}
                      {(() => {
                        const dispatchedMtr = challanTotalMtr > 0 ? challanTotalMtr : (parseFloat(challanForm.totalMtr) || 0);

                        // Proportional wastage share from fusing
                        let proportionalWasteMtr = 0;
                        if (challanFusingStats && challanFusingStats.freshMtr > 0 && challanFusingStats.westMtr > 0) {
                          const baseFresh = challanFusingStats.freshMtr;
                          const ratio = Math.min(1.0, dispatchedMtr / baseFresh);
                          proportionalWasteMtr = parseFloat((ratio * challanFusingStats.westMtr).toFixed(2));
                        }

                        const fabricWithWasteMtr = dispatchedMtr + proportionalWasteMtr;

                        let shortageMtrVal = 0;
                        if (challanForm.shortageMode === 'mtr') {
                          shortageMtrVal = parseFloat(challanForm.shortageMtr) || 0;
                        } else if (challanForm.shortagePct !== '' && challanForm.shortagePct != null) {
                          const p = parseFloat(challanForm.shortagePct) || 0;
                          shortageMtrVal = (fabricWithWasteMtr * p) / 100;
                        }
                        const effectiveTakenMtr = fabricWithWasteMtr + shortageMtrVal;

                        const hasStock = selectedLotsTotalStock > 0;
                        const realPct = hasStock ? Math.round((effectiveTakenMtr / selectedLotsTotalStock) * 100) : (effectiveTakenMtr > 0 ? 999 : 0);
                        const fillWidth = Math.min(100, realPct);
                        const isOver = effectiveTakenMtr > selectedLotsTotalStock + 0.01;
                        const isNearFull = realPct >= 85 && !isOver;

                        const barBg = isOver
                          ? 'linear-gradient(90deg, #ef4444 0%, #b91c1c 100%)'
                          : isNearFull
                            ? 'linear-gradient(90deg, #f59e0b 0%, #d97706 100%)'
                            : 'linear-gradient(90deg, #10b981 0%, #059669 100%)';

                        let balance = selectedLotsTotalStock - effectiveTakenMtr;
                        if (Math.abs(balance) < 0.01) balance = 0;

                        return (
                          <>
                            {/* Top Header */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '4px' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '1rem' }}>📊</span>
                                <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#ffffff' }}>
                                  Lot Stock Fulfillment ({selectedLotsList.length} {selectedLotsList.length === 1 ? 'Lot' : 'Lots'})
                                </span>
                                <span style={{
                                  fontSize: '0.66rem',
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: '10px',
                                  background: 'rgba(255, 255, 255, 0.1)',
                                  color: '#cbd5e1'
                                }}>
                                  {selectedLotsList.length <= 3 ? `#${selectedLotsList.join(', #')}` : `#${selectedLotsList.slice(0, 3).join(', #')} +${selectedLotsList.length - 3} more`}
                                </span>
                              </div>

                              <div style={{ fontSize: '0.75rem', fontWeight: 700 }}>
                                <span style={{ color: isOver ? '#f87171' : '#38bdf8' }}>
                                  {effectiveTakenMtr.toFixed(2)}m taken in Outward
                                </span>
                                <span style={{ color: '#94a3b8' }}> / {selectedLotsTotalStock.toFixed(2)}m stock</span>
                              </div>
                            </div>

                            {/* Track Container */}
                            <div style={{
                              width: '100%',
                              height: '12px',
                              background: 'rgba(255, 255, 255, 0.08)',
                              borderRadius: '8px',
                              overflow: 'hidden',
                              position: 'relative',
                              boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.3)'
                            }}>
                              <div style={{
                                width: `${fillWidth}%`,
                                height: '100%',
                                background: barBg,
                                borderRadius: '8px',
                                transition: 'width 0.35s ease'
                              }} />
                            </div>

                            {/* Status Footer Metrics */}
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.4rem', fontSize: '0.72rem', fontWeight: 700, flexWrap: 'wrap', gap: '4px' }}>
                              <span style={{ color: isOver ? '#f87171' : isNearFull ? '#fbbf24' : '#34d399', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                {isOver ? (
                                  <>⚠️ <span>{realPct}% Allocated — EXCEEDED AVAILABLE STOCK!</span></>
                                ) : (
                                  <>✅ <span>{realPct}% Stock Taken ({fillWidth}% of Lot Capacity)</span></>
                                )}
                              </span>

                              <span style={{
                                padding: '2px 8px',
                                borderRadius: '6px',
                                background: isOver ? 'rgba(239, 68, 68, 0.18)' : 'rgba(16, 185, 129, 0.16)',
                                color: isOver ? '#fca5a5' : '#34d399',
                                border: isOver ? '1px solid rgba(239, 68, 68, 0.4)' : '1px solid rgba(16, 185, 129, 0.35)'
                              }}>
                                {isOver ? `Deficit: ${Math.abs(balance).toFixed(2)} mtr` : `Remaining: ${Math.abs(balance) < 0.01 ? '0.00' : balance.toFixed(2)} mtr`}
                              </span>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>

                {/* Vendor Challan, Delivery By, PCS */}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ flex: '1.2 1 120px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Vendor Challan</label>
                    <input type="text" value={challanForm.vendorChallanNo} onChange={e => setChallanForm({ ...challanForm, vendorChallanNo: e.target.value })} style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }} placeholder="Vendor Challan #" />
                  </div>
                  <div style={{ flex: '1.2 1 120px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Delivery By</label>
                    <input
                      type="text"
                      list="delivery-by-options"
                      value={challanForm.deliveryBy}
                      onChange={e => setChallanForm({ ...challanForm, deliveryBy: e.target.value })}
                      style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }}
                      placeholder="Driver/person..."
                    />
                    <datalist id="delivery-by-options">
                      {deliveryByOptions.map((opt, i) => (
                        <option key={i} value={opt} />
                      ))}
                    </datalist>
                  </div>
                  <div style={{ flex: '0.8 1 80px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Pcs</label>
                    <StandardNumericInput
                      mode="integer"
                      decimals={0}
                      suffix="Pcs"
                      placeholder="0"
                      min={0}
                      value={challanForm.pcs}
                      onChange={e => setChallanForm({ ...challanForm, pcs: e.target.value })}
                      style={{ width: '100%' }}
                    />
                  </div>
                </div>

                {/* Fabric Name & Shortage */}
                <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ flex: '2 1 180px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Fabric Quality</label>
                    <input
                      type="text"
                      list="challan-fabrics"
                      value={challanForm.fabricName}
                      onChange={e => {
                        setChallanForm({ ...challanForm, fabricName: e.target.value });
                      }}
                      onBlur={e => {
                        if (e.target.value) {
                          const normFab = normalizeFabricName(e.target.value);
                          const autoP = getDefaultPannaForFabric(normFab, challanForm.panna);
                          setChallanForm(prev => ({ ...prev, fabricName: normFab, panna: autoP }));
                        }
                      }}
                      style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }}
                      placeholder="Fabric quality..."
                    />
                    <datalist id="challan-fabrics">
                      {fabricsList.map((f, i) => <option key={i} value={f} />)}
                    </datalist>
                  </div>
                  <div style={{ flex: '1.2 1 150px' }}>
                    <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>
                      Shortage ({challanForm.shortageMode === 'mtr' ? 'Meters' : '%'})
                    </label>
                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', width: '100%' }}>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={challanForm.shortageMode === 'mtr' ? (challanForm.shortageMtr || '') : (challanForm.shortagePct || '')}
                        onChange={e => {
                          const val = e.target.value;
                          if (challanForm.shortageMode === 'mtr') {
                            setChallanForm({ ...challanForm, shortageMtr: val, shortagePct: '' });
                          } else {
                            setChallanForm({ ...challanForm, shortagePct: val, shortageMtr: '' });
                          }
                        }}
                        style={{
                          flex: '1 1 auto',
                          minWidth: '70px',
                          width: '100%',
                          padding: '0.5rem 0.6rem',
                          fontSize: '0.85rem',
                          background: 'rgba(11, 17, 32, 0.85)',
                          border: '1px solid rgba(255, 255, 255, 0.14)',
                          borderRadius: '8px',
                          color: '#ffffff',
                          fontWeight: 700,
                          boxSizing: 'border-box'
                        }}
                        placeholder={challanForm.shortageMode === 'mtr' ? "e.g. 5 mtr" : "Shortage %"}
                      />
                      <select
                        value={challanForm.shortageMode || 'pct'}
                        onChange={e => {
                          const newMode = e.target.value;
                          setChallanForm(prev => ({ ...prev, shortageMode: newMode }));
                        }}
                        style={{
                          flex: '0 0 68px',
                          width: '68px',
                          minWidth: '68px',
                          maxWidth: '68px',
                          height: '38px',
                          padding: '0.4rem 0.25rem',
                          fontSize: '0.85rem',
                          background: 'rgba(15, 23, 42, 0.9)',
                          border: '1px solid rgba(255, 255, 255, 0.16)',
                          borderRadius: '8px',
                          color: '#38bdf8',
                          fontWeight: 800,
                          cursor: 'pointer',
                          boxSizing: 'border-box',
                          textAlign: 'center'
                        }}
                      >
                        <option value="pct">%</option>
                        <option value="mtr">mtr</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Optional Notes */}
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.25rem', display: 'block' }}>Notes</label>
                  <input type="text" value={challanForm.notes} onChange={e => setChallanForm({ ...challanForm, notes: e.target.value })} style={{ width: '100%', padding: '0.5rem 0.75rem', fontSize: '0.85rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#ffffff', fontWeight: 600, boxSizing: 'border-box' }} placeholder="Optional challan notes…" />
                </div>

                {/* Mobile Tab 1 Navigation Bar (Next: TP Meters) */}
                <div className="challan-mobile-next-bar">
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={closeChallanModal}
                    style={{
                      flex: 1,
                      padding: '0.65rem 0.75rem',
                      fontSize: '0.85rem',
                      fontWeight: 700,
                      background: 'rgba(255, 255, 255, 0.08)',
                      color: '#cbd5e1',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      borderRadius: '8px'
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => setChallanMobileTab('tp')}
                    style={{
                      flex: 2,
                      padding: '0.65rem 0.9rem',
                      borderRadius: '8px',
                      background: 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)',
                      color: '#ffffff',
                      fontSize: '0.85rem',
                      fontWeight: 800,
                      border: 'none',
                      boxShadow: '0 2px 8px rgba(37, 99, 235, 0.3)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      cursor: 'pointer'
                    }}
                  >
                    <span>Next: TP Meters ({challanTotalTp} TPs)</span>
                    <ArrowRightLeft size={14} />
                  </button>
                </div>

              </div>

              {/* RIGHT COLUMN: Dedicated TP Meters Entry & Immediate Action Bar */}
              <div className={`challan-col-right ${challanMobileTab !== 'tp' ? 'tab-hidden' : ''}`}>

                {/* Right Top Header: TP Section Title & Summary Banner */}
                <div className="challan-tp-header">
                  <div>
                    <span style={{ fontSize: '0.85rem', fontWeight: 900, color: '#ffffff', textTransform: 'uppercase', letterSpacing: '0.05em' }}>TP METERS VALUES</span>
                  </div>
                  <button type="button" className="btn-secondary" style={{ padding: '0.4rem 0.9rem', fontSize: '0.8rem', fontWeight: 700, background: 'rgba(56, 189, 248, 0.14)', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#38bdf8', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '5px', cursor: 'pointer' }} onClick={() => addTpRow()} disabled={(challanForm.tpDetails?.length || 0) >= 30}>
                    <PlusCircle size={14} /> Add TP Row
                  </button>
                </div>

                {/* ── FUSING DEPARTMENT METRICS DISPLAY ── */}
                <div style={{
                  margin: '0.5rem 0.75rem 0.35rem 0.75rem',
                  padding: '0.65rem 0.85rem',
                  background: 'rgba(11, 17, 32, 0.82)',
                  border: '1px solid rgba(16, 185, 129, 0.32)',
                  borderRadius: '10px',
                  boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.45rem', flexWrap: 'wrap', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 900, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.04em', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        🔥 Fusing Department Output {challanFusingStats?.jobLabels ? `(${challanFusingStats.jobLabels})` : ''}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.65rem', fontWeight: 800, color: '#38bdf8', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid rgba(56, 189, 248, 0.35)', padding: '2px 8px', borderRadius: '12px' }}>
                      Fusing Reference
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.45rem', textAlign: 'center' }}>
                    <div style={{ background: 'rgba(15, 23, 42, 0.85)', padding: '0.45rem 0.35rem', borderRadius: '8px', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.02em' }}>Fresh Fused</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#34d399', marginTop: '2px' }}>
                        {challanFusingStats ? challanFusingStats.freshMtr.toFixed(1) : '0.0'}m
                      </div>
                    </div>
                    <div style={{ background: 'rgba(15, 23, 42, 0.85)', padding: '0.45rem 0.35rem', borderRadius: '8px', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800, color: '#fbbf24', textTransform: 'uppercase', letterSpacing: '0.02em' }}>West Mtr</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#fbbf24', marginTop: '2px' }}>
                        {challanFusingStats ? challanFusingStats.westMtr.toFixed(1) : '0.0'}m
                      </div>
                    </div>
                    <div style={{ background: 'rgba(15, 23, 42, 0.85)', padding: '0.45rem 0.35rem', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.02em' }}>Delivered</div>
                      <div style={{ fontSize: '0.95rem', fontWeight: 900, color: '#ffffff', marginTop: '2px' }}>
                        {challanFusingStats ? challanFusingStats.deliveredMtr.toFixed(1) : '0.0'}m
                      </div>
                    </div>
                    <div style={{ background: 'rgba(16, 185, 129, 0.14)', padding: '0.45rem 0.35rem', borderRadius: '8px', border: '1.5px solid rgba(16, 185, 129, 0.45)' }}>
                      <div style={{ fontSize: '0.62rem', fontWeight: 900, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.02em' }}>Available</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#34d399', marginTop: '2px' }}>
                        {challanFusingStats ? challanFusingStats.availableMtr.toFixed(1) : '0.0'}m
                      </div>
                    </div>
                  </div>

                  {/* Per-Job Dispatch Split Tracker for Multi-Job Challans */}
                  {challanMultiJobAllocations.length > 1 && (
                    <div style={{ marginTop: '0.55rem', paddingTop: '0.5rem', borderTop: '1px solid rgba(148, 163, 184, 0.18)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.66rem', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        <span>Per-Job Card Challan Split ({challanMultiJobAllocations.length} Jobs)</span>
                        <span style={{ color: '#94a3b8', fontWeight: 600, textTransform: 'none' }}>Assign each TP row to a Job Card below</span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.4rem' }}>
                        {challanMultiJobAllocations.map((alloc) => {
                          const borderCol = alloc.isOver
                            ? 'rgba(239, 68, 68, 0.55)'
                            : alloc.isComplete
                              ? 'rgba(16, 185, 129, 0.55)'
                              : 'rgba(168, 85, 247, 0.42)';
                          const bgCol = alloc.isOver
                            ? 'rgba(239, 68, 68, 0.10)'
                            : alloc.isComplete
                              ? 'rgba(16, 185, 129, 0.10)'
                              : 'rgba(30, 41, 59, 0.72)';
                          return (
                            <div
                              key={alloc.jobNo}
                              style={{
                                padding: '0.42rem 0.55rem',
                                borderRadius: '8px',
                                border: `1px solid ${borderCol}`,
                                background: bgCol,
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '4px'
                              }}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                                <span style={{ fontSize: '0.73rem', fontWeight: 900, color: '#f8fafc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {alloc.shortLabel}
                                </span>
                                <span style={{ fontSize: '0.66rem', fontWeight: 800, color: alloc.isOver ? '#fca5a5' : alloc.isComplete ? '#34d399' : '#fbbf24', whiteSpace: 'nowrap' }}>
                                  {alloc.assignedMtr.toFixed(1)}/{alloc.availableMtr.toFixed(1)}m
                                </span>
                              </div>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px' }}>
                                <span style={{ fontSize: '0.64rem', color: alloc.isOver ? '#fca5a5' : alloc.remainingMtr <= 0.05 ? '#34d399' : '#94a3b8', fontWeight: 700 }}>
                                  {alloc.isOver
                                    ? `Over: +${Math.abs(alloc.remainingMtr).toFixed(1)}m`
                                    : alloc.remainingMtr <= 0.05
                                      ? '✓ Done'
                                      : `Pend: ${alloc.remainingMtr.toFixed(1)}m`}
                                </span>
                                <div style={{ display: 'flex', gap: '4px' }}>
                                  {alloc.remainingMtr > 0.05 && (
                                    <button
                                      type="button"
                                      onClick={() => fillRemainingMtrForJob(alloc.jobNo, alloc.remainingMtr)}
                                      style={{
                                        padding: '2px 6px',
                                        fontSize: '0.62rem',
                                        fontWeight: 800,
                                        borderRadius: '5px',
                                        border: '1px solid rgba(16, 185, 129, 0.45)',
                                        background: 'rgba(16, 185, 129, 0.16)',
                                        color: '#34d399',
                                        cursor: 'pointer'
                                      }}
                                      title={`Fill remaining ${alloc.remainingMtr.toFixed(2)}m for ${alloc.shortLabel}`}
                                    >
                                      Fill {alloc.remainingMtr.toFixed(0)}m
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => addTpRow(alloc.jobNo)}
                                    disabled={(challanForm.tpDetails?.length || 0) >= 30}
                                    style={{
                                      padding: '2px 6px',
                                      fontSize: '0.62rem',
                                      fontWeight: 800,
                                      borderRadius: '5px',
                                      border: '1px solid rgba(168, 85, 247, 0.45)',
                                      background: 'rgba(168, 85, 247, 0.18)',
                                      color: '#e9d5ff',
                                      cursor: 'pointer'
                                    }}
                                    title={`Add a new TP roll row assigned to ${alloc.shortLabel}`}
                                  >
                                    + TP
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* TP Meters Entry Scrollable Area */}
                <div className="challan-tp-list">

                  {/* Table Column Headers (Desktop only) */}
                  <div className="challan-tp-grid-header">
                    <span>TP No</span>
                    <span>Assigned Lot</span>
                    <span>Job Card #</span>
                    <span>Total Mtr</span>
                    <span></span>
                  </div>

                  {(() => {
                    const currentLots = String(challanForm.lotNo || '')
                      .split(/[,\s&]+/)
                      .map(s => s.trim())
                      .filter(Boolean);
                    return challanForm.tpDetails.map((row, idx) => {
                      const isCustom = row.isCustomLot;
                      return (
                        <div key={idx} className="challan-tp-row">
                          <div className="challan-tp-badge" style={{ padding: '0.5rem 0.3rem', fontSize: '0.8rem', background: 'rgba(56, 189, 248, 0.16)', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '6px', textAlign: 'center', fontWeight: 900, color: '#38bdf8', cursor: 'default', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            TP {idx + 1}
                          </div>
                          <div className="challan-tp-lot-container" style={{ position: 'relative', width: '100%' }}>
                            {!isCustom ? (
                              <select
                                value={row.lotNo || currentLots[0] || ''}
                                onChange={e => {
                                  if (e.target.value === '__custom__') {
                                    updateTpRow(idx, 'isCustomLot', true);
                                    updateTpRow(idx, 'lotNo', '');
                                  } else {
                                    updateTpRow(idx, 'lotNo', e.target.value);
                                  }
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.5rem 0.4rem',
                                  fontSize: '0.82rem',
                                  fontWeight: 800,
                                  color: '#ffffff',
                                  background: 'rgba(11, 17, 32, 0.85)',
                                  border: '1px solid rgba(56, 189, 248, 0.4)',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  boxSizing: 'border-box'
                                }}
                              >
                                {currentLots.length > 0 ? (
                                  <>
                                    <optgroup label="Selected Challan Lots">
                                      {currentLots.map((l, i) => {
                                        const avail = availableLots.find(al => String(al.lotNo) === String(l));
                                        return (
                                          <option key={`cur-${i}`} value={l}>
                                            Lot #{l} {avail?.currentStock != null ? `(${parseFloat(avail.currentStock).toFixed(1)}m)` : ''}
                                          </option>
                                        );
                                      })}
                                    </optgroup>
                                    {availableLots.filter(al => !currentLots.includes(String(al.lotNo))).length > 0 && (
                                      <optgroup label="Other Available Lots">
                                        {availableLots.filter(al => !currentLots.includes(String(al.lotNo))).slice(0, 25).map((al, i) => (
                                          <option key={`avail-${i}`} value={String(al.lotNo)}>
                                            Lot #{al.lotNo} ({parseFloat(al.currentStock || 0).toFixed(1)}m)
                                          </option>
                                        ))}
                                      </optgroup>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <option value="">Select Lot…</option>
                                    {availableLots.slice(0, 35).map((al, i) => (
                                      <option key={`avail-${i}`} value={String(al.lotNo)}>
                                        Lot #{al.lotNo} ({parseFloat(al.currentStock || 0).toFixed(1)}m)
                                      </option>
                                    ))}
                                  </>
                                )}
                                {row.lotNo && !currentLots.includes(String(row.lotNo)) && !availableLots.some(al => String(al.lotNo) === String(row.lotNo)) && (
                                  <option value={row.lotNo}>Lot #{row.lotNo} (Manual)</option>
                                )}
                                <option value="__custom__">✏️ Custom Lot #…</option>
                              </select>
                            ) : (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '3px', width: '100%' }}>
                                <input
                                  type="text"
                                  value={row.lotNo ?? ''}
                                  onChange={e => updateTpRow(idx, 'lotNo', e.target.value)}
                                  placeholder="Lot #"
                                  autoFocus
                                  style={{
                                    width: '100%',
                                    padding: '0.5rem 0.3rem',
                                    fontSize: '0.82rem',
                                    fontWeight: 800,
                                    color: '#ffffff',
                                    background: 'rgba(11, 17, 32, 0.85)',
                                    border: '1px solid #38bdf8',
                                    borderRadius: '6px',
                                    textAlign: 'center',
                                    boxSizing: 'border-box'
                                  }}
                                />
                                <button
                                  type="button"
                                  title="Switch to dropdown"
                                  onClick={() => {
                                    updateTpRow(idx, 'isCustomLot', false);
                                    updateTpRow(idx, 'lotNo', currentLots[0] || '');
                                  }}
                                  style={{
                                    border: '1px solid rgba(255, 255, 255, 0.14)',
                                    background: 'rgba(255, 255, 255, 0.08)',
                                    color: '#94a3b8',
                                    borderRadius: '4px',
                                    padding: '0.45rem 0.3rem',
                                    cursor: 'pointer',
                                    fontSize: '0.75rem',
                                    lineHeight: 1,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center'
                                  }}
                                >
                                  ✕
                                </button>
                              </div>
                            )}
                          </div>

                          <div className="challan-tp-job-wrapper" style={{ position: 'relative', width: '100%' }}>
                            {challanSelectedJobs.length > 1 ? (
                              <select
                                value={resolveTpRowSelectValue(row.jobNo, challanSelectedJobs)}
                                onChange={e => {
                                  const selectedVal = e.target.value;
                                  const matchedCard = selectedVal === TP_JOB_AUTO_SPLIT ? null : findMatchingJobCard(selectedVal);
                                  setChallanForm(prev => {
                                    const nextTp = [...prev.tpDetails];
                                    nextTp[idx] = {
                                      ...nextTp[idx],
                                      jobNo: selectedVal,
                                      designNo: matchedCard?.designNo || matchedCard?.designName || ''
                                    };
                                    return { ...prev, tpDetails: nextTp };
                                  });
                                }}
                                style={{
                                  width: '100%',
                                  padding: '0.5rem 0.35rem',
                                  fontSize: '0.8rem',
                                  fontWeight: 800,
                                  color: row.jobNo === TP_JOB_AUTO_SPLIT ? '#fde68a' : '#ffffff',
                                  background: 'rgba(11, 17, 32, 0.85)',
                                  border: row.jobNo === TP_JOB_AUTO_SPLIT ? '1px solid rgba(251, 191, 36, 0.45)' : '1px solid rgba(168, 85, 247, 0.45)',
                                  borderRadius: '6px',
                                  cursor: 'pointer',
                                  boxSizing: 'border-box'
                                }}
                                title="Select specific Job Card for this roll"
                              >
                                {challanSelectedJobs.map((j, jIdx) => (
                                  <option key={jIdx} value={j.jobNo}>
                                    {j.label}
                                  </option>
                                ))}
                                <option value={TP_JOB_AUTO_SPLIT}>⚡ Proportional Split (All)</option>
                              </select>
                            ) : challanSelectedJobs.length === 1 ? (
                              <div
                                style={{
                                  width: '100%',
                                  padding: '0.5rem 0.35rem',
                                  fontSize: '0.82rem',
                                  fontWeight: 800,
                                  color: '#c084fc',
                                  background: 'rgba(168, 85, 247, 0.16)',
                                  border: '1px solid rgba(168, 85, 247, 0.38)',
                                  borderRadius: '6px',
                                  textAlign: 'center',
                                  boxSizing: 'border-box',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis'
                                }}
                                title={challanSelectedJobs[0].label}
                              >
                                {challanSelectedJobs[0].label}
                              </div>
                            ) : (
                              <input
                                type="text"
                                value={row.jobNo || ''}
                                onChange={e => updateTpRow(idx, 'jobNo', e.target.value)}
                                placeholder="Job #"
                                style={{
                                  width: '100%',
                                  padding: '0.5rem 0.4rem',
                                  fontSize: '0.82rem',
                                  fontWeight: 700,
                                  color: '#ffffff',
                                  background: 'rgba(11, 17, 32, 0.85)',
                                  border: '1px solid rgba(255, 255, 255, 0.14)',
                                  borderRadius: '6px',
                                  boxSizing: 'border-box',
                                  textAlign: 'center'
                                }}
                                title="Job Card No for this roll"
                              />
                            )}
                          </div>

                          <div className="challan-tp-meter-wrapper" style={{ position: 'relative', width: '100%' }}>
                            <input
                              type="number"
                              step="0.001"
                              min="0"
                              autoFocus={idx === 0}
                              value={row.tpMeter ?? ''}
                              onChange={e => updateTpRow(idx, 'tpMeter', e.target.value)}
                              style={{
                                width: '100%',
                                padding: '0.5rem 0.45rem',
                                fontSize: '0.92rem',
                                fontWeight: 900,
                                color: '#38bdf8',
                                background: 'rgba(11, 17, 32, 0.9)',
                                border: '1.5px solid rgba(56, 189, 248, 0.5)',
                                borderRadius: '6px',
                                boxSizing: 'border-box',
                                textAlign: 'right'
                              }}
                              placeholder="Roll (m)"
                              title="Total roll meters"
                            />
                          </div>

                          <button type="button" className="challan-tp-remove-btn" onClick={() => removeTpRow(idx)} style={{ background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: '6px', cursor: 'pointer', color: '#fca5a5', height: '36px', width: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center' }} title="Remove Row">
                            <X size={16} />
                          </button>
                        </div>
                      );
                    });
                  })()}
                </div>

                {/* Right Bottom Footer: Live Total & STICKY SAVE / CANCEL BUTTONS */}
                <div className="challan-tp-footer">

                  {/* Total Summary Row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.65rem 0.85rem', background: 'rgba(15, 23, 42, 0.85)', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                    <div>
                      <span style={{ fontSize: '0.65rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700, display: 'block' }}>Total TPs</span>
                      <div style={{ fontWeight: 900, fontSize: '1rem', color: '#38bdf8' }}>{challanTotalTp} Rolls</div>
                    </div>
                    {challanFusingStats && challanFusingStats.totalMtr > 0 && (
                      <div style={{ textAlign: 'center', borderLeft: '1px solid rgba(255, 255, 255, 0.1)', borderRight: '1px solid rgba(255, 255, 255, 0.1)', padding: '0 0.75rem' }}>
                        <span style={{ fontSize: '0.65rem', color: '#34d399', textTransform: 'uppercase', fontWeight: 700, display: 'block' }}>Fusing Fresh</span>
                        <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#34d399' }}>{challanFusingStats.freshMtr.toFixed(2)}m</div>
                      </div>
                    )}
                    <div style={{ textAlign: 'right' }}>
                      <span style={{ fontSize: '0.65rem', color: '#cbd5e1', textTransform: 'uppercase', fontWeight: 700, display: 'block' }}>Total Dispatched Mtr</span>
                      <div style={{ fontWeight: 900, fontSize: '1.2rem', color: '#38bdf8' }}>{challanTotalMtr.toFixed(2)}m</div>
                    </div>
                  </div>

                  {/* Action Buttons Bar */}
                  {challanStockFulfillment?.isOver && (
                    <div style={{
                      padding: '0.65rem 0.85rem',
                      background: 'rgba(239, 68, 68, 0.14)',
                      border: '1.5px solid rgba(239, 68, 68, 0.45)',
                      borderRadius: '8px',
                      color: '#fca5a5',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}>
                      <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>🚫</span>
                      <span>
                        <strong>Cannot Save Challan:</strong> Fabric required ({challanStockFulfillment.effectiveTakenMtr.toFixed(2)}m raw with waste & shortage) exceeds available stock in selected lot(s) ({selectedLotsTotalStock.toFixed(2)}m) by <strong>{challanStockFulfillment.deficit.toFixed(2)}m</strong>! Please select an additional lot or reduce meters so lot stock does not go negative.
                      </span>
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: '0.75rem' }}>
                    <button
                      type="button"
                      className="btn-secondary challan-mobile-back-btn"
                      style={{
                        padding: '0.65rem 0.85rem',
                        fontSize: '0.85rem',
                        fontWeight: 700,
                        background: 'rgba(255, 255, 255, 0.08)',
                        color: '#cbd5e1',
                        border: '1px solid rgba(255, 255, 255, 0.14)',
                        borderRadius: '8px',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                      onClick={() => setChallanMobileTab('info')}
                    >
                      ⬅ Info
                    </button>
                    <button type="button" className="btn-secondary" style={{ flex: 1, padding: '0.65rem 1rem', fontSize: '0.9rem', fontWeight: 700, background: 'rgba(255, 255, 255, 0.08)', color: '#cbd5e1', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px' }} onClick={closeChallanModal}>
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={challanStockFulfillment?.isOver}
                      style={{
                        flex: 1.8,
                        padding: '0.65rem 1rem',
                        fontSize: '0.95rem',
                        fontWeight: 900,
                        background: challanStockFulfillment?.isOver ? 'rgba(148, 163, 184, 0.3)' : 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '8px',
                        boxShadow: challanStockFulfillment?.isOver ? 'none' : '0 4px 14px rgba(37, 99, 235, 0.35)',
                        cursor: challanStockFulfillment?.isOver ? 'not-allowed' : 'pointer',
                        opacity: challanStockFulfillment?.isOver ? 0.65 : 1
                      }}
                    >
                      {editingChallan ? '💾 Save Changes' : '🚀 Save Challan'}
                    </button>
                  </div>
                </div>

              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Inward Modal ── */}
      {isInwardOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, padding: '12px', background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div role="dialog" aria-modal="true" className="glass-panel" style={{ width: 'min(100%, 500px)', maxWidth: 'calc(100vw - 24px)', padding: '1.5rem', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
            <h2 style={{ marginBottom: '1.5rem' }}>{editingTransaction ? 'Edit Fabric Inward' : 'Add Fabric Inward'}</h2>
            <form onSubmit={handleInwardSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Date</label>
                  <input type="date" required value={inwardForm.date} onChange={e => setInwardForm({ ...inwardForm, date: e.target.value })} style={inputStyle} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Lot No</label>
                  <input type="text" disabled value={editingTransaction ? `#${editingTransaction.lotNo}` : `Auto (Next: #${nextLotNo})`} style={{ ...inputStyle, background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)' }} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Challan No</label>
                  <input type="text" value={inwardForm.challanNo} onChange={e => setInwardForm({ ...inwardForm, challanNo: e.target.value })} style={inputStyle} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Vendor Name</label>
                  <input type="text" list="inward-vendors" value={inwardForm.vendorName} onChange={e => setInwardForm({ ...inwardForm, vendorName: e.target.value })} style={inputStyle} placeholder="Select or type vendor..." />
                  <datalist id="inward-vendors">
                    {vendorsList.map(v => <option key={v._id} value={v.name} />)}
                  </datalist>
                </div>
              </div>

              <div>
                <label style={labelStyle}>Fabric Quality *</label>
                <input
                  type="text"
                  required
                  list="inward-fabrics"
                  value={inwardForm.fabricQuality}
                  onChange={e => {
                    const normFab = normalizeFabricName(e.target.value);
                    const autoP = getDefaultPannaForFabric(normFab, inwardForm.panna);
                    setInwardForm({ ...inwardForm, fabricQuality: normFab, panna: autoP });
                  }}
                  style={inputStyle}
                  placeholder="Select or type fabric..."
                />
                <datalist id="inward-fabrics">
                  {fabricsList.map(f => <option key={f} value={f} />)}
                </datalist>
              </div>

              <div>
                <label style={labelStyle}>Fabric Panna (Width)</label>
                <input type="text" list="inward-widths" value={inwardForm.panna} onChange={e => setInwardForm({ ...inwardForm, panna: e.target.value })} style={inputStyle} placeholder="Select or type panna..." />
                <datalist id="inward-widths">
                  {widthsList.map(w => <option key={w} value={w} />)}
                </datalist>
              </div>

              <div>
                <label style={labelStyle}>Quantity (mtr) *</label>
                <StandardNumericInput
                  mode="decimal"
                  decimals={2}
                  suffix="mtr"
                  placeholder="0.00"
                  required
                  min={0.01}
                  max={1000000}
                  value={inwardForm.qty}
                  onChange={e => setInwardForm({ ...inwardForm, qty: e.target.value })}
                  style={inputStyle}
                />
              </div>



              <div>
                <label style={labelStyle}>Notes</label>
                <input type="text" value={inwardForm.notes} onChange={e => setInwardForm({ ...inwardForm, notes: e.target.value })} style={inputStyle} placeholder="Optional notes..." />
              </div>

              {duplicateInwardMatch && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  borderRadius: '8px',
                  padding: '0.85rem 1rem',
                  color: '#f87171',
                  fontSize: '0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, color: '#ef4444' }}>
                    <AlertTriangle size={18} />
                    <span>Duplicate Inward Entry Detected!</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary, #cbd5e1)', fontSize: '0.8rem', lineHeight: 1.4 }}>
                    An inward entry matching these parameters already exists in the system:
                  </div>
                  <div style={{
                    background: 'rgba(0, 0, 0, 0.25)',
                    borderRadius: '6px',
                    padding: '0.5rem 0.75rem',
                    fontSize: '0.8rem',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, 1fr)',
                    gap: '0.35rem',
                    color: '#e2e8f0'
                  }}>
                    <div><strong>Lot No:</strong> #{duplicateInwardMatch.lotNo}</div>
                    <div><strong>Vendor:</strong> {duplicateInwardMatch.vendorName}</div>
                    <div><strong>Challan No:</strong> {duplicateInwardMatch.challanNo || 'None'}</div>
                    <div><strong>Fabric:</strong> {duplicateInwardMatch.fabricQuality}</div>
                    <div><strong>Panna:</strong> {duplicateInwardMatch.panna || 'Standard'}&quot;</div>
                    <div><strong>Quantity:</strong> {duplicateInwardMatch.qty} mtr</div>
                    <div style={{ gridColumn: 'span 2' }}><strong>Date:</strong> {duplicateInwardMatch.date ? new Date(duplicateInwardMatch.date).toLocaleDateString('en-GB') : 'N/A'}</div>
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#fca5a5' }}>
                    ⚠️ Saving is blocked to prevent double-counting inventory.
                  </div>
                </div>
              )}

              {inwardError && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.45)',
                  borderRadius: '8px',
                  padding: '0.75rem 1rem',
                  color: '#ef4444',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}>
                  <AlertTriangle size={16} />
                  <span>{inwardError}</span>
                </div>
              )}

              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <button type="button" className="btn-secondary" style={{ flex: 1 }} onClick={closeInwardModal}>Cancel</button>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{
                    flex: 1,
                    opacity: (loading || !!duplicateInwardMatch) ? 0.6 : 1,
                    cursor: (loading || !!duplicateInwardMatch) ? 'not-allowed' : 'pointer'
                  }}
                  disabled={loading || !!duplicateInwardMatch}
                >
                  {loading ? 'Saving...' : duplicateInwardMatch ? '⚠️ Duplicate Inward' : editingTransaction ? 'Save Changes' : 'Save Inward'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Inward TP Details Modal ── */}
      {inwardTpModalTransaction && (() => {
        const validTps = inwardTpRows.filter(r => r.tpMeter !== '' && !isNaN(parseFloat(r.tpMeter)));
        const totalTpMeters = validTps.reduce((acc, r) => acc + parseFloat(r.tpMeter), 0);
        const lotQty = Number(inwardTpModalTransaction.qty) || 0;
        const diffMtr = totalTpMeters - lotQty;
        const isBalanced = Math.abs(diffMtr) < 0.01;

        return (
          <div className="inward-tp-modal-overlay" onClick={(e) => { if (e.target === e.currentTarget) closeInwardTpModal(); }}>
            <div className="inward-tp-modal-box" onClick={e => e.stopPropagation()}>
              {/* Header */}
              <div className="inward-tp-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <div style={{ width: '36px', height: '36px', borderRadius: '8px', background: 'rgba(56, 189, 248, 0.15)', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#38bdf8', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                    <Layers size={20} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#ffffff' }}>
                      Lot #{inwardTpModalTransaction.lotNo} — TP Details (Rolls)
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeInwardTpModal}
                  style={{ background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255, 255, 255, 0.14)', cursor: 'pointer', color: '#cbd5e1', padding: '5px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Meta Banner */}
              <div className="inward-tp-meta-banner">
                <div>
                  <span style={{ color: '#94a3b8' }}>Quality: </span>
                  <strong style={{ color: '#ffffff' }}>{inwardTpModalTransaction.fabricQuality}</strong>
                </div>
                {inwardTpModalTransaction.panna && (
                  <div>
                    <span style={{ color: '#94a3b8' }}>Panna: </span>
                    <strong style={{ color: '#ffffff' }}>{inwardTpModalTransaction.panna}"</strong>
                  </div>
                )}
                {inwardTpModalTransaction.challanNo && (
                  <div>
                    <span style={{ color: '#94a3b8' }}>Challan: </span>
                    <strong style={{ color: '#ffffff' }}>{inwardTpModalTransaction.challanNo}</strong>
                  </div>
                )}
                {inwardTpModalTransaction.vendorName && (
                  <div>
                    <span style={{ color: '#94a3b8' }}>Vendor: </span>
                    <strong style={{ color: '#ffffff' }}>{inwardTpModalTransaction.vendorName}</strong>
                  </div>
                )}
                <div>
                  <span style={{ color: '#94a3b8' }}>Inward Qty: </span>
                  <strong style={{ color: '#34d399' }}>{lotQty.toFixed(2)} Mtr</strong>
                </div>
                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ color: '#94a3b8' }}>TP Total:</span>
                  <strong style={{ color: '#38bdf8', fontSize: '0.9rem' }}>{totalTpMeters.toFixed(2)} Mtr</strong>
                  {validTps.length > 0 && (
                    <span style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: '12px',
                      background: isBalanced ? 'rgba(16, 185, 129, 0.16)' : (diffMtr > 0 ? 'rgba(245, 158, 11, 0.16)' : 'rgba(239, 68, 68, 0.16)'),
                      color: isBalanced ? '#34d399' : (diffMtr > 0 ? '#fbbf24' : '#fca5a5'),
                      border: `1px solid ${isBalanced ? 'rgba(16, 185, 129, 0.35)' : (diffMtr > 0 ? 'rgba(245, 158, 11, 0.35)' : 'rgba(239, 68, 68, 0.35)')}`
                    }}>
                      {isBalanced ? '✓ Balanced' : `Diff: ${diffMtr > 0 ? '+' : ''}${diffMtr.toFixed(2)}m`}
                    </span>
                  )}
                </div>
              </div>

              {/* Tools Bar */}
              <div className="inward-tp-tools-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => addInwardTpRows(1)}
                    style={{ background: 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', padding: '5px 10px', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 700, color: '#e2e8f0', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Plus size={13} /> +1 TP
                  </button>
                  <button
                    type="button"
                    onClick={() => addInwardTpRows(5)}
                    style={{ background: 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', padding: '5px 10px', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 700, color: '#e2e8f0', cursor: 'pointer' }}
                  >
                    +5 TPs
                  </button>
                  <button
                    type="button"
                    onClick={() => addInwardTpRows(10)}
                    style={{ background: 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', padding: '5px 10px', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 700, color: '#e2e8f0', cursor: 'pointer' }}
                  >
                    +10 TPs
                  </button>
                  <button
                    type="button"
                    onClick={() => setInwardBulkPasteOpen(!inwardBulkPasteOpen)}
                    style={{ background: inwardBulkPasteOpen ? 'rgba(56, 189, 248, 0.2)' : 'rgba(16, 185, 129, 0.15)', border: `1px solid ${inwardBulkPasteOpen ? 'rgba(56, 189, 248, 0.45)' : 'rgba(16, 185, 129, 0.35)'}`, color: inwardBulkPasteOpen ? '#38bdf8' : '#34d399', padding: '5px 10px', borderRadius: '6px', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    ⚡ Bulk Paste
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRollRemarks(!showRollRemarks)}
                    style={{
                      background: showRollRemarks ? 'rgba(56, 189, 248, 0.2)' : 'rgba(15, 23, 42, 0.85)',
                      border: `1px solid ${showRollRemarks ? 'rgba(56, 189, 248, 0.45)' : 'rgba(255, 255, 255, 0.14)'}`,
                      color: showRollRemarks ? '#38bdf8' : '#cbd5e1',
                      padding: '5px 10px',
                      borderRadius: '6px',
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                    title={showRollRemarks ? 'Hide Remarks column to give full width to Meter entry' : 'Show Roll No / Remarks column'}
                  >
                    <span>{showRollRemarks ? '✓ Remarks ON' : '+ Remarks'}</span>
                  </button>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                    {validTps.length} entered ({inwardTpRows.length} rows)
                  </span>
                  {inwardTpRows.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setInwardTpRows([])}
                      style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '0.74rem', cursor: 'pointer', textDecoration: 'underline' }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Bulk Paste Box (Collapsible) */}
              {inwardBulkPasteOpen && (
                <div style={{ padding: '0.75rem 1.25rem', background: 'rgba(11, 17, 32, 0.85)', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.78rem', color: '#94a3b8', fontWeight: 600 }}>
                    Paste roll meter numbers separated by commas, spaces, or lines (e.g., 95.5, 102.3, 88.0):
                  </div>
                  <textarea
                    rows={3}
                    value={inwardBulkPasteText}
                    onChange={e => setInwardBulkPasteText(e.target.value)}
                    placeholder="98.50, 104.20, 89.00, 112.50..."
                    style={{ width: '100%', padding: '0.5rem', borderRadius: '6px', background: 'rgba(15, 23, 42, 0.9)', color: '#ffffff', border: '1px solid rgba(255, 255, 255, 0.16)', fontSize: '0.82rem', fontFamily: 'monospace' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => { setInwardBulkPasteOpen(false); setInwardBulkPasteText(''); }}
                      style={{ background: 'rgba(255, 255, 255, 0.08)', color: '#cbd5e1', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '6px', padding: '4px 12px', fontSize: '0.76rem', cursor: 'pointer' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={applyInwardBulkPaste}
                      style={{ background: 'linear-gradient(135deg, #0284c7, #2563eb)', color: '#ffffff', border: 'none', borderRadius: '6px', padding: '4px 14px', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Apply Values
                    </button>
                  </div>
                </div>
              )}

              {/* Table Column Headers */}
              <div className={`inward-tp-table-header ${showRollRemarks ? 'with-remarks' : 'no-remarks'}`}>
                <div>TP #</div>
                <div>Meter (Mtr) *</div>
                {showRollRemarks && <div>Roll No / Remarks</div>}
                <div style={{ textAlign: 'center' }}>Del</div>
              </div>

              {/* Rows List */}
              <div className="inward-tp-list" ref={tpListRef}>
                {inwardTpRows.map((row, idx) => (
                  <div key={row.id || idx} className={`inward-tp-row ${showRollRemarks ? 'with-remarks' : 'no-remarks'}`}>
                    <div className="inward-tp-num-cell">
                      #{row.tpNo || idx + 1}
                    </div>
                    <div>
                      <input
                        id={`tp-meter-input-${idx}`}
                        type="number"
                        inputMode="decimal"
                        pattern="[0-9]*[.,]?[0-9]*"
                        step="0.01"
                        placeholder="0.00"
                        value={row.tpMeter}
                        onChange={e => updateInwardTpRow(idx, 'tpMeter', e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            if (idx === inwardTpRows.length - 1) {
                              addInwardTpRows(1);
                              setTimeout(() => {
                                const nextInput = document.getElementById(`tp-meter-input-${idx + 1}`);
                                if (nextInput) nextInput.focus();
                              }, 60);
                            } else {
                              const nextInput = document.getElementById(`tp-meter-input-${idx + 1}`);
                              if (nextInput) nextInput.focus();
                            }
                          }
                        }}
                        className="inward-tp-meter-input"
                      />
                    </div>
                    {showRollRemarks && (
                      <div>
                        <input
                          type="text"
                          placeholder="e.g. Roll A-1 / Tag"
                          value={row.notes}
                          onChange={e => updateInwardTpRow(idx, 'notes', e.target.value)}
                          className="inward-tp-notes-input"
                        />
                      </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'center' }}>
                      <button
                        type="button"
                        onClick={() => removeInwardTpRow(idx)}
                        className="inward-tp-del-btn"
                        title="Remove row"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
                {inwardTpRows.length === 0 && (
                  <div style={{ padding: '2rem 1rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                    No TP rows added. Click "+1 TP" or "+5 TPs" above to begin entering roll meters.
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="inward-tp-footer">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8rem', color: '#cbd5e1', cursor: 'pointer', userSelect: 'none' }}>
                    <input
                      type="checkbox"
                      checked={syncInwardQty}
                      onChange={e => setSyncInwardQty(e.target.checked)}
                      style={{ width: '16px', height: '16px', accentColor: '#38bdf8' }}
                    />
                    <span>
                      Sync Lot Inward Quantity to match sum of TP meters (<strong>{totalTpMeters.toFixed(2)} Mtr</strong>)
                    </span>
                  </label>
                  <div style={{ fontSize: '0.82rem', color: '#94a3b8' }}>
                    Valid TPs: <strong style={{ color: '#ffffff' }}>{validTps.length}</strong> | Total: <strong style={{ color: '#38bdf8' }}>{totalTpMeters.toFixed(2)} Mtr</strong>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={closeInwardTpModal}
                    disabled={inwardTpSaving}
                    style={{ padding: '0.55rem 1.25rem', borderRadius: '8px', fontSize: '0.85rem' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={handleSaveInwardTps}
                    disabled={inwardTpSaving}
                    style={{ padding: '0.55rem 1.5rem', borderRadius: '8px', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                  >
                    <Check size={16} />
                    {inwardTpSaving ? 'Saving...' : 'Save TP Details'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Outward Modal ── */}
      {isOutwardOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, padding: '12px', background: 'rgba(0,0,0,0.55)', zIndex: 9999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div role="dialog" aria-modal="true" className="glass-panel" style={{ width: 'min(100%, 500px)', maxWidth: 'calc(100vw - 24px)', padding: '1.5rem', maxHeight: '90vh', overflowY: 'auto', boxSizing: 'border-box' }}>
            <h2 style={{ marginBottom: '1.5rem' }}>Add Fabric Outward</h2>
            <form onSubmit={handleOutwardSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Date</label>
                  <input type="date" required value={outwardForm.date} onChange={e => setOutwardForm({ ...outwardForm, date: e.target.value })} style={inputStyle} />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Job Card No *</label>
                  <input type="text" required list="outward-jobs" value={outwardForm.jobNo} onChange={handleJobNoChange} style={inputStyle} placeholder="Select or type Job No..." />
                  <datalist id="outward-jobs">
                    {inProgressJobCards.map(j => <option key={j._id} value={j.jobNo} />)}
                  </datalist>
                </div>
              </div>

              <div>
                <label style={labelStyle}>Challan No</label>
                <input type="text" value={outwardForm.challanNo} onChange={e => setOutwardForm({ ...outwardForm, challanNo: e.target.value })} style={inputStyle} placeholder="Outward challan number..." />
              </div>

              <div>
                <label style={labelStyle}>Party Name</label>
                <input type="text" list="outward-parties" value={outwardForm.partyName} onChange={e => setOutwardForm({ ...outwardForm, partyName: e.target.value })} style={inputStyle} placeholder="Auto-filled from job card..." />
                <datalist id="outward-parties">
                  {partiesList.map((p, idx) => <option key={idx} value={p} />)}
                </datalist>
              </div>

              <div>
                <label style={labelStyle}>Fabric Quality *</label>
                <input type="text" required list="outward-fabrics" value={outwardForm.fabricQuality} onChange={e => setOutwardForm({ ...outwardForm, fabricQuality: e.target.value })} style={inputStyle} placeholder="Auto-filled from job card..." />
                <datalist id="outward-fabrics">
                  {fabricsList.map(f => <option key={f} value={f} />)}
                </datalist>
              </div>

              <div>
                <label style={{ ...labelStyle, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>Lot No *</span>
                  <button
                    type="button"
                    onClick={fetchAllLots}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--primary)', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem', padding: 0 }}
                  >
                    <RefreshCw size={11} className={lotLoading ? 'spin-loader' : ''} /> {lotLoading ? 'Loading...' : 'Reload'}
                  </button>
                </label>
                <select
                  required
                  value={outwardForm.lotNo}
                  onChange={handleLotNoChange}
                  style={inputStyle}
                  disabled={lotLoading}
                >
                  <option value="">
                    {lotLoading ? 'Loading lots...' : '-- Select Active Lot --'}
                  </option>
                  {(() => {
                    // Client-side filter by fabricQuality (case-insensitive match)
                    const filtered = outwardForm.fabricQuality
                      ? lotList.filter(l => l.fabricQuality.toLowerCase().trim() === outwardForm.fabricQuality.toLowerCase().trim())
                      : lotList;
                    return filtered.map(lot => (
                      <option key={lot.lotNo} value={lot.lotNo}>
                        Lot #{lot.lotNo} — {lot.fabricQuality} | Stock: {Number(lot.currentStock || 0).toFixed(2)} mtr{lot.panna ? ` | Panna: ${lot.panna}` : ''}
                      </option>
                    ));
                  })()}
                </select>
                {/* Status messages */}
                {!lotLoading && lotList.length === 0 && (
                  <span style={{ fontSize: '0.75rem', color: '#f59e0b', marginTop: '0.3rem', display: 'block' }}>
                    ⚠️ No lots with available stock found. Please add Inward first.
                  </span>
                )}
                {!lotLoading && lotList.length > 0 && outwardForm.fabricQuality &&
                  lotList.filter(l => l.fabricQuality.toLowerCase().trim() === outwardForm.fabricQuality.toLowerCase().trim()).length === 0 && (
                    <span style={{ fontSize: '0.75rem', color: '#f59e0b', marginTop: '0.3rem', display: 'block' }}>
                      ⚠️ No lots found for "{outwardForm.fabricQuality}". Check fabric name spelling or add Inward first.
                    </span>
                  )}
                {outwardForm.lotNo && lotList.find(l => String(l.lotNo) === String(outwardForm.lotNo)) && (
                  <span style={{ fontSize: '0.75rem', color: 'var(--success)', marginTop: '0.25rem', display: 'block' }}>
                    ✓ Available stock: {Number(lotList.find(l => String(l.lotNo) === String(outwardForm.lotNo)).currentStock || 0).toFixed(2)} mtr
                  </span>
                )}
              </div>


              <div>
                <label style={labelStyle}>Fabric Panna (Width)</label>
                <input type="text" list="outward-widths" value={outwardForm.panna} onChange={e => setOutwardForm({ ...outwardForm, panna: e.target.value })} style={inputStyle} placeholder="Auto-filled from lot..." />
                <datalist id="outward-widths">
                  {widthsList.map(w => <option key={w} value={w} />)}
                </datalist>
              </div>

              <div>
                <label style={labelStyle}>Quantity (mtr) *</label>
                <StandardNumericInput
                  mode="decimal"
                  decimals={2}
                  suffix="mtr"
                  placeholder="0.00"
                  required
                  min={0.01}
                  value={outwardForm.qty}
                  onChange={e => setOutwardForm({ ...outwardForm, qty: e.target.value })}
                  style={inputStyle}
                />
                {(outwardForm.fabricQuality || '').toUpperCase().includes('CREPE') && (
                  <span style={{ fontSize: '0.75rem', color: '#8b5cf6', marginTop: '0.3rem', display: 'block', fontWeight: 600 }}>
                    💡 +2% Auto-Added for French Crepe {outwardForm.qty && !isNaN(outwardForm.qty) ? `(${outwardForm.qty} mtr → ${(parseFloat(outwardForm.qty) * 1.02).toFixed(2)} mtr outward)` : '(e.g. 100 mtr → 102.00 mtr)'}
                  </span>
                )}
              </div>

              <div>
                <label style={labelStyle}>Notes</label>
                <input type="text" value={outwardForm.notes} onChange={e => setOutwardForm({ ...outwardForm, notes: e.target.value })} style={inputStyle} placeholder="Optional notes..." />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <button type="button" className="btn-secondary" style={{ flex: 1 }} onClick={() => setIsOutwardOpen(false)}>Cancel</button>
                <button type="submit" className="btn-primary" style={{ flex: 1, background: 'var(--danger)', borderColor: 'var(--danger)' }}>Save Outward</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation Modal ── */}
      {deleteTarget && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, padding: '12px', background: 'rgba(0,0,0,0.65)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div role="dialog" aria-modal="true" className="glass-panel" style={{ width: 'min(100%, 400px)', maxWidth: 'calc(100vw - 24px)', padding: '1.5rem', textAlign: 'center', boxSizing: 'border-box' }}>
            <Trash2 size={36} style={{ color: 'var(--danger)', margin: '0 auto 1rem' }} />
            <h3 style={{ marginBottom: '0.5rem' }}>Delete Transaction?</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginBottom: '1.5rem' }}>
              This will permanently delete:<br />
              <strong style={{ color: 'var(--text-primary)' }}>{deleteTarget.label}</strong>
            </p>
            <p style={{ color: '#f59e0b', fontSize: '0.8rem', marginBottom: '1.5rem' }}>
              ⚠️ Stock levels will be recalculated after deletion.
            </p>
            <div style={{ display: 'flex', gap: '1rem' }}>
              <button className="btn-secondary" style={{ flex: 1 }} onClick={() => setDeleteTarget(null)}>
                <X size={15} /> Cancel
              </button>
              <button className="btn-primary" style={{ flex: 1, background: 'var(--danger)', borderColor: 'var(--danger)' }} onClick={handleDelete}>
                <Trash2 size={15} /> Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── PDF Report Filter Modal ── */}
      {isPdfFilterOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, padding: '12px', background: 'rgba(0,0,0,0.55)', zIndex: 10000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div role="dialog" aria-modal="true" className="glass-panel" style={{ width: 'min(100%, 440px)', maxWidth: 'calc(100vw - 24px)', padding: '1.5rem', boxSizing: 'border-box' }}>
            <h2 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileDown size={20} /> Download Fabric Ledger PDF
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ ...labelStyle, marginBottom: '0.4rem' }}>Quick Date Range</label>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.75rem' }}>
                  {[
                    { id: 'today', label: 'Today' },
                    { id: 'this_week', label: 'This Week' },
                    { id: 'this_month', label: 'This Month' },
                    { id: 'last_30_days', label: 'Last 30 Days' },
                    { id: 'all', label: 'All Time' }
                  ].map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        const { dateStart, dateEnd } = getDatePresetRange(p.id);
                        setPdfFilter(prev => ({ ...prev, dateStart: dateStart || '', dateEnd: dateEnd || '' }));
                      }}
                      style={{
                        padding: '0.3rem 0.65rem',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        borderRadius: '6px',
                        border: '1px solid var(--border-light, #cbd5e1)',
                        background: 'rgba(255,255,255,0.06)',
                        color: 'var(--text-primary)',
                        cursor: 'pointer'
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '1rem' }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ ...labelStyle, fontSize: '0.72rem' }}>Date From</label>
                    <input type="date" value={pdfFilter.dateStart} onChange={e => setPdfFilter({ ...pdfFilter, dateStart: e.target.value })} style={inputStyle} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ ...labelStyle, fontSize: '0.72rem' }}>Date To</label>
                    <input type="date" value={pdfFilter.dateEnd} onChange={e => setPdfFilter({ ...pdfFilter, dateEnd: e.target.value })} style={inputStyle} />
                  </div>
                </div>
              </div>
              <div>
                <label style={labelStyle}>Fabric Quality (optional — leave blank for all)</label>
                <input type="text" list="pdf-fabrics" value={pdfFilter.fabricQuality} onChange={e => setPdfFilter({ ...pdfFilter, fabricQuality: e.target.value })} style={inputStyle} placeholder="All fabrics..." />
                <datalist id="pdf-fabrics">
                  {fabricsList.map(f => <option key={f} value={f} />)}
                </datalist>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Leave date fields blank to include all transactions.</p>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem' }}>
                <button className="btn-secondary" style={{ flex: 1 }} onClick={() => setIsPdfFilterOpen(false)}>Cancel</button>
                <button className="btn-primary" style={{ flex: 1 }} onClick={handleDownloadPdf} disabled={pdfLoading}>
                  {pdfLoading ? <RefreshCw size={15} className="spin-loader" /> : <FileDown size={15} />}
                  {pdfLoading ? 'Generating...' : 'Download PDF'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Catalog Manager Modal */}
      {isManagerOpen && (
        <CatalogManagerModal
          initialTab="vendors"
          context="elite_print"
          onClose={() => {
            setIsManagerOpen(false);
            fetchData();
          }}
        />
      )}

      {/* COMBINED / INDIVIDUAL DEPARTMENT PDF REPORT MODAL (DARK GLASS THEME) */}
      {isCombinedModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 999, padding: '1rem' }}>
          <div style={{ background: 'rgba(15, 23, 42, 0.96)', backdropFilter: 'blur(24px)', width: '100%', maxWidth: '560px', borderRadius: '16px', padding: '1.5rem', border: '1px solid rgba(255, 255, 255, 0.14)', color: '#f8fafc', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div style={{ background: 'rgba(56, 189, 248, 0.15)', padding: '6px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(56, 189, 248, 0.35)' }}>
                  <FileText size={20} color="#38bdf8" />
                </div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#ffffff' }}>Download PDF Reports</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCombinedModalOpen(false)}
                style={{ background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#cbd5e1', cursor: 'pointer', padding: '0.35rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', marginBottom: '0.35rem' }}>Quick Date Range</label>
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginBottom: '0.6rem' }}>
                  {[
                    { id: 'today', label: 'Today' },
                    { id: 'this_week', label: 'This Week' },
                    { id: 'this_month', label: 'This Month' },
                    { id: 'last_30_days', label: 'Last 30 Days' },
                    { id: 'all', label: 'All Time' }
                  ].map(p => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        const { dateStart, dateEnd } = getDatePresetRange(p.id);
                        setCombinedDateStart(dateStart || '');
                        setCombinedDateEnd(dateEnd || '');
                      }}
                      style={{
                        padding: '0.28rem 0.65rem',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        borderRadius: '6px',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                        background: 'rgba(56, 189, 248, 0.14)',
                        color: '#38bdf8',
                        cursor: 'pointer'
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#94a3b8', marginBottom: '0.25rem' }}>Date Start</label>
                    <input
                      type="date"
                      value={combinedDateStart}
                      onChange={e => setCombinedDateStart(e.target.value)}
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.14)', background: 'rgba(11, 17, 32, 0.85)', color: '#ffffff', fontSize: '0.85rem', fontWeight: 600, boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.74rem', fontWeight: 700, color: '#94a3b8', marginBottom: '0.25rem' }}>Date End</label>
                    <input
                      type="date"
                      value={combinedDateEnd}
                      onChange={e => setCombinedDateEnd(e.target.value)}
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.14)', background: 'rgba(11, 17, 32, 0.85)', color: '#ffffff', fontSize: '0.85rem', fontWeight: 600, boxSizing: 'border-box' }}
                    />
                  </div>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1', margin: 0 }}>Select Department Reports:</label>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      onClick={() => setSelectedCombinedReports(['stock', 'inward', 'lotwise', 'lotTransfer', 'stockAdjustment', 'requirement', 'challan'])}
                      style={{ fontSize: '0.72rem', padding: '3px 9px', background: 'rgba(56, 189, 248, 0.14)', border: '1px solid rgba(56, 189, 248, 0.35)', color: '#38bdf8', borderRadius: '6px', cursor: 'pointer', fontWeight: 700 }}
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tabToReport = {
                          dashboard: 'stock',
                          inward: 'inward',
                          lotwise: 'lotwise',
                          lotTransfer: 'lotTransfer',
                          stockAdjustment: 'stockAdjustment',
                          requirement: 'requirement'
                        };
                        const targetRep = tabToReport[activeTab] || 'stock';
                        setSelectedCombinedReports([targetRep]);
                      }}
                      style={{ fontSize: '0.72rem', padding: '3px 9px', background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255, 255, 255, 0.14)', color: '#cbd5e1', borderRadius: '6px', cursor: 'pointer', fontWeight: 700 }}
                    >
                      Active Tab Only
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', background: 'rgba(11, 17, 32, 0.85)', padding: '0.75rem', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.1)', maxHeight: '240px', overflowY: 'auto' }}>
                  {[
                    { id: 'stock', label: 'Stock Overview', desc: 'Fabric quality stock levels, inward/outward totals & net available stock' },
                    { id: 'inward', label: 'Inward Register', desc: 'Supplier inward receipts, lot numbers, vendor names & inward meters' },
                    { id: 'lotwise', label: 'Lot Wise Details', desc: 'Lot-wise fabric stock balance, net remaining meters & vendor details' },
                    { id: 'lotTransfer', label: 'Lot Transfer Logs', desc: 'Lot-to-lot transfer transactions & fabric quality movements' },
                    { id: 'stockAdjustment', label: 'Stock Adjustment (SA)', desc: 'Physical audit adjustments, stock (+/-) entries & SA vouchers' },
                    { id: 'requirement', label: 'Fabric Requirements', desc: 'Required vs available fabric meters & shortage alerts' },
                    { id: 'challan', label: 'Delivery Challans Register', desc: 'Dispatched challans, party names, billing & TP rolls' },
                    { id: 'expense', label: 'Expenses & Cash/Bank Register', desc: 'Cash in hand, bank accounts, vouchers & expense disbursements' },
                    { id: 'invoice', label: 'Sales & Invoices Register', desc: 'Billed sales invoices, GST taxes, customer collections & receivables due' }
                  ].map(rep => {
                    const isSelected = selectedCombinedReports.includes(rep.id);
                    return (
                      <label
                        key={rep.id}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '0.65rem',
                          cursor: 'pointer',
                          fontSize: '0.83rem',
                          padding: '0.45rem 0.6rem',
                          borderRadius: '8px',
                          background: isSelected ? 'rgba(56, 189, 248, 0.14)' : 'transparent',
                          border: isSelected ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid transparent',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={e => {
                            if (e.target.checked) {
                              setSelectedCombinedReports([...selectedCombinedReports, rep.id]);
                            } else {
                              if (selectedCombinedReports.length <= 1) {
                                alert('Please select at least 1 report.');
                                return;
                              }
                              setSelectedCombinedReports(selectedCombinedReports.filter(r => r !== rep.id));
                            }
                          }}
                          style={{ marginTop: '0.15rem', accentColor: '#38bdf8', cursor: 'pointer' }}
                        />
                        <div>
                          <strong style={{ color: isSelected ? '#38bdf8' : '#ffffff' }}>{rep.label}</strong>
                          <div style={{ fontSize: '0.73rem', color: isSelected ? '#bae6fd' : '#94a3b8' }}>{rep.desc}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setIsCombinedModalOpen(false)}
                style={{
                  padding: '0.55rem 1.2rem',
                  fontSize: '0.85rem',
                  background: 'rgba(255, 255, 255, 0.08)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#cbd5e1',
                  borderRadius: '8px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setCombinedLoading(true);
                  try {
                    await api.downloadFabricCombinedReportPdf(combinedDateStart, combinedDateEnd, selectedCombinedReports, `Elite_Digital_Prints_Report_${combinedDateStart}_to_${combinedDateEnd}.pdf`);
                    setIsCombinedModalOpen(false);
                  } catch (err) {
                    alert(err.message);
                  } finally {
                    setCombinedLoading(false);
                  }
                }}
                disabled={combinedLoading}
                style={{
                  padding: '0.55rem 1.35rem',
                  fontSize: '0.85rem',
                  background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)'
                }}
              >
                <Download size={16} color="#ffffff" /> {combinedLoading ? 'Generating Report PDF...' : 'Download Report PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lot Transfer Modal - Dark Frosted Glass Theme */}
      {isTransferFormOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000, padding: '1rem'
        }}>
          <div style={{
            width: '100%', maxWidth: '580px',
            background: 'rgba(15, 23, 42, 0.96)',
            backdropFilter: 'blur(24px)',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: '16px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)',
            overflow: 'hidden'
          }}>
            {/* Header: Dark Frosted Glass */}
            <div style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '1.15rem 1.5rem',
              background: 'rgba(11, 17, 32, 0.85)',
              borderBottom: '1px solid rgba(255, 255, 255, 0.1)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{
                  width: '38px', height: '38px', borderRadius: '10px',
                  background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: '0 4px 10px rgba(37, 99, 235, 0.3)'
                }}>
                  <ArrowRightLeft size={20} color="#ffffff" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#ffffff' }}>
                    Perform Fabric Lot Transfer
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsTransferFormOpen(false)}
                style={{
                  background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px',
                  padding: '6px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  color: '#cbd5e1', transition: 'all 0.15s'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleTransferSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem', background: 'transparent' }}>
              {/* Date & Fabric Quality */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1.2fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={transferForm.date}
                    onChange={e => setTransferForm({ ...transferForm, date: e.target.value })}
                    style={{
                      width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px',
                      background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', color: '#ffffff',
                      fontSize: '0.88rem', outline: 'none'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                    Fabric Quality
                  </label>
                  <select
                    value={transferForm.fabricQuality}
                    onChange={e => {
                      const fab = e.target.value;
                      setTransferForm(prev => {
                        const curSrc = lotRecords.find(l => String(l.lotNo) === String(prev.sourceLotNo));
                        const curDest = lotRecords.find(l => String(l.lotNo) === String(prev.destLotNo));
                        return {
                          ...prev,
                          fabricQuality: fab,
                          sourceLotNo: matchesTransferFabric(curSrc, fab) ? prev.sourceLotNo : '',
                          destLotNo: matchesTransferFabric(curDest, fab) ? prev.destLotNo : '',
                        };
                      });
                    }}
                    style={{
                      width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px',
                      background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', color: '#ffffff',
                      fontSize: '0.88rem', outline: 'none', fontWeight: 600
                    }}
                  >
                    <option value="">All Fabric Qualities</option>
                    {availableTransferFabrics.map(f => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Source Lot and Destination Lot */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    fontSize: '0.76rem', color: '#fca5a5', marginBottom: '0.35rem', fontWeight: 700
                  }}>
                    <span>Source Lot (From)</span>
                    <span style={{ fontSize: '0.72rem', color: '#f87171', fontWeight: 600 }}>- Decreases</span>
                  </label>
                  <select
                    required
                    value={transferForm.sourceLotNo}
                    onChange={e => {
                      const sLotNo = e.target.value;
                      const matched = lotRecords.find(l => String(l.lotNo) === String(sLotNo));
                      const candidateParty = matched?.outwardTxs?.find(o => o.partyName)?.partyName || matched?.vendorName || '';
                      if (matched) {
                        const mNorm = normalizeFabricName(matched.fabricQuality, matched.panna);
                        setTransferForm(prev => ({
                          ...prev,
                          sourceLotNo: sLotNo,
                          partyName: prev.partyName || candidateParty,
                          fabricQuality: prev.fabricQuality || mNorm || matched.fabricQuality || '',
                          panna: matched.panna || prev.panna || '58'
                        }));
                      } else {
                        setTransferForm(prev => ({ ...prev, sourceLotNo: sLotNo, partyName: prev.partyName || candidateParty }));
                      }
                    }}
                    style={{
                      width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px',
                      background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#fca5a5',
                      fontSize: '0.85rem', outline: 'none', fontWeight: 700
                    }}
                  >
                    <option value="">Select Source Lot</option>
                    {sourceLotOptions.map(l => (
                      <option key={l.lotNo} value={l.lotNo}>
                        Lot #{l.lotNo} ({l.currentStock.toFixed(2)}m avail) {!transferForm.fabricQuality ? `- ${l.fabricQuality}` : ''}
                      </option>
                    ))}
                    {sourceLotOptions.length === 0 && (
                      <option value="" disabled>No positive stock lots available</option>
                    )}
                  </select>
                </div>

                <div>
                  <label style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    fontSize: '0.76rem', color: '#38bdf8', marginBottom: '0.35rem', fontWeight: 700
                  }}>
                    <span>Destination Lot (To)</span>
                    <span style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 600 }}>+ Increases</span>
                  </label>
                  <select
                    required
                    value={transferForm.destLotNo}
                    onChange={e => {
                      const dLotNo = e.target.value;
                      const matched = lotRecords.find(l => String(l.lotNo) === String(dLotNo));
                      const candidateParty = matched?.outwardTxs?.find(o => o.partyName)?.partyName || matched?.vendorName || '';
                      let autoQty = transferForm.qty;
                      if (matched && matched.currentStock < 0) {
                        autoQty = String(Math.abs(matched.currentStock).toFixed(2));
                      }
                      if (matched) {
                        const mNorm = normalizeFabricName(matched.fabricQuality, matched.panna);
                        setTransferForm(prev => ({
                          ...prev,
                          destLotNo: dLotNo,
                          partyName: prev.partyName || candidateParty,
                          qty: autoQty || prev.qty,
                          fabricQuality: prev.fabricQuality || mNorm || matched.fabricQuality || '',
                          panna: matched.panna || prev.panna || '58'
                        }));
                      } else {
                        setTransferForm(prev => ({ ...prev, destLotNo: dLotNo, partyName: prev.partyName || candidateParty, qty: autoQty }));
                      }
                    }}
                    style={{
                      width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px',
                      background: 'rgba(56, 189, 248, 0.12)', border: '1px solid rgba(56, 189, 248, 0.4)', color: '#38bdf8',
                      fontSize: '0.85rem', outline: 'none', fontWeight: 700
                    }}
                  >
                    <option value="">Select Destination Lot</option>
                    {destLotOptions.map(l => (
                      <option key={l.lotNo} value={l.lotNo}>
                        {l.currentStock < 0 ? `⚠️ DEFICIT: Lot #${l.lotNo} (${l.currentStock.toFixed(2)}m)` : `Lot #${l.lotNo} (${l.currentStock.toFixed(2)}m stock)`} {!transferForm.fabricQuality ? `- ${l.fabricQuality}` : ''}
                      </option>
                    ))}
                    {destLotOptions.length === 0 && (
                      <option value="" disabled>No destination lots available</option>
                    )}
                  </select>
                </div>
              </div>

              {/* Party / Client Name for Clearness */}
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                  Party Name
                </label>
                <input
                  type="text"
                  list="transfer-parties"
                  placeholder="Select or enter Party Name (e.g. VG, Client)..."
                  value={transferForm.partyName}
                  onChange={e => setTransferForm({ ...transferForm, partyName: e.target.value })}
                  style={{
                    width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px',
                    background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', color: '#ffffff',
                    fontSize: '0.88rem', outline: 'none', fontWeight: 600
                  }}
                />
                <datalist id="transfer-parties">
                  {Array.from(new Set([...partiesList, ...vendorsList.map(v => v.vendorName || v)])).filter(Boolean).sort().map((p, idx) => (
                    <option key={idx} value={p} />
                  ))}
                </datalist>
              </div>

              {/* Quantity */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label style={{ fontSize: '0.76rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                    Transfer Quantity (Meters)
                  </label>
                  {transferForm.destLotNo && (() => {
                    const matched = lotRecords.find(l => String(l.lotNo) === String(transferForm.destLotNo));
                    if (matched && matched.currentStock < 0) {
                      const defVal = Math.abs(matched.currentStock);
                      return (
                        <button
                          type="button"
                          onClick={() => setTransferForm(prev => ({ ...prev, qty: String(defVal.toFixed(2)) }))}
                          style={{
                            background: 'rgba(56, 189, 248, 0.15)',
                            border: '1px solid rgba(56, 189, 248, 0.35)',
                            color: '#38bdf8',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}
                        >
                          Auto-fill Deficit ({defVal.toFixed(2)}m)
                        </button>
                      );
                    }
                    return null;
                  })()}
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  placeholder="e.g. 15.5"
                  value={transferForm.qty}
                  onChange={e => setTransferForm({ ...transferForm, qty: e.target.value })}
                  style={{
                    width: '100%', padding: '0.65rem 0.75rem', borderRadius: '8px',
                    background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', color: '#38bdf8',
                    fontWeight: 800, fontSize: '1rem', outline: 'none'
                  }}
                />
              </div>

              {/* Notes */}
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                  Notes / Reason (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Rebalance negative lot stock balance"
                  value={transferForm.notes}
                  onChange={e => setTransferForm({ ...transferForm, notes: e.target.value })}
                  style={{
                    width: '100%', padding: '0.6rem 0.75rem', borderRadius: '8px',
                    background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', color: '#ffffff',
                    fontSize: '0.88rem', outline: 'none'
                  }}
                />
              </div>

              {/* Action Buttons */}
              <div style={{
                display: 'flex', justifyContent: 'flex-end', gap: '0.75rem',
                marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid rgba(255, 255, 255, 0.1)'
              }}>
                <button
                  type="button"
                  onClick={() => setIsTransferFormOpen(false)}
                  style={{
                    padding: '0.6rem 1.25rem', fontSize: '0.88rem', fontWeight: 600,
                    background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255, 255, 255, 0.14)', color: '#cbd5e1',
                    borderRadius: '8px', cursor: 'pointer', transition: 'all 0.15s'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  style={{
                    padding: '0.6rem 1.5rem', fontSize: '0.88rem', fontWeight: 700,
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    border: 'none', color: '#ffffff', borderRadius: '8px',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
                    display: 'flex', alignItems: 'center', gap: '0.5rem',
                    transition: 'all 0.15s'
                  }}
                >
                  <ArrowRightLeft size={16} color="#ffffff" />
                  {loading ? 'Processing Transfer...' : 'Execute Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delivery Challan Staff Audit History Modal */}
      {selectedChallanHistory && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 99999,
          background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
        }}>
          <div style={{
            width: '100%', maxWidth: '600px', background: 'rgba(15, 23, 42, 0.96)', backdropFilter: 'blur(24px)', border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: '14px', padding: '1.25rem', color: '#f8fafc', boxShadow: '0 25px 50px rgba(0,0,0,0.65)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Clock size={18} /> Delivery Challan #{selectedChallanHistory.challanNo || selectedChallanHistory.jobNo} — Staff Audit Log
                </h3>
              </div>
              <button className="btn-icon" onClick={() => setSelectedChallanHistory(null)} style={{ background: 'rgba(255, 255, 255, 0.08)', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: '8px', color: '#cbd5e1', cursor: 'pointer', padding: '5px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', borderRadius: '10px', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#ffffff' }}>Logged By (Staff):</span>
                <span style={{ padding: '3px 10px', borderRadius: '6px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8', fontWeight: 800, fontSize: '0.85rem', border: '1px solid rgba(56, 189, 248, 0.35)' }}>
                  {selectedChallanHistory.createdByName || selectedChallanHistory.createdBy || 'HASI'}
                </span>
              </div>
              <div style={{ fontSize: '0.82rem', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '0.75rem' }}>
                <div>Party: <strong style={{ color: '#ffffff' }}>{selectedChallanHistory.partyName || 'Client'}</strong></div>
                <div>Fabric: <strong style={{ color: '#ffffff' }}>{selectedChallanHistory.fabricQuality} ({selectedChallanHistory.qty} mtr)</strong></div>
                <div>Date Logged: <strong style={{ color: '#ffffff' }}>{formatDateDDMMYYYY(selectedChallanHistory.date)}</strong></div>
                {selectedChallanHistory.notes && <div>Notes: <strong style={{ color: '#ffffff' }}>{selectedChallanHistory.notes}</strong></div>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
