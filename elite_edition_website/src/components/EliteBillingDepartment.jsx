import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import { SkeletonTable } from './common/Skeleton';
import { api } from '../services/api';
import { loadModuleCache, saveModuleCache, getActiveCacheUserId } from '../services/erpDB';
import { triggerPushNotification } from './NotificationToast';
import { formatDateDDMMYYYY, formatForInputDate, toLocalYMD } from '../utils/dateUtils';
import {
  BILLING_DEEPLINK_EVENT,
  peekBillingDeepLink,
  clearBillingDeepLink,
  normalizeDeepLinkEntity,
} from '../utils/billingDeepLink';
import { matchSearchQuery } from '../utils/searchUtils';
const StitchingChallanPanel = lazy(() => import('./StitchingChallanPanel'));
const FabricInventoryPanel = lazy(() => import('./FabricInventoryPanel'));
const CorporateDeliveryChallanPanel = lazy(() => import('./CorporateDeliveryChallanPanel'));
const DigitalPrintExpenseModule = lazy(() => import('./DigitalPrintExpenseModule'));
const GstCreditAnalysisPanel = lazy(() => import('./GstCreditAnalysisPanel'));
const BalanceSheetPanel = lazy(() => import('./BalanceSheetPanel'));
const LedgerReconciliationPanel = lazy(() => import('./LedgerReconciliationPanel'));

import ScreenGroupRoster from './ScreenGroupRoster';
import { dispatchScreenGroupEvent } from '../services/screenGroupService';
import { triggerEliteAlert, triggerEliteConfirm } from './EliteModalDialog';
import { openPrintOptionsDialog } from '../utils/printService';
import DateRangePicker, { getDatePresetRange } from './DateRangePicker';
import UnifiedFilterPopover from './common/UnifiedFilterPopover';
import SignedDocumentUploadModal from './SignedDocumentUploadModal';
import SignedDocumentPreviewModal from './SignedDocumentPreviewModal';
import QuickActionMenu from './common/QuickActionMenu';
import { SmartActionGroup } from './common/SmartActionGroup';
import { ErpTh, MasterCheckboxTh, RowCheckboxTd, getRowHighlightStyle } from './common/ErpTableParts';
import * as XLSX from 'xlsx';
import { lookupPincode, lookupLocation, getStateCode, inferStateFromGstin } from '../utils/postalCodeHelper';
import MasterInvoiceTemplate, { getCompanyTheme } from './MasterInvoiceTemplate';
import InfiniteScrollPagination from './InfiniteScrollPagination';

const R2_PUBLIC_BASE = 'https://pub-66cb4aaa7dca442893dd7569e70ff7bd.r2.dev';

function convertDriveUrl(link) {
  if (!link || typeof link !== 'string' || !link.trim()) return '';
  const trimmed = link.trim();
  if (trimmed.startsWith('data:')) return trimmed;

  if (trimmed.includes('drive.google.com') || trimmed.includes('googleusercontent') || trimmed.includes('lh3.google')) {
    if (trimmed.includes('/folders/')) return '';
    let fid = '';
    const fileMatch = trimmed.match(/\/d\/([-\w]{20,})/);
    if (fileMatch) fid = fileMatch[1];
    if (!fid) {
      const openMatch = trimmed.match(/[?&]id=([-\w]{20,})/);
      if (openMatch) fid = openMatch[1];
    }
    if (!fid) {
      const idMatch = trimmed.match(/([-\w]{25,})/);
      if (idMatch) fid = idMatch[1];
    }
    if (fid) return `https://lh3.googleusercontent.com/d/${fid}=s1000`;
  }

  if (trimmed.includes('/designs/')) {
    const filename = trimmed.split('/designs/')[1].replace(/^\/+/, '');
    return `${R2_PUBLIC_BASE}/designs/${filename}`;
  }
  if (trimmed.includes('/uploads/')) {
    const filename = trimmed.split('/uploads/')[1].replace(/^\/+/, '');
    return `${R2_PUBLIC_BASE}/uploads/${filename}`;
  }

  if (trimmed.startsWith('https://')) return encodeURI(trimmed);

  if (trimmed.includes('3.7.174.180') || trimmed.startsWith('http://')) {
    const clean = trimmed.replace(/^http:\/\/[^\/]+/, '');
    if (clean.includes('/designs/') || clean.includes('/uploads/')) {
      const sub = clean.startsWith('/') ? clean.substring(1) : clean;
      return `${R2_PUBLIC_BASE}/${sub}`;
    }
    return encodeURI(trimmed.replace('http://', 'https://'));
  }

  if (!trimmed.startsWith('http') && !trimmed.includes('/')) {
    const filename = trimmed.includes('.') ? trimmed : `${trimmed}.jpeg`;
    return `${R2_PUBLIC_BASE}/designs/${encodeURIComponent(filename)}`;
  }

  return encodeURI(trimmed);
}

import {
  FileText,
  Plus,
  Trash2,
  Download,
  Printer,
  DollarSign,
  Users,
  Search,
  CheckCircle,
  Clock,
  AlertCircle,
  AlertTriangle,
  CreditCard,
  Building,
  RefreshCw,
  PlusCircle,
  Eye,
  Edit2,
  ChevronRight,
  Package,
  Calendar,
  X,
  Truck,
  Receipt,
  Lock,
  BookOpen,
  FileSpreadsheet,
  ShoppingBag,
  FileCode,
  Filter,
  RotateCcw,
  Percent,
  Copy,
  Calculator,
  ShieldCheck,
  ArrowLeftRight,
  Layers
} from 'lucide-react';

import { cloneDocumentPayload, focusPrimaryQuantityInput } from '../utils/documentCloneUtility';
import { ValidationDock } from './common/ValidationDock';
import { useValidationDock } from '../hooks/useValidationDock';
import { EntityBrandBadge } from './common/EntityBrandBadge';
import { ScrollSpyMiniMap } from './common/ScrollSpyMiniMap';
import { FeatureCoachmark } from './common/FeatureCoachmark';
import { CellHoverPeek } from './common/CellHoverPeek';
import { useHardwareBarcodeSniffer } from '../hooks/useHardwareBarcodeSniffer';

const INVOICE_FORM_SECTIONS = [
  { id: 'inv-sec-meta', label: 'Metadata & Taxes' },
  { id: 'inv-sec-customer', label: 'Customer / Party' },
  { id: 'inv-sec-items', label: 'Line Items' },
  { id: 'inv-sec-notes', label: 'Notes & Terms' },
  { id: 'inv-sec-totals', label: 'Summary & Total' }
];

// Helper for Indian Currency formatting
const fmtINR = (n) => `₹ ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Number to Words Converter in Indian format (BUG-017, BUG-019)
function numToWords(amount) {
  const numVal = Number(amount);
  if (!Number.isFinite(numVal) || Math.abs(numVal) < 0.005) return 'Rupees Zero Only';
  if (numVal < 0) return 'Rupees Zero Only';

  const paiseTotal = Math.round(numVal * 100);
  const rupees = Math.floor(paiseTotal / 100);
  const paise = paiseTotal % 100;

  const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function below100(n) {
    return n < 20 ? (ONES[n] || '') : `${TENS[Math.floor(n / 10)] || ''}${n % 10 ? ' ' + (ONES[n % 10] || '') : ''}`;
  }

  function below1000(n) {
    const h = Math.floor(n / 100);
    const r = n % 100;
    return [h ? `${ONES[h] || ''} Hundred` : '', r ? below100(r) : ''].filter(Boolean).join(' ');
  }

  function rupeesInWords(n) {
    if (n === 0) return 'Zero';
    const parts = [];
    const crore = Math.floor(n / 1e7); n %= 1e7;
    const lakh = Math.floor(n / 1e5); n %= 1e5;
    const thousand = Math.floor(n / 1e3); n %= 1e3;
    if (crore) parts.push(`${rupeesInWords(crore)} Crore`);
    if (lakh) parts.push(`${below100(lakh)} Lakh`);
    if (thousand) parts.push(`${below100(thousand)} Thousand`);
    if (n) parts.push(below1000(n));
    return parts.join(' ').trim();
  }

  const rupeeStr = rupeesInWords(rupees);
  const paiseStr = paise > 0 ? ` and ${below100(paise)} Paise` : '';
  return `Rupees ${rupeeStr}${paiseStr} Only`.replace(/\s+/g, ' ');
}

// Helper to format job card display string cleanly
function formatJobDisplay(jobStr) {
  if (!jobStr) return '';
  const str = String(jobStr);
  const matches = str.match(/\d+/g);
  if (matches && matches.length > 0) {
    const unique = [...new Set(matches)];
    if (unique.length === 1) return `Job Card: ${unique[0]}`;
    return `Job Cards: ${unique.join(', ')}`;
  }
  return str.replace(/JOB NO\.-?\s*/gi, '').replace(/Job\s*#?\s*/gi, '').trim();
}

const PRESET_OPTIONS = [
  { id: 'today', name: 'Today' },
  { id: 'yesterday', name: 'Yesterday' },
  { id: 'this_week', name: 'This Week' },
  { id: 'last_week', name: 'Last Week' },
  { id: 'last_7_days', name: 'Last 7 Days' },
  { id: 'this_month', name: 'This Month' },
  { id: 'previous_month', name: 'Previous Month' },
  { id: 'last_30_days', name: 'Last 30 Days' },
  { id: 'this_quarter', name: 'This Quarter' },
  { id: 'previous_quarter', name: 'Previous Quarter' },
  { id: 'current_fiscal_year', name: 'Current Fiscal Year' },
  { id: 'previous_fiscal_year', name: 'Previous Fiscal Year' },
  { id: 'last_365_days', name: 'Last 365 Days' },
  { id: 'all', name: 'All Time' },
  { id: 'custom', name: 'Custom' }
];


export const normalizeCompanyEntity = (raw) => {
  if (!raw) return 'Elite Edition';
  const s = String(raw).trim();
  if (/^ex[-_]?edp$/i.test(s) || /^exedp$/i.test(s)) return 'EXEDP';
  if (/^elite\s*digital\s*print/i.test(s) || /^edp$/i.test(s) || s === 'digital_print') return 'Elite Digital Prints';
  if (/^elite\s*stitch/i.test(s) || /^es$/i.test(s) || s === 'stitching') return 'Elite Stitching';
  if (/^elite\s*edition/i.test(s) || /^ee$/i.test(s) || s === 'elite_edition') return 'Elite Edition';
  if (/^elite\s*fabtex/i.test(s) || /^ef$/i.test(s) || s === 'elite_fabtex') return 'Elite Fabtex';
  if (/^sobise/i.test(s) || /^so$/i.test(s)) return 'Sobise';
  if (/^elite\s*online/i.test(s) || /^eon$/i.test(s) || s === 'elite_online') return 'Elite Online';
  if (/^ethno\s*wear/i.test(s) || /^ew$/i.test(s) || s === 'ethno_wear') return 'Ethno wear';
  if (/^yamunaji/i.test(s) || /^yj$/i.test(s) || s === 'yamunaji') return 'Yamunaji';
  return s;
};

export const getDefaultInvoicePrefix = (comp) => {
  const c = normalizeCompanyEntity(comp);
  if (c === 'EXEDP') return 'EXEDP-2627-0001';
  if (c === 'Elite Edition') return 'EE-2627-0001';
  if (c === 'Elite Fabtex') return 'EF-2627-0001';
  if (c === 'Sobise') return 'SO-2627-0001';
  if (c === 'Elite Stitching') return 'ES-2627-0001';
  if (c === 'Elite Online') return 'EO-2627-0001';
  if (c === 'Ethno wear') return 'EW-2627-0001';
  if (c === 'Yamunaji') return 'YJ-2627-0001';
  return 'EDP/26-27/1001';
};

export default function EliteBillingDepartment({
  initialChallanData = null,
  department = 'digital_print',
  companyEntity: propCompanyEntity,
  initialTab = null
}) {
  const companyEntity = normalizeCompanyEntity(
    propCompanyEntity ||
    (department === 'stitching' ? 'Elite Stitching' : department === 'elite_fabtex' ? 'Elite Fabtex' : department === 'sobise' ? 'Sobise' : department === 'elite_edition' ? 'Elite Edition' : department === 'elite_online' ? 'Elite Online' : department === 'ethno_wear' ? 'Ethno wear' : department === 'yamunaji' ? 'Yamunaji' : department === 'exedp' ? 'EXEDP' : 'Elite Digital Prints')
  );
  const isCorporateEntity = ['Sobise', 'Elite Edition', 'Elite Fabtex', 'Elite Online', 'Ethno wear', 'Yamunaji', 'EXEDP'].includes(companyEntity);
  const isStitchingEntity = department === 'stitching' || companyEntity === 'Elite Stitching';

  const [activeTab, setActiveTab] = useState(() => {
    if (initialTab && initialTab !== 'costing') {
      return initialTab;
    }
    return isCorporateEntity ? 'invoices' : 'challans';
  });
  const [challanDept, setChallanDept] = useState(() => (department === 'stitching' ? 'stitching' : 'digital_print'));
  const [stats, setStats] = useState({
    totalInvoices: 0,
    totalInvoiced: 0,
    totalPaid: 0,
    totalBalanceDue: 0,
    paidCount: 0,
    unpaidCount: 0,
    overdueCount: 0
  });

  const [invoices, setInvoices] = useState([]);
  const [selectedInvoiceHistory, setSelectedInvoiceHistory] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [vendorsList, setVendorsList] = useState([]);
  const [itemsList, setItemsList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [datePreset, setDatePreset] = useState('this_month');
  const [customDateStart, setCustomDateStart] = useState('');
  const [customDateEnd, setCustomDateEnd] = useState('');
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);
  const currentUser = api.getCurrentUser();
  const [signedUploadTarget, setSignedUploadTarget] = useState(null);
  const [signedPreviewTarget, setSignedPreviewTarget] = useState(null);

  // Multi-select for bulk Invoice PDF download
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState([]);
  const [invoiceSortState, setInvoiceSortState] = useState({ columnKey: 'date', order: 'desc' });
  const [selectedPurchaseIds, setSelectedPurchaseIds] = useState([]);
  const [purchaseSortState, setPurchaseSortState] = useState({ columnKey: 'date', order: 'desc' });
  const [bulkDownloading, setBulkDownloading] = useState(false);

  // Auto open Expense create modal
  const [autoOpenExpenseModal, setAutoOpenExpenseModal] = useState(false);

  // ── Ledger System States ──────────────────────────────────────────────────
  const [showLedgerModal, setShowLedgerModal] = useState(false);
  const [ledgerMode, setLedgerMode] = useState('party'); // 'party' or 'master'
  const [selectedPartyId, setSelectedPartyId] = useState('ALL');
  const [ledgerPreset, setLedgerPreset] = useState('this_month');
  const [ledgerDateStart, setLedgerDateStart] = useState('');
  const [ledgerDateEnd, setLedgerDateEnd] = useState('');
  const [ledgerFormat, setLedgerFormat] = useState('pdf'); // 'excel', 'pdf', 'csv', 'print'
  const [isExportingLedger, setIsExportingLedger] = useState(false);
  // ── Purchase Module States ─────────────────────────────────────────────
  const [purchases, setPurchases] = useState(() => {
    try {
      const saved = localStorage.getItem(`elite_purchases_${companyEntity || 'edp'}`);
      if (saved) return JSON.parse(saved);
      for (const k of ['elite_purchases_edp', 'elite_purchases_Elite Digital Prints', 'elite_purchases_Elite Edition', 'elite_purchases_Elite Fabtex', 'elite_purchases_Sobise']) {
        const anySaved = localStorage.getItem(k);
        if (anySaved) {
          const parsed = JSON.parse(anySaved);
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      }
      return [];
    } catch (e) {
      return [];
    }
  });

  const [purchaseSearch, setPurchaseSearch] = useState('');
  const [purchaseDatePreset, setPurchaseDatePreset] = useState('all');
  const [customPurchaseDateStart, setCustomPurchaseDateStart] = useState('');
  const [customPurchaseDateEnd, setCustomPurchaseDateEnd] = useState('');
  const [purchaseFilters, setPurchaseFilters] = useState({
    vendor: [],
    gst: [],
    type: [],
    status: []
  });
  const [viewPurchaseModal, setViewPurchaseModal] = useState(null);
  const [editingPurchaseId, setEditingPurchaseId] = useState(null);
  const [dynamicPurchaseTypes, setDynamicPurchaseTypes] = useState([
    'Inventory Purchase',
    'Expense Purchase',
    'Asset Purchase'
  ]);
  const [customerSortState, setCustomerSortState] = useState({ columnKey: 'name', order: 'asc' });
  const [selectedCustomerMap, setSelectedCustomerMap] = useState({});
  const [vendorSortState, setVendorSortState] = useState({ columnKey: 'name', order: 'asc' });
  const [selectedVendorMap, setSelectedVendorMap] = useState({});
  const [itemSortState, setItemSortState] = useState({ columnKey: 'name', order: 'asc' });
  const [selectedItemMap, setSelectedItemMap] = useState({});

  const [companyPrintConfig, setCompanyPrintConfig] = useState(null);
  const [invoiceViewTab, setInvoiceViewTab] = useState('details'); // 'master' | 'details'

  useEffect(() => {
    let isMounted = true;
    const fetchPurchaseTypes = async () => {
      try {
        const res = await api.getCompanySettings(companyEntity);
        if (isMounted && res?.data) {
          setCompanyPrintConfig(res.data);
          if (Array.isArray(res.data.purchaseTypes) && res.data.purchaseTypes.length > 0) {
            setDynamicPurchaseTypes(res.data.purchaseTypes);
          }
        }
      } catch (err) { }
    };
    fetchPurchaseTypes();
    const onRefresh = (e) => {
      const d = e?.detail;
      const src = typeof d === 'string' ? d : (d?.entity || d?.source);
      if (src && !['all', 'settings', 'billing'].includes(String(src).toLowerCase())) return;
      fetchPurchaseTypes();
    };
    window.addEventListener('elite-data-refresh', onRefresh);
    return () => {
      isMounted = false;
      window.removeEventListener('elite-data-refresh', onRefresh);
    };
  }, [companyEntity]);

  // Pagination states for invoices & purchases (25 default for low browser memory)
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoicePageSize, setInvoicePageSize] = useState(25);
  const [invoiceVisibleCount, setInvoiceVisibleCount] = useState(25);
  const [invoiceLoadingMore, setInvoiceLoadingMore] = useState(false);
  const [purchasePage, setPurchasePage] = useState(1);
  const [purchasePageSize, setPurchasePageSize] = useState(25);

  const handleLoadMoreInvoices = useCallback(() => {
    if (invoiceLoadingMore) return;
    setInvoiceLoadingMore(true);
    setTimeout(() => {
      setInvoiceVisibleCount(v => v + (typeof invoicePageSize === 'number' ? invoicePageSize : 25));
      setInvoiceLoadingMore(false);
    }, 100);
  }, [invoiceLoadingMore, invoicePageSize]);

  // ── NON-BLOCKING VALIDATION DOCK & INDUSTRIAL SCANNER HOOKS ────────────────
  const { errors: validationErrors, setErrors: setValidationErrors, clearErrors: clearValidationErrors } = useValidationDock();

  // Ambient Barcode Sniffer: fast-filter search on current tab
  useHardwareBarcodeSniffer((scanData) => {
    if (!scanData?.code) return false;
    const code = scanData.code.trim();
    if (activeTab === 'invoices') {
      setSearch(code);
      triggerPushNotification('Barcode Sniffer 🔍', `Filtered invoices for: ${code}`, 'info');
      return true;
    } else if (activeTab === 'purchase') {
      setPurchaseSearch(code);
      triggerPushNotification('Barcode Sniffer 🔍', `Filtered purchases for: ${code}`, 'info');
      return true;
    }
    return false;
  });

  const createEmptyPurchaseItem = () => ({
    id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    itemName: '',
    description: '',
    hsnCode: '998821',
    qty: 1,
    quantity: 1,
    unit: 'Meters',
    unitPrice: 0,
    rate: 0,
    discountPct: 0,
    taxRate: 5,
    amount: 0,
    totalAmount: 0,
    jobNo: '',
    lotNo: '',
    partyChallan: '',
    ourChallanNo: ''
  });

  const [savingCatalogItemId, setSavingCatalogItemId] = useState(null);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [isSavingPurchase, setIsSavingPurchase] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({
    purchaseNo: '',
    billNo: '',
    purchaseType: 'inventory', // 'inventory' (Inventory Purchase), 'expense' (Expense Purchase), or 'asset' (Asset Purchase)
    ourChallanNo: '',
    date: new Date().toISOString().split('T')[0],
    billDate: new Date().toISOString().split('T')[0],
    vendor: {
      vendorId: '',
      name: '',
      businessName: '',
      phone: '',
      email: '',
      gstin: '',
      billingAddress: '',
      shippingAddress: '',
      pincode: '',
      city: '',
      state: 'Gujarat',
      stateCode: '24',
      country: 'India',
      taxTreatment: 'Registered B2B'
    },
    vendorName: '',
    items: [createEmptyPurchaseItem()],
    enableRoundOff: true,
    freightCharges: 0,
    manualRoundOff: undefined,
    enableTds: false,
    tdsSection: '194C',
    tdsRate: 2,
    discountType: 'flat',
    discountValue: 0,
    taxType: 'CGST_SGST', // 'CGST_SGST' or 'IGST'
    gstRate: 5,
    paidAmount: 0,
    notes: 'Vendor purchase bill recorded in ERP.'
  });

  // Contra Voucher / Party Havala Entry State (Tally F4 / F7 equivalent)
  const [purchaseEntryType, setPurchaseEntryType] = useState('general'); // 'general' | 'contra'
  const [contraForm, setContraForm] = useState({
    voucherNo: '',
    date: new Date().toISOString().split('T')[0],
    contraMode: 'party_offset', // 'party_offset' (Vendor ↔ Customer Havala) | 'bank_cash' (Bank ↔ Cash)
    debitPartyType: 'vendor', // 'vendor' | 'customer' | 'bank'
    debitParty: '',
    creditPartyType: 'customer', // 'customer' | 'vendor' | 'bank' | 'cash'
    creditParty: '',
    referenceNo: '',
    amount: '',
    narration: ''
  });
  const [purchaseTabFilter, setPurchaseTabFilter] = useState('all'); // 'all' | 'general' | 'contra'
  const [purchaseViewMode, setPurchaseViewMode] = useState('table'); // 'table' | 'cards'

  const computeNextPurchaseNo = (list = purchases, forEntity = (purchaseForm?.companyEntity || companyEntity), isContra = (purchaseEntryType === 'contra')) => {
    if (isContra) {
      const prefix = 'CNTR-';
      const regex = /^CNTR[-_]?(\d+)/i;
      let maxNum = 0;
      (list || []).forEach(p => {
        if (p && p.purchaseNo) {
          const match = String(p.purchaseNo).trim().match(regex);
          if (match) {
            const num = parseInt(match[1], 10);
            if (num > maxNum) maxNum = num;
          }
        }
      });
      const nextSeq = maxNum + 1;
      return `${prefix}${String(nextSeq).padStart(2, '0')}`;
    }
    const norm = String(forEntity || '').trim().toLowerCase();
    const isEthno = norm.includes('ethno') || norm === 'ew';
    const prefix = isEthno ? 'EWP-' : 'DP-';
    const regex = isEthno ? /^EW[-_]?P[-_]?(\d+)/i : /^DP[-_]?(\d+)/i;
    let maxNum = 0;
    (list || []).forEach(p => {
      if (p && p.purchaseNo) {
        const match = String(p.purchaseNo).trim().match(regex);
        if (match) {
          const num = parseInt(match[1], 10);
          if (num > maxNum) maxNum = num;
        }
      }
    });
    const nextSeq = maxNum + 1;
    return `${prefix}${String(nextSeq).padStart(2, '0')}`;
  };

  // ── REAL-TIME PURCHASE CALCULATIONS (mirroring calculatedInvoice) ─────────────
  const calculatedPurchase = useMemo(() => {
    let subtotal = 0;
    const items = purchaseForm.items || [];
    const updatedItems = items.map(it => {
      const q = parseFloat(it.qty !== undefined && it.qty !== '' ? it.qty : (it.quantity !== undefined && it.quantity !== '' ? it.quantity : 0)) || 0;
      const basePrice = parseFloat(it.unitPrice !== undefined && it.unitPrice !== '' ? it.unitPrice : (it.rate !== undefined && it.rate !== '' ? it.rate : 0)) || 0;
      const discPct = parseFloat(it.discountPct) || 0;
      const baseTotal = q * basePrice;
      const discAmt = (baseTotal * discPct) / 100;
      const itemTotal = Math.max(0, baseTotal - discAmt);
      subtotal += itemTotal;
      return {
        ...it,
        qty: q,
        quantity: q,
        unitPrice: basePrice,
        rate: basePrice,
        discountAmt: discAmt,
        totalAmount: itemTotal,
        amount: itemTotal
      };
    });

    const discVal = parseFloat(purchaseForm.discountValue) || 0;
    let discountTotal = 0;
    if (purchaseForm.discountType === 'percentage') {
      discountTotal = (subtotal * discVal) / 100;
    } else {
      discountTotal = discVal;
    }
    // Prevent negative or excessive discount
    discountTotal = Math.min(subtotal, Math.max(0, discountTotal));

    const netSubtotal = Math.max(0, subtotal - discountTotal);
    const discountRatio = subtotal > 0 ? netSubtotal / subtotal : 1;

    // Calculate Tax based on items individual tax rates or default to purchaseForm.gstRate or 5% (pro-rated by discount)
    const totalTax = updatedItems.reduce((sum, i) => {
      const taxable = (i.totalAmount || 0) * discountRatio;
      const rate = parseFloat(i.taxRate !== undefined && i.taxRate !== null && i.taxRate !== '' ? i.taxRate : (purchaseForm.gstRate || 5));
      return sum + (taxable * rate / 100);
    }, 0);

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (purchaseForm.taxType === 'IGST') {
      igstAmount = totalTax;
    } else {
      cgstAmount = totalTax / 2;
      sgstAmount = totalTax / 2;
    }

    const rawGrandTotal = netSubtotal + totalTax + (parseFloat(purchaseForm.freightCharges) || 0);
    let grandTotal = rawGrandTotal;
    let roundOff = 0;

    if (purchaseForm.enableRoundOff !== false) {
      if (purchaseForm.manualRoundOff !== undefined && purchaseForm.manualRoundOff !== '') {
        const parsedManual = parseFloat(purchaseForm.manualRoundOff) || 0;
        // Clamp manual round-off to ±₹10 (C-031)
        roundOff = Math.max(-10, Math.min(10, parsedManual));
        grandTotal = parseFloat((rawGrandTotal + roundOff).toFixed(2));
      } else {
        grandTotal = Math.round(rawGrandTotal);
        roundOff = parseFloat((grandTotal - rawGrandTotal).toFixed(2));
      }
    } else {
      grandTotal = parseFloat(rawGrandTotal.toFixed(2));
      roundOff = 0;
    }

    const tdsEnabled = Boolean(purchaseForm.enableTds);
    const tdsRateNum = parseFloat(purchaseForm.tdsRate) || 0;
    const tdsAmount = tdsEnabled && tdsRateNum > 0 ? Math.round((netSubtotal * tdsRateNum) / 100) : 0;
    const netPayable = Math.max(0, parseFloat((grandTotal - tdsAmount).toFixed(2)));
    const paid = parseFloat(purchaseForm.paidAmount) || 0;
    const balanceDue = Math.max(0, netPayable - paid);

    return {
      items: updatedItems,
      subtotal: parseFloat(subtotal.toFixed(2)),
      discountTotal: parseFloat(discountTotal.toFixed(2)),
      freightCharges: parseFloat((parseFloat(purchaseForm.freightCharges) || 0).toFixed(2)),
      netSubtotal: parseFloat(netSubtotal.toFixed(2)),
      cgstAmount: parseFloat(cgstAmount.toFixed(2)),
      sgstAmount: parseFloat(sgstAmount.toFixed(2)),
      igstAmount: parseFloat(igstAmount.toFixed(2)),
      totalTax: parseFloat(totalTax.toFixed(2)),
      roundOff,
      rawGrandTotal: parseFloat(rawGrandTotal.toFixed(2)),
      grandTotal,
      tdsAmount,
      netPayable,
      balanceDue: parseFloat(balanceDue.toFixed(2))
    };
  }, [purchaseForm.items, purchaseForm.freightCharges, purchaseForm.enableRoundOff, purchaseForm.manualRoundOff, purchaseForm.enableTds, purchaseForm.tdsRate, purchaseForm.discountType, purchaseForm.discountValue, purchaseForm.taxType, purchaseForm.gstRate, purchaseForm.paidAmount]);

  // Real-time Duplicate Purchase Entry Guard (Vendor + Bill No, or complete details)
  const duplicatePurchaseMatch = useMemo(() => {
    if (!showPurchaseModal) return null;
    const vName = (purchaseForm.vendorName || purchaseForm.vendor?.businessName || purchaseForm.vendor?.name || '').trim().toLowerCase();
    const bNo = (purchaseForm.billNo || '').trim().toLowerCase();
    const chNo = (purchaseForm.ourChallanNo || '').trim().toLowerCase();
    const enteredDate = purchaseForm.date ? (typeof purchaseForm.date === 'string' && purchaseForm.date.includes('T') ? purchaseForm.date.split('T')[0] : (purchaseForm.date instanceof Date ? purchaseForm.date.toISOString().split('T')[0] : String(purchaseForm.date))) : '';
    const enteredTotal = calculatedPurchase ? calculatedPurchase.grandTotal : 0;
    const enteredItems = (purchaseForm.items || []).filter(it => it.itemName && it.itemName.trim());

    if (!vName) return null;

    return (purchases || []).find(p => {
      // Exclude current purchase if editing
      if (editingPurchaseId && (p._id === editingPurchaseId || p.id === editingPurchaseId)) return false;

      const pVendor = (p.vendorName || p.vendor?.businessName || p.vendor?.name || '').trim().toLowerCase();
      if (pVendor !== vName) return false;

      const pBillNo = (p.billNo || '').trim().toLowerCase();
      const pChallanNo = (p.ourChallanNo || '').trim().toLowerCase();
      const pTotal = Number(p.grandTotal || p.totalAmount || 0);
      const pDate = p.date ? (typeof p.date === 'string' && p.date.includes('T') ? p.date.split('T')[0] : (p.date instanceof Date ? p.date.toISOString().split('T')[0] : String(p.date))) : '';

      // Check 1: Vendor Bill / Invoice No match (Standard GST Bill rule)
      if (bNo && pBillNo && bNo !== '-' && bNo !== 'na' && bNo !== 'n/a') {
        if (pBillNo === bNo) {
          return true;
        }
      }

      // Check 2: Challan No match (when billNo is absent or matches)
      if (chNo && pChallanNo && chNo !== '-' && chNo !== 'na' && chNo !== 'n/a') {
        if (pChallanNo === chNo) {
          if (!bNo || !pBillNo || bNo === pBillNo) {
            return true;
          }
        }
      }

      // Check 3: Complete details match (Vendor + Total Amount + Date + matching items)
      if (enteredTotal > 0 && Math.abs(pTotal - enteredTotal) < 1.0) {
        if (enteredDate && pDate && enteredDate === pDate) {
          const pItems = Array.isArray(p.items) ? p.items : [];
          if (enteredItems.length > 0 && pItems.length > 0) {
            const hasCommonItem = enteredItems.some(ei => {
              const eiName = (ei.itemName || ei.fabric || '').trim().toLowerCase();
              const eiQty = parseFloat(ei.qty) || 0;
              return pItems.some(pi => {
                const piName = (pi.itemName || pi.fabric || pi.fabricName || '').trim().toLowerCase();
                const piQty = parseFloat(pi.qty || pi.quantity) || 0;
                return (eiName === piName || eiName.includes(piName) || piName.includes(eiName)) && (eiQty === 0 || piQty === 0 || Math.abs(eiQty - piQty) < 0.1);
              });
            });
            if (hasCommonItem) return true;
          } else {
            return true;
          }
        }
      }

      return false;
    });
  }, [showPurchaseModal, purchaseForm.vendorName, purchaseForm.vendor, purchaseForm.billNo, purchaseForm.ourChallanNo, purchaseForm.date, purchaseForm.items, calculatedPurchase?.grandTotal, purchases, editingPurchaseId]);

  const handlePurchaseVendorSelect = (selectedName) => {
    if (!selectedName) {
      setPurchaseForm(prev => ({
        ...prev,
        vendorName: '',
        vendor: {
          vendorId: '',
          name: '',
          businessName: '',
          phone: '',
          email: '',
          gstin: '',
          billingAddress: '',
          shippingAddress: '',
          pincode: '',
          city: '',
          state: 'Gujarat',
          stateCode: '24',
          country: 'India'
        }
      }));
      return;
    }

    // 1. Look in Billing Vendors Master first (has full comprehensive details)
    const matchedBilling = (vendorsList || []).find(v => {
      const bName = String(v.businessName || v.name || '').trim().toLowerCase();
      const cName = String(v.name || '').trim().toLowerCase();
      const target = selectedName.trim().toLowerCase();
      return bName === target || cName === target;
    });

    if (matchedBilling) {
      const resolvedName = matchedBilling.name || selectedName;
      const resolvedBiz = matchedBilling.businessName || resolvedName;
      const gCode = (matchedBilling.gstin || '').trim();
      const resolvedStateCode = (/^[0-9]{2}/.test(gCode) ? gCode.slice(0, 2) : '') || matchedBilling.stateCode || '24';
      setPurchaseForm(prev => ({
        ...prev,
        vendorName: resolvedBiz || resolvedName,
        taxType: resolvedStateCode !== '24' ? 'IGST' : 'CGST_SGST',
        vendor: {
          vendorId: matchedBilling._id || matchedBilling.id || '',
          name: resolvedName,
          businessName: resolvedBiz,
          phone: matchedBilling.phone || '',
          email: matchedBilling.email || '',
          gstin: matchedBilling.gstin || '',
          billingAddress: matchedBilling.billingAddress || matchedBilling.address || '',
          shippingAddress: matchedBilling.shippingAddress || matchedBilling.billingAddress || matchedBilling.address || '',
          pincode: matchedBilling.pincode || '',
          city: matchedBilling.city || '',
          state: matchedBilling.state || 'Gujarat',
          stateCode: resolvedStateCode,
          country: matchedBilling.country || 'India',
          taxTreatment: matchedBilling.taxTreatment || 'Registered B2B'
        }
      }));
      return;
    }

    // 2. Check recent purchases for vendor snapshot
    const matchedPurchase = (purchases || []).find(p => {
      const vName = (p.vendorName || (p.vendor && (p.vendor.businessName || p.vendor.name)) || '').trim().toLowerCase();
      return vName === selectedName.trim().toLowerCase();
    });

    if (matchedPurchase && matchedPurchase.vendor) {
      const pv = matchedPurchase.vendor;
      const pGst = (pv.gstin || '').trim();
      const resolvedStateCode = (/^[0-9]{2}/.test(pGst) ? pGst.slice(0, 2) : '') || pv.stateCode || '24';
      setPurchaseForm(prev => ({
        ...prev,
        vendorName: pv.businessName || pv.name || selectedName,
        taxType: resolvedStateCode !== '24' ? 'IGST' : 'CGST_SGST',
        vendor: {
          vendorId: pv.vendorId || '',
          name: pv.name || selectedName,
          businessName: pv.businessName || selectedName,
          phone: pv.phone || '',
          email: pv.email || '',
          gstin: pv.gstin || '',
          billingAddress: pv.billingAddress || '',
          shippingAddress: pv.shippingAddress || pv.billingAddress || '',
          pincode: pv.pincode || '',
          city: pv.city || '',
          state: pv.state || 'Gujarat',
          stateCode: resolvedStateCode,
          country: pv.country || 'India',
          taxTreatment: pv.taxTreatment || 'Registered B2B'
        }
      }));
      return;
    }

    setPurchaseForm(prev => ({
      ...prev,
      vendorName: selectedName,
      vendor: {
        ...prev.vendor,
        name: selectedName,
        businessName: selectedName
      }
    }));
  };

  const handleAddPurchaseItem = () => {
    setPurchaseForm(prev => ({
      ...prev,
      items: [...(prev.items || []), createEmptyPurchaseItem()]
    }));
  };

  const handleRemovePurchaseItem = (index) => {
    setPurchaseForm(prev => {
      const items = prev.items || [];
      if (items.length <= 1) return prev;
      return {
        ...prev,
        items: items.filter((_, idx) => idx !== index)
      };
    });
  };

  const handlePurchaseItemChange = (index, field, value) => {
    setPurchaseForm(prev => {
      const items = [...(prev.items || [])];
      if (!items[index]) return prev;
      const updatedItem = { ...items[index], [field]: value };

      if (field === 'qty') {
        updatedItem.quantity = value;
      } else if (field === 'quantity') {
        updatedItem.qty = value;
      } else if (field === 'unitPrice') {
        updatedItem.rate = value;
      } else if (field === 'rate') {
        updatedItem.unitPrice = value;
      }

      // Catalog sync if selecting or typing itemName
      if (field === 'itemName') {
        const matched = itemsList.find(i => i.itemName.trim().toLowerCase() === String(value).trim().toLowerCase());
        if (matched) {
          updatedItem.hsnCode = matched.hsnCode || '998821';
          if (matched.unitPrice != null) {
            updatedItem.unitPrice = matched.unitPrice;
            updatedItem.rate = matched.unitPrice;
          }
          if (matched.unit) updatedItem.unit = matched.unit;
          if (matched.taxRate != null) updatedItem.taxRate = matched.taxRate;
        }
      }

      items[index] = updatedItem;
      const nextGstRate = field === 'taxRate'
        ? (parseFloat(value) != null && !isNaN(parseFloat(value)) ? parseFloat(value) : prev.gstRate)
        : prev.gstRate;
      return {
        ...prev,
        gstRate: nextGstRate,
        items
      };
    });
  };

  const handleDirectSaveItemToCatalog = async (index) => {
    const it = (purchaseForm.items || [])[index] || (calculatedPurchase?.items || [])[index];
    if (!it || !it.itemName || !it.itemName.trim()) {
      alert('Please enter an item name before saving to Item Master.');
      return;
    }
    const cleanName = it.itemName.trim();
    setSavingCatalogItemId(it.id || index);
    try {
      const defaultCat = purchaseForm.purchaseType === 'asset'
        ? 'Capital Assets'
        : purchaseForm.purchaseType === 'expense'
          ? 'Operating Expenses'
          : 'Raw Materials';
      const newItemPayload = {
        companyEntity: companyEntity || 'Elite Digital Prints',
        itemName: cleanName,
        hsnCode: it.hsnCode || '998821',
        unitPrice: parseFloat(it.unitPrice != null ? it.unitPrice : it.rate) || 0,
        unit: it.unit || 'Meters',
        taxRate: parseFloat(it.taxRate) != null ? parseFloat(it.taxRate) : (purchaseForm.gstRate || 5),
        category: defaultCat
      };
      const res = await api.createBillingItem(newItemPayload);
      if (res && res.data) {
        setItemsList(prev => [...prev.filter(x => x.itemName?.toLowerCase() !== cleanName.toLowerCase()), res.data]);
        triggerPushNotification('📦 Item Cataloged', `"${cleanName}" details saved directly to Item Master!`, 'success');
      } else {
        setItemsList(prev => [...prev, { ...newItemPayload, _id: `item_${Date.now()}` }]);
        triggerPushNotification('📦 Item Cataloged', `"${cleanName}" added to catalog items list.`, 'success');
      }
    } catch (err) {
      console.error('Failed to save item to catalog:', err);
      triggerPushNotification('Item Added', `"${cleanName}" added to catalog list.`, 'info');
    } finally {
      setSavingCatalogItemId(null);
    }
  };

  const handleGstRateChange = (newRate) => {
    const rateNum = Math.max(0, parseFloat(newRate) || 0);
    setPurchaseForm(prev => ({
      ...prev,
      gstRate: rateNum,
      items: (prev.items || []).map(it => ({ ...it, taxRate: rateNum }))
    }));
  };

  const handleEditPurchase = (p) => {
    setEditingPurchaseId(p._id || p.id);

    if (p.entryType === 'contra' || p.purchaseType === 'contra') {
      setPurchaseEntryType('contra');
      setContraForm({
        voucherNo: p.purchaseNo || '',
        date: p.date ? (typeof p.date === 'string' && p.date.includes('T') ? p.date.split('T')[0] : (p.date instanceof Date ? p.date.toISOString().split('T')[0] : p.date)) : new Date().toISOString().split('T')[0],
        contraMode: p.contraDetails?.contraMode || 'party_offset',
        debitPartyType: p.contraDetails?.debitPartyType || 'vendor',
        debitParty: p.contraDetails?.debitParty || p.vendorName || '',
        creditPartyType: p.contraDetails?.creditPartyType || 'customer',
        creditParty: p.contraDetails?.creditParty || '',
        referenceNo: p.contraDetails?.referenceNo || (p.billNo !== 'CONTRA' ? p.billNo : '') || '',
        amount: String(p.grandTotal || p.totalAmount || ''),
        narration: p.contraDetails?.narration || p.notes || ''
      });
      setShowPurchaseModal(true);
      return;
    }

    setPurchaseEntryType('general');
    const pGstRate = p.gstRate != null ? p.gstRate : 5;
    const pItems = Array.isArray(p.items) && p.items.length > 0
      ? p.items.map(it => ({
        id: it.id || `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        itemName: it.itemName || '',
        description: it.description || '',
        hsnCode: it.hsnCode || '998821',
        qty: it.qty != null ? it.qty : (it.quantity != null ? it.quantity : 1),
        quantity: it.quantity != null ? it.quantity : (it.qty != null ? it.qty : 1),
        unit: it.unit || 'Meters',
        unitPrice: it.unitPrice != null ? it.unitPrice : (it.rate != null ? it.rate : 0),
        rate: it.rate != null ? it.rate : (it.unitPrice != null ? it.unitPrice : 0),
        discountPct: it.discountPct || 0,
        taxRate: it.taxRate != null ? it.taxRate : (pGstRate || 5),
        amount: it.amount || 0,
        totalAmount: it.totalAmount || it.amount || 0,
        jobNo: it.jobNo || '',
        lotNo: it.lotNo || '',
        partyChallan: it.partyChallan || '',
        ourChallanNo: it.ourChallanNo || ''
      }))
      : [{
        id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        itemName: p.itemName || '',
        description: p.description || '',
        hsnCode: '998821',
        qty: p.quantity != null ? p.quantity : 1,
        quantity: p.quantity != null ? p.quantity : 1,
        unit: p.unit || 'Meters',
        unitPrice: p.rate !== '-' && p.rate != null ? p.rate : 0,
        rate: p.rate !== '-' && p.rate != null ? p.rate : 0,
        discountPct: 0,
        taxRate: pGstRate || 5,
        amount: p.totalAmount || 0,
        totalAmount: p.totalAmount || 0,
        jobNo: '',
        lotNo: '',
        partyChallan: '',
        ourChallanNo: ''
      }];

    const pVendorName = (p.vendorName || p.vendor?.businessName || p.vendor?.name || '').trim();
    const matchedVendorMaster = (vendorsList || []).find(v => {
      const b = String(v.businessName || v.name || '').trim().toLowerCase();
      const c = String(v.name || '').trim().toLowerCase();
      return (b && b === pVendorName.toLowerCase()) || (c && c === pVendorName.toLowerCase());
    });

    setPurchaseForm({
      purchaseNo: p.purchaseNo || '',
      billNo: p.billNo || '',
      purchaseType: p.purchaseType || 'inventory',
      ourChallanNo: p.ourChallanNo || '',
      date: p.date ? (typeof p.date === 'string' && p.date.includes('T') ? p.date.split('T')[0] : (p.date instanceof Date ? p.date.toISOString().split('T')[0] : p.date)) : new Date().toISOString().split('T')[0],
      billDate: p.billDate ? (typeof p.billDate === 'string' && p.billDate.includes('T') ? p.billDate.split('T')[0] : (p.billDate instanceof Date ? p.billDate.toISOString().split('T')[0] : p.billDate)) : (p.date ? (typeof p.date === 'string' && p.date.includes('T') ? p.date.split('T')[0] : p.date) : new Date().toISOString().split('T')[0]),
      freightCharges: Number(p.freightCharges) || 0,
      vendor: {
        vendorId: p.vendor?.vendorId || matchedVendorMaster?._id || matchedVendorMaster?.id || '',
        name: p.vendor?.name || matchedVendorMaster?.name || p.vendorName || '',
        businessName: p.vendor?.businessName || matchedVendorMaster?.businessName || p.vendorName || '',
        phone: p.vendor?.phone || matchedVendorMaster?.phone || '',
        email: p.vendor?.email || matchedVendorMaster?.email || '',
        gstin: p.vendor?.gstin || matchedVendorMaster?.gstin || '',
        billingAddress: p.vendor?.billingAddress || matchedVendorMaster?.billingAddress || matchedVendorMaster?.address || '',
        shippingAddress: p.vendor?.shippingAddress || matchedVendorMaster?.shippingAddress || matchedVendorMaster?.billingAddress || matchedVendorMaster?.address || '',
        pincode: p.vendor?.pincode || matchedVendorMaster?.pincode || '',
        city: p.vendor?.city || matchedVendorMaster?.city || '',
        state: p.vendor?.state || matchedVendorMaster?.state || 'Gujarat',
        stateCode: p.vendor?.stateCode || matchedVendorMaster?.stateCode || '24',
        country: p.vendor?.country || matchedVendorMaster?.country || 'India'
      },
      vendorName: pVendorName,
      items: pItems,
      enableRoundOff: p.enableRoundOff !== false,
      manualRoundOff: undefined,
      enableTds: Boolean(p.enableTds),
      tdsSection: p.tdsSection || '194C',
      tdsRate: p.tdsRate !== undefined && p.tdsRate !== null ? p.tdsRate : 2,
      discountType: p.discountType || 'flat',
      discountValue: p.discountValue || 0,
      taxType: p.taxType || p.gstType || 'CGST_SGST',
      gstRate: pGstRate,
      paidAmount: p.paidAmount || 0,
      totalAmount: p.grandTotal || p.totalAmount || '',
      notes: p.notes || ''
    });
    setShowPurchaseModal(true);
  };

  // Professional Printable Purchase Inward Voucher via openPrintOptionsDialog
  const handlePrintPurchase = async (purchase) => {
    if (!purchase) return;
    try {
      const vName = purchase.vendor?.businessName || purchase.vendor?.name || purchase.vendorName || 'Vendor';
      const pDate = purchase.date ? (typeof purchase.date === 'string' && purchase.date.includes('T') ? purchase.date.split('T')[0] : (purchase.date instanceof Date ? purchase.date.toISOString().split('T')[0] : purchase.date)) : new Date().toISOString().split('T')[0];
      const pDueDate = purchase.dueDate ? (typeof purchase.dueDate === 'string' && purchase.dueDate.includes('T') ? purchase.dueDate.split('T')[0] : (purchase.dueDate instanceof Date ? purchase.dueDate.toISOString().split('T')[0] : purchase.dueDate)) : '';

      const items = Array.isArray(purchase.items) && purchase.items.length > 0
        ? purchase.items
        : [{
          itemName: purchase.itemName || 'Material Purchase',
          description: '',
          hsnCode: '998821',
          qty: purchase.quantity || 1,
          unit: purchase.unit || 'Nos',
          unitPrice: purchase.rate !== '-' ? (purchase.rate || 0) : 0,
          taxRate: purchase.gstRate || 0,
          totalAmount: purchase.totalAmount || 0
        }];

      const subtotal = Number(purchase.subtotal || purchase.subtotalAmount || (purchase.totalAmount - (purchase.totalTax || purchase.gstAmount || 0)) || 0);
      const discount = Number(purchase.discountTotal || 0);
      const taxRate = Number(purchase.gstRate || 5);
      const isIgst = purchase.taxType === 'IGST';
      const igstAmt = Number(purchase.igstAmount || purchase.totalTax || purchase.gstAmount || 0);
      const cgstAmt = Number(purchase.cgstAmount || (purchase.totalTax ? purchase.totalTax / 2 : 0));
      const sgstAmt = Number(purchase.sgstAmount || (purchase.totalTax ? purchase.totalTax / 2 : 0));
      const roundOff = Number(purchase.roundOff || 0);
      const grandTotal = Number(purchase.grandTotal || purchase.totalAmount || 0);
      const paidAmt = Number(purchase.paidAmount || 0);
      const balDue = purchase.balanceDue != null ? Number(purchase.balanceDue) : Math.max(0, grandTotal - paidAmt);

      const itemsHtml = items.map((it, idx) => {
        const qty = it.qty || it.quantity || 1;
        const rate = it.unitPrice || it.rate || 0;
        const lineTotal = Number(it.totalAmount || it.amount || (qty * rate));
        return `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td style="padding: 8px 10px; text-align: center; color: #64748b;">${idx + 1}</td>
            <td style="padding: 8px 10px;">
              <strong style="color: #0f172a;">${it.itemName || ''}</strong>
              ${it.description ? `<div style="font-size: 11px; color: #64748b; margin-top: 2px;">${it.description}</div>` : ''}
              ${(it.jobNo || it.lotNo || it.partyChallan || it.ourChallanNo) ? `
                <div style="font-size: 10px; color: #64748b; margin-top: 3px;">
                  ${it.jobNo ? `Job: ${it.jobNo} ` : ''}
                  ${it.lotNo ? `Lot: ${it.lotNo} ` : ''}
                  ${it.partyChallan ? `Vendor Ch: ${it.partyChallan} ` : ''}
                  ${it.ourChallanNo ? `Challan: ${it.ourChallanNo}` : ''}
                </div>` : ''}
            </td>
            <td style="padding: 8px 10px; text-align: center; color: #64748b;">${it.hsnCode || '998821'}</td>
            <td style="padding: 8px 10px; text-align: right; font-weight: 700;">${qty}</td>
            <td style="padding: 8px 10px; text-align: center; color: #64748b;">${it.unit || 'Nos'}</td>
            <td style="padding: 8px 10px; text-align: right;">₹${Number(rate).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td style="padding: 8px 10px; text-align: right;">${it.taxRate != null ? it.taxRate : taxRate}%</td>
            <td style="padding: 8px 10px; text-align: right; font-weight: 800; color: #0f172a;">₹${lineTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
        `;
      }).join('');

      const htmlContent = `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; padding: 24px; max-width: 820px; margin: 0 auto; line-height: 1.45;">
          <style>
            @media print {
              body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
          </style>

          <!-- Header -->
          <div style="display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #2563eb; padding-bottom: 16px; margin-bottom: 20px;">
            <div>
              <div style="font-size: 22px; font-weight: 900; color: #1e3a8a; letter-spacing: -0.5px; text-transform: uppercase;">
                ${companyEntity || 'ELITE DIGITAL PRINTS'}
              </div>
              <div style="font-size: 11px; color: #64748b; font-weight: 600; margin-top: 2px;">
                Enterprise ERP • Inward Materials & Vendor Purchase Voucher
              </div>
            </div>
            <div style="text-align: right;">
              <span style="background: #eff6ff; color: #1d4ed8; border: 1.5px solid #bfdbfe; font-size: 11px; font-weight: 900; padding: 4px 10px; border-radius: 6px; letter-spacing: 0.5px; text-transform: uppercase; display: inline-block;">
                PURCHASE INWARD VOUCHER
              </span>
              <div style="font-size: 14px; font-weight: 900; color: #0f172a; margin-top: 6px;">
                Purchase No: #${purchase.purchaseNo || '-'}
              </div>
              ${purchase.billNo ? `<div style="font-size: 12px; color: #475569; margin-top: 2px;">Vendor Bill: <strong>${purchase.billNo}</strong></div>` : ''}
            </div>
          </div>

          <!-- Metadata Grid -->
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px;">
            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px;">
              <div style="font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">SUPPLIER / VENDOR DETAILS</div>
              <div style="font-size: 14px; font-weight: 900; color: #0f172a;">${vName}</div>
              ${purchase.vendor?.name && purchase.vendor?.name !== vName ? `<div style="font-size: 11px; color: #475569; margin-top: 2px;">Contact: <strong>${purchase.vendor.name}</strong></div>` : ''}
              ${purchase.vendor?.gstin ? `<div style="font-size: 11px; color: #1e3a8a; font-weight: 700; margin-top: 2px;">GSTIN: ${purchase.vendor.gstin}</div>` : ''}
              ${purchase.vendor?.billingAddress ? `<div style="font-size: 11px; color: #475569; margin-top: 2px;">${purchase.vendor.billingAddress}${purchase.vendor?.state ? `, ${purchase.vendor.state}` : ''}</div>` : ''}
              ${purchase.vendor?.phone ? `<div style="font-size: 11px; color: #475569; margin-top: 2px;">Phone: ${purchase.vendor.phone}</div>` : ''}
            </div>

            <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; text-align: right;">
              <div style="font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; margin-bottom: 4px;">PURCHASE DETAILS</div>
              <div style="font-size: 11px; color: #475569;">Inward Date: <strong style="color: #0f172a;">${pDate}</strong></div>
              ${pDueDate ? `<div style="font-size: 11px; color: #475569; margin-top: 2px;">Due Date: <strong style="color: #d97706;">${pDueDate}</strong></div>` : ''}
              ${purchase.ourChallanNo ? `<div style="font-size: 11px; color: #475569; margin-top: 2px;">Challan / Ref: <strong style="color: #0284c7;">${purchase.ourChallanNo}</strong></div>` : ''}
              <div style="margin-top: 6px;">
                <span style="font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 4px; background: ${purchase.paymentStatus === 'PAID' ? '#dcfce7' : (purchase.paymentStatus === 'PARTIAL' || purchase.paymentStatus === 'PARTIALLY_PAID') ? '#fef3c7' : '#fee2e2'}; color: ${purchase.paymentStatus === 'PAID' ? '#15803d' : (purchase.paymentStatus === 'PARTIAL' || purchase.paymentStatus === 'PARTIALLY_PAID') ? '#b45309' : '#b91c1c'};">
                  STATUS: ${purchase.paymentStatus || 'UNPAID'}
                </span>
              </div>
            </div>
          </div>

          <!-- Items Table -->
          <table style="width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 20px; border: 1px solid #e2e8f0;">
            <thead>
              <tr style="background: #1e3a8a; color: #ffffff; text-transform: uppercase; font-size: 10px; font-weight: 800; letter-spacing: 0.5px;">
                <th style="padding: 8px 10px; width: 30px; text-align: center;">#</th>
                <th style="padding: 8px 10px; text-align: left;">Item Description</th>
                <th style="padding: 8px 10px; text-align: center; width: 60px;">HSN</th>
                <th style="padding: 8px 10px; text-align: right; width: 60px;">Qty</th>
                <th style="padding: 8px 10px; text-align: center; width: 50px;">Unit</th>
                <th style="padding: 8px 10px; text-align: right; width: 80px;">Rate (₹)</th>
                <th style="padding: 8px 10px; text-align: right; width: 60px;">Tax %</th>
                <th style="padding: 8px 10px; text-align: right; width: 95px;">Total (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          <!-- Financial Breakdown -->
          <div style="display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 24px; gap: 20px;">
            <div style="flex: 1;">
              ${purchase.notes ? `
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; padding: 10px 12px;">
                  <div style="font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; margin-bottom: 3px;">Notes / Remarks</div>
                  <div style="font-size: 11px; color: #334155;">${purchase.notes}</div>
                </div>
              ` : ''}
            </div>

            <div style="width: 280px; background: #f8fafc; border: 1.5px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; font-size: 12px;">
              <div style="display: flex; justify-content: space-between; margin-bottom: 6px;">
                <span style="color: #64748b;">Subtotal:</span>
                <strong>₹${subtotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </div>
              ${discount > 0 ? `
                <div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: #16a34a;">
                  <span>Discount:</span>
                  <strong>- ₹${discount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>` : ''}
              ${isIgst ? `
                <div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: #475569;">
                  <span>IGST (${taxRate}%):</span>
                  <strong>₹${igstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>` : `
                <div style="display: flex; justify-content: space-between; margin-bottom: 4px; color: #475569;">
                  <span>CGST (${taxRate / 2}%):</span>
                  <strong>₹${cgstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>
                <div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: #475569;">
                  <span>SGST (${taxRate / 2}%):</span>
                  <strong>₹${sgstAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>`}
              ${roundOff !== 0 ? `
                <div style="display: flex; justify-content: space-between; margin-bottom: 6px; color: #475569;">
                  <span>Round Off:</span>
                  <strong>${roundOff > 0 ? `+ ₹${roundOff.toFixed(2)}` : `- ₹${Math.abs(roundOff).toFixed(2)}`}</strong>
                </div>` : ''}
              <div style="border-top: 1.5px solid #0f172a; padding-top: 6px; margin-top: 4px; display: flex; justify-content: space-between; font-size: 14px; font-weight: 900; color: #1e3a8a;">
                <span>Grand Total:</span>
                <span>₹${grandTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
              <div style="display: flex; justify-content: space-between; margin-top: 6px; font-size: 11px; color: #15803d; border-top: 1px dashed #cbd5e1; padding-top: 6px;">
                <span>Paid Amount:</span>
                <strong>₹${paidAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
              </div>
              <div style="display: flex; justify-content: space-between; margin-top: 4px; font-size: 12px; font-weight: 800; color: ${balDue > 0 ? '#dc2626' : '#15803d'};">
                <span>Balance Due:</span>
                <span>₹${balDue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
              </div>
            </div>
          </div>

          <!-- Signatures Footer -->
          <div style="display: flex; justify-content: space-between; border-top: 1px solid #cbd5e1; padding-top: 36px; margin-top: 30px; font-size: 11px; color: #64748b;">
            <div style="text-align: center; width: 180px; border-top: 1px dashed #94a3b8; padding-top: 6px;">
              Goods Received By
            </div>
            <div style="text-align: center; width: 180px; border-top: 1px dashed #94a3b8; padding-top: 6px;">
              Checked & Verified By
            </div>
            <div style="text-align: center; width: 180px; border-top: 1px dashed #94a3b8; padding-top: 6px;">
              Authorized Signatory
            </div>
          </div>
        </div>
      `;

      await openPrintOptionsDialog({
        title: `Purchase Voucher — ${purchase.purchaseNo || 'Entry'}`,
        content: htmlContent,
        defaultSettings: {
          paperSize: 'A4',
          orientation: 'portrait',
          margin: 'default'
        }
      });
      triggerPushNotification('🖨️ Purchase Voucher', `Print ready for #${purchase.purchaseNo || ''}.`, 'success');
    } catch (err) {
      console.error('Failed to print purchase voucher:', err);
      alert('Failed to prepare purchase voucher for printing: ' + err.message);
    }
  };

  const fetchPurchases = async () => {
    const purCacheKey = `billing_pur:${getActiveCacheUserId() || 'anon'}:${companyEntity || 'edp'}`;
    try {
      const cachedPur = await loadModuleCache(purCacheKey);
      if (Array.isArray(cachedPur) && cachedPur.length > 0) {
        setPurchases(cachedPur);
      }

      // One-time client purge of deleted test/stale entries from legacy localStorage keys
      try {
        const legacyKeys = [
          `elite_purchases_${companyEntity || 'edp'}`,
          'elite_purchases_edp',
          'elite_purchases_Elite Digital Prints',
          'elite_purchases_Elite Edition',
          'elite_purchases_Elite Fabtex',
          'elite_purchases_Sobise'
        ];
        const purgedNos = new Set(['INV/26-27/563', '4177/26-27']);
        legacyKeys.forEach(k => {
          const raw = localStorage.getItem(k);
          if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
              const cleaned = arr.filter(p => !purgedNos.has(p.purchaseNo));
              localStorage.setItem(k, JSON.stringify(cleaned));
            }
          }
        });
      } catch (cleanErr) { }

      // Authoritative fetch from MongoDB database
      const res = await api.getBillingPurchases(companyEntity);
      let dbPurchases = (res && res.data) ? res.data : [];

      setPurchases(dbPurchases);
      saveModuleCache(purCacheKey, dbPurchases);
      try {
        localStorage.setItem(`elite_purchases_${companyEntity || 'edp'}`, JSON.stringify(dbPurchases));
      } catch (e) { }
    } catch (err) {
      console.warn('Failed to load purchases from API:', err);
      try {
        const cached = localStorage.getItem(`elite_purchases_${companyEntity || 'edp'}`);
        if (cached) {
          const arr = JSON.parse(cached);
          if (Array.isArray(arr)) setPurchases(arr);
        }
      } catch (e) { }
    }
  };

  useEffect(() => {
    fetchPurchases();
  }, [companyEntity]);

  useEffect(() => {
    const handleRefresh = (e) => {
      if (!e || !e.detail || e.detail === 'billing' || e.detail?.source === 'billing') {
        fetchPurchases();
        fetchMasterData();
      }
    };
    window.addEventListener('elite-data-refresh', handleRefresh);
    return () => window.removeEventListener('elite-data-refresh', handleRefresh);
  }, [companyEntity]);

  const handleCreatePurchase = async (e) => {
    e.preventDefault();
    if (isSavingPurchase) return; // Double-click submission guard

    // ── CONTRA / PARTY HAVALA VOUCHER SUBMISSION (Tally F4 / F7 equivalent) ──
    if (purchaseEntryType === 'contra') {
      const contraAmt = parseFloat(contraForm.amount);
      const cErrs = [];
      if (!contraForm.debitParty || !contraForm.debitParty.trim()) {
        cErrs.push({ fieldId: 'contra-debit-party', label: 'Debit Account', message: 'Please select party or account to Debit (Dr).' });
      }
      if (!contraForm.creditParty || !contraForm.creditParty.trim()) {
        cErrs.push({ fieldId: 'contra-credit-party', label: 'Credit Account', message: 'Please select party or account to Credit (Cr).' });
      }
      if (contraForm.debitParty && contraForm.creditParty && contraForm.debitParty.trim().toLowerCase() === contraForm.creditParty.trim().toLowerCase()) {
        cErrs.push({ fieldId: 'contra-credit-party', label: 'Credit Account', message: 'Debit and Credit accounts cannot be identical.' });
      }
      if (isNaN(contraAmt) || contraAmt <= 0) {
        cErrs.push({ fieldId: 'contra-amount', label: 'Contra Amount', message: 'Please enter a valid amount greater than ₹0.' });
      }
      if (cErrs.length > 0) {
        setValidationErrors(cErrs);
        return;
      }
      clearValidationErrors();

      const pNo = (contraForm.voucherNo && contraForm.voucherNo.trim()) || computeNextPurchaseNo(purchases, companyEntity, true);
      const narrationStr = contraForm.narration || (contraForm.contraMode === 'party_offset'
        ? `Party Offset: Dr. ${contraForm.debitParty} ⇄ Cr. ${contraForm.creditParty}${contraForm.referenceNo ? ` (Ref: ${contraForm.referenceNo})` : ''}`
        : `Internal Transfer: Dr. ${contraForm.debitParty} ⇄ Cr. ${contraForm.creditParty}`);

      const payload = {
        entryType: 'contra',
        purchaseType: 'contra',
        purchaseNo: pNo,
        billNo: contraForm.referenceNo || 'CONTRA',
        ourChallanNo: '',
        date: contraForm.date || new Date().toISOString().split('T')[0],
        vendorName: `${contraForm.debitParty} ⇄ ${contraForm.creditParty}`,
        vendor: {
          name: contraForm.debitParty,
          businessName: contraForm.debitParty,
          state: 'Gujarat',
          stateCode: '24',
          country: 'India'
        },
        companyEntity: companyEntity || 'Elite Digital Prints',
        contraDetails: {
          contraMode: contraForm.contraMode,
          debitPartyType: contraForm.debitPartyType,
          debitParty: contraForm.debitParty,
          creditPartyType: contraForm.creditPartyType,
          creditParty: contraForm.creditParty,
          referenceNo: contraForm.referenceNo || '',
          narration: narrationStr
        },
        items: [{
          itemName: `Contra: Dr. ${contraForm.debitParty} ⇄ Cr. ${contraForm.creditParty}`,
          description: narrationStr,
          quantity: 1,
          qty: 1,
          unit: 'Voucher',
          unitPrice: contraAmt,
          rate: contraAmt,
          amount: contraAmt,
          totalAmount: contraAmt
        }],
        subtotal: contraAmt,
        taxableAmount: contraAmt,
        totalTax: 0,
        gstAmount: 0,
        grandTotal: contraAmt,
        totalAmount: contraAmt,
        paidAmount: contraAmt,
        balanceDue: 0,
        paymentStatus: 'PAID',
        notes: narrationStr
      };

      setIsSavingPurchase(true);
      try {
        if (editingPurchaseId) {
          const res = await api.updateBillingPurchase(editingPurchaseId, payload);
          const saved = (res && res.data) ? res.data : { ...payload, _id: editingPurchaseId, id: editingPurchaseId };
          setPurchases(prev => prev.map(p => ((p._id === editingPurchaseId || p.id === editingPurchaseId) ? saved : p)));
          setEditingPurchaseId(null);
        } else {
          const res = await api.createBillingPurchase(payload);
          const saved = (res && res.data) ? res.data : { ...payload, id: `cntr_${Date.now()}` };
          setPurchases(prev => [saved, ...prev]);
        }
      } catch (err) {
        console.error('Error saving contra voucher:', err);
        const errMsg = err.response?.data?.error || err.response?.data?.message || err.message || 'Failed to save contra voucher.';
        alert(`⚠️ Save Failed: ${errMsg}`);
        setIsSavingPurchase(false);
        return;
      } finally {
        setIsSavingPurchase(false);
      }

      setShowPurchaseModal(false);
      setContraForm({
        voucherNo: '',
        date: new Date().toISOString().split('T')[0],
        contraMode: 'party_offset',
        debitPartyType: 'vendor',
        debitParty: '',
        creditPartyType: 'customer',
        creditParty: '',
        referenceNo: '',
        amount: '',
        narration: ''
      });
      return;
    }

    if (duplicatePurchaseMatch) {
      alert(`⚠️ Duplicate Purchase Blocked: Purchase #${duplicatePurchaseMatch.purchaseNo} already exists for Vendor "${duplicatePurchaseMatch.vendorName || duplicatePurchaseMatch.vendor?.businessName || duplicatePurchaseMatch.vendor?.name}", Bill #${duplicatePurchaseMatch.billNo || 'N/A'} (Total: ₹${(Number(duplicatePurchaseMatch.grandTotal || duplicatePurchaseMatch.totalAmount || 0)).toFixed(2)} on ${duplicatePurchaseMatch.date ? new Date(duplicatePurchaseMatch.date).toLocaleDateString('en-GB') : 'N/A'}). Duplicate purchase bills are not permitted.`);
      return;
    }
    const vendorFinalName = purchaseForm.vendor?.businessName || purchaseForm.vendor?.name || purchaseForm.vendorName;
    const errs = [];

    if (!purchaseForm.purchaseNo || !purchaseForm.purchaseNo.trim()) {
      errs.push({
        fieldId: 'purchase-bill-no',
        label: 'Purchase No.',
        message: 'Please enter Purchase Number (e.g. DP-01, DP-02)'
      });
    }

    if (!vendorFinalName || !vendorFinalName.trim()) {
      errs.push({
        fieldId: 'purchase-vendor-name',
        label: 'Vendor / Supplier',
        message: 'Please select or enter Vendor Name'
      });
    }

    const items = calculatedPurchase.items || [];
    const validItems = items.filter(i => i.itemName && i.itemName.trim() !== '');
    if (validItems.length === 0) {
      errs.push({
        fieldId: 'purchase-item-name-0',
        label: 'Line Items',
        message: 'Please add at least one item description'
      });
    } else {
      items.forEach((it, idx) => {
        if (!it.itemName || !it.itemName.trim()) {
          errs.push({
            fieldId: `purchase-item-name-${idx}`,
            label: `Item #${idx + 1} Name`,
            message: 'Item description cannot be empty'
          });
        }
        if (!it.qty || Number(it.qty) <= 0) {
          errs.push({
            fieldId: `purchase-item-qty-${idx}`,
            label: `Item #${idx + 1} Qty`,
            message: 'Quantity must be greater than 0'
          });
        }
        if (it.unitPrice == null || Number(it.unitPrice) < 0) {
          errs.push({
            fieldId: `purchase-item-price-${idx}`,
            label: `Item #${idx + 1} Price`,
            message: 'Unit price cannot be negative'
          });
        }
      });
    }

    if (isNaN(calculatedPurchase.grandTotal) || calculatedPurchase.grandTotal <= 0) {
      errs.push({
        fieldId: 'purchase-item-price-0',
        label: 'Grand Total',
        message: 'Grand total is invalid. Please verify item quantities and prices.'
      });
    }

    // BUG-064: Prevent advance/paid amount exceeding grand total
    const paidAmt = Number(purchaseForm.paidAmount || purchaseForm.advanceAmount || 0);
    if (paidAmt > calculatedPurchase.grandTotal + 0.01) {
      errs.push({
        fieldId: 'purchase-advance-paid',
        label: 'Advance Paid',
        message: `Advance amount (₹${paidAmt.toFixed(2)}) cannot exceed grand total (₹${calculatedPurchase.grandTotal.toFixed(2)}).`
      });
    }

    // BUG-069: Due Date cannot precede Purchase Date
    if (purchaseForm.dueDate && purchaseForm.date) {
      const pDate = new Date(purchaseForm.date);
      const dDate = new Date(purchaseForm.dueDate);
      if (!isNaN(pDate.getTime()) && !isNaN(dDate.getTime())) {
        pDate.setHours(0, 0, 0, 0);
        dDate.setHours(0, 0, 0, 0);
        if (dDate < pDate) {
          errs.push({
            fieldId: 'purchase-due-date',
            label: 'Due Date',
            message: 'Due Date cannot precede Purchase Date'
          });
        }
      }
    }

    if (errs.length > 0) {
      setValidationErrors(errs);
      return;
    }
    clearValidationErrors();

    const payload = {
      purchaseNo: (purchaseForm.purchaseNo && purchaseForm.purchaseNo.trim()) || computeNextPurchaseNo(purchases),
      billNo: (purchaseForm.billNo || '').trim(),
      purchaseType: purchaseForm.purchaseType || 'inventory',
      ourChallanNo: purchaseForm.ourChallanNo || '',
      date: purchaseForm.date || new Date().toISOString().split('T')[0],
      billDate: purchaseForm.billDate || purchaseForm.date || new Date().toISOString().split('T')[0],
      dueDate: purchaseForm.dueDate || undefined,
      freightCharges: parseFloat(purchaseForm.freightCharges) || 0,
      vendor: {
        vendorId: (purchaseForm.vendor?.vendorId && /^[0-9a-fA-F]{24}$/.test(purchaseForm.vendor.vendorId)) ? purchaseForm.vendor.vendorId : undefined,
        name: purchaseForm.vendor?.name || vendorFinalName.trim(),
        businessName: purchaseForm.vendor?.businessName || vendorFinalName.trim(),
        phone: purchaseForm.vendor?.phone || '',
        email: purchaseForm.vendor?.email || '',
        gstin: purchaseForm.vendor?.gstin || '',
        billingAddress: purchaseForm.vendor?.billingAddress || '',
        shippingAddress: purchaseForm.vendor?.shippingAddress || '',
        pincode: purchaseForm.vendor?.pincode || '',
        city: purchaseForm.vendor?.city || '',
        state: purchaseForm.vendor?.state || 'Gujarat',
        stateCode: purchaseForm.vendor?.stateCode || '24',
        country: purchaseForm.vendor?.country || 'India'
      },
      vendorName: vendorFinalName.trim(),
      companyEntity: companyEntity || 'Elite Digital Prints',
      items: validItems.map(item => ({
        itemName: item.itemName.trim(),
        description: item.description || '',
        fabric: item.fabric || '',
        fabricName: item.fabricName || '',
        jobNo: item.jobNo || '',
        lotNo: item.lotNo || '',
        partyChallan: item.partyChallan || '',
        ourChallanNo: item.ourChallanNo || '',
        hsnCode: item.hsnCode || '998821',
        qty: parseFloat(item.qty) || 0,
        quantity: parseFloat(item.qty) || 0,
        unit: item.unit || 'Meters',
        unitPrice: parseFloat(item.unitPrice) || 0,
        rate: parseFloat(item.unitPrice) || 0,
        discountPct: parseFloat(item.discountPct) || 0,
        taxRate: parseFloat(item.taxRate !== undefined && item.taxRate !== null && item.taxRate !== '' ? item.taxRate : (purchaseForm.gstRate ?? 5)) || 0,
        taxAmount: parseFloat((((parseFloat(item.totalAmount) || 0) * (parseFloat(item.taxRate !== undefined && item.taxRate !== null && item.taxRate !== '' ? item.taxRate : (purchaseForm.gstRate ?? 5)) || 0)) / 100).toFixed(2)),
        amount: parseFloat(item.totalAmount) || 0,
        totalAmount: parseFloat(item.totalAmount) || 0
      })),
      itemName: validItems.map(i => i.itemName.trim()).join(', '),
      quantity: validItems.reduce((acc, i) => acc + (parseFloat(i.qty) || 0), 0),
      unit: validItems[0]?.unit || 'Meters',
      rate: validItems.length === 1 ? (parseFloat(validItems[0].unitPrice) || 0) : '-',
      subtotal: calculatedPurchase.subtotal,
      subtotalAmount: calculatedPurchase.subtotal,
      taxableAmount: calculatedPurchase.netSubtotal,
      discountType: purchaseForm.discountType || 'flat',
      discountValue: parseFloat(purchaseForm.discountValue) || 0,
      discountTotal: calculatedPurchase.discountTotal,
      taxType: purchaseForm.taxType || 'CGST_SGST',
      gstRate: parseFloat(validItems[0]?.taxRate ?? purchaseForm.gstRate ?? 5) || 0,
      cgstAmount: calculatedPurchase.cgstAmount,
      sgstAmount: calculatedPurchase.sgstAmount,
      igstAmount: calculatedPurchase.igstAmount,
      totalTax: calculatedPurchase.totalTax,
      gstAmount: calculatedPurchase.totalTax,
      enableRoundOff: purchaseForm.enableRoundOff !== false,
      roundOff: calculatedPurchase.roundOff,
      totalAmount: calculatedPurchase.grandTotal,
      grandTotal: calculatedPurchase.grandTotal,
      enableTds: Boolean(purchaseForm.enableTds),
      tdsSection: purchaseForm.tdsSection || '194C',
      tdsRate: parseFloat(purchaseForm.tdsRate) || 0,
      tdsAmount: calculatedPurchase.tdsAmount || 0,
      paidAmount: parseFloat(purchaseForm.paidAmount) || 0,
      balanceDue: calculatedPurchase.balanceDue,
      paymentStatus: (parseFloat(purchaseForm.paidAmount) || 0) >= calculatedPurchase.netPayable && calculatedPurchase.netPayable > 0
        ? 'PAID'
        : (parseFloat(purchaseForm.paidAmount) || 0) > 0
          ? 'PARTIALLY_PAID'
          : 'UNPAID',
      notes: purchaseForm.notes || '',
      terms: purchaseForm.terms || ''
    };

    setIsSavingPurchase(true);
    try {
      if (editingPurchaseId) {
        const isMongoId = /^[0-9a-fA-F]{24}$/.test(editingPurchaseId);
        if (isMongoId) {
          const res = await api.updateBillingPurchase(editingPurchaseId, payload);
          if (res?.requiresApproval) {
            setShowPurchaseModal(false);
            setEditingPurchaseId(null);
            triggerPushNotification('Sent for Approval ⏳', `Purchase #${payload.purchaseNo} edit sent for Admin approval.`, 'info');
            return;
          }
          if (res && res.data) {
            setPurchases(prev => prev.map(p => ((p._id === editingPurchaseId || p.id === editingPurchaseId) ? res.data : p)));
          } else {
            setPurchases(prev => prev.map(p => ((p._id === editingPurchaseId || p.id === editingPurchaseId) ? { ...payload, _id: editingPurchaseId, id: editingPurchaseId } : p)));
          }
        } else {
          const res = await api.createBillingPurchase(payload);
          const saved = (res && res.data) ? res.data : { ...payload, id: editingPurchaseId };
          setPurchases(prev => prev.map(p => (p.id === editingPurchaseId ? saved : p)));
        }
        setEditingPurchaseId(null);
      } else {
        const res = await api.createBillingPurchase(payload);
        const saved = (res && res.data) ? res.data : { ...payload, id: `pur_${Date.now()}` };
        setPurchases(prev => [saved, ...prev]);
        fetchMasterData();
      }
    } catch (err) {
      console.error('Error saving purchase to DB:', err);
      const errMsg = err.response?.data?.error || err.response?.data?.message || err.message || 'Failed to save purchase to database. Please check values and try again.';
      alert(`⚠️ Save Failed: ${errMsg}`);
      setIsSavingPurchase(false);
      return;
    } finally {
      setIsSavingPurchase(false);
    }

    setShowPurchaseModal(false);
    setPurchaseForm({
      purchaseNo: '',
      billNo: '',
      purchaseType: 'inventory',
      ourChallanNo: '',
      date: new Date().toISOString().split('T')[0],
      vendor: {
        vendorId: '',
        name: '',
        businessName: '',
        phone: '',
        email: '',
        gstin: '',
        billingAddress: '',
        shippingAddress: '',
        state: 'Gujarat',
        stateCode: '24'
      },
      vendorName: '',
      items: [createEmptyPurchaseItem()],
      enableRoundOff: true,
      manualRoundOff: undefined,
      discountType: 'flat',
      discountValue: 0,
      taxType: 'CGST_SGST',
      gstRate: 5,
      paidAmount: 0,
      notes: 'Vendor purchase bill recorded in ERP.'
    });

    triggerPushNotification('Purchase Recorded 📥', `Purchase No #${payload.purchaseNo} saved successfully!`, 'success');
  };

  const handleDeletePurchase = async (id, purchaseNo, vendorName) => {
    const ok = await triggerEliteConfirm({
      title: 'Delete Purchase Record',
      message: `Are you sure you want to delete purchase record ${purchaseNo ? `#${purchaseNo}` : ''}? This action permanently purges all duplicates.`,
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!ok) return;
    try {
      const delRes = await api.deleteBillingPurchase(id, { purchaseNo, vendorName });
      if (delRes?.requiresApproval) {
        triggerPushNotification('Sent for Approval ⏳', `Delete request for Purchase #${purchaseNo || ''} sent for Admin approval.`, 'info');
        return;
      }

      const cleanFilter = p => {
        const matchId = (p._id && (p._id === id || p._id === String(id))) || (p.id && (p.id === id || p.id === String(id)));
        const matchNo = purchaseNo && p.purchaseNo && p.purchaseNo.trim().toLowerCase() === String(purchaseNo).trim().toLowerCase();
        return !matchId && !matchNo;
      };

      setPurchases(prev => prev.filter(cleanFilter));

      // Authoritatively purge from all localStorage cache keys so it never resurrects
      const legacyKeys = [
        `elite_purchases_${companyEntity || 'edp'}`,
        'elite_purchases_edp',
        'elite_purchases_Elite Digital Prints',
        'elite_purchases_Elite Digital Print',
        'elite_purchases_Elite Edition',
        'elite_purchases_Elite Fabtex',
        'elite_purchases_Sobise'
      ];
      legacyKeys.forEach(k => {
        try {
          const raw = localStorage.getItem(k);
          if (raw) {
            const arr = JSON.parse(raw);
            if (Array.isArray(arr)) {
              const cleaned = arr.filter(cleanFilter);
              localStorage.setItem(k, JSON.stringify(cleaned));
            }
          }
        } catch (e) { }
      });

      triggerPushNotification('🗑️ Purchase Deleted', 'Purchase record deleted successfully.', 'success');
    } catch (err) {
      console.error('Error deleting purchase:', err);
      setPurchases(prev => prev.filter(p => p._id !== id && p.id !== id && (purchaseNo ? p.purchaseNo !== purchaseNo : true)));
    }
  };

  // Vendor options populated from Billing Vendors Master + historical purchases so no vendor is ever missing
  const vendorOptions = useMemo(() => {
    const list = new Set();

    (vendorsList || []).forEach(v => {
      const vName = v.businessName || v.name;
      if (vName && String(vName).trim()) list.add(String(vName).trim());
    });

    (purchases || []).forEach(p => {
      const pVendor = p.vendorName || (p.vendor && (p.vendor.businessName || p.vendor.name));
      if (pVendor && String(pVendor).trim()) list.add(String(pVendor).trim());
    });

    return Array.from(list).filter(Boolean).sort();
  }, [vendorsList, purchases]);

  // Dynamic list of unique vendors for purchases filter
  const purchaseVendorsList = useMemo(() => {
    const list = new Set();
    (purchases || []).forEach(p => {
      const vName = p.vendor?.businessName || p.vendorName || p.vendor?.name;
      if (vName && String(vName).trim()) list.add(String(vName).trim());
    });
    (vendorsList || []).forEach(v => {
      const vName = v.businessName || v.name;
      if (vName && String(vName).trim()) list.add(String(vName).trim());
    });
    return Array.from(list).sort();
  }, [purchases, vendorsList]);

  // Enterprise unified filter categories
  const purchaseFilterCategories = useMemo(() => [
    {
      id: 'vendor',
      name: 'Vendor / Supplier',
      multi: true,
      options: purchaseVendorsList.map(v => ({ value: v, label: v }))
    },
    {
      id: 'type',
      name: 'Purchase Type',
      multi: true,
      options: [
        { value: 'inventory', label: '📦 Inventory Purchase' },
        { value: 'expense', label: '💼 Expense Purchase' },
        { value: 'asset', label: '🏛️ Asset Purchase' },
        ...(dynamicPurchaseTypes || []).filter(t => {
          const l = typeof t === 'string' ? t.toLowerCase() : (t.label || t.name || '').toLowerCase();
          return !l.includes('inventory') && !l.includes('expense') && !l.includes('asset');
        }).map(t => {
          const val = typeof t === 'string' ? t : (t.value || t.name || t.label);
          const lbl = typeof t === 'string' ? t : (t.label || t.name || t.value);
          return { value: val, label: `🏷️ ${lbl}` };
        })
      ]
    },
    {
      id: 'gst',
      name: 'GST Rate',
      multi: true,
      options: [
        { value: '0', label: '0% GST' },
        { value: '5', label: '5% GST' },
        { value: '12', label: '12% GST' },
        { value: '18', label: '18% GST' },
        { value: '28', label: '28% GST' }
      ]
    },
    {
      id: 'status',
      name: 'Payment Status',
      multi: true,
      options: [
        { value: 'PAID', label: '🟢 Fully Paid' },
        { value: 'PARTIALLY_PAID', label: '🟡 Partially Paid' },
        { value: 'UNPAID', label: '🔴 Unpaid / Due' }
      ]
    }
  ], [purchaseVendorsList, dynamicPurchaseTypes]);

  // Date range object based on preset or custom range
  const purchaseDateRange = useMemo(() => {
    return getDatePresetRange(purchaseDatePreset, customPurchaseDateStart, customPurchaseDateEnd);
  }, [purchaseDatePreset, customPurchaseDateStart, customPurchaseDateEnd]);

  const hasActivePurchaseFilters = Boolean(
    (purchaseSearch && purchaseSearch.trim()) ||
    purchaseDatePreset !== 'all' ||
    (purchaseFilters.vendor && purchaseFilters.vendor.length > 0) ||
    (purchaseFilters.gst && purchaseFilters.gst.length > 0) ||
    (purchaseFilters.type && purchaseFilters.type.length > 0) ||
    (purchaseFilters.status && purchaseFilters.status.length > 0)
  );

  const clearPurchaseFilters = useCallback(() => {
    setPurchaseSearch('');
    setPurchaseDatePreset('all');
    setCustomPurchaseDateStart('');
    setCustomPurchaseDateEnd('');
    setPurchaseFilters({
      vendor: [],
      gst: [],
      type: [],
      status: []
    });
  }, []);

  const filteredPurchases = useMemo(() => {
    return purchases.filter(p => {
      // 0. Segmented Entry Type Filter (All vs General Purchase vs Contra Entry)
      const isContra = p.entryType === 'contra' || p.purchaseType === 'contra';
      if (purchaseTabFilter === 'general' && isContra) return false;
      if (purchaseTabFilter === 'contra' && !isContra) return false;

      // 1. Text Search (tokenized for multi-word search)
      if (purchaseSearch && purchaseSearch.trim()) {
        const tokens = purchaseSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
        const pNo = (p.purchaseNo || '').toLowerCase();
        const bNo = (p.billNo || '').toLowerCase();
        const chNo = (p.ourChallanNo || '').toLowerCase();
        const vName = (p.vendor?.businessName || p.vendorName || p.vendor?.name || '').toLowerCase();
        const iNames = (Array.isArray(p.items) ? p.items.map(it => `${it.itemName || ''} ${it.description || ''}`).join(' ') : (p.itemName || '')).toLowerCase();
        const combined = `${pNo} ${bNo} ${chNo} ${vName} ${iNames}`;
        const matchAll = tokens.every(tok => combined.includes(tok));
        if (!matchAll) return false;
      }

      // 2. Vendor Multi-Filter
      if (purchaseFilters.vendor && purchaseFilters.vendor.length > 0) {
        const pVendor = (p.vendor?.businessName || p.vendorName || p.vendor?.name || '').trim().toLowerCase();
        const match = purchaseFilters.vendor.some(v => v.trim().toLowerCase() === pVendor);
        if (!match) return false;
      }

      // 3. GST Rate Multi-Filter
      if (purchaseFilters.gst && purchaseFilters.gst.length > 0) {
        const itemRates = Array.isArray(p.items) ? p.items.map(it => String(it.taxRate ?? it.gstRate ?? '')) : [];
        const rootRate = p.gstRate != null ? String(p.gstRate) : '';
        const allRates = [rootRate, ...itemRates].filter(Boolean);
        const match = purchaseFilters.gst.some(g => allRates.includes(String(g)));
        if (!match) return false;
      }

      // 4. Purchase Type Multi-Filter
      if (purchaseFilters.type && purchaseFilters.type.length > 0) {
        const pType = (p.purchaseType || 'inventory').toLowerCase();
        const match = purchaseFilters.type.some(fType => {
          const f = fType.toLowerCase();
          return pType === f ||
            (pType === 'inventory' && /inventory/i.test(f)) ||
            (pType === 'expense' && /expense/i.test(f)) ||
            (pType === 'asset' && /asset/i.test(f));
        });
        if (!match) return false;
      }

      // 5. Payment Status Multi-Filter
      if (purchaseFilters.status && purchaseFilters.status.length > 0) {
        const billTotal = Number(p.grandTotal || p.totalAmount || 0);
        const paidAmt = Number(p.paidAmount || 0);
        const balDue = p.balanceDue != null ? Number(p.balanceDue) : (p.paymentStatus === 'PAID' ? 0 : Math.max(0, billTotal - paidAmt));
        const isPaid = p.paymentStatus === 'PAID' || (paidAmt >= billTotal && billTotal > 0);
        const isPartial = p.paymentStatus === 'PARTIALLY_PAID' || p.paymentStatus === 'PARTIAL' || (paidAmt > 0 && balDue > 0);
        const isUnpaid = !isPaid && !isPartial;
        const statusKey = isPaid ? 'PAID' : isPartial ? 'PARTIALLY_PAID' : 'UNPAID';
        if (!purchaseFilters.status.includes(statusKey)) return false;
      }

      // 6. Date Range Filter (strictly exclude missing/unparseable dates when range active — C-027)
      const pDs = purchaseDateRange?.dateStart || (purchaseDateRange?.start ? toLocalYMD(purchaseDateRange.start) : '');
      const pDe = purchaseDateRange?.dateEnd || (purchaseDateRange?.end ? toLocalYMD(purchaseDateRange.end) : '');
      if (pDs || pDe) {
        const rawDate = p.billDate || p.date || p.createdAt || p.dueDate;
        if (!rawDate) return false;
        const pDateStr = toLocalYMD(rawDate);
        if (!pDateStr) return false;
        if (pDs && pDateStr < pDs) return false;
        if (pDe && pDateStr > pDe) return false;
      }

      return true;
    });
  }, [purchases, purchaseSearch, purchaseFilters, purchaseDateRange, purchaseTabFilter]);

  const paginatedPurchases = useMemo(() => {
    const list = [...filteredPurchases];
    if (purchaseSortState?.columnKey && purchaseSortState?.order) {
      const { columnKey, order } = purchaseSortState;
      list.sort((a, b) => {
        let vA = '';
        let vB = '';
        if (columnKey === 'purchaseNo') {
          vA = a.purchaseNo || a.billNo || '';
          vB = b.purchaseNo || b.billNo || '';
        } else if (columnKey === 'date') {
          vA = new Date(a.date || a.createdAt || 0).getTime();
          vB = new Date(b.date || b.createdAt || 0).getTime();
          return order === 'asc' ? vA - vB : vB - vA;
        } else if (columnKey === 'vendor') {
          vA = a.vendorName || '';
          vB = b.vendorName || '';
        } else if (columnKey === 'items') {
          vA = a.items?.length || 0;
          vB = b.items?.length || 0;
          return order === 'asc' ? vA - vB : vB - vA;
        } else if (columnKey === 'quantity') {
          vA = Number(a.quantity || 0);
          vB = Number(b.quantity || 0);
          return order === 'asc' ? vA - vB : vB - vA;
        } else if (columnKey === 'grandTotal') {
          vA = Number(a.grandTotal || a.totalAmount || 0);
          vB = Number(b.grandTotal || b.totalAmount || 0);
          return order === 'asc' ? vA - vB : vB - vA;
        } else if (columnKey === 'paidAmount') {
          vA = Number(a.paidAmount || 0);
          vB = Number(b.paidAmount || 0);
          return order === 'asc' ? vA - vB : vB - vA;
        } else if (columnKey === 'balanceDue') {
          const bTotalA = Number(a.grandTotal || a.totalAmount || 0);
          const pAmtA = Number(a.paidAmount || 0);
          vA = a.balanceDue != null ? Number(a.balanceDue) : Math.max(0, bTotalA - pAmtA);
          const bTotalB = Number(b.grandTotal || b.totalAmount || 0);
          const pAmtB = Number(b.paidAmount || 0);
          vB = b.balanceDue != null ? Number(b.balanceDue) : Math.max(0, bTotalB - pAmtB);
          return order === 'asc' ? vA - vB : vB - vA;
        } else if (columnKey === 'status') {
          vA = a.paymentStatus || '';
          vB = b.paymentStatus || '';
        }
        const cmp = String(vA).localeCompare(String(vB), undefined, { numeric: true, sensitivity: 'base' });
        return order === 'asc' ? cmp : -cmp;
      });
    }
    return list;
  }, [filteredPurchases, purchaseSortState]);

  const totalPurchaseValue = filteredPurchases.reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0);
  const totalInwardQty = filteredPurchases.reduce((sum, p) => sum + (Number(p.quantity) || 0), 0);
  const uniqueVendorsCount = new Set(filteredPurchases.map(p => p.vendorName).filter(Boolean)).size;

  // Helper for Ledger dates
  const getLedgerDateRange = () => {
    const now = new Date();
    let startD = null;
    let endD = null;

    if (ledgerPreset === 'this_month') {
      startD = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
      endD = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    } else if (ledgerPreset === 'last_month') {
      startD = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
      endD = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
    } else if (ledgerPreset === 'last_quarter') {
      const m = now.getMonth();
      const qStartMonth = Math.floor(m / 3) * 3 - 3;
      startD = new Date(now.getFullYear(), qStartMonth, 1, 0, 0, 0);
      endD = new Date(now.getFullYear(), qStartMonth + 3, 0, 23, 59, 59);
    } else if (ledgerPreset === 'fy_ytd') {
      const yr = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
      startD = new Date(yr, 3, 1, 0, 0, 0);
      endD = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59);
    } else if (ledgerPreset === 'custom') {
      if (ledgerDateStart) startD = new Date(`${ledgerDateStart}T00:00:00`);
      if (ledgerDateEnd) endD = new Date(`${ledgerDateEnd}T23:59:59`);
    }
    return { startD, endD };
  };

  // Helper to extract taxable amount and GST tax breakup for Tally accuracy
  const extractInvoiceTaxDetails = (inv) => {
    if (!inv) return { taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0, isIgst: false };

    let taxable = 0;
    if (inv.taxableAmount !== undefined && inv.taxableAmount !== null && Number(inv.taxableAmount) > 0) {
      taxable = Number(inv.taxableAmount);
    } else if (inv.subtotal !== undefined && inv.subtotal !== null && Number(inv.subtotal) > 0) {
      taxable = Number(inv.subtotal);
    } else if (inv.netSubtotal !== undefined && inv.netSubtotal !== null && Number(inv.netSubtotal) > 0) {
      taxable = Number(inv.netSubtotal);
    }

    const grandTotal = Number(inv.grandTotal || inv.totalAmount || 0);
    let totalTax = Number(inv.totalTax || inv.gstAmount || 0);
    let cgst = Number(inv.cgstAmount || 0);
    let sgst = Number(inv.sgstAmount || 0);
    let igst = Number(inv.igstAmount || 0);

    const isIgst = inv.taxType === 'IGST' || (inv.stateCode && inv.stateCode !== '24') || (inv.customer?.stateCode && inv.customer?.stateCode !== '24');

    if (cgst > 0 || sgst > 0 || igst > 0) {
      totalTax = cgst + sgst + igst;
    }

    if (taxable === 0) {
      if (grandTotal > 0 && totalTax > 0) {
        taxable = Math.max(0, grandTotal - totalTax);
      } else if (grandTotal > 0) {
        taxable = parseFloat((grandTotal / 1.05).toFixed(2));
        totalTax = parseFloat((grandTotal - taxable).toFixed(2));
        if (isIgst) {
          igst = totalTax;
        } else {
          cgst = parseFloat((totalTax / 2).toFixed(2));
          sgst = parseFloat((totalTax / 2).toFixed(2));
        }
      }
    } else if (totalTax === 0 && grandTotal > taxable) {
      totalTax = parseFloat((grandTotal - taxable).toFixed(2));
      if (isIgst) {
        igst = totalTax;
      } else {
        cgst = parseFloat((totalTax / 2).toFixed(2));
        sgst = parseFloat((totalTax / 2).toFixed(2));
      }
    } else if (totalTax > 0 && cgst === 0 && sgst === 0 && igst === 0) {
      if (isIgst) {
        igst = totalTax;
      } else {
        cgst = parseFloat((totalTax / 2).toFixed(2));
        sgst = parseFloat((totalTax / 2).toFixed(2));
      }
    }

    return {
      taxable: parseFloat(taxable.toFixed(2)),
      cgst: parseFloat(cgst.toFixed(2)),
      sgst: parseFloat(sgst.toFixed(2)),
      igst: parseFloat(igst.toFixed(2)),
      totalTax: parseFloat(totalTax.toFixed(2)),
      isIgst
    };
  };

  // Helper to comprehensively resolve customer / party name and GSTIN across invoices and master database
  const resolvePartyInfo = (inv, fallbackParty = null) => {
    let matchedCust = null;
    const invCustId = inv?.customer?.customerId || inv?.customerId || inv?.customer?._id || inv?.customer?.id;
    if (invCustId) {
      matchedCust = customers.find(c => String(c._id) === String(invCustId) || String(c.id) === String(invCustId));
    }

    const rawGst = (
      inv?.customer?.gstin ||
      inv?.customer?.partyGstin ||
      inv?.customerGst ||
      inv?.customerGstin ||
      inv?.partyGstin ||
      inv?.gstin ||
      ''
    ).trim().toUpperCase();

    if (!matchedCust && rawGst && rawGst !== 'N/A' && rawGst !== 'UNDEFINED' && rawGst !== 'NULL') {
      matchedCust = customers.find(c => (c.gstin || '').trim().toUpperCase() === rawGst);
    }

    const rawName = (
      inv?.customer?.businessName ||
      inv?.customer?.name ||
      inv?.customerName ||
      inv?.partyName ||
      inv?.billTo ||
      (typeof inv?.customer === 'string' ? inv?.customer : '') ||
      ''
    ).trim().toLowerCase();

    if (!matchedCust && rawName) {
      matchedCust = customers.find(c => {
        const cBiz = (c.businessName || '').trim().toLowerCase();
        const cName = (c.name || '').trim().toLowerCase();
        return (cBiz && (cBiz === rawName || rawName.includes(cBiz) || cBiz.includes(rawName))) ||
          (cName && (cName === rawName || rawName.includes(cName) || cName.includes(rawName)));
      });
    }

    const rawPhone = (inv?.customer?.phone || inv?.customerPhone || '').trim();
    if (!matchedCust && rawPhone && rawPhone !== 'N/A') {
      matchedCust = customers.find(c => (c.phone || '').trim() === rawPhone);
    }

    const finalCust = matchedCust || (fallbackParty && fallbackParty._id ? fallbackParty : null);

    // Business name is standard for Tally party ledgers, fallback to name or rawName
    const resolvedName = (
      finalCust?.businessName ||
      inv?.customer?.businessName ||
      finalCust?.name ||
      inv?.customer?.name ||
      inv?.customerName ||
      inv?.partyName ||
      inv?.billTo ||
      (typeof inv?.customer === 'string' ? inv?.customer : '') ||
      (fallbackParty?.businessName && fallbackParty.businessName !== 'Global Account Ledger' ? fallbackParty.businessName : '') ||
      (fallbackParty?.name && fallbackParty.name !== 'All Customers' ? fallbackParty.name : '') ||
      'Sundry Debtors'
    ).trim();

    // Clean GSTIN resolution
    const candidateGst = (
      rawGst ||
      finalCust?.gstin ||
      fallbackParty?.gstin ||
      ''
    ).trim().toUpperCase();
    const cleanGst = (candidateGst === 'N/A' || candidateGst === 'UNDEFINED' || candidateGst === 'NULL' || candidateGst === 'NONE') ? '' : candidateGst;

    const resolvedState = (
      finalCust?.state ||
      inv?.customer?.state ||
      inv?.state ||
      fallbackParty?.state ||
      (cleanGst.startsWith('24') ? 'Gujarat (24)' : (cleanGst ? 'Inter-State' : 'Gujarat (24)'))
    );

    const resolvedStateCode = (
      finalCust?.stateCode ||
      inv?.customer?.stateCode ||
      fallbackParty?.stateCode ||
      (cleanGst.length >= 2 && !isNaN(cleanGst.slice(0, 2)) ? cleanGst.slice(0, 2) : '24')
    );

    return {
      partyName: resolvedName,
      partyGstin: cleanGst,
      state: resolvedState,
      stateCode: resolvedStateCode,
      matchedCust: finalCust
    };
  };

  // Compute Party Ledger Data with robust matching & date parsing
  const computePartyLedger = (partyId, startD, endD) => {
    const parseInvDate = (dateVal) => {
      if (!dateVal) return new Date();
      if (dateVal instanceof Date) return dateVal;
      const str = String(dateVal);
      if (str.includes('/')) {
        const parts = str.split('/');
        if (parts.length === 3) {
          return new Date(Number(parts[2]), Number(parts[1]) - 1, Number(parts[0]));
        }
      }
      const d = new Date(str);
      return isNaN(d.getTime()) ? new Date() : d;
    };

    const targetParty = customers.find(c => String(c._id) === String(partyId) || String(c.id) === String(partyId));

    const isMatch = (inv) => {
      if (!partyId || partyId === 'ALL') return true;
      if (inv.customerId && String(inv.customerId) === String(partyId)) return true;
      if (inv.customer?._id && String(inv.customer._id) === String(partyId)) return true;
      if (inv.customer?.id && String(inv.customer.id) === String(partyId)) return true;
      if (inv.customer?.customerId && String(inv.customer.customerId) === String(partyId)) return true;

      if (targetParty) {
        const pName = (targetParty.businessName || targetParty.name || '').toLowerCase().trim();
        const pGst = (targetParty.gstin || '').toLowerCase().trim();
        const pPhone = (targetParty.phone || '').toLowerCase().trim();

        const invCustName = (inv.customer?.businessName || inv.customer?.name || inv.customerName || inv.partyName || inv.billTo || (typeof inv.customer === 'string' ? inv.customer : '')).toLowerCase().trim();
        const invGst = (inv.customer?.gstin || inv.customer?.partyGstin || inv.customerGst || inv.customerGstin || inv.partyGstin || inv.gstin || '').toLowerCase().trim();
        const invPhone = (inv.customer?.phone || inv.customerPhone || '').toLowerCase().trim();

        if (pName && invCustName && (invCustName === pName || invCustName.includes(pName) || pName.includes(invCustName))) return true;
        if (pGst && invGst && invGst === pGst) return true;
        if (pPhone && invPhone && invPhone === pPhone) return true;
      }
      return false;
    };

    const sortedInvoices = [...invoices]
      .filter(isMatch)
      .sort((a, b) => parseInvDate(a.invoiceDate || a.createdAt) - parseInvDate(b.invoiceDate || b.createdAt));

    let openingBalance = 0;
    const periodTx = [];

    sortedInvoices.forEach(inv => {
      const invDate = parseInvDate(inv.invoiceDate || inv.createdAt);
      const grandTotal = Number(inv.grandTotal || inv.totalAmount || 0);
      const paidAmount = Number(inv.paidAmount || 0);

      if (startD && invDate < startD) {
        openingBalance += (grandTotal - paidAmount);
        return;
      }

      if (endD && invDate > endD) return;

      const taxDetails = extractInvoiceTaxDetails(inv);
      const partyInfo = resolvePartyInfo(inv, targetParty);
      const pName = partyInfo.partyName;
      const pGstin = partyInfo.partyGstin;
      const pState = partyInfo.state;
      const pStateCode = partyInfo.stateCode;

      if (grandTotal > 0) {
        let prodService = '';
        if (Array.isArray(inv.items) && inv.items.length > 0) {
          const itemNames = Array.from(new Set(inv.items.map(it => it.itemName?.trim()).filter(Boolean)));
          prodService = itemNames.join(', ');
        }
        if (!prodService) {
          prodService = inv.itemName || inv.productName || (inv.department === 'Elite Stitching' ? 'GARMENT STITCHING JOB WORK' : 'DIGITAL PRINT JOB WORK 58"');
        }

        const invTdsAmount = (inv.enableTds && Number(inv.tdsAmount) > 0) ? Number(inv.tdsAmount) : (Number(inv.tdsAmount) || 0);
        const invTdsRate = Number(inv.tdsRate) || 0;
        const invTdsSection = inv.tdsSection || (invTdsAmount > 0 ? '194C' : '');

        periodTx.push({
          date: formatDateDDMMYYYY(inv.invoiceDate || inv.createdAt),
          rawDate: invDate,
          voucherType: 'Sales',
          voucherNo: inv.invoiceNo || 'INV',
          particulars: `Sales Invoice #${inv.invoiceNo || ''}`,
          department: inv.department || 'Elite Digital Prints',
          partyName: pName,
          partyGstin: pGstin,
          gstin: pGstin,
          state: pState,
          stateCode: pStateCode,
          opposingLedger: prodService,
          productService: prodService,
          taxableAmount: taxDetails.taxable,
          cgstAmount: taxDetails.cgst,
          sgstAmount: taxDetails.sgst,
          igstAmount: taxDetails.igst,
          totalTax: taxDetails.totalTax,
          debit: grandTotal,
          credit: 0,
          enableTds: Boolean(inv.enableTds),
          tdsRate: invTdsRate,
          tdsAmount: invTdsAmount,
          tdsSection: invTdsSection,
          netReceivable: Math.max(0, grandTotal - invTdsAmount),
          narration: `Job Work Digital Printing / Invoice #${inv.invoiceNo || ''}`
        });
      }

      if (paidAmount > 0) {
        const payMode = inv.paymentMode || inv.paymentMethod || 'Bank';
        const isCash = payMode.toLowerCase().includes('cash');
        const pDate = inv.paymentDate ? parseInvDate(inv.paymentDate) : invDate;
        periodTx.push({
          date: formatDateDDMMYYYY(inv.paymentDate || inv.invoiceDate || inv.createdAt),
          rawDate: pDate,
          voucherType: 'Receipt',
          voucherNo: `REC-${inv.invoiceNo || ''}`,
          particulars: `Payment Received (${payMode}) — Invoice #${inv.invoiceNo || ''}`,
          department: inv.department || 'Elite Digital Prints',
          partyName: pName,
          partyGstin: pGstin,
          gstin: pGstin,
          state: pState,
          stateCode: pStateCode,
          opposingLedger: isCash ? 'Cash Account' : 'Bank Account',
          productService: isCash ? 'Cash Account' : 'Bank Account',
          taxableAmount: 0,
          cgstAmount: 0,
          sgstAmount: 0,
          igstAmount: 0,
          totalTax: 0,
          debit: 0,
          credit: paidAmount,
          enableTds: false,
          tdsRate: 0,
          tdsAmount: 0,
          tdsSection: '',
          netReceivable: paidAmount,
          narration: `Payment received against Invoice #${inv.invoiceNo || ''} via ${payMode}`
        });
      }
    });

    let runningBal = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;

    const rows = periodTx.map(tx => {
      runningBal += (tx.debit - tx.credit);
      totalDebit += tx.debit;
      totalCredit += tx.credit;
      return { ...tx, runningBalance: runningBal, balType: runningBal >= 0 ? 'Dr' : 'Cr' };
    });

    return {
      openingBalance,
      totalDebit,
      totalCredit,
      closingBalance: runningBal,
      transactions: rows
    };
  };

  // ── Helper to Generate Standard Tally XML (Tally.ERP 9 / TallyPrime) ───────
  const generateTallyXML = ({ mode, partyName, partyGstin, partyPhone, ledger, customers, startD, endD }) => {
    const toTallyDate = (dateStr) => {
      if (!dateStr) return new Date().toISOString().slice(0, 10).replace(/-/g, '');
      if (typeof dateStr === 'string' && dateStr.includes('/')) {
        const parts = dateStr.split('/');
        if (parts.length === 3) {
          const day = parts[0].padStart(2, '0');
          const month = parts[1].padStart(2, '0');
          const year = parts[2].length === 2 ? '20' + parts[2] : parts[2];
          return `${year}${month}${day}`;
        }
      }
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}${m}${day}`;
    };

    const escapeXml = (str) => {
      if (str == null) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
    };

    let xml = '<?xml version="1.0" encoding="UTF-8"?>\n';
    xml += '<ENVELOPE>\n';
    xml += '  <HEADER>\n';
    xml += '    <TALLYREQUEST>Import Data</TALLYREQUEST>\n';
    xml += '  </HEADER>\n';
    xml += '  <BODY>\n';
    xml += '    <IMPORTDATA>\n';
    xml += '      <REQUESTDESC>\n';
    xml += `        <REPORTNAME>${mode === 'party' ? 'All Masters &amp; Vouchers' : 'All Masters'}</REPORTNAME>\n`;
    xml += '        <STATICVARIABLES>\n';
    xml += '          <SVCURRENTCOMPANY>ELITE DIGITAL PRINTS</SVCURRENTCOMPANY>\n';
    xml += '        </STATICVARIABLES>\n';
    xml += '      </REQUESTDESC>\n';
    xml += '      <REQUESTDATA>\n';

    if (mode === 'party') {
      // 1. Ledger Master
      xml += '        <TALLYMESSAGE xmlns:UDF="TallyUDF">\n';
      xml += `          <LEDGER NAME="${escapeXml(partyName)}" ACTION="Create">\n`;
      xml += `            <NAME>${escapeXml(partyName)}</NAME>\n`;
      xml += '            <PARENT>Sundry Debtors</PARENT>\n';
      xml += `            <OPENINGBALANCE>${(ledger.openingBalance || 0) > 0 ? (ledger.openingBalance * -1).toFixed(2) : Math.abs(ledger.openingBalance || 0).toFixed(2)}</OPENINGBALANCE>\n`;
      xml += '            <ISBILLWISEON>Yes</ISBILLWISEON>\n';
      if (partyGstin) xml += `            <PARTYGSTIN>${escapeXml(partyGstin)}</PARTYGSTIN>\n`;
      if (partyPhone) xml += `            <LEDGERPHONE>${escapeXml(partyPhone)}</LEDGERPHONE>\n`;
      xml += `            <MAILINGNAME>${escapeXml(partyName)}</MAILINGNAME>\n`;
      xml += '          </LEDGER>\n';
      xml += '        </TALLYMESSAGE>\n';

      // 2. Transactions as Tally Vouchers
      (ledger.transactions || []).forEach(t => {
        const isSales = (t.debit || 0) > 0;
        const vchType = isSales ? 'Sales' : 'Receipt';
        const tallyDate = toTallyDate(t.date);
        const amt = Math.abs(isSales ? t.debit : t.credit);
        const rowPartyName = t.partyName || (partyName !== 'All Customers (Combined)' && partyName !== 'Global Account Ledger' ? partyName : '') || 'Sundry Debtors';
        const rowGstin = (t.partyGstin || t.gstin || partyGstin || '').trim().toUpperCase();
        const cleanGst = (rowGstin === 'N/A' || rowGstin === 'UNDEFINED' || rowGstin === 'NULL') ? '' : rowGstin;

        xml += '        <TALLYMESSAGE xmlns:UDF="TallyUDF">\n';
        xml += `          <VOUCHER VCHTYPE="${vchType}" ACTION="Create" OBJVIEW="Accounting Voucher View">\n`;
        xml += `            <DATE>${tallyDate}</DATE>\n`;
        xml += `            <EFFECTIVEDATE>${tallyDate}</EFFECTIVEDATE>\n`;
        xml += `            <VOUCHERTYPENAME>${vchType}</VOUCHERTYPENAME>\n`;
        xml += `            <VOUCHERNUMBER>${escapeXml(t.voucherNo || 'GEN')}</VOUCHERNUMBER>\n`;
        xml += `            <PARTYLEDGERNAME>${escapeXml(rowPartyName)}</PARTYLEDGERNAME>\n`;
        xml += `            <PARTYNAME>${escapeXml(rowPartyName)}</PARTYNAME>\n`;
        xml += `            <BASICBUYERNAME>${escapeXml(rowPartyName)}</BASICBUYERNAME>\n`;
        if (cleanGst) xml += `            <PARTYGSTIN>${escapeXml(cleanGst)}</PARTYGSTIN>\n`;
        xml += `            <NARRATION>${escapeXml(t.particulars || '')} - ${escapeXml(t.department || 'Digital Print')}</NARRATION>\n`;
        xml += '            <PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>\n';

        if (isSales) {
          xml += '            <ALLLEDGERENTRIES.LIST>\n';
          xml += `              <LEDGERNAME>${escapeXml(rowPartyName)}</LEDGERNAME>\n`;
          xml += '              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n';
          xml += `              <AMOUNT>-${amt.toFixed(2)}</AMOUNT>\n`;
          xml += '              <BILLALLOCATIONS.LIST>\n';
          xml += `                <NAME>${escapeXml(t.voucherNo || 'INV')}</NAME>\n`;
          xml += '                <BILLTYPE>New Ref</BILLTYPE>\n';
          xml += `                <AMOUNT>-${amt.toFixed(2)}</AMOUNT>\n`;
          xml += '              </BILLALLOCATIONS.LIST>\n';
          xml += '            </ALLLEDGERENTRIES.LIST>\n';

          const taxableVal = t.taxableAmount > 0 ? t.taxableAmount : (amt - (t.totalTax || 0));
          xml += '            <ALLLEDGERENTRIES.LIST>\n';
          xml += '              <LEDGERNAME>Sales - Digital Print</LEDGERNAME>\n';
          xml += '              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n';
          xml += `              <AMOUNT>${taxableVal.toFixed(2)}</AMOUNT>\n`;
          xml += '            </ALLLEDGERENTRIES.LIST>\n';

          if (t.cgstAmount > 0) {
            xml += '            <ALLLEDGERENTRIES.LIST>\n';
            xml += '              <LEDGERNAME>CGST Output Tax</LEDGERNAME>\n';
            xml += '              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n';
            xml += `              <AMOUNT>${t.cgstAmount.toFixed(2)}</AMOUNT>\n`;
            xml += '            </ALLLEDGERENTRIES.LIST>\n';
          }
          if (t.sgstAmount > 0) {
            xml += '            <ALLLEDGERENTRIES.LIST>\n';
            xml += '              <LEDGERNAME>SGST Output Tax</LEDGERNAME>\n';
            xml += '              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n';
            xml += `              <AMOUNT>${t.sgstAmount.toFixed(2)}</AMOUNT>\n`;
            xml += '            </ALLLEDGERENTRIES.LIST>\n';
          }
          if (t.igstAmount > 0) {
            xml += '            <ALLLEDGERENTRIES.LIST>\n';
            xml += '              <LEDGERNAME>IGST Output Tax</LEDGERNAME>\n';
            xml += '              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n';
            xml += `              <AMOUNT>${t.igstAmount.toFixed(2)}</AMOUNT>\n`;
            xml += '            </ALLLEDGERENTRIES.LIST>\n';
          }
        } else {
          xml += '            <ALLLEDGERENTRIES.LIST>\n';
          xml += '              <LEDGERNAME>Bank / Cash Account</LEDGERNAME>\n';
          xml += '              <ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n';
          xml += `              <AMOUNT>-${amt.toFixed(2)}</AMOUNT>\n`;
          xml += '            </ALLLEDGERENTRIES.LIST>\n';

          xml += '            <ALLLEDGERENTRIES.LIST>\n';
          xml += `              <LEDGERNAME>${escapeXml(rowPartyName)}</LEDGERNAME>\n`;
          xml += '              <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n';
          xml += `              <AMOUNT>${amt.toFixed(2)}</AMOUNT>\n`;
          xml += '              <BILLALLOCATIONS.LIST>\n';
          xml += `                <NAME>${escapeXml(t.voucherNo || 'Advance')}</NAME>\n`;
          xml += '                <BILLTYPE>Agst Ref</BILLTYPE>\n';
          xml += `                <AMOUNT>${amt.toFixed(2)}</AMOUNT>\n`;
          xml += '              </BILLALLOCATIONS.LIST>\n';
          xml += '            </ALLLEDGERENTRIES.LIST>\n';
        }

        xml += '          </VOUCHER>\n';
        xml += '        </TALLYMESSAGE>\n';
      });
    } else {
      // Mode B: All-Parties Master Ledger
      customers.forEach(cust => {
        const custName = cust.businessName || cust.name || 'Unknown';
        const partyLedger = computePartyLedger(cust._id, startD, endD);
        const opBal = partyLedger.openingBalance || 0;
        const foundGst = (partyLedger.transactions || []).find(x => x.partyGstin || x.gstin);
        const cleanGstin = (cust.gstin || foundGst?.partyGstin || foundGst?.gstin || '').trim().toUpperCase();

        xml += '        <TALLYMESSAGE xmlns:UDF="TallyUDF">\n';
        xml += `          <LEDGER NAME="${escapeXml(custName)}" ACTION="Create">\n`;
        xml += `            <NAME>${escapeXml(custName)}</NAME>\n`;
        xml += '            <PARENT>Sundry Debtors</PARENT>\n';
        xml += `            <OPENINGBALANCE>${opBal > 0 ? (opBal * -1).toFixed(2) : Math.abs(opBal).toFixed(2)}</OPENINGBALANCE>\n`;
        xml += '            <ISBILLWISEON>Yes</ISBILLWISEON>\n';
        if (cleanGstin && cleanGstin !== 'N/A' && cleanGstin !== 'UNDEFINED' && cleanGstin !== 'NULL') xml += `            <PARTYGSTIN>${escapeXml(cleanGstin)}</PARTYGSTIN>\n`;
        if (cust.phone) xml += `            <LEDGERPHONE>${escapeXml(cust.phone)}</LEDGERPHONE>\n`;
        xml += `            <MAILINGNAME>${escapeXml(custName)}</MAILINGNAME>\n`;
        xml += '          </LEDGER>\n';
        xml += '        </TALLYMESSAGE>\n';
      });
    }

    xml += '      </REQUESTDATA>\n';
    xml += '    </IMPORTDATA>\n';
    xml += '  </BODY>\n';
    xml += '</ENVELOPE>\n';

    return xml;
  };

  const handleGenerateLedgerExport = async () => {
    setIsExportingLedger(true);
    try {
      const { startD, endD } = getLedgerDateRange();

      if (ledgerMode === 'party') {
        const selectedParty = customers.find(c => String(c._id) === String(selectedPartyId) || String(c.id) === String(selectedPartyId)) || { name: 'All Customers', businessName: 'Global Account Ledger' };
        const partyName = selectedPartyId === 'ALL' ? 'All Customers (Combined)' : (selectedParty.businessName || selectedParty.name);
        const ledger = computePartyLedger(selectedPartyId, startD, endD);

        if (ledgerFormat === 'tally' || ledgerFormat === 'xml') {
          const xmlContent = generateTallyXML({
            mode: 'party',
            partyName,
            partyGstin: selectedParty.gstin,
            partyPhone: selectedParty.phone,
            ledger,
            customers,
            startD,
            endD
          });
          const blob = new Blob([xmlContent], { type: 'application/xml;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.setAttribute('download', `Tally_Ledger_${partyName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.xml`);
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setShowLedgerModal(false);
          triggerPushNotification('🏛️ Tally XML Ready', `Tally XML ledger statement for ${partyName} exported successfully.`, 'success');
          return;
        }

      if (ledgerFormat === 'excel') {
        const wb = XLSX.utils.book_new();

        // ── SHEET 1: PARTY LEDGER STATEMENT (Comprehensive with Tax & Voucher Type) ──
        const pGst = (selectedParty?.gstin || '').trim().toUpperCase();
        const cleanPGst = (pGst === 'N/A' || pGst === 'UNDEFINED' || pGst === 'NULL') ? '' : pGst;
        const pPhone = selectedParty?.phone || 'N/A';
        const pState = selectedParty?.state || (cleanPGst.startsWith('24') ? 'Gujarat (24)' : (cleanPGst ? 'Inter-State' : 'Gujarat (24)'));

        // ── 1. TALLY PRIME / ACCOUNTING IMPORT FORMAT (SHEET 1 - PRIMARY DEFAULT VIEW) ──
        const sortVouchersInSeries = (list) => {
          return [...(list || [])].sort((a, b) => {
            const parseSeq = (str) => {
              if (!str) return null;
              const m = String(str).match(/(\d+)(?!.*\d)/);
              return m ? parseInt(m[1], 10) : null;
            };
            const seqA = parseSeq(a.voucherNo);
            const seqB = parseSeq(b.voucherNo);
            if (seqA !== null && seqB !== null && seqA !== seqB) {
              return seqA - seqB;
            }
            const cmp = String(a.voucherNo || '').localeCompare(String(b.voucherNo || ''), undefined, { numeric: true, sensitivity: 'base' });
            if (cmp !== 0) return cmp;
            return (a.rawDate || 0) - (b.rawDate || 0);
          });
        };

        const sortedPartyTransactions = sortVouchersInSeries(ledger.transactions);

        const tallyRows = [
          ['Date', 'Voucher Type', 'Voucher No', 'Party Ledger Name', 'Product / Service', 'Taxable Amount (₹)', 'CGST (₹)', 'SGST (₹)', 'IGST (₹)', 'Round Off (₹) +', 'Round Off (₹) -', 'TDS Rate (%)', 'TDS Amount (₹)', 'TDS Section', 'Net Amount (₹)', 'Total Amount (₹)', 'Place of Supply', 'Party GSTIN']
        ];

        sortedPartyTransactions.forEach(t => {
          const vType = t.voucherType || (t.debit > 0 ? 'Sales' : 'Receipt');
          const prodService = t.productService || t.opposingLedger || (vType === 'Sales' ? (t.department === 'Elite Stitching' ? 'GARMENT STITCHING JOB WORK' : 'DIGITAL PRINT JOB WORK 58"') : 'Bank Account');
          const baseTot = Number(t.debit > 0 ? t.debit : t.credit) || 0;

          const rowPartyName = t.partyName || (selectedPartyId !== 'ALL' && partyName !== 'All Customers (Combined)' ? partyName : '') || 'Sundry Debtors';
          const rowGstin = (t.partyGstin || t.gstin || (selectedPartyId !== 'ALL' ? cleanPGst : '') || '').trim().toUpperCase();
          const cleanRowGst = (rowGstin === 'N/A' || rowGstin === 'UNDEFINED' || rowGstin === 'NULL') ? '' : rowGstin;
          const rowState = t.state || pState || (cleanRowGst.startsWith('24') ? 'Gujarat (24)' : 'Gujarat (24)');

          const rawTaxable = Number(t.taxableAmount) || 0;
          const rawCgst = Number(t.cgstAmount) || 0;
          const rawSgst = Number(t.sgstAmount) || 0;
          const rawIgst = Number(t.igstAmount) || 0;

          let rawTaxSum = parseFloat((rawTaxable + rawCgst + rawSgst + rawIgst).toFixed(2));
          if (rawTaxSum === 0 && baseTot > 0) {
            rawTaxSum = parseFloat(baseTot.toFixed(2));
          }

          // Round Off: decimals >= 0.50 adds the round off, < 0.50 decreases to result in an exact integer total
          const roundedTotal = Math.round(rawTaxSum);
          const roundOff = parseFloat((roundedTotal - rawTaxSum).toFixed(2));
          const roundOffPlus = roundOff > 0 ? roundOff : 0;
          const roundOffMinus = roundOff < 0 ? parseFloat(Math.abs(roundOff).toFixed(2)) : 0;

          // TDS Details (Tax Deducted at Source) — half-up integer rupee rounding (>= .50 -> +1, < .50 -> drop decimal)
          const rawTdsVal = Number(t.tdsAmount) || 0;
          const tdsPaise = Math.round(rawTdsVal * 100);
          const tdsWhole = Math.floor(tdsPaise / 100);
          const rawTdsAmount = (tdsPaise - tdsWhole * 100) >= 50 ? tdsWhole + 1 : tdsWhole;
          const rawTdsRate = Number(t.tdsRate) || 0;
          const tdsSection = rawTdsAmount > 0 ? (t.tdsSection || '194C') : (t.enableTds && t.tdsSection ? t.tdsSection : '');
          const netAmount = parseFloat(Math.max(0, roundedTotal - rawTdsAmount).toFixed(2));

          tallyRows.push([
            t.date,
            vType,
            t.voucherNo,
            rowPartyName,
            prodService,
            rawTaxable,
            rawCgst,
            rawSgst,
            rawIgst,
            roundOffPlus,
            roundOffMinus,
            rawTdsRate,
            rawTdsAmount,
            tdsSection || '—',
            netAmount,
            roundedTotal,
            rowState,
            cleanRowGst
          ]);
        });

        const wsTally = XLSX.utils.aoa_to_sheet(tallyRows);
        wsTally['!cols'] = [
          { wch: 13 }, // Date
          { wch: 14 }, // Voucher Type
          { wch: 20 }, // Voucher No
          { wch: 32 }, // Party Ledger Name
          { wch: 32 }, // Product / Service
          { wch: 18 }, // Taxable Amount (₹)
          { wch: 12 }, // CGST (₹)
          { wch: 12 }, // SGST (₹)
          { wch: 12 }, // IGST (₹)
          { wch: 15 }, // Round Off (₹) +
          { wch: 15 }, // Round Off (₹) -
          { wch: 14 }, // TDS Rate (%)
          { wch: 16 }, // TDS Amount (₹)
          { wch: 14 }, // TDS Section
          { wch: 18 }, // Net Amount (₹)
          { wch: 18 }, // Total Amount (₹)
          { wch: 18 }, // Place of Supply
          { wch: 18 }, // Party GSTIN
        ];
        // Append Tally Import Format FIRST so it opens immediately when opened in Excel
        XLSX.utils.book_append_sheet(wb, wsTally, 'Tally Import Format');

        // ── 2. SHEET 2: PARTY LEDGER STATEMENT (ALSO INCLUDES TDS & ROUND OFF) ──
        const rows = [
          ['ELITE DIGITAL PRINTS — PARTY LEDGER STATEMENT'],
          ['Party Name:', partyName],
          ['GSTIN:', selectedPartyId === 'ALL' ? 'Various / Multi-Party' : (cleanPGst || 'Unregistered'), 'State / POS:', pState, 'Phone:', pPhone],
          ['Period:', `${startD ? formatDateDDMMYYYY(startD) : 'Start'} to ${endD ? formatDateDDMMYYYY(endD) : 'Present'}`],
          ['Opening Balance (₹):', Number(ledger.openingBalance) || 0],
          [],
          ['Date', 'Voucher Type', 'Voucher No', 'Party Ledger Name', 'Party GSTIN', 'Particulars', 'Taxable (₹)', 'CGST (₹)', 'SGST (₹)', 'IGST (₹)', 'Round Off (₹) +', 'Round Off (₹) -', 'TDS Rate (%)', 'TDS Amount (₹)', 'TDS Section', 'Net Amount (₹)', 'Total Amount (₹)', 'Debit (₹)', 'Credit (₹)', 'Running Balance (₹)', 'Dr/Cr']
        ];

        let sumTaxable = 0;
        let sumCgst = 0;
        let sumSgst = 0;
        let sumIgst = 0;
        let sumRoundOffPlus = 0;
        let sumRoundOffMinus = 0;
        let sumTdsAmount = 0;
        let sumNetAmount = 0;
        let sumTotalAmount = 0;

        ledger.transactions.forEach(t => {
          sumTaxable += (t.taxableAmount || 0);
          sumCgst += (t.cgstAmount || 0);
          sumSgst += (t.sgstAmount || 0);
          sumIgst += (t.igstAmount || 0);

          const rowParty = t.partyName || (selectedPartyId !== 'ALL' && partyName !== 'All Customers (Combined)' ? partyName : '') || 'Sundry Debtors';
          const rowGstin = (t.partyGstin || t.gstin || (selectedPartyId !== 'ALL' ? cleanPGst : '') || '').trim().toUpperCase();
          const cleanRowGst = (rowGstin === 'N/A' || rowGstin === 'UNDEFINED' || rowGstin === 'NULL') ? '' : rowGstin;

          const baseTot = Number(t.debit > 0 ? t.debit : t.credit) || 0;
          let rawTaxSum = parseFloat(((Number(t.taxableAmount) || 0) + (Number(t.cgstAmount) || 0) + (Number(t.sgstAmount) || 0) + (Number(t.igstAmount) || 0)).toFixed(2));
          if (rawTaxSum === 0 && baseTot > 0) {
            rawTaxSum = parseFloat(baseTot.toFixed(2));
          }
          const roundedTotal = Math.round(rawTaxSum);
          const roundOff = parseFloat((roundedTotal - rawTaxSum).toFixed(2));
          const roundOffPlus = roundOff > 0 ? roundOff : 0;
          const roundOffMinus = roundOff < 0 ? parseFloat(Math.abs(roundOff).toFixed(2)) : 0;
          const rawTdsVal = Number(t.tdsAmount) || 0;
          const tdsPaise = Math.round(rawTdsVal * 100);
          const tdsWhole = Math.floor(tdsPaise / 100);
          const rawTdsAmount = (tdsPaise - tdsWhole * 100) >= 50 ? tdsWhole + 1 : tdsWhole;
          const rawTdsRate = Number(t.tdsRate) || 0;
          const tdsSection = rawTdsAmount > 0 ? (t.tdsSection || '194C') : (t.enableTds && t.tdsSection ? t.tdsSection : '');
          const netAmount = parseFloat(Math.max(0, roundedTotal - rawTdsAmount).toFixed(2));

          sumRoundOffPlus += roundOffPlus;
          sumRoundOffMinus += roundOffMinus;
          sumTdsAmount += rawTdsAmount;
          sumNetAmount += netAmount;
          sumTotalAmount += roundedTotal;

          rows.push([
            t.date,
            t.voucherType || (t.debit > 0 ? 'Sales' : 'Receipt'),
            t.voucherNo,
            rowParty,
            cleanRowGst,
            t.particulars,
            Number(t.taxableAmount) || 0,
            Number(t.cgstAmount) || 0,
            Number(t.sgstAmount) || 0,
            Number(t.igstAmount) || 0,
            roundOffPlus,
            roundOffMinus,
            rawTdsRate,
            rawTdsAmount,
            tdsSection || '—',
            netAmount,
            roundedTotal,
            Number(t.debit) || 0,
            Number(t.credit) || 0,
            Number(Math.abs(t.runningBalance)) || 0,
            t.balType
          ]);
        });

        rows.push([]);
        rows.push([
          'TOTALS',
          '',
          '',
          '',
          '',
          '',
          parseFloat(sumTaxable.toFixed(2)),
          parseFloat(sumCgst.toFixed(2)),
          parseFloat(sumSgst.toFixed(2)),
          parseFloat(sumIgst.toFixed(2)),
          parseFloat(sumRoundOffPlus.toFixed(2)),
          parseFloat(sumRoundOffMinus.toFixed(2)),
          '',
          parseFloat(sumTdsAmount.toFixed(2)),
          '',
          parseFloat(sumNetAmount.toFixed(2)),
          parseFloat(sumTotalAmount.toFixed(2)),
          Number(ledger.totalDebit) || 0,
          Number(ledger.totalCredit) || 0,
          Number(Math.abs(ledger.closingBalance)) || 0,
          ledger.closingBalance >= 0 ? 'Dr' : 'Cr'
        ]);

        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [
          { wch: 13 }, // Date
          { wch: 14 }, // Voucher Type
          { wch: 20 }, // Voucher No
          { wch: 32 }, // Party Ledger Name
          { wch: 18 }, // Party GSTIN
          { wch: 42 }, // Particulars
          { wch: 15 }, // Taxable
          { wch: 12 }, // CGST
          { wch: 12 }, // SGST
          { wch: 12 }, // IGST
          { wch: 15 }, // Round Off (₹) +
          { wch: 15 }, // Round Off (₹) -
          { wch: 14 }, // TDS Rate (%)
          { wch: 16 }, // TDS Amount (₹)
          { wch: 14 }, // TDS Section
          { wch: 18 }, // Net Amount (₹)
          { wch: 18 }, // Total Amount (₹)
          { wch: 15 }, // Debit
          { wch: 15 }, // Credit
          { wch: 18 }, // Running Bal
          { wch: 8 },  // Dr/Cr
        ];
        XLSX.utils.book_append_sheet(wb, ws, 'Party Statement');

        const fileName = `Ledger_${partyName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.xlsx`;
        XLSX.writeFile(wb, fileName);
        setShowLedgerModal(false);
        triggerPushNotification('📊 Excel Export Ready', `Party statement & Tally format for ${partyName} exported as XLSX.`, 'success');
        return;
      }

      if (ledgerFormat === 'csv') {
        let csvContent = `ELITE DIGITAL PRINTS — PARTY LEDGER STATEMENT\n`;
        csvContent += `Party Name: "${partyName}"\n`;
        csvContent += `Period: ${startD ? formatDateDDMMYYYY(startD) : 'Start'} to ${endD ? formatDateDDMMYYYY(endD) : 'Present'}\n`;
        csvContent += `Opening Balance: ₹ ${ledger.openingBalance.toFixed(2)}\n\n`;
        csvContent += `Date,Voucher No,Party Ledger Name,Party GSTIN,Particulars,Department,Debit (₹),Credit (₹),Running Balance (₹),Dr/Cr\n`;

        ledger.transactions.forEach(t => {
          const rowParty = t.partyName || (selectedPartyId !== 'ALL' && partyName !== 'All Customers (Combined)' ? partyName : '') || 'Sundry Debtors';
          const rowGstin = (t.partyGstin || t.gstin || (selectedPartyId !== 'ALL' ? selectedParty.gstin : '') || '').trim().toUpperCase();
          const cleanRowGst = (rowGstin === 'N/A' || rowGstin === 'UNDEFINED' || rowGstin === 'NULL') ? '' : rowGstin;
          csvContent += `"${t.date}","${t.voucherNo}","${rowParty}","${cleanRowGst}","${t.particulars}","${t.department}",${t.debit.toFixed(2)},${t.credit.toFixed(2)},${Math.abs(t.runningBalance).toFixed(2)},"${t.balType}"\n`;
        });

        csvContent += `\nTOTALS,,,,,"",${ledger.totalDebit.toFixed(2)},${ledger.totalCredit.toFixed(2)},${Math.abs(ledger.closingBalance).toFixed(2)},"${ledger.closingBalance >= 0 ? 'Dr' : 'Cr'}"\n`;

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `Ledger_${partyName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setShowLedgerModal(false);
        triggerPushNotification('📒 Ledger Exported', `Party statement for ${partyName} exported successfully.`, 'success');
        return;
      } else {
        const htmlContent = `
          <div style="font-family: 'Segoe UI', Arial, Helvetica, sans-serif; padding: 15px; color: #0f172a; font-size: 11px; line-height: 1.4;">
            <style>
              .header { border-bottom: 2.5px solid #7c3aed; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-start; }
              .title { font-size: 22px; font-weight: 800; color: #4c1d95; letter-spacing: -0.5px; }
              .subtitle { font-size: 11px; color: #64748b; margin-top: 3px; font-weight: 600; }
              .meta-box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px 16px; border-radius: 8px; margin-bottom: 18px; display: grid; grid-template-columns: 1fr 1fr; gap: 15px; font-size: 11px; }
              table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11px; }
              th { background: #1e1b4b; color: #ffffff; text-align: left; padding: 8px 10px; font-weight: 700; font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; }
              td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; }
              tr:nth-child(even) { background: #f8fafc; }
              .num { text-align: right; }
              .totals-row { font-weight: 800; background: #f1f5f9; border-top: 2px solid #1e1b4b; border-bottom: 2px solid #1e1b4b; font-size: 11px; }
              .footer { margin-top: 35px; display: flex; justify-content: space-between; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 15px; }
            </style>

            <div class="header">
              <div>
                <div class="title">ELITE DIGITAL PRINTS</div>
                <div class="subtitle">Cloud Accounting & GST Invoicing — Official Party Account Ledger Statement</div>
              </div>
              <div style="text-align: right; font-size: 11px; color: #475569;">
                <div style="background: #7c3aed; color: #fff; padding: 3px 8px; border-radius: 4px; font-weight: 800; display: inline-block; margin-bottom: 4px;">LEDGER STATEMENT</div>
                <div><strong>Date:</strong> ${new Date().toLocaleDateString('en-IN')}</div>
              </div>
            </div>

            <div class="meta-box">
              <div>
                <div style="font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700;">Account / Customer Details</div>
                <div style="font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 2px;">${partyName}</div>
                <div style="color: #475569; margin-top: 3px;">
                  ${selectedParty.gstin ? `GSTIN: <b>${selectedParty.gstin}</b> | ` : ''}
                  ${selectedParty.phone ? `Phone: <b>${selectedParty.phone}</b>` : ''}
                </div>
              </div>
              <div style="text-align: right; border-left: 1px solid #e2e8f0; padding-left: 15px;">
                <div style="font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700;">Statement Summary</div>
                <div style="margin-top: 4px;">Opening Balance: <b>${fmtINR(ledger.openingBalance)}</b></div>
                <div>Total Billed: <b>${fmtINR(ledger.totalDebit)}</b> | Total Paid: <b>${fmtINR(ledger.totalCredit)}</b></div>
                <div style="margin-top: 3px;">Closing Balance: <span style="color: ${ledger.closingBalance > 0 ? '#dc2626' : '#16a34a'}; font-weight: 800; font-size: 13px;">${fmtINR(Math.abs(ledger.closingBalance))} (${ledger.closingBalance >= 0 ? 'Dr' : 'Cr'})</span></div>
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style="width: 12%;">Date</th>
                  <th style="width: 16%;">Voucher No</th>
                  <th>Particulars / Description</th>
                  <th style="width: 16%;">Department</th>
                  <th class="num" style="width: 14%;">Debit (₹)</th>
                  <th class="num" style="width: 14%;">Credit (₹)</th>
                  <th class="num" style="width: 16%;">Running Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr style="background: #f1f5f9; font-weight: 700;">
                  <td colspan="4"><i>Opening Balance B/F</i></td>
                  <td class="num">—</td>
                  <td class="num">—</td>
                  <td class="num"><b>${fmtINR(Math.abs(ledger.openingBalance))} ${ledger.openingBalance >= 0 ? 'Dr' : 'Cr'}</b></td>
                </tr>
                ${ledger.transactions.length === 0 ? '<tr><td colspan="7" style="text-align:center; padding: 20px; color: #64748b;">No transactions recorded for selected period.</td></tr>' : ledger.transactions.map(t => `
                  <tr>
                    <td>${t.date}</td>
                    <td><strong>${t.voucherNo}</strong></td>
                    <td>${t.particulars}</td>
                    <td>${t.department}</td>
                    <td class="num">${t.debit > 0 ? fmtINR(t.debit) : '—'}</td>
                    <td class="num">${t.credit > 0 ? fmtINR(t.credit) : '—'}</td>
                    <td class="num"><strong>${fmtINR(Math.abs(t.runningBalance))} ${t.balType}</strong></td>
                  </tr>
                `).join('')}
                <tr class="totals-row">
                  <td colspan="4">TOTAL PERIOD TRANSACTIONS</td>
                  <td class="num">${fmtINR(ledger.totalDebit)}</td>
                  <td class="num">${fmtINR(ledger.totalCredit)}</td>
                  <td class="num">${fmtINR(Math.abs(ledger.closingBalance))} ${ledger.closingBalance >= 0 ? 'Dr' : 'Cr'}</td>
                </tr>
              </tbody>
            </table>

            <div class="footer">
              <div>Prepared By: Accounts & Billing Department — Elite Digital Prints</div>
              <div>Authorized Signatory: _______________________</div>
            </div>
          </div>
        `;

        if (ledgerFormat === 'print') {
          await openPrintOptionsDialog({
            title: `Party Ledger — ${partyName}`,
            content: htmlContent,
            defaultSettings: {
              paperSize: 'A4',
              orientation: 'portrait',
              margin: 'default'
            }
          });
          setShowLedgerModal(false);
          triggerPushNotification('📄 Ledger Ready', `Party statement print ready for ${partyName}.`, 'success');
        } else {
          // Default to PDF Document direct download
          const pdfTitle = `Ledger_${partyName.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;
          try {
            await api.downloadLedgerPdf(htmlContent, pdfTitle);
            setShowLedgerModal(false);
            triggerPushNotification('📥 PDF Ledger Downloaded', `Party statement PDF for ${partyName} downloaded successfully.`, 'success');
          } catch (err) {
            console.error('Failed to download ledger PDF via API, falling back to print dialog:', err);
            await openPrintOptionsDialog({
              title: `Party Ledger — ${partyName}`,
              content: htmlContent,
              defaultSettings: {
                paperSize: 'A4',
                orientation: 'portrait',
                margin: 'default'
              }
            });
            setShowLedgerModal(false);
          }
        }
      }
    } else {
      // Mode B: Master Ledger Export
      if (ledgerFormat === 'tally' || ledgerFormat === 'xml') {
        const xmlContent = generateTallyXML({
          mode: 'master',
          customers,
          startD,
          endD
        });
        const blob = new Blob([xmlContent], { type: 'application/xml;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `Tally_Master_Ledgers_${new Date().toISOString().split('T')[0]}.xml`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        triggerPushNotification('🏛️ Tally XML Ready', `All-Parties Tally XML Master Ledgers exported successfully.`, 'success');
        return;
      }

      if (ledgerFormat === 'excel') {
        const wb = XLSX.utils.book_new();

        // ── SHEET 1: ALL-PARTIES MASTER SUMMARY ──
        const rows = [
          ['ELITE DIGITAL PRINTS — ALL-PARTIES MASTER LEDGER SUMMARY'],
          ['Report Date:', new Date().toLocaleDateString('en-IN')],
          ['Period:', `${startD ? formatDateDDMMYYYY(startD) : 'Start'} to ${endD ? formatDateDDMMYYYY(endD) : 'Present'}`],
          [],
          ['Party Code', 'Party Name', 'GSTIN', 'State / POS', 'Phone', 'Opening Balance (₹)', 'Total Billed (₹)', 'Total Paid (₹)', 'Closing Balance (₹)', 'Status']
        ];

        let grandBilled = 0;
        let grandPaid = 0;
        let grandBal = 0;
        const allTransactions = [];

        customers.forEach(cust => {
          const partyLedger = computePartyLedger(cust._id, startD, endD);
          grandBilled += partyLedger.totalDebit;
          grandPaid += partyLedger.totalCredit;
          grandBal += partyLedger.closingBalance;

          const pName = cust.businessName || cust.name || 'Party';
          const foundGst = (partyLedger.transactions || []).find(x => x.partyGstin || x.gstin);
          const rawCustGst = (cust.gstin || foundGst?.partyGstin || foundGst?.gstin || '').trim().toUpperCase();
          const cleanCustGst = (rawCustGst === 'N/A' || rawCustGst === 'UNDEFINED' || rawCustGst === 'NULL') ? '' : rawCustGst;
          const pState = cust.state || (cleanCustGst.startsWith('24') ? 'Gujarat (24)' : (cleanCustGst ? 'Inter-State' : 'Gujarat (24)'));

          (partyLedger.transactions || []).forEach(tx => {
            const txGst = (tx.partyGstin || tx.gstin || cleanCustGst || '').trim().toUpperCase();
            const cleanTxGst = (txGst === 'N/A' || txGst === 'UNDEFINED' || txGst === 'NULL') ? '' : txGst;
            allTransactions.push({
              ...tx,
              partyCode: `CUST-${cust._id.slice(-4).toUpperCase()}`,
              partyName: tx.partyName || pName,
              partyGstin: cleanTxGst,
              partyState: tx.state || pState
            });
          });

          rows.push([
            `CUST-${cust._id.slice(-4).toUpperCase()}`,
            pName,
            cleanCustGst || 'Unregistered',
            pState,
            cust.phone || 'N/A',
            Number(partyLedger.openingBalance) || 0,
            Number(partyLedger.totalDebit) || 0,
            Number(partyLedger.totalCredit) || 0,
            Number(partyLedger.closingBalance) || 0,
            partyLedger.closingBalance > 0 ? 'Overdue' : 'Active'
          ]);
        });

        // Include any standalone invoices not linked to customers list
        const processedInvNos = new Set(allTransactions.map(t => t.voucherNo));
        invoices.forEach(inv => {
          if (!inv.invoiceNo || processedInvNos.has(inv.invoiceNo)) return;
          const invDate = new Date(inv.invoiceDate || inv.createdAt);
          if (startD && invDate < startD) return;
          if (endD && invDate > endD) return;

          const pInfo = resolvePartyInfo(inv, null);
          const grandTotal = Number(inv.grandTotal || inv.totalAmount || 0);
          const taxD = extractInvoiceTaxDetails(inv);
          if (grandTotal > 0) {
            let prodService = '';
            if (Array.isArray(inv.items) && inv.items.length > 0) {
              const itemNames = Array.from(new Set(inv.items.map(it => it.itemName?.trim()).filter(Boolean)));
              prodService = itemNames.join(', ');
            }
            if (!prodService) {
              prodService = inv.itemName || inv.productName || (inv.department === 'Elite Stitching' ? 'GARMENT STITCHING JOB WORK' : 'DIGITAL PRINT JOB WORK 58"');
            }

            const invTdsAmount = (inv.enableTds && Number(inv.tdsAmount) > 0) ? Number(inv.tdsAmount) : (Number(inv.tdsAmount) || 0);
            const invTdsRate = Number(inv.tdsRate) || 0;
            const invTdsSection = inv.tdsSection || (invTdsAmount > 0 ? '194C' : '');

            allTransactions.push({
              date: formatDateDDMMYYYY(inv.invoiceDate || inv.createdAt),
              rawDate: invDate,
              voucherType: 'Sales',
              voucherNo: inv.invoiceNo,
              particulars: `Sales Invoice #${inv.invoiceNo}`,
              department: inv.department || 'Elite Digital Prints',
              partyCode: 'CUST-WALK',
              partyName: pInfo.partyName,
              partyGstin: pInfo.partyGstin,
              partyState: pInfo.state,
              opposingLedger: prodService,
              productService: prodService,
              taxableAmount: taxD.taxable,
              cgstAmount: taxD.cgst,
              sgstAmount: taxD.sgst,
              igstAmount: taxD.igst,
              totalTax: taxD.totalTax,
              debit: grandTotal,
              credit: 0,
              enableTds: Boolean(inv.enableTds),
              tdsRate: invTdsRate,
              tdsAmount: invTdsAmount,
              tdsSection: invTdsSection,
              netReceivable: Math.max(0, grandTotal - invTdsAmount),
              narration: `Job Work Digital Printing / Invoice #${inv.invoiceNo}`
            });
          }
        });

        rows.push([]);
        rows.push([
          'GRAND TOTALS',
          '',
          '',
          '',
          '',
          '',
          Number(grandBilled) || 0,
          Number(grandPaid) || 0,
          Number(grandBal) || 0,
          ''
        ]);

        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = [
          { wch: 14 },
          { wch: 35 },
          { wch: 20 },
          { wch: 18 },
          { wch: 16 },
          { wch: 20 },
          { wch: 20 },
          { wch: 20 },
          { wch: 22 },
          { wch: 12 },
        ];

        // ── 1. SHEET 1: ALL VOUCHERS FOR TALLY IMPORT (INVOICES IN SERIES) — PRIMARY OPEN SHEET ──
        allTransactions.sort((a, b) => {
          const parseSeq = (str) => {
            if (!str) return null;
            const m = String(str).match(/(\d+)(?!.*\d)/);
            return m ? parseInt(m[1], 10) : null;
          };
          const seqA = parseSeq(a.voucherNo);
          const seqB = parseSeq(b.voucherNo);
          if (seqA !== null && seqB !== null && seqA !== seqB) {
            return seqA - seqB;
          }
          const cmp = String(a.voucherNo || '').localeCompare(String(b.voucherNo || ''), undefined, { numeric: true, sensitivity: 'base' });
          if (cmp !== 0) return cmp;
          return (a.rawDate || 0) - (b.rawDate || 0);
        });

        const tallyRows = [
          ['Date', 'Voucher Type', 'Voucher No', 'Party Ledger Name', 'Product / Service', 'Taxable Amount (₹)', 'CGST (₹)', 'SGST (₹)', 'IGST (₹)', 'Round Off (₹) +', 'Round Off (₹) -', 'TDS Rate (%)', 'TDS Amount (₹)', 'TDS Section', 'Net Amount (₹)', 'Total Amount (₹)', 'Place of Supply', 'Party GSTIN']
        ];

        allTransactions.forEach(t => {
          const vType = t.voucherType || (t.debit > 0 ? 'Sales' : 'Receipt');
          const prodService = t.productService || t.opposingLedger || (vType === 'Sales' ? (t.department === 'Elite Stitching' ? 'GARMENT STITCHING JOB WORK' : 'DIGITAL PRINT JOB WORK 58"') : 'Bank Account');
          const baseTot = Number(t.debit > 0 ? t.debit : t.credit) || 0;

          const rowPartyName = t.partyName || 'Sundry Debtors';
          const rowGstin = (t.partyGstin || t.gstin || '').trim().toUpperCase();
          const cleanRowGst = (rowGstin === 'N/A' || rowGstin === 'UNDEFINED' || rowGstin === 'NULL') ? '' : rowGstin;
          const rowState = t.partyState || t.state || (cleanRowGst.startsWith('24') ? 'Gujarat (24)' : (cleanRowGst ? 'Inter-State' : 'Gujarat (24)'));

          const rawTaxable = Number(t.taxableAmount) || 0;
          const rawCgst = Number(t.cgstAmount) || 0;
          const rawSgst = Number(t.sgstAmount) || 0;
          const rawIgst = Number(t.igstAmount) || 0;

          let rawTaxSum = parseFloat((rawTaxable + rawCgst + rawSgst + rawIgst).toFixed(2));
          if (rawTaxSum === 0 && baseTot > 0) {
            rawTaxSum = parseFloat(baseTot.toFixed(2));
          }

          // Round Off: decimals >= 0.50 adds the round off, < 0.50 decreases to result in an exact integer total
          const roundedTotal = Math.round(rawTaxSum);
          const roundOff = parseFloat((roundedTotal - rawTaxSum).toFixed(2));
          const roundOffPlus = roundOff > 0 ? roundOff : 0;
          const roundOffMinus = roundOff < 0 ? parseFloat(Math.abs(roundOff).toFixed(2)) : 0;

          // TDS Details (Tax Deducted at Source) — half-up integer rupee rounding (>= .50 -> +1, < .50 -> drop decimal)
          const rawTdsVal = Number(t.tdsAmount) || 0;
          const tdsPaise = Math.round(rawTdsVal * 100);
          const tdsWhole = Math.floor(tdsPaise / 100);
          const rawTdsAmount = (tdsPaise - tdsWhole * 100) >= 50 ? tdsWhole + 1 : tdsWhole;
          const rawTdsRate = Number(t.tdsRate) || 0;
          const tdsSection = rawTdsAmount > 0 ? (t.tdsSection || '194C') : (t.enableTds && t.tdsSection ? t.tdsSection : '');
          const netAmount = parseFloat(Math.max(0, roundedTotal - rawTdsAmount).toFixed(2));

          tallyRows.push([
            t.date,
            vType,
            t.voucherNo,
            rowPartyName,
            prodService,
            rawTaxable,
            rawCgst,
            rawSgst,
            rawIgst,
            roundOffPlus,
            roundOffMinus,
            rawTdsRate,
            rawTdsAmount,
            tdsSection || '—',
            netAmount,
            roundedTotal,
            rowState,
            cleanRowGst
          ]);
        });

        const wsTally = XLSX.utils.aoa_to_sheet(tallyRows);
        wsTally['!cols'] = [
          { wch: 13 }, // Date
          { wch: 14 }, // Voucher Type
          { wch: 20 }, // Voucher No
          { wch: 32 }, // Party Ledger Name
          { wch: 32 }, // Product / Service
          { wch: 18 }, // Taxable Amount (₹)
          { wch: 12 }, // CGST (₹)
          { wch: 12 }, // SGST (₹)
          { wch: 12 }, // IGST (₹)
          { wch: 15 }, // Round Off (₹) +
          { wch: 15 }, // Round Off (₹) -
          { wch: 14 }, // TDS Rate (%)
          { wch: 16 }, // TDS Amount (₹)
          { wch: 14 }, // TDS Section
          { wch: 18 }, // Net Amount (₹)
          { wch: 18 }, // Total Amount (₹)
          { wch: 18 }, // Place of Supply
          { wch: 18 }, // Party GSTIN
        ];
        // Append Tally All Vouchers FIRST so Excel opens it immediately by default
        XLSX.utils.book_append_sheet(wb, wsTally, 'Tally All Vouchers');

        // ── 2. SHEET 2: ALL-PARTIES MASTER SUMMARY ──
        XLSX.utils.book_append_sheet(wb, ws, 'Master Summary');

        const fileName = `Master_Ledger_Summary_${new Date().toISOString().split('T')[0]}.xlsx`;
        XLSX.writeFile(wb, fileName);
        triggerPushNotification('📊 Excel Export Ready', `All-Parties Master Ledger & Tally format exported as XLSX.`, 'success');
        return;
      }

      if (ledgerFormat === 'csv') {
        let csvContent = `ELITE DIGITAL PRINTS — ALL-PARTIES MASTER LEDGER SUMMARY\n`;
        csvContent += `Report Date: ${new Date().toLocaleDateString('en-IN')}\n\n`;
        csvContent += `Party Code,Party Name,GSTIN,Phone,Opening Balance (₹),Total Billed (₹),Total Paid (₹),Closing Balance (₹),Status\n`;

        let grandBilled = 0;
        let grandPaid = 0;
        let grandBal = 0;

        customers.forEach(cust => {
          const partyLedger = computePartyLedger(cust._id, startD, endD);
          grandBilled += partyLedger.totalDebit;
          grandPaid += partyLedger.totalCredit;
          grandBal += partyLedger.closingBalance;

          csvContent += `"CUST-${cust._id.slice(-4).toUpperCase()}","${cust.businessName || cust.name}","${cust.gstin || 'N/A'}","${cust.phone || 'N/A'}",${partyLedger.openingBalance.toFixed(2)},${partyLedger.totalDebit.toFixed(2)},${partyLedger.totalCredit.toFixed(2)},${partyLedger.closingBalance.toFixed(2)},"${partyLedger.closingBalance > 0 ? 'Overdue' : 'Active'}"\n`;
        });

        csvContent += `\nGRAND TOTALS,,,,,${grandBilled.toFixed(2)},${grandPaid.toFixed(2)},${grandBal.toFixed(2)},\n`;

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.setAttribute('download', `Master_Ledger_Summary_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setShowLedgerModal(false);
        triggerPushNotification('🌐 Master Ledger Exported', `All-Parties Master Ledger exported successfully.`, 'success');
        return;
      }

      // Generate HTML for Master Ledger (PDF / Print)
      let grandBilled = 0;
      let grandPaid = 0;
      let grandBal = 0;
      const masterPartySummaries = customers.map(cust => {
        const partyLedger = computePartyLedger(cust._id, startD, endD);
        grandBilled += partyLedger.totalDebit;
        grandPaid += partyLedger.totalCredit;
        grandBal += partyLedger.closingBalance;
        return {
          code: `CUST-${cust._id.slice(-4).toUpperCase()}`,
          name: cust.businessName || cust.name || 'Party',
          gstin: cust.gstin || '—',
          phone: cust.phone || '—',
          opening: partyLedger.openingBalance,
          billed: partyLedger.totalDebit,
          paid: partyLedger.totalCredit,
          closing: partyLedger.closingBalance
        };
      });

      const masterHtmlContent = `
        <div style="font-family: 'Segoe UI', Arial, Helvetica, sans-serif; padding: 15px; color: #0f172a; font-size: 11px; line-height: 1.4;">
          <style>
            .header { border-bottom: 2.5px solid #7c3aed; padding-bottom: 12px; margin-bottom: 18px; display: flex; justify-content: space-between; align-items: flex-start; }
            .title { font-size: 22px; font-weight: 800; color: #4c1d95; letter-spacing: -0.5px; }
            .subtitle { font-size: 11px; color: #64748b; margin-top: 3px; font-weight: 600; }
            .meta-box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 12px 16px; border-radius: 8px; margin-bottom: 18px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; font-size: 11px; }
            table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10px; }
            th { background: #1e1b4b; color: #ffffff; text-align: left; padding: 7px 8px; font-weight: 700; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.3px; }
            td { padding: 6px 8px; border-bottom: 1px solid #e2e8f0; }
            tr:nth-child(even) { background: #f8fafc; }
            .num { text-align: right; }
            .totals-row { font-weight: 800; background: #f1f5f9; border-top: 2px solid #1e1b4b; border-bottom: 2px solid #1e1b4b; font-size: 10.5px; }
            .footer { margin-top: 30px; display: flex; justify-content: space-between; font-size: 10px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 12px; }
          </style>

          <div class="header">
            <div>
              <div class="title">ELITE DIGITAL PRINTS</div>
              <div class="subtitle">Cloud Accounting & GST Invoicing — All-Parties Master Ledger Summary</div>
            </div>
            <div style="text-align: right; font-size: 11px; color: #475569;">
              <div style="background: #7c3aed; color: #fff; padding: 3px 8px; border-radius: 4px; font-weight: 800; display: inline-block; margin-bottom: 4px;">MASTER STATEMENT</div>
              <div><strong>Date:</strong> ${new Date().toLocaleDateString('en-IN')}</div>
              <div><strong>Period:</strong> ${startD ? formatDateDDMMYYYY(startD) : 'Start'} to ${endD ? formatDateDDMMYYYY(endD) : 'Present'}</div>
            </div>
          </div>

          <div class="meta-box">
            <div>
              <div style="font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700;">Total Parties</div>
              <div style="font-size: 14px; font-weight: 800; color: #0f172a; margin-top: 2px;">${customers.length}</div>
            </div>
            <div>
              <div style="font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700;">Total Billed</div>
              <div style="font-size: 14px; font-weight: 800; color: #0284c7; margin-top: 2px;">${fmtINR(grandBilled)}</div>
            </div>
            <div>
              <div style="font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700;">Total Received</div>
              <div style="font-size: 14px; font-weight: 800; color: #16a34a; margin-top: 2px;">${fmtINR(grandPaid)}</div>
            </div>
            <div>
              <div style="font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700;">Net Balance</div>
              <div style="font-size: 14px; font-weight: 800; color: ${grandBal > 0 ? '#dc2626' : '#16a34a'}; margin-top: 2px;">${fmtINR(Math.abs(grandBal))} (${grandBal >= 0 ? 'Dr' : 'Cr'})</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 10%;">Party Code</th>
                <th>Party Name</th>
                <th style="width: 15%;">GSTIN</th>
                <th style="width: 12%;">Phone</th>
                <th class="num" style="width: 12%;">Opening Bal (₹)</th>
                <th class="num" style="width: 12%;">Total Billed (₹)</th>
                <th class="num" style="width: 12%;">Total Paid (₹)</th>
                <th class="num" style="width: 15%;">Closing Balance (₹)</th>
              </tr>
            </thead>
            <tbody>
              ${masterPartySummaries.map(p => `
                <tr>
                  <td><strong>${p.code}</strong></td>
                  <td>${p.name}</td>
                  <td>${p.gstin}</td>
                  <td>${p.phone}</td>
                  <td class="num">${fmtINR(Math.abs(p.opening))} ${p.opening >= 0 ? 'Dr' : 'Cr'}</td>
                  <td class="num">${fmtINR(p.billed)}</td>
                  <td class="num">${fmtINR(p.paid)}</td>
                  <td class="num" style="color: ${p.closing > 0 ? '#dc2626' : '#16a34a'};"><strong>${fmtINR(Math.abs(p.closing))} ${p.closing >= 0 ? 'Dr' : 'Cr'}</strong></td>
                </tr>
              `).join('')}
              <tr class="totals-row">
                <td colspan="4">GRAND TOTALS (${customers.length} Parties)</td>
                <td class="num">—</td>
                <td class="num">${fmtINR(grandBilled)}</td>
                <td class="num">${fmtINR(grandPaid)}</td>
                <td class="num">${fmtINR(Math.abs(grandBal))} (${grandBal >= 0 ? 'Dr' : 'Cr'})</td>
              </tr>
            </tbody>
          </table>

          <div class="footer">
            <div>Prepared By: Accounts & Billing Department — Elite Digital Prints</div>
            <div>Authorized Signatory: _______________________</div>
          </div>
        </div>
      `;

      if (ledgerFormat === 'print') {
        await openPrintOptionsDialog({
          title: `All-Parties Master Ledger`,
          content: masterHtmlContent,
          defaultSettings: {
            paperSize: 'A4',
            orientation: 'landscape',
            margin: 'default'
          }
        });
        setShowLedgerModal(false);
        triggerPushNotification('📄 Master Ledger Ready', `All-Parties statement print preview ready.`, 'success');
      } else {
        const masterPdfTitle = `Master_Ledger_Summary_${new Date().toISOString().split('T')[0]}.pdf`;
        try {
          await api.downloadLedgerPdf(masterHtmlContent, masterPdfTitle);
          setShowLedgerModal(false);
          triggerPushNotification('📥 Master Ledger PDF Downloaded', `All-Parties Master Ledger PDF downloaded successfully.`, 'success');
        } catch (err) {
          console.error('Failed to download master ledger PDF via API, falling back to print dialog:', err);
          await openPrintOptionsDialog({
            title: `All-Parties Master Ledger`,
            content: masterHtmlContent,
            defaultSettings: {
              paperSize: 'A4',
              orientation: 'landscape',
              margin: 'default'
            }
          });
          setShowLedgerModal(false);
        }
      }
    }
  } catch (err) {
    console.error('Error generating ledger export:', err);
    triggerPushNotification('❌ Export Failed', err.message || 'Failed to generate ledger export.', 'error');
  } finally {
    setIsExportingLedger(false);
  }
};

  const handleToggleSelectAllInvoices = (visibleInvoices) => {
    const visibleIds = visibleInvoices.map(i => i._id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedInvoiceIds.includes(id));
    if (allSelected) {
      setSelectedInvoiceIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedInvoiceIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleToggleSelectInvoice = (id) => {
    setSelectedInvoiceIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllPurchases = (visiblePurchases) => {
    const visibleIds = visiblePurchases.map(p => p._id || p.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedPurchaseIds.includes(id));
    if (allSelected) {
      setSelectedPurchaseIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedPurchaseIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleToggleSelectPurchase = (id) => {
    setSelectedPurchaseIds(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const handleBulkDownloadInvoices = async () => {
    if (selectedInvoiceIds.length === 0) return;
    setBulkDownloading(true);
    try {
      await api.downloadBulkInvoicesPdf(
        selectedInvoiceIds,
        `Combined_Tax_Invoices_${selectedInvoiceIds.length}_Invoices.pdf`
      );
      triggerPushNotification(
        '📥 Combined Invoices PDF Downloaded',
        `${selectedInvoiceIds.length} Invoices merged into 1 single multi-page PDF document successfully.`,
        'success'
      );
    } catch (e) {
      alert('Error during bulk invoice download: ' + e.message);
    } finally {
      setBulkDownloading(false);
    }
  };

  const activeRange = useMemo(() => {
    return getDatePresetRange(datePreset, customDateStart, customDateEnd);
  }, [datePreset, customDateStart, customDateEnd]);

  const periodInvoices = useMemo(() => {
    const active = invoices.filter(inv => inv.invoiceStatus !== 'CANCELLED' && inv.status !== 'CANCELLED');
    const ds = activeRange?.dateStart || (activeRange?.start ? toLocalYMD(activeRange.start) : '');
    const de = activeRange?.dateEnd || (activeRange?.end ? toLocalYMD(activeRange.end) : '');
    if (!ds && !de) return active;
    return active.filter(inv => {
      const dateVal = inv.invoiceDate || inv.date || inv.createdAt;
      if (!dateVal) return true;
      const invDateStr = toLocalYMD(dateVal);
      if (ds && invDateStr && invDateStr < ds) return false;
      if (de && invDateStr && invDateStr > de) return false;
      return true;
    });
  }, [invoices, activeRange]);

  // Missing Invoice Sequence Number Gap Detector (C-026)
  const missingInvoiceSequences = useMemo(() => {
    const bySeries = new Map();
    invoices
      .filter(inv => inv.invoiceStatus !== 'CANCELLED' && inv.status !== 'CANCELLED' && inv.invoiceNo)
      .forEach(inv => {
        const noStr = String(inv.invoiceNo).trim();
        const m = noStr.match(/^(.*?)(\d+)$/);
        if (!m) return;
        const prefix = m[1] || 'SEQ';
        const seqNum = parseInt(inv.invoiceSeq || m[2], 10);
        if (!Number.isFinite(seqNum) || seqNum <= 0) return;
        if (!bySeries.has(prefix)) bySeries.set(prefix, { prefix, nums: new Set() });
        bySeries.get(prefix).nums.add(seqNum);
      });
    const gaps = [];
    bySeries.forEach(({ prefix, nums }) => {
      if (nums.size < 2) return;
      const sorted = Array.from(nums).sort((a, b) => a - b);
      const minSeq = sorted[0];
      const maxSeq = sorted[sorted.length - 1];
      if (maxSeq - minSeq > 500) return; // guard against non-contiguous legacy imports
      for (let n = minSeq + 1; n < maxSeq; n++) {
        if (!nums.has(n)) {
          gaps.push(`${prefix}${n}`);
          if (gaps.length >= 15) break;
        }
      }
    });
    return gaps;
  }, [invoices]);

  const getAmountWithoutGst = useCallback((inv) => {
    if (!inv) return 0;
    if (inv.subtotal !== undefined && inv.subtotal !== null && Number(inv.subtotal) > 0) {
      return Number(inv.subtotal);
    }
    if (inv.netSubtotal !== undefined && inv.netSubtotal !== null && Number(inv.netSubtotal) > 0) {
      return Number(inv.netSubtotal);
    }
    if (inv.taxableAmount !== undefined && inv.taxableAmount !== null && Number(inv.taxableAmount) > 0) {
      return Number(inv.taxableAmount);
    }
    const gTotal = Number(inv.grandTotal || inv.totalAmount || 0);
    const tax = Number(inv.totalTax || inv.gstAmount || (Number(inv.cgstAmount || 0) + Number(inv.sgstAmount || 0) + Number(inv.igstAmount || 0)) || 0);
    if (gTotal > 0 && tax > 0) {
      return Math.max(0, gTotal - tax);
    }
    if (gTotal > 0) {
      return gTotal / 1.05;
    }
    return 0;
  }, []);

  const getInvoiceNetReceivable = useCallback((inv) => {
    if (!inv) return 0;
    const gross = inv.grandTotal != null ? Number(inv.grandTotal) : (inv.totalAmount != null ? Number(inv.totalAmount) : (getAmountWithoutGst ? getAmountWithoutGst(inv) : 0));
    const tds = (inv.enableTds && Number(inv.tdsAmount) > 0) ? Number(inv.tdsAmount) : 0;
    return Math.max(0, gross - tds);
  }, [getAmountWithoutGst]);

  const periodStats = useMemo(() => {
    const totalInvoices = periodInvoices.length;
    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalBalanceDue = 0;
    let paidCount = 0;
    let unpaidCount = 0;
    let overdueCount = 0;

    const todayStr = new Date().toISOString().split('T')[0];

    periodInvoices.forEach(inv => {
      const netReceivable = getInvoiceNetReceivable(inv);
      const paid = Number(inv.paidAmount || 0);
      // Keep balance tied directly to Net Receivable - Paid so Received + Pending reconciles cleanly (C-047)
      const balance = Math.max(0, parseFloat((netReceivable - paid).toFixed(2)));

      totalInvoiced += netReceivable;
      totalPaid += paid;
      totalBalanceDue += balance;
      if (inv.paymentStatus === 'PAID' || balance <= 0.01) {
        paidCount++;
      } else {
        unpaidCount++;
        if (inv.dueDate && inv.dueDate < todayStr) {
          overdueCount++;
        }
      }
    });

    return {
      totalInvoices,
      totalInvoiced,
      totalPaid,
      totalBalanceDue,
      paidCount,
      unpaidCount,
      overdueCount
    };
  }, [periodInvoices, getInvoiceNetReceivable]);

  const [statusFilter, setStatusFilter] = useState('ALL');
  const [signedCopyFilter, setSignedCopyFilter] = useState('All');
  const [customerSearch, setCustomerSearch] = useState('');
  const [vendorSearch, setVendorSearch] = useState('');
  const [itemSearch, setItemSearch] = useState('');
  const [digitalChallans, setDigitalChallans] = useState([]);
  const [loadingChallans, setLoadingChallans] = useState(false);
  const [challanSearch, setChallanSearch] = useState('');

  useEffect(() => {
    setInvoicePage(1);
    setInvoiceVisibleCount(invoicePageSize === 'all' ? 999999 : (typeof invoicePageSize === 'number' ? invoicePageSize : 25));
  }, [search, statusFilter, signedCopyFilter, datePreset, customDateStart, customDateEnd, companyEntity, invoicePageSize]);

  useEffect(() => {
    setPurchasePage(1);
  }, [purchaseSearch, purchaseDatePreset, customPurchaseDateStart, customPurchaseDateEnd, purchaseFilters]);

  const fetchDigitalChallans = async () => {
    setLoadingChallans(true);
    try {
      const res = await api.getFabricChallans();
      if (res && res.success && Array.isArray(res.data)) {
        setDigitalChallans(res.data);
      } else if (Array.isArray(res)) {
        setDigitalChallans(res);
      }
    } catch (e) {
      console.warn('Failed to load Digital Print Challans:', e);
    } finally {
      setLoadingChallans(false);
    }
  };

  useEffect(() => {
    if (!isCorporateEntity && activeTab === 'challans' && department !== 'stitching') {
      fetchDigitalChallans();
    }
  }, [activeTab, department, isCorporateEntity]);

  const [viewInvoiceModal, setViewInvoiceModal] = useState(null);
  const [pdfDuplicateModal, setPdfDuplicateModal] = useState(null); // { inv } when open
  const [pdfDuplicateChecked, setPdfDuplicateChecked] = useState(false);
  const [pdfDownloading, setPdfDownloading] = useState(false);
  const [printingInvoiceId, setPrintingInvoiceId] = useState(null);
  const [previewImageModal, setPreviewImageModal] = useState(null);

  const openPdfDialog = (inv) => {
    setPdfDuplicateChecked(true);
    setPdfDuplicateModal(inv);
  };

  const handleConfirmDownloadPdf = async () => {
    if (!pdfDuplicateModal) return;
    setPdfDownloading(true);
    try {
      await api.downloadInvoicePdf(pdfDuplicateModal._id, pdfDuplicateModal.invoiceNo, pdfDuplicateChecked);
    } catch (e) {
      alert('Failed to download PDF: ' + e.message);
    } finally {
      setPdfDownloading(false);
      setPdfDuplicateModal(null);
    }
  };


  // Filtered Customers & Items with ERP Column Sorting
  const filteredCustomers = useMemo(() => {
    const list = Array.isArray(customers) ? [...customers] : [];
    let result = list;
    if (customerSearch) {
      const q = customerSearch.toLowerCase();
      result = list.filter(c =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.businessName || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.gstin || '').toLowerCase().includes(q)
      );
    }
    if (customerSortState?.columnKey && customerSortState?.order) {
      const { columnKey, order } = customerSortState;
      result.sort((a, b) => {
        let valA = '';
        let valB = '';
        if (columnKey === 'name') {
          valA = (a.name || '').toLowerCase();
          valB = (b.name || '').toLowerCase();
        } else if (columnKey === 'businessName') {
          valA = (a.businessName || '').toLowerCase();
          valB = (b.businessName || '').toLowerCase();
        } else if (columnKey === 'phone') {
          valA = (a.phone || '').toLowerCase();
          valB = (b.phone || '').toLowerCase();
        } else if (columnKey === 'gstin') {
          valA = (a.gstin || '').toLowerCase();
          valB = (b.gstin || '').toLowerCase();
        } else if (columnKey === 'state') {
          valA = (a.state || a.billingAddress || '').toLowerCase();
          valB = (b.state || b.billingAddress || '').toLowerCase();
        }
        return order === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      });
    }
    return result;
  }, [customers, customerSearch, customerSortState]);

  const filteredVendors = useMemo(() => {
    const list = Array.isArray(vendorsList) ? [...vendorsList] : [];
    let result = list;
    if (vendorSearch && vendorSearch.trim()) {
      const q = vendorSearch.toLowerCase().trim();
      result = list.filter(v =>
        (v.name || '').toLowerCase().includes(q) ||
        (v.businessName || '').toLowerCase().includes(q) ||
        (v.phone || '').toLowerCase().includes(q) ||
        (v.gstin || '').toLowerCase().includes(q) ||
        (v.email || '').toLowerCase().includes(q)
      );
    }
    if (vendorSortState?.columnKey && vendorSortState?.order) {
      const { columnKey, order } = vendorSortState;
      result.sort((a, b) => {
        let valA = '';
        let valB = '';
        if (columnKey === 'name') {
          valA = (a.name || a.businessName || '').toLowerCase();
          valB = (b.name || b.businessName || '').toLowerCase();
        } else if (columnKey === 'businessName') {
          valA = (a.businessName || '').toLowerCase();
          valB = (b.businessName || '').toLowerCase();
        } else if (columnKey === 'phone') {
          valA = (a.phone || '').toLowerCase();
          valB = (b.phone || '').toLowerCase();
        } else if (columnKey === 'gstin') {
          valA = (a.gstin || '').toLowerCase();
          valB = (b.gstin || '').toLowerCase();
        } else if (columnKey === 'state') {
          valA = (a.state || a.billingAddress || '').toLowerCase();
          valB = (b.state || b.billingAddress || '').toLowerCase();
        }
        return order === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      });
    }
    return result;
  }, [vendorsList, vendorSearch, vendorSortState]);

  const filteredItems = useMemo(() => {
    const list = Array.isArray(itemsList) ? [...itemsList] : [];
    let result = list;
    if (itemSearch) {
      const q = itemSearch.toLowerCase();
      result = list.filter(i =>
        (i.itemName || '').toLowerCase().includes(q) ||
        (i.hsnCode || '').toLowerCase().includes(q) ||
        (i.category || '').toLowerCase().includes(q)
      );
    }
    if (itemSortState?.columnKey && itemSortState?.order) {
      const { columnKey, order } = itemSortState;
      result.sort((a, b) => {
        if (columnKey === 'name') {
          const valA = (a.itemName || '').toLowerCase();
          const valB = (b.itemName || '').toLowerCase();
          return order === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        } else if (columnKey === 'category') {
          const valA = (a.category || '').toLowerCase();
          const valB = (b.category || '').toLowerCase();
          return order === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        } else if (columnKey === 'hsnCode') {
          const valA = (a.hsnCode || '').toLowerCase();
          const valB = (b.hsnCode || '').toLowerCase();
          return order === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        } else if (columnKey === 'taxRate') {
          const numA = Number(a.taxRate || 0);
          const numB = Number(b.taxRate || 0);
          return order === 'asc' ? numA - numB : numB - numA;
        } else if (columnKey === 'unitPrice') {
          const numA = Number(a.unitPrice || 0);
          const numB = Number(b.unitPrice || 0);
          return order === 'asc' ? numA - numB : numB - numA;
        }
        return 0;
      });
    }
    return result;
  }, [itemsList, itemSearch, itemSortState]);

  // Delete Customer
  const handleDeleteCustomer = async (id, name) => {
    const ok = await triggerEliteConfirm({
      title: 'Delete Customer',
      message: `Are you sure you want to delete customer "${name}"?`,
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!ok) return;
    try {
      const delRes = await api.deleteBillingCustomer(id);
      if (delRes?.requiresApproval) {
        triggerPushNotification('Sent for Approval ⏳', `Delete request for "${name}" sent for Admin approval.`, 'info');
        return;
      }
      setCustomers(prev => prev.filter(c => c._id !== id));
      triggerPushNotification('🗑️ Customer Deleted', `Customer "${name}" deleted.`, 'info');
    } catch (err) {
      alert(err.message || 'Failed to delete customer');
    }
  };

  // Delete Vendor
  const handleDeleteVendor = async (id, name) => {
    const ok = await triggerEliteConfirm({
      title: 'Delete Vendor',
      message: `Are you sure you want to delete vendor "${name}"?`,
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!ok) return;
    try {
      const delRes = await api.deleteBillingVendor(id);
      if (delRes?.requiresApproval) {
        triggerPushNotification('Sent for Approval ⏳', `Delete request for "${name}" sent for Admin approval.`, 'info');
        return;
      }
      setVendorsList(prev => prev.filter(v => (v._id || v.id) !== id));
      triggerPushNotification('🗑️ Vendor Deleted', `Vendor "${name}" deleted.`, 'info');
    } catch (err) {
      alert(err.message || 'Failed to delete vendor');
    }
  };

  // Delete Item
  const handleDeleteItem = async (id, name) => {
    const ok = await triggerEliteConfirm({
      title: 'Delete Product',
      message: `Are you sure you want to delete product "${name}"?`,
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!ok) return;
    try {
      const delRes = await api.deleteBillingItem(id);
      if (delRes?.requiresApproval) {
        triggerPushNotification('Sent for Approval ⏳', `Delete request for "${name}" sent for Admin approval.`, 'info');
        return;
      }
      setItemsList(prev => prev.filter(i => i._id !== id));
      triggerPushNotification('🗑️ Product Deleted', `Product "${name}" deleted.`, 'info');
    } catch (err) {
      alert(err.message || 'Failed to delete product');
    }
  };

  // Modal State for Payments
  const [paymentModalInvoice, setPaymentModalInvoice] = useState(null);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [submittingPay, setSubmittingPay] = useState(false);

  // Pincode lookup loading states
  const [pincodeLoadingCust, setPincodeLoadingCust] = useState(false);
  const [pincodeLoadingVendor, setPincodeLoadingVendor] = useState(false);
  const [pincodeLoadingInvoice, setPincodeLoadingInvoice] = useState(false);
  const [pincodeLoadingPurchase, setPincodeLoadingPurchase] = useState(false);

  // New Customer Modal State
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState(null);
  const [custForm, setCustForm] = useState({
    name: '', businessName: '', phone: '', email: '', gstin: '', billingAddress: '', pincode: '', city: '', state: 'Gujarat', stateCode: '24', country: 'India'
  });

  // New Vendor Modal State
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [editingVendorId, setEditingVendorId] = useState(null);
  const [vendorForm, setVendorForm] = useState({
    name: '', businessName: '', phone: '', email: '', gstin: '', billingAddress: '', pincode: '', city: '', state: 'Gujarat', stateCode: '24', country: 'India', vendorType: 'General Supplier'
  });

  // New Item Modal State
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [itemForm, setItemForm] = useState(() => ({
    itemName: '',
    hsnCode: isCorporateEntity ? '' : department === 'stitching' ? '6204' : '998821',
    unitPrice: '',
    unit: isCorporateEntity ? 'Pcs' : 'Meters',
    taxRate: 5,
    category: isCorporateEntity ? 'Garments & Apparel' : department === 'stitching' ? 'Stitching Services' : 'Printing Services',
    isActive: true
  }));

  // Modal dismiss listener on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (previewImageModal) setPreviewImageModal(null);
        else if (pdfDuplicateModal) setPdfDuplicateModal(null);
        else if (viewInvoiceModal) setViewInvoiceModal(null);
        else if (viewPurchaseModal) setViewPurchaseModal(null);
        else if (showPurchaseModal) {
          const isDirty = Boolean(
            purchaseForm.vendorName ||
            purchaseForm.billNo ||
            (purchaseForm.items && purchaseForm.items.some(i => i.itemName || i.qty || i.unitPrice))
          );
          if (isDirty) {
            if (window.confirm('You have unsaved changes in this purchase bill. Are you sure you want to discard them?')) {
              setShowPurchaseModal(false);
            }
          } else {
            setShowPurchaseModal(false);
          }
        }
        else if (paymentModalInvoice) setPaymentModalInvoice(null);
        else if (showLedgerModal) setShowLedgerModal(false);
        else if (showCustomerModal) setShowCustomerModal(false);
        else if (showVendorModal) setShowVendorModal(false);
        else if (showItemModal) setShowItemModal(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImageModal, pdfDuplicateModal, viewInvoiceModal, viewPurchaseModal, showPurchaseModal, paymentModalInvoice, showLedgerModal, showCustomerModal, showVendorModal, showItemModal]);

  // ── INVOICE EDITOR STATE (myBillBook style) ──────────────────────────────
  const [editingInvoiceId, setEditingInvoiceId] = useState(null);
  const [invoiceForm, setInvoiceForm] = useState(() => ({
    issuingCompany: companyEntity,
    invoiceNo: getDefaultInvoicePrefix(companyEntity),
    invoiceSeq: 1001,
    ourChallanNo: '',
    invoiceDate: new Date().toISOString().split('T')[0],
    dueDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    customer: {
      customerId: '',
      name: '',
      businessName: '',
      phone: '',
      email: '',
      gstin: '',
      billingAddress: '',
      shippingAddress: '',
      pincode: '',
      city: '',
      state: 'Gujarat',
      stateCode: '24',
      country: 'India'
    },
    items: isCorporateEntity ? [
      { itemName: '', hsnCode: '', qty: 1, unit: 'Pcs', unitPrice: 0, discountPct: 0, taxRate: 5, totalAmount: 0 }
    ] : [
      { itemName: 'Digital Printing Service (Fabric)', hsnCode: '998821', qty: 100, unit: 'Meters', unitPrice: 45, discountPct: 0, taxRate: 5, butterPaper: false, jobNo: '', lotNo: '', partyChallan: '', ourChallanNo: '', imageUrl: '', totalAmount: 4500 }
    ],
    isButterPaperUsed: false,
    enableRoundOff: true,
    enableTds: true,
    tdsSection: '194C',
    tdsRate: 2,
    _tdsPreset: '194C_2',
    tdsAmount: 0,
    manualTdsAmount: undefined,
    discountType: 'flat',
    discountValue: 0,
    taxType: 'CGST_SGST', // 'CGST_SGST' or 'IGST'
    paidAmount: 0,
    notes: `Thank you for doing business with ${companyEntity}!`,
    terms: 'Payment due within 30 days from invoice date. Subject to Surat jurisdiction.'
  }));

  const isCorporateInvoice = ['Sobise', 'Elite Edition', 'Elite Fabtex', 'Elite Online', 'Ethno wear', 'Yamunaji'].includes(invoiceForm.issuingCompany || companyEntity);

  // Synchronize invoice issuingCompany & next invoice number whenever active companyEntity changes
  useEffect(() => {
    if (!editingInvoiceId) {
      setInvoiceForm(f => ({
        ...f,
        issuingCompany: companyEntity,
        notes: `Thank you for doing business with ${companyEntity}!`
      }));
      api.getNextInvoiceNo(companyEntity).then(nextRes => {
        if (nextRes?.invoiceNo) {
          setInvoiceForm(f => ({
            ...f,
            issuingCompany: companyEntity,
            invoiceNo: nextRes.invoiceNo,
            invoiceSeq: nextRes.nextSeq || 1001
          }));
        }
      }).catch(() => { });
    }
  }, [companyEntity, editingInvoiceId]);

  // ── Debounced Search to Prevent Request Flooding ───────────────────────────
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(handler);
  }, [search]);

  // ── Fetch Master Data (Customers, Items, Vendors) ──────────────────────────
  const fetchMasterData = async (targetCompany = (invoiceForm?.issuingCompany || companyEntity)) => {
    try {
      const target = normalizeCompanyEntity(targetCompany || companyEntity);
      const [cRes, itemRes, vRes] = await Promise.all([
        api.getBillingCustomers(target),
        api.getBillingItems(target),
        api.getBillingVendors(target).catch(err => {
          console.warn('Billing vendors load warning:', err);
          return { data: [] };
        })
      ]);

      if (cRes?.data) setCustomers(Array.isArray(cRes.data) ? cRes.data : []);
      if (itemRes?.data) setItemsList(Array.isArray(itemRes.data) ? itemRes.data : []);
      if (vRes) {
        const rawVendors = Array.isArray(vRes.data) ? vRes.data : (Array.isArray(vRes) ? vRes : []);
        const seenVendorKeys = new Set();
        const vData = rawVendors.filter(v => {
          const key = `${String(v.businessName || v.name || '').trim().toLowerCase()}::${String(v.gstin || '').trim().toUpperCase()}`;
          if (!key || key === '::') return true;
          if (seenVendorKeys.has(key)) return false;
          seenVendorKeys.add(key);
          return true;
        });
        setVendorsList(vData);
      }
    } catch (err) {
      console.warn('Billing master data load warning:', err);
    }
  };

  // ── Fetch Invoices & Dashboard Stats ──────────────────────────────────────
  const fetchInvoicesAndStats = async (isSilent = false) => {
    const isDefaultInvQuery = !String(debouncedSearch || '').trim() && (!statusFilter || statusFilter === 'ALL' || statusFilter === 'all');
    const invCacheKey = `billing_inv:${getActiveCacheUserId() || 'anon'}:${companyEntity || 'edp'}`;
    let hadWarmInv = false;
    if (!isSilent && isDefaultInvQuery) {
      const cachedInv = await loadModuleCache(invCacheKey);
      if (cachedInv && Array.isArray(cachedInv.invoices)) {
        if (cachedInv.stats) setStats(cachedInv.stats);
        setInvoices(cachedInv.invoices);
        hadWarmInv = true;
      }
    }
    if (!isSilent && !hadWarmInv) setLoading(true);
    setError('');
    try {
      const [sRes, iRes] = await Promise.all([
        api.getBillingDashboardStats(companyEntity),
        api.getBillingInvoices({ companyEntity, search: debouncedSearch, paymentStatus: statusFilter })
      ]);

      if (sRes?.data) setStats(sRes.data);
      const nextInvoices = iRes?.data ? (Array.isArray(iRes.data) ? iRes.data : []) : null;
      if (nextInvoices !== null) setInvoices(nextInvoices);
      if (isDefaultInvQuery && nextInvoices !== null) {
        saveModuleCache(invCacheKey, {
          stats: sRes?.data || null,
          invoices: nextInvoices
        });
      }
    } catch (err) {
      if (!isSilent) setError(err.message || 'Failed to load billing invoices');
    } finally {
      if (!isSilent) setLoading(false);
    }
  };

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      await Promise.all([
        fetchInvoicesAndStats(true),
        fetchMasterData(),
        fetchPurchases()
      ]);
    } catch (err) {
      setError(err.message || 'Failed to load billing data');
    } finally {
      setLoading(false);
    }
  };

  const fetchInvoices = fetchInvoicesAndStats;

  // Master data only needs to be fetched on companyEntity change
  useEffect(() => {
    fetchMasterData();
  }, [companyEntity]);

  // Handle chat card deep-links ("Open ->") to jump directly to exact sub-tab & record modal
  useEffect(() => {
    let cancelled = false;
    const applyDeepLink = async (dl) => {
      if (!dl || cancelled) return;
      const targetEntity = normalizeDeepLinkEntity(dl.companyEntity);
      if (targetEntity && normalizeDeepLinkEntity(companyEntity) !== targetEntity) return;

      const targetSubTab = dl.subTab || (dl.docType === 'purchase' ? 'purchase' : (dl.docType === 'challan' || dl.docType === 'delivery_challan') ? 'challans' : 'invoices');
      setActiveTab(targetSubTab);

      if (targetSubTab === 'create') {
        clearBillingDeepLink(dl.docId || dl.docNumber);
        return;
      }

      if (targetSubTab === 'challans') {
        // Leave pending deep-link for child CorporateDeliveryChallanPanel / FabricInventoryPanel to open/filter
        return;
      }

      if (targetSubTab === 'invoices') {
        setDatePreset('all');
        if (dl.docNumber) setSearch(String(dl.docNumber));
        if (dl.doc && dl.doc._id) {
          setViewInvoiceModal(dl.doc);
          clearBillingDeepLink(dl.docId || dl.docNumber);
          return;
        }
        if (dl.docId) {
          try {
            const res = await api.getBillingInvoiceById(dl.docId);
            const inv = res?.data || res;
            if (!cancelled && inv && inv._id) {
              setViewInvoiceModal(inv);
            }
          } catch (_) {}
        }
        clearBillingDeepLink(dl.docId || dl.docNumber);
        return;
      }

      if (targetSubTab === 'purchase') {
        setPurchaseDatePreset('all');
        if (dl.docNumber) setPurchaseSearch(String(dl.docNumber));
        if (dl.doc && (dl.doc._id || dl.doc.id)) {
          setViewPurchaseModal(dl.doc);
          clearBillingDeepLink(dl.docId || dl.docNumber);
          return;
        }
        if (dl.docId) {
          try {
            const res = await api.resolveSignedDocument('purchase', dl.docId);
            if (!cancelled && res?.doc) {
              setViewPurchaseModal(res.doc);
            }
          } catch (_) {}
        }
        clearBillingDeepLink(dl.docId || dl.docNumber);
      }
    };

    const initialDl = peekBillingDeepLink();
    if (initialDl) applyDeepLink(initialDl);

    const onDeepLink = (e) => applyDeepLink(e?.detail || peekBillingDeepLink());
    window.addEventListener(BILLING_DEEPLINK_EVENT, onDeepLink);
    return () => {
      cancelled = true;
      window.removeEventListener(BILLING_DEEPLINK_EVENT, onDeepLink);
    };
  }, [companyEntity]);

  // When activeTab switches to 'create', ensure master data matches the selected issuing company
  useEffect(() => {
    if (activeTab === 'create' && invoiceForm.issuingCompany) {
      fetchMasterData(invoiceForm.issuingCompany);
    }
  }, [activeTab]);

  // Invoices & Stats fetch on debouncedSearch, statusFilter, or companyEntity
  useEffect(() => {
    fetchInvoicesAndStats(false);
  }, [debouncedSearch, statusFilter, companyEntity]);

  useEffect(() => {
    const BILLING_ENTITIES = new Set(['all', 'billing', 'invoice', 'purchase', 'expense', 'payment', 'vendor', 'customer', 'voucher', 'challan', 'party']);
    const handleBillingDataRefresh = (e) => {
      const d = e?.detail;
      const src = typeof d === 'string' ? d : (d?.entity || d?.source);
      if (src && !BILLING_ENTITIES.has(String(src).toLowerCase())) return;
      fetchInvoicesAndStats(true);
    };
    window.addEventListener('elite-data-refresh', handleBillingDataRefresh);
    return () => window.removeEventListener('elite-data-refresh', handleBillingDataRefresh);
  }, [debouncedSearch, statusFilter, companyEntity]);

  // Auto-populate Invoice from Challan with Saved Customer Auto-Selection & Multi-Challan Merging
  const loadInvoiceFromChallan = async (chInput) => {
    if (!chInput) return;
    try {
      const challanList = Array.isArray(chInput) ? chInput : [chInput];
      if (challanList.length === 0) return;

      // STRICT GUARD: Cannot bill already billed challans
      const alreadyBilled = challanList.filter(c => c && (c.status === 'INVOICED' || c.billingStatus === 'INVOICED' || c.isBilled || Boolean(c.invoiceNo)));
      if (alreadyBilled.length > 0) {
        const details = alreadyBilled.map(c => `Challan #${c.challanNo}${c.invoiceNo ? ` (Invoice #${c.invoiceNo})` : ''}`).join(', ');
        triggerEliteAlert('Already Invoiced', `Cannot generate bill: The following challan(s) are already billed:\n${details}\n\nA delivery challan cannot be billed a 2nd time.`, 'error');
        return;
      }


      // 1. FLEXIBLE SAME-CUSTOMER VALIDATION CHECK
      const normalizeKey = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const customerKeys = new Set(challanList.map(c => typeof c === 'string' ? '' : normalizeKey(c.billTo || c.partyName)).filter(Boolean));
      const partyNameKeys = new Set(challanList.map(c => typeof c === 'string' ? '' : normalizeKey(c.partyName || c.billTo)).filter(Boolean));

      if (customerKeys.size > 1 && partyNameKeys.size > 1) {
        const partyList = [...new Set(challanList.map(c => typeof c === 'string' ? c : (c.billTo || c.partyName)).filter(Boolean))].join(', ');
        triggerEliteAlert('Customer Mismatch', `Cannot merge Challans from different customers. Selected Challans belong to multiple customers: ${partyList}`, 'error');
        return;
      }

      // 2. Call backend merge endpoint for complete aggregation & customer resolution
      const challanIds = challanList.map(c => (typeof c === 'string' ? c : (c._id || c.id))).filter(Boolean);
      const mergeRes = await api.mergeChallansToInvoice(challanIds);

      if (!mergeRes || !mergeRes.success || !mergeRes.data) {
        throw new Error(mergeRes?.error || 'Failed to merge selected Challans.');
      }

      const { customer: custData, items: mergedItems, linkedChallanIds, linkedChallanNos, deliveryBy: mergeDeliveryBy } = mergeRes.data;

      // Add isLocked flag to ensure MTR fields are read-only
      const lockedItems = (mergedItems || []).map(it => ({
        ...it,
        isLocked: true
      }));

      const nextRes = await api.getNextInvoiceNo(companyEntity);
      const cfg = await api.getPrintConfig().catch(() => ({}));
      const dueDays = cfg?.paymentDueDays || 30;
      const termsStr = cfg?.companyTerms || 'Payment due within 30 days from invoice date. Subject to Surat jurisdiction.';
      const challanTagStr = (linkedChallanNos || []).join(', ');

      setInvoiceForm({
        invoiceNo: nextRes.invoiceNo || 'EDP/26-27/1001',
        invoiceSeq: nextRes.nextSeq || 1001,
        ourChallanNo: challanTagStr,
        deliveryBy: mergeDeliveryBy || '',
        linkedChallanIds: linkedChallanIds || [],
        linkedChallanNos: linkedChallanNos || [],
        invoiceDate: new Date().toISOString().split('T')[0],
        dueDate: new Date(Date.now() + dueDays * 86400000).toISOString().split('T')[0],
        customer: custData,
        items: lockedItems,
        isButterPaperUsed: false,
        enableRoundOff: true,
        enableTds: true,
        tdsSection: '194C',
        tdsRate: 2,
        _tdsPreset: '194C_2',
        tdsAmount: 0,
        manualTdsAmount: undefined,
        discountType: 'flat',
        discountValue: 0,
        taxType: custData.stateCode && custData.stateCode !== '24' ? 'IGST' : 'CGST_SGST',
        paidAmount: 0,
        notes: `Auto-generated from Delivery Challan(s): #${challanTagStr}`,
        terms: termsStr
      });

      setEditingInvoiceId(null);
      setActiveTab('create');
      triggerPushNotification('Challans Merged 🚚', `${challanList.length} Delivery Challan(s) successfully imported into Invoice Generator.`, 'success');
    } catch (e) {
      console.error('Error loading invoice from challan:', e);
      triggerEliteAlert('Import Error', e.message || 'Failed to import Challan(s)', 'error');
    }
  };

  useEffect(() => {
    if (initialChallanData) {
      if (initialChallanData.isJobCardChallan) {
        setActiveTab('challans');
        setTimeout(() => {
          window.dispatchEvent(new CustomEvent('open-new-challan', { detail: initialChallanData }));
        }, 100);
      } else {
        loadInvoiceFromChallan(initialChallanData);
      }
    }
  }, [initialChallanData]);

  // Load next invoice number when opening create tab
  const handleOpenCreateTab = async (invoiceToEdit = null) => {
    if (invoiceToEdit) {
      setEditingInvoiceId(invoiceToEdit._id);
      const cleanedItems = (invoiceToEdit.items || []).map(it => {
        let hsn = it.hsnCode;
        if (!hsn || hsn === '5407') {
          const matched = itemsList.find(cat => cat.itemName.trim().toLowerCase() === (it.itemName || '').trim().toLowerCase());
          hsn = matched?.hsnCode || '998821';
        }
        return { ...it, hsnCode: hsn };
      });
      setInvoiceForm({
        ...invoiceToEdit,
        enableTds: !!invoiceToEdit.enableTds,
        tdsSection: invoiceToEdit.tdsSection || '194C',
        tdsRate: invoiceToEdit.tdsRate != null ? Number(invoiceToEdit.tdsRate) : 2,
        _tdsPreset: (invoiceToEdit.tdsSection === '194C' && Number(invoiceToEdit.tdsRate) === 1) ? '194C_1' : (invoiceToEdit.tdsSection === '194C' ? '194C_2' : undefined),
        tdsAmount: invoiceToEdit.tdsAmount || 0,
        manualTdsAmount: invoiceToEdit.tdsAmount != null ? invoiceToEdit.tdsAmount : undefined,
        items: cleanedItems,
        invoiceDate: invoiceToEdit.invoiceDate ? invoiceToEdit.invoiceDate.split('T')[0] : '',
        dueDate: invoiceToEdit.dueDate ? invoiceToEdit.dueDate.split('T')[0] : ''
      });
      setActiveTab('create');
    } else {
      setEditingInvoiceId(null);
      try {
        const nextRes = await api.getNextInvoiceNo(companyEntity);
        const cfg = await api.getPrintConfig().catch(() => ({}));
        const dueDays = cfg?.paymentDueDays || 30;
        const termsStr = cfg?.companyTerms || 'Payment due within 30 days from invoice date. Subject to Surat jurisdiction.';

        setInvoiceForm({
          issuingCompany: companyEntity,
          invoiceNo: nextRes?.invoiceNo || getDefaultInvoicePrefix(companyEntity),
          invoiceSeq: nextRes?.nextSeq || 1001,
          invoiceDate: new Date().toISOString().split('T')[0],
          dueDate: new Date(Date.now() + dueDays * 86400000).toISOString().split('T')[0],
          customer: customers[0] ? { ...customers[0] } : {
            customerId: '', name: 'Walk-in Client', businessName: '', phone: '', email: '', gstin: '', billingAddress: '', pincode: '', city: '', state: 'Gujarat', stateCode: '24', country: 'India'
          },
          items: isCorporateEntity ? [
            { itemName: '', hsnCode: '', qty: 1, unit: 'Pcs', unitPrice: 0, discountPct: 0, taxRate: 5, totalAmount: 0 }
          ] : [
            { itemName: 'Digital Printing Service (Fabric)', hsnCode: '998821', qty: 100, unit: 'Meters', unitPrice: 45, discountPct: 0, taxRate: 5, butterPaper: false, totalAmount: 4500 }
          ],
          isButterPaperUsed: false,
          enableRoundOff: true,
          enableTds: true,
          tdsSection: '194C',
          tdsRate: 2,
          _tdsPreset: '194C_2',
          tdsAmount: 0,
          manualTdsAmount: undefined,
          discountType: 'flat',
          discountValue: 0,
          taxType: 'CGST_SGST',
          paidAmount: 0,
          notes: `Thank you for doing business with ${companyEntity}!`,
          terms: termsStr
        });
        setActiveTab('create');
      } catch (err) {
        console.error('Failed to get next invoice number:', err);
      }
    }
  };

  // Standardized Invoice Clone Workflow (Line items duplicated, dates & status reset, quantity focused)
  const handleCloneInvoice = async (invoiceToClone) => {
    try {
      const cloned = cloneDocumentPayload(invoiceToClone, 'invoice');
      if (!cloned) return;

      let nextNo = '';
      try {
        const nextRes = await api.getNextInvoiceNo(companyEntity);
        if (nextRes?.invoiceNo) nextNo = nextRes.invoiceNo;
      } catch (err) { }

      if (!nextNo) {
        nextNo = `DRAFT-INV-${Date.now().toString().slice(-4)}`;
      }

      cloned.invoiceNo = nextNo;
      setEditingInvoiceId(null);
      setInvoiceForm(cloned);
      setActiveTab('create');

      triggerPushNotification('Invoice Cloned 📋', `Cloned #${invoiceToClone.invoiceNo || 'original'} into new draft #${nextNo}. Quantity field focused.`, 'info');
      focusPrimaryQuantityInput('[data-primary-qty="true"]', 200);
    } catch (err) {
      console.error('Failed to clone invoice:', err);
    }
  };

  // ── REAL-TIME INVOICE CALCULATIONS ──────────────────────────────────────
  const calculatedInvoice = useMemo(() => {
    let subtotal = 0;
    const updatedItems = invoiceForm.items.map(it => {
      const qty = Math.max(0, parseFloat(it.qty) || 0);
      const basePrice = Math.max(0, parseFloat(it.unitPrice) || 0);
      const effectivePrice = basePrice + (it.butterPaper ? 3 : 0);
      const discPct = Math.min(100, Math.max(0, parseFloat(it.discountPct) || 0));
      const baseTotal = qty * effectivePrice;
      const discAmt = (baseTotal * discPct) / 100;
      const itemTotal = Math.max(0, baseTotal - discAmt);
      subtotal += itemTotal;
      return {
        ...it,
        qty,
        unitPrice: basePrice,
        discountPct: discPct,
        effectivePrice,
        discountAmt: discAmt,
        totalAmount: itemTotal
      };
    });

    const discVal = Math.max(0, parseFloat(invoiceForm.discountValue) || 0);
    let discountTotal = 0;
    if (invoiceForm.discountType === 'percentage') {
      const clampedPct = Math.min(100, discVal);
      discountTotal = (subtotal * clampedPct) / 100;
    } else {
      discountTotal = Math.min(subtotal, discVal);
    }

    const netSubtotal = Math.max(0, subtotal - discountTotal);

    // Calculate Tax based on items individual tax rates or 5% default
    const totalTax = updatedItems.reduce((sum, i) => {
      const taxable = i.totalAmount || 0;
      const rate = parseFloat(i.taxRate !== undefined && i.taxRate !== null ? i.taxRate : 5);
      return sum + (taxable * rate / 100);
    }, 0);

    // Mandatory Half-Up Rupee Rounding: decimal >= .50 -> +1, decimal < .50 -> drop decimal
    const roundHalfUpRupee = (val) => {
      const totalPaise = Math.round((Number(val) || 0) * 100);
      const whole = Math.floor(totalPaise / 100);
      const paise = totalPaise - whole * 100;
      return paise >= 50 ? whole + 1 : whole;
    };

    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;

    if (invoiceForm.taxType === 'IGST') {
      igstAmount = Math.round(totalTax * 100) / 100;
    } else {
      cgstAmount = Math.round((totalTax / 2) * 100) / 100;
      sgstAmount = Math.round((totalTax / 2) * 100) / 100;
    }
    const displayTotalTax = invoiceForm.taxType === 'IGST'
      ? igstAmount
      : parseFloat((cgstAmount + sgstAmount).toFixed(2));

    const rawGrandTotal = parseFloat((netSubtotal + displayTotalTax).toFixed(2));
    let grandTotal = roundHalfUpRupee(rawGrandTotal);
    let roundOff = parseFloat((grandTotal - rawGrandTotal).toFixed(2));

    // Mandatory Round Off (only respects explicit manual override if entered)
    if (invoiceForm.manualRoundOff !== undefined && invoiceForm.manualRoundOff !== '') {
      roundOff = parseFloat(invoiceForm.manualRoundOff) || 0;
      grandTotal = parseFloat((rawGrandTotal + roundOff).toFixed(2));
    }

    // TDS (Tax Deducted at Source) Calculation — Mandatory Half-Up Whole Rupee Rounding (>= .50 -> +1)
    let tdsAmount = 0;
    if (invoiceForm.enableTds) {
      if (invoiceForm.manualTdsAmount !== undefined && invoiceForm.manualTdsAmount !== '') {
        tdsAmount = roundHalfUpRupee(parseFloat(invoiceForm.manualTdsAmount) || 0);
      } else {
        const rate = parseFloat(invoiceForm.tdsRate) || 0;
        tdsAmount = roundHalfUpRupee((netSubtotal * rate) / 100);
      }
    }

    const paid = parseFloat(invoiceForm.paidAmount) || 0;
    const balanceDue = Math.max(0, parseFloat((grandTotal - tdsAmount - paid).toFixed(2)));

    return {
      items: updatedItems,
      subtotal: parseFloat(subtotal.toFixed(2)),
      discountTotal: parseFloat(discountTotal.toFixed(2)),
      netSubtotal: parseFloat(netSubtotal.toFixed(2)),
      cgstAmount: parseFloat(cgstAmount.toFixed(2)),
      sgstAmount: parseFloat(sgstAmount.toFixed(2)),
      igstAmount: parseFloat(igstAmount.toFixed(2)),
      totalTax: displayTotalTax,
      roundOff,
      rawGrandTotal: parseFloat(rawGrandTotal.toFixed(2)),
      grandTotal,
      tdsAmount,
      balanceDue: parseFloat(balanceDue.toFixed(2))
    };
  }, [
    invoiceForm.items,
    invoiceForm.isButterPaperUsed,
    invoiceForm.enableRoundOff,
    invoiceForm.manualRoundOff,
    invoiceForm.enableTds,
    invoiceForm.tdsSection,
    invoiceForm.tdsRate,
    invoiceForm.manualTdsAmount,
    invoiceForm.discountType,
    invoiceForm.discountValue,
    invoiceForm.taxType,
    invoiceForm.paidAmount
  ]);

  // Handle Dynamic Line Item Change with HSN Auto-Sync
  const handleItemChange = async (index, field, value) => {
    const newItems = [...invoiceForm.items];
    newItems[index][field] = value;

    // If item selected from dropdown or typed, fill default metadata
    if (field === 'itemName') {
      const matched = itemsList.find(i => i.itemName.trim().toLowerCase() === value.trim().toLowerCase());
      if (matched) {
        newItems[index].hsnCode = matched.hsnCode || '998821';
        newItems[index].unitPrice = matched.unitPrice != null ? matched.unitPrice : newItems[index].unitPrice;
        newItems[index].unit = matched.unit || 'Meters';
        newItems[index].taxRate = matched.taxRate != null ? matched.taxRate : 5;
      }
    }

    // Failsafe: if HSN is 5407 or empty, correct to product catalog HSN or 998821
    if (newItems[index].hsnCode === '5407' || !newItems[index].hsnCode) {
      const matched = itemsList.find(i => i.itemName.trim().toLowerCase() === (newItems[index].itemName || '').trim().toLowerCase());
      newItems[index].hsnCode = matched?.hsnCode || '998821';
    }

    // HSN Code Change Auto-Sync to Saved Product
    if (field === 'hsnCode' && newItems[index].itemName) {
      const matched = itemsList.find(i => i.itemName.trim().toLowerCase() === newItems[index].itemName.trim().toLowerCase());
      if (matched && matched._id) {
        try {
          await api.updateBillingItem(matched._id, { ...matched, hsnCode: value });
          setItemsList(prev => prev.map(i => i._id === matched._id ? { ...i, hsnCode: value } : i));
        } catch (e) {
          console.warn('HSN sync error:', e);
        }
      }
    }

    setInvoiceForm(prev => ({ ...prev, items: newItems }));
  };

  const handleAddItemRow = () => {
    setInvoiceForm(prev => {
      const inheritedTaxRate = prev.gstRate !== undefined && prev.gstRate !== null
        ? parseFloat(prev.gstRate)
        : parseFloat(prev.items?.[0]?.taxRate ?? 5);
      return {
        ...prev,
        items: [
          ...prev.items,
          isCorporateEntity ? {
            itemName: '',
            hsnCode: '',
            qty: 1,
            unit: 'Pcs',
            unitPrice: 0,
            discountPct: 0,
            taxRate: isNaN(inheritedTaxRate) ? 5 : inheritedTaxRate,
            totalAmount: 0
          } : {
            itemName: '',
            hsnCode: '998821',
            qty: 1,
            unit: 'Meters',
            unitPrice: 0,
            discountPct: 0,
            taxRate: isNaN(inheritedTaxRate) ? 5 : inheritedTaxRate,
            butterPaper: false,
            totalAmount: 0
          }
        ]
      };
    });
  };

  const handleRemoveItemRow = (index) => {
    if (invoiceForm.items.length === 1) return;
    setInvoiceForm(prev => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index)
    }));
  };

  const handleResyncMetersFromChallans = async () => {
    try {
      const [resChallans, resJobs] = await Promise.all([
        api.getFabricChallans(),
        api.getJobCards().catch(() => ({ data: [] }))
      ]);
      const allChallans = Array.isArray(resChallans) ? resChallans : (resChallans?.data || []);
      const allJobs = Array.isArray(resJobs) ? resJobs : (resJobs?.data || []);

      let updatedCount = 0;
      setInvoiceForm(f => {
        const updatedItems = f.items.map(it => {
          const itemChallanNoStr = String(it.ourChallanNo || it.description || f.ourChallanNo || '').toUpperCase();
          const matchChallan = allChallans.find(c => {
            if (it.challanId && String(c._id) === String(it.challanId)) return true;
            const cNo = `EDP-${c.challanNo}`.toUpperCase();
            const rawNo = String(c.challanNo);
            return itemChallanNoStr.includes(cNo) || itemChallanNoStr.includes(rawNo);
          });

          if (!matchChallan) return it;

          let itemChanged = false;
          const updatedItem = { ...it };

          // 1. Re-sync Metres / Qty
          if (matchChallan.totalMtr !== undefined && matchChallan.totalMtr !== null) {
            const newMtr = Number(matchChallan.totalMtr) || 0;
            if (newMtr > 0 && newMtr !== Number(it.qty)) {
              updatedItem.qty = newMtr;
              itemChanged = true;
            }
          }

          // 2. Re-sync Fabric Name & Description from Challan / Job Card
          const chJobNo = String(matchChallan.jobNo || it.jobNo || '').trim();
          const matchedJob = chJobNo ? allJobs.find(j => {
            const jNum = String(j.jobNo || '').replace(/\D/g, '');
            const targetNum = chJobNo.replace(/\D/g, '');
            return (targetNum && jNum === targetNum) || String(j.jobNo).toUpperCase() === chJobNo.toUpperCase();
          }) : null;

          const latestFabric = (matchChallan.fabricName || matchChallan.fabric || matchedJob?.fabric || '').trim();
          const chNoStr = matchChallan.challanNo
            ? (String(matchChallan.challanNo).startsWith('PCH') || String(matchChallan.challanNo).startsWith('EDP')
              ? String(matchChallan.challanNo)
              : `EDP-${matchChallan.challanNo}`)
            : (it.ourChallanNo || '');

          if (latestFabric) {
            if (updatedItem.fabric !== latestFabric || updatedItem.fabricName !== latestFabric) {
              updatedItem.fabric = latestFabric;
              updatedItem.fabricName = latestFabric;
              itemChanged = true;
            }

            const expectedDesc = chNoStr ? `Challan ${chNoStr} | Fabric: ${latestFabric}` : `Fabric: ${latestFabric}`;
            if (updatedItem.description !== expectedDesc) {
              updatedItem.description = expectedDesc;
              itemChanged = true;
            }
          }

          // 3. Re-sync Item Name if panna changed
          const pannaStr = String(matchChallan.panna || matchedJob?.panna || '').trim();
          if (pannaStr && updatedItem.itemName && updatedItem.itemName.startsWith('DIGITAL PRINT JOB WORK')) {
            let newItemName = 'DIGITAL PRINT JOB WORK 58"';
            if (pannaStr.includes('36')) newItemName = 'DIGITAL PRINT JOB WORK 36"';
            else if (pannaStr.includes('44')) newItemName = 'DIGITAL PRINT JOB WORK 44"';
            else if (pannaStr.includes('58')) newItemName = 'DIGITAL PRINT JOB WORK 58"';
            else if (pannaStr) newItemName = `DIGITAL PRINT JOB WORK ${pannaStr.replace(/['"]/g, '')}"`;

            if (updatedItem.itemName !== newItemName) {
              updatedItem.itemName = newItemName;
              itemChanged = true;
            }
          }

          // 4. Re-sync Job No, Lot No, Vendor Challan, Design Image
          if (matchChallan.jobNo && matchChallan.jobNo !== updatedItem.jobNo) {
            updatedItem.jobNo = matchChallan.jobNo;
            itemChanged = true;
          }
          if (matchChallan.lotNo && matchChallan.lotNo !== updatedItem.lotNo) {
            updatedItem.lotNo = matchChallan.lotNo;
            itemChanged = true;
          }
          const vChallan = matchChallan.vendorChallanNo || matchChallan.partyChallan || '';
          if (vChallan && vChallan !== updatedItem.partyChallan) {
            updatedItem.partyChallan = vChallan;
            itemChanged = true;
          }
          const dImg = matchChallan.designImage || matchChallan.imageUrl || matchedJob?.imageUrl1 || matchedJob?.imageUrl2 || '';
          if (dImg && !updatedItem.imageUrl) {
            updatedItem.imageUrl = dImg;
            itemChanged = true;
          }

          if (itemChanged) {
            updatedCount++;
            return updatedItem;
          }
          return it;
        });

        return { ...f, items: updatedItems };
      });

      if (updatedCount > 0) {
        triggerPushNotification('🔄 Challan Details Re-synced!', `Updated ${updatedCount} line item(s) with latest Fabric Name, Metres & details from Delivery Challan(s).`, 'success');
      } else {
        triggerPushNotification('ℹ️ Details Up-to-Date', 'Line item Fabric Name and Metres are already up-to-date with Delivery Challans.', 'info');
      }
    } catch (e) {
      console.error('Error re-syncing details from challans:', e);
      triggerEliteAlert('Sync Error', 'Failed to fetch latest Delivery Challans to re-sync details.', 'error');
    }
  };

  const handleCustomerSelect = (custName) => {
    const matched = customers.find(c => c.name === custName || c.businessName === custName);
    if (matched) {
      setInvoiceForm(prev => ({
        ...prev,
        customer: {
          customerId: matched._id,
          name: matched.name,
          businessName: matched.businessName || '',
          phone: matched.phone || '',
          email: matched.email || '',
          gstin: matched.gstin || '',
          billingAddress: matched.billingAddress || '',
          shippingAddress: matched.shippingAddress || matched.billingAddress || '',
          pincode: matched.pincode || '',
          city: matched.city || '',
          state: matched.state || 'Gujarat',
          stateCode: matched.stateCode || '24',
          country: matched.country || 'India'
        },
        taxType: matched.stateCode && matched.stateCode !== '24' ? 'IGST' : 'CGST_SGST'
      }));
    }
  };

  // Submit Invoice Handler
  const handleSaveInvoice = async () => {
    const custName = invoiceForm.customer?.name || invoiceForm.customer?.businessName || invoiceForm.customerName;
    const errs = [];

    if (!custName || !custName.trim()) {
      errs.push({
        fieldId: 'invoice-customer-name',
        label: 'Customer Selection',
        message: 'Customer / Party name is required'
      });
    }

    const invItems = calculatedInvoice.items || [];
    const validInvItems = invItems.filter(it => it.itemName && it.itemName.trim() !== '');
    if (validInvItems.length === 0) {
      errs.push({
        fieldId: 'invoice-item-name-0',
        label: 'Line Items',
        message: 'Please add at least one line item'
      });
    } else {
      invItems.forEach((it, idx) => {
        if (!it.itemName || !it.itemName.trim()) {
          errs.push({
            fieldId: `invoice-item-name-${idx}`,
            label: `Item #${idx + 1} Name`,
            message: 'Item description cannot be empty'
          });
        }
        if (!it.qty || Number(it.qty) <= 0) {
          errs.push({
            fieldId: `invoice-item-qty-${idx}`,
            label: `Item #${idx + 1} Qty`,
            message: 'Quantity must be greater than 0'
          });
        }
        if (it.unitPrice == null || Number(it.unitPrice) < 0) {
          errs.push({
            fieldId: `invoice-item-price-${idx}`,
            label: `Item #${idx + 1} Price`,
            message: 'Unit price cannot be negative'
          });
        }
      });
    }

    if (!calculatedInvoice.grandTotal || isNaN(calculatedInvoice.grandTotal) || calculatedInvoice.grandTotal <= 0) {
      errs.push({
        fieldId: 'invoice-item-price-0',
        label: 'Grand Total',
        message: 'Grand Total is invalid. Please check item prices and quantities.'
      });
    }

    // BUG-069: Due Date cannot precede Invoice Date
    if (invoiceForm.dueDate && invoiceForm.invoiceDate) {
      const iDate = new Date(invoiceForm.invoiceDate);
      const dDate = new Date(invoiceForm.dueDate);
      if (!isNaN(iDate.getTime()) && !isNaN(dDate.getTime())) {
        iDate.setHours(0, 0, 0, 0);
        dDate.setHours(0, 0, 0, 0);
        if (dDate < iDate) {
          errs.push({
            fieldId: 'invoice-due-date',
            label: 'Due Date',
            message: 'Due Date cannot precede Invoice Date'
          });
        }
      }
    }

    if (errs.length > 0) {
      setValidationErrors(errs);
      return;
    }
    clearValidationErrors();

    setLoading(true);
    try {
      // Strip UI-only fields and build clean payload
      const { manualRoundOff, manualTdsAmount, _tdsPreset, ...formRest } = invoiceForm;
      const cleanCustomer = { ...(formRest.customer || {}) };
      if (!cleanCustomer.customerId || cleanCustomer.customerId === 'walk-in' || !/^[0-9a-fA-F]{24}$/.test(String(cleanCustomer.customerId))) {
        delete cleanCustomer.customerId;
      }
      const payload = {
        ...formRest,
        customer: cleanCustomer,
        companyEntity: invoiceForm.issuingCompany || companyEntity || 'Elite Edition',
        items: calculatedInvoice.items,
        subtotal: calculatedInvoice.subtotal,
        discountTotal: calculatedInvoice.discountTotal,
        cgstAmount: calculatedInvoice.cgstAmount,
        sgstAmount: calculatedInvoice.sgstAmount,
        igstAmount: calculatedInvoice.igstAmount,
        totalTax: calculatedInvoice.totalTax,
        roundOff: calculatedInvoice.roundOff,
        grandTotal: calculatedInvoice.grandTotal,
        enableTds: !!invoiceForm.enableTds,
        tdsSection: invoiceForm.tdsSection || '194C',
        tdsRate: invoiceForm.enableTds ? (parseFloat(invoiceForm.tdsRate) || 0) : 0,
        tdsAmount: calculatedInvoice.tdsAmount,
        balanceDue: calculatedInvoice.balanceDue
      };

      if (editingInvoiceId) {
        await api.updateBillingInvoice(editingInvoiceId, payload);
      } else {
        const createRes = await api.createBillingInvoice(payload);
        const invNoStr = createRes?.data?.invoiceNo || payload.invoiceNo || 'INV';
        dispatchScreenGroupEvent('jobcards_billing', 'New Tax Invoice Generated 🧾', `Invoice #${invNoStr} for ${payload.customerName || 'Customer'} (₹${Number(payload.grandTotal || 0).toLocaleString('en-IN')}) generated & dispatched to Billing Group.`, 'invoices');
      }

      window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'billing', timestamp: Date.now() } }));
      triggerPushNotification('Invoice Saved 🧾', `Invoice #${payload.invoiceNo || 'INV'} ${editingInvoiceId ? 'updated' : 'created'} successfully!`, 'success');
      await loadData();
      setActiveTab('invoices');
    } catch (err) {
      triggerEliteAlert('Save Error', err.message || 'Failed to save invoice', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Delete Invoice
  const handleDeleteInvoice = async (id, invNo) => {
    const ok = await triggerEliteConfirm({
      title: 'Delete Tax Invoice',
      message: `Are you sure you want to delete Invoice "${invNo}"? This action cannot be undone.`,
      confirmText: 'Yes, Delete',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!ok) return;
    try {
      const delRes = await api.deleteBillingInvoice(id);
      if (delRes?.requiresApproval) {
        triggerPushNotification('Sent for Approval ⏳', `Delete request for Invoice "${invNo}" sent for Admin approval.`, 'info');
        return;
      }
      await loadData();
      triggerPushNotification('🗑️ Invoice Deleted', `Invoice "${invNo}" deleted successfully.`, 'info');
    } catch (err) {
      alert(err.message || 'Failed to delete invoice');
    }
  };

  // Record Payment
  const handleSavePayment = async () => {
    const numAmt = parseFloat(payAmount);
    if (!payAmount || isNaN(numAmt) || numAmt <= 0) {
      alert('Please enter a valid payment amount greater than zero.');
      return;
    }
    // BUG-063: Prevent overpayment beyond outstanding balance due
    const maxDue = paymentModalInvoice
      ? (paymentModalInvoice.balanceDue != null
          ? paymentModalInvoice.balanceDue
          : Math.max(0, parseFloat(((paymentModalInvoice.grandTotal || 0) - (paymentModalInvoice.paidAmount || 0)).toFixed(2))))
      : 0;
    if (numAmt > maxDue + 0.01) {
      alert(`Payment amount (₹${numAmt.toFixed(2)}) cannot exceed outstanding balance due (₹${maxDue.toFixed(2)}). Overpayment is not permitted.`);
      return;
    }
    setSubmittingPay(true);
    try {
      await api.recordInvoicePayment(paymentModalInvoice._id, {
        amount: parseFloat(payAmount),
        method: payMethod,
        referenceNo: payRef,
        notes: payNotes
      });
      alert('Payment recorded successfully!');
      setPaymentModalInvoice(null);
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      await loadData();
    } catch (err) {
      alert(err.message || 'Failed to record payment');
    } finally {
      setSubmittingPay(false);
    }
  };

  // ── Customer Modal Geo Handlers ──
  const resolveCustPincode = async (rawPin) => {
    if (!rawPin || rawPin.length < 5) return;
    setPincodeLoadingCust(true);
    try {
      const geo = await lookupPincode(rawPin);
      if (geo) {
        setCustForm(f => ({
          ...f,
          pincode: geo.pincode || rawPin,
          city: geo.city || f.city,
          state: geo.state || f.state,
          stateCode: geo.stateCode || f.stateCode,
          country: geo.country || 'India'
        }));
      }
    } catch (err) {
      console.warn('Cust pincode lookup failed:', err);
    } finally {
      setPincodeLoadingCust(false);
    }
  };

  const handleCustPincodeChange = (e) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setCustForm(f => ({ ...f, pincode: pin }));
    if (pin.length >= 5) {
      resolveCustPincode(pin);
    }
  };

  const handleCustCityChange = async (e) => {
    const cityVal = e.target.value;
    setCustForm(f => ({ ...f, city: cityVal }));
    if (cityVal && cityVal.trim().length >= 3) {
      const geo = await lookupLocation(cityVal.trim());
      if (geo) {
        setCustForm(f => ({
          ...f,
          city: geo.city || cityVal,
          state: geo.state || f.state,
          stateCode: geo.stateCode || f.stateCode,
          country: geo.country || 'India',
          pincode: (!f.pincode || f.pincode.length < 5) ? (geo.pincode || f.pincode) : f.pincode
        }));
      }
    }
  };

  const handleCustGstinChange = (e) => {
    const gVal = e.target.value;
    const inferred = inferStateFromGstin(gVal);
    if (inferred) {
      setCustForm(f => ({
        ...f,
        gstin: gVal,
        state: inferred.state || f.state,
        stateCode: inferred.stateCode || f.stateCode
      }));
    } else {
      setCustForm(f => ({ ...f, gstin: gVal }));
    }
  };

  const handleCustStateChange = (e) => {
    const st = e.target.value;
    setCustForm(f => ({
      ...f,
      state: st,
      stateCode: getStateCode(st),
      country: f.country || 'India'
    }));
  };

  // ── Vendor Modal Geo Handlers ──
  const resolveVendorPincode = async (rawPin) => {
    if (!rawPin || rawPin.length < 5) return;
    setPincodeLoadingVendor(true);
    try {
      const geo = await lookupPincode(rawPin);
      if (geo) {
        setVendorForm(f => ({
          ...f,
          pincode: geo.pincode || rawPin,
          city: geo.city || f.city,
          state: geo.state || f.state,
          stateCode: geo.stateCode || f.stateCode,
          country: geo.country || 'India'
        }));
      }
    } catch (err) {
      console.warn('Vendor pincode lookup failed:', err);
    } finally {
      setPincodeLoadingVendor(false);
    }
  };

  const handleVendorPincodeChange = (e) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setVendorForm(f => ({ ...f, pincode: pin }));
    if (pin.length >= 5) {
      resolveVendorPincode(pin);
    }
  };

  const handleVendorCityChange = async (e) => {
    const cityVal = e.target.value;
    setVendorForm(f => ({ ...f, city: cityVal }));
    if (cityVal && cityVal.trim().length >= 3) {
      const geo = await lookupLocation(cityVal.trim());
      if (geo) {
        setVendorForm(f => ({
          ...f,
          city: geo.city || cityVal,
          state: geo.state || f.state,
          stateCode: geo.stateCode || f.stateCode,
          country: geo.country || 'India',
          pincode: (!f.pincode || f.pincode.length < 5) ? (geo.pincode || f.pincode) : f.pincode
        }));
      }
    }
  };

  const handleVendorGstinChange = (e) => {
    const gVal = e.target.value;
    const inferred = inferStateFromGstin(gVal);
    if (inferred) {
      setVendorForm(f => ({
        ...f,
        gstin: gVal,
        state: inferred.state || f.state,
        stateCode: inferred.stateCode || f.stateCode
      }));
    } else {
      setVendorForm(f => ({ ...f, gstin: gVal }));
    }
  };

  const handleVendorStateChange = (e) => {
    const st = e.target.value;
    setVendorForm(f => ({
      ...f,
      state: st,
      stateCode: getStateCode(st),
      country: f.country || 'India'
    }));
  };

  // ── Invoice Customer Geo Handlers ──
  const resolveInvoiceCustPincode = async (rawPin) => {
    if (!rawPin || rawPin.length < 5) return;
    setPincodeLoadingInvoice(true);
    try {
      const geo = await lookupPincode(rawPin);
      if (geo) {
        const newStateCode = geo.stateCode || '24';
        setInvoiceForm(f => ({
          ...f,
          customer: {
            ...f.customer,
            pincode: geo.pincode || rawPin,
            city: geo.city || f.customer.city,
            state: geo.state || f.customer.state,
            stateCode: newStateCode,
            country: geo.country || 'India'
          },
          taxType: newStateCode !== '24' ? 'IGST' : 'CGST_SGST'
        }));
      }
    } catch (err) {
      console.warn('Invoice pincode lookup failed:', err);
    } finally {
      setPincodeLoadingInvoice(false);
    }
  };

  const handleInvoiceCustPincodeChange = (e) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setInvoiceForm(f => ({
      ...f,
      customer: { ...f.customer, pincode: pin }
    }));
    if (pin.length >= 5) {
      resolveInvoiceCustPincode(pin);
    }
  };

  const handleInvoiceCustCityChange = async (e) => {
    const cityVal = e.target.value;
    setInvoiceForm(f => ({
      ...f,
      customer: { ...f.customer, city: cityVal }
    }));
    if (cityVal && cityVal.trim().length >= 3) {
      const geo = await lookupLocation(cityVal.trim());
      if (geo) {
        const newStateCode = geo.stateCode || '24';
        setInvoiceForm(f => ({
          ...f,
          customer: {
            ...f.customer,
            city: geo.city || cityVal,
            state: geo.state || f.customer.state,
            stateCode: newStateCode,
            country: geo.country || 'India',
            pincode: (!f.customer.pincode || f.customer.pincode.length < 5) ? (geo.pincode || f.customer.pincode) : f.customer.pincode
          },
          taxType: newStateCode !== '24' ? 'IGST' : 'CGST_SGST'
        }));
      }
    }
  };

  const handleInvoiceCustGstinChange = (e) => {
    const gVal = e.target.value;
    const inferred = inferStateFromGstin(gVal);
    if (inferred) {
      setInvoiceForm(f => ({
        ...f,
        customer: {
          ...f.customer,
          gstin: gVal,
          state: inferred.state || f.customer.state,
          stateCode: inferred.stateCode || f.customer.stateCode
        },
        taxType: inferred.stateCode !== '24' ? 'IGST' : 'CGST_SGST'
      }));
    } else {
      setInvoiceForm(f => ({
        ...f,
        customer: { ...f.customer, gstin: gVal }
      }));
    }
  };

  const handleInvoiceCustStateChange = (e) => {
    const st = e.target.value;
    const code = getStateCode(st);
    setInvoiceForm(f => ({
      ...f,
      customer: {
        ...f.customer,
        state: st,
        stateCode: code,
        country: f.customer.country || 'India'
      },
      taxType: code !== '24' ? 'IGST' : 'CGST_SGST'
    }));
  };

  // ── Purchase Vendor Geo Handlers ──
  const resolvePurchaseVendorPincode = async (rawPin) => {
    if (!rawPin || rawPin.length < 5) return;
    setPincodeLoadingPurchase(true);
    try {
      const geo = await lookupPincode(rawPin);
      if (geo) {
        const newStateCode = geo.stateCode || '24';
        setPurchaseForm(f => ({
          ...f,
          vendor: {
            ...f.vendor,
            pincode: geo.pincode || rawPin,
            city: geo.city || f.vendor.city,
            state: geo.state || f.vendor.state,
            stateCode: newStateCode,
            country: geo.country || 'India'
          },
          taxType: newStateCode !== '24' ? 'IGST' : 'CGST_SGST'
        }));
      }
    } catch (err) {
      console.warn('Purchase pincode lookup failed:', err);
    } finally {
      setPincodeLoadingPurchase(false);
    }
  };

  const handlePurchaseVendorPincodeChange = (e) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setPurchaseForm(f => ({
      ...f,
      vendor: { ...f.vendor, pincode: pin }
    }));
    if (pin.length >= 5) {
      resolvePurchaseVendorPincode(pin);
    }
  };

  const handlePurchaseVendorCityChange = async (e) => {
    const cityVal = e.target.value;
    setPurchaseForm(f => ({
      ...f,
      vendor: { ...f.vendor, city: cityVal }
    }));
    if (cityVal && cityVal.trim().length >= 3) {
      const geo = await lookupLocation(cityVal.trim());
      if (geo) {
        const newStateCode = geo.stateCode || '24';
        setPurchaseForm(f => ({
          ...f,
          vendor: {
            ...f.vendor,
            city: geo.city || cityVal,
            state: geo.state || f.vendor.state,
            stateCode: newStateCode,
            country: geo.country || 'India',
            pincode: (!f.vendor.pincode || f.vendor.pincode.length < 5) ? (geo.pincode || f.vendor.pincode) : f.vendor.pincode
          },
          taxType: newStateCode !== '24' ? 'IGST' : 'CGST_SGST'
        }));
      }
    }
  };

  const handlePurchaseVendorGstinChange = (e) => {
    const gVal = e.target.value;
    const inferred = inferStateFromGstin(gVal);
    if (inferred) {
      setPurchaseForm(f => ({
        ...f,
        vendor: {
          ...f.vendor,
          gstin: gVal,
          state: inferred.state || f.vendor.state,
          stateCode: inferred.stateCode || f.vendor.stateCode
        },
        taxType: inferred.stateCode !== '24' ? 'IGST' : 'CGST_SGST'
      }));
    } else {
      setPurchaseForm(f => ({
        ...f,
        vendor: { ...f.vendor, gstin: gVal }
      }));
    }
  };

  const handlePurchaseVendorStateChange = (e) => {
    const st = e.target.value;
    const code = getStateCode(st);
    setPurchaseForm(f => ({
      ...f,
      vendor: {
        ...f.vendor,
        state: st,
        stateCode: code,
        country: f.vendor.country || 'India'
      },
      taxType: code !== '24' ? 'IGST' : 'CGST_SGST'
    }));
  };

  // Create / Update Customer Handler
  const handleSaveCustomer = async () => {
    if (!custForm.name || !custForm.name.trim()) {
      alert('Customer Name is required');
      return;
    }
    const cleanPhone = (custForm.phone || '').trim().replace(/[\s\-+]/g, '');
    if (cleanPhone && !/^[0-9]{10,12}$/.test(cleanPhone)) {
      alert('Please enter a valid 10-12 digit phone number');
      return;
    }
    const cleanGstin = (custForm.gstin || '').trim().toUpperCase();
    if (cleanGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(cleanGstin)) {
      alert('Please enter a valid 15-character GSTIN (e.g. 24AAAAA0000A1Z5)');
      return;
    }
    // Duplicate Customer GSTIN or Phone Guard (C-083)
    const dupCust = (customers || []).find(c => {
      if (editingCustomerId && String(c._id || c.id) === String(editingCustomerId)) return false;
      const existingG = (c.gstin || '').trim().toUpperCase();
      const existingP = (c.phone || '').trim().replace(/[\s\-+]/g, '');
      const gstMatch = cleanGstin && existingG && existingG === cleanGstin;
      const phoneMatch = cleanPhone && cleanPhone.length >= 10 && existingP && existingP === cleanPhone;
      return gstMatch || phoneMatch;
    });
    if (dupCust) {
      alert(`Duplicate Customer Warning: "${dupCust.businessName || dupCust.name}" already uses this ${cleanGstin && (dupCust.gstin || '').trim().toUpperCase() === cleanGstin ? 'GSTIN' : 'Phone Number'}. Please update the existing customer record instead.`);
      return;
    }
    try {
      if (editingCustomerId) {
        const res = await api.updateBillingCustomer(editingCustomerId, custForm);
        if (res?.requiresApproval) {
          triggerPushNotification('Sent for Approval ⏳', `Customer "${custForm.name}" edit sent for Admin approval.`, 'info');
        } else {
          setCustomers(prev => prev.map(c => c._id === editingCustomerId ? res.data : c));
          triggerPushNotification('✏️ Customer Updated', `Customer "${custForm.name}" updated.`, 'success');
        }
      } else {
        const res = await api.createBillingCustomer({ ...custForm, companyEntity: invoiceForm.issuingCompany || companyEntity });
        setCustomers(prev => [...prev, res.data]);
        triggerPushNotification('👥 Customer Created', `Customer "${custForm.name}" registered.`, 'success');
      }
      setShowCustomerModal(false);
      setEditingCustomerId(null);
      setCustForm({ name: '', businessName: '', phone: '', email: '', gstin: '', billingAddress: '', pincode: '', city: '', state: 'Gujarat', stateCode: '24', country: 'India' });
    } catch (err) {
      alert(err.message || 'Failed to save customer');
    }
  };

  const handleEditCustomer = (c) => {
    setEditingCustomerId(c._id);
    setCustForm({
      name: c.name || '',
      businessName: c.businessName || '',
      phone: c.phone || '',
      email: c.email || '',
      gstin: c.gstin || '',
      billingAddress: c.billingAddress || '',
      pincode: c.pincode || '',
      city: c.city || '',
      state: c.state || 'Gujarat',
      stateCode: c.stateCode || '24',
      country: c.country || 'India'
    });
    setShowCustomerModal(true);
  };

  // Create / Update Vendor Handler
  const handleSaveVendor = async () => {
    if (!vendorForm.name || !vendorForm.name.trim()) {
      alert('Vendor Contact / Representative Name is required');
      return;
    }
    const cleanVendorGstin = (vendorForm.gstin || '').trim().toUpperCase();
    if (cleanVendorGstin && !/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/i.test(cleanVendorGstin)) {
      alert('Please enter a valid 15-character Vendor GSTIN (e.g. 24AAAAA0000A1Z5)');
      return;
    }
    const vendorPayload = {
      ...vendorForm,
      gstin: cleanVendorGstin,
      stateCode: (/^[0-9]{2}/.test(cleanVendorGstin) ? cleanVendorGstin.slice(0, 2) : vendorForm.stateCode) || '24',
      taxTreatment: vendorForm.taxTreatment || (cleanVendorGstin ? 'Registered B2B' : 'Unregistered B2C')
    };
    try {
      if (editingVendorId) {
        const res = await api.updateBillingVendor(editingVendorId, vendorPayload);
        if (res?.requiresApproval) {
          triggerPushNotification('Sent for Approval ⏳', `Vendor "${vendorForm.name}" edit sent for Admin approval.`, 'info');
        } else {
          setVendorsList(prev => prev.map(v => ((v._id || v.id) === editingVendorId ? res.data : v)));
          triggerPushNotification('✏️ Vendor Updated', `Vendor "${vendorForm.name}" updated.`, 'success');
        }
      } else {
        const res = await api.createBillingVendor({ ...vendorPayload, companyEntity });
        setVendorsList(prev => [...prev, res.data]);
        triggerPushNotification('🏢 Vendor Created', `Vendor "${vendorForm.name}" registered.`, 'success');
      }
      setShowVendorModal(false);
      setEditingVendorId(null);
      setVendorForm({ name: '', businessName: '', phone: '', email: '', gstin: '', billingAddress: '', pincode: '', city: '', state: 'Gujarat', stateCode: '24', country: 'India', vendorType: 'General Supplier', taxTreatment: 'Registered B2B' });
    } catch (err) {
      alert(err.message || 'Failed to save vendor');
    }
  };

  const handleEditVendor = (v) => {
    setEditingVendorId(v._id || v.id);
    setVendorForm({
      name: v.name || '',
      businessName: v.businessName || '',
      phone: v.phone || '',
      email: v.email || '',
      gstin: v.gstin || '',
      billingAddress: v.billingAddress || v.address || '',
      pincode: v.pincode || '',
      city: v.city || '',
      state: v.state || 'Gujarat',
      stateCode: v.stateCode || '24',
      country: v.country || 'India',
      vendorType: v.vendorType || 'Fabric'
    });
    setShowVendorModal(true);
  };

  // Create / Update Item Handler
  const handleSaveItem = async () => {
    if (!itemForm.itemName || !itemForm.unitPrice) {
      alert('Item Name and Price are required');
      return;
    }
    const cleanHsn = (itemForm.hsnCode || '').trim();
    if (!/^\d{4,8}$/.test(cleanHsn)) {
      alert('Valid 4 to 8 digit HSN / SAC Code is mandatory for GST compliance.');
      return;
    }
    try {
      if (editingItemId) {
        const res = await api.updateBillingItem(editingItemId, itemForm);
        if (res?.requiresApproval) {
          triggerPushNotification('Sent for Approval ⏳', `Product "${itemForm.itemName}" edit sent for Admin approval.`, 'info');
        } else {
          setItemsList(prev => prev.map(i => i._id === editingItemId ? res.data : i));
          triggerPushNotification('✏️ Product Updated', `Product "${itemForm.itemName}" updated.`, 'success');
        }
      } else {
        const res = await api.createBillingItem({ ...itemForm, companyEntity: invoiceForm.issuingCompany || companyEntity });
        const savedItem = res.data;
        setItemsList(prev => [...prev, savedItem]);
        triggerPushNotification('📦 Product Created', `Product "${itemForm.itemName}" cataloged.`, 'success');

        // If purchase modal is open, directly populate or append this new item into the purchase form
        if (showPurchaseModal && savedItem) {
          setPurchaseForm(prev => {
            const curItems = [...(prev.items || [])];
            const lastIdx = curItems.length - 1;
            if (lastIdx >= 0 && (!curItems[lastIdx].itemName || !curItems[lastIdx].itemName.trim())) {
              curItems[lastIdx] = {
                ...curItems[lastIdx],
                itemName: savedItem.itemName,
                hsnCode: savedItem.hsnCode || '998821',
                unitPrice: savedItem.unitPrice || 0,
                rate: savedItem.unitPrice || 0,
                unit: savedItem.unit || 'Meters',
                taxRate: savedItem.taxRate != null ? savedItem.taxRate : 5
              };
            } else {
              curItems.push({
                id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
                itemName: savedItem.itemName,
                description: '',
                hsnCode: savedItem.hsnCode || '998821',
                qty: 1,
                quantity: 1,
                unit: savedItem.unit || 'Meters',
                unitPrice: savedItem.unitPrice || 0,
                rate: savedItem.unitPrice || 0,
                discountPct: 0,
                taxRate: savedItem.taxRate != null ? savedItem.taxRate : 5,
                amount: savedItem.unitPrice || 0,
                totalAmount: savedItem.unitPrice || 0,
                jobNo: '',
                lotNo: '',
                partyChallan: '',
                ourChallanNo: ''
              });
            }
            return { ...prev, items: curItems };
          });
        }
      }
      setShowItemModal(false);
      setEditingItemId(null);
      setItemForm({
        itemName: '',
        hsnCode: isCorporateEntity ? '' : department === 'stitching' ? '6204' : '998821',
        unitPrice: '',
        unit: isCorporateEntity ? 'Pcs' : 'Meters',
        taxRate: 5,
        category: isCorporateEntity ? 'Garments & Apparel' : department === 'stitching' ? 'Stitching Services' : 'Printing Services'
      });
    } catch (err) {
      alert(err.message || 'Failed to save product');
    }
  };
  const handleEditItem = (item) => {
    setEditingItemId(item._id);
    setItemForm({
      itemName: item.itemName || '',
      hsnCode: item.hsnCode || (isCorporateEntity ? '' : department === 'stitching' ? '6204' : '998821'),
      unitPrice: item.unitPrice != null ? item.unitPrice : '',
      unit: item.unit || (isCorporateEntity ? 'Pcs' : 'Meters'),
      taxRate: item.taxRate != null ? item.taxRate : 5,
      category: item.category || (isCorporateEntity ? 'Garments & Apparel' : department === 'stitching' ? 'Stitching Services' : 'Printing Services')
    });
    setShowItemModal(true);
  };

  const handleOpenCreateChallan = () => {
    setActiveTab('challans');
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent('open-new-challan'));
    }, 50);
  };

  return (
    <div className="ent-screen-container">

      {/* ── UNIFIED GLASSY SCREEN HEADER & SUB-TABS (Rule 5 & Rule 3) ── */}
      <div className="glass-screen-header">
        <div className="glass-title-capsule">
          <div className="glass-title-icon">
            <FileText size={16} color="#fff" />
          </div>
          <span className="glass-screen-title">Billing & Invoicing</span>
          <EntityBrandBadge entityId={companyEntity} />
          <ScreenGroupRoster screenId="jobcards_billing" />
        </div>

        {/* Quick Action Menu */}
        <div className="ent-header-actions">
          <QuickActionMenu
            onNewInvoice={() => handleOpenCreateTab()}
            onNewChallan={handleOpenCreateChallan}
            onExpenseEntry={() => {
              setActiveTab('expense');
              setAutoOpenExpenseModal(true);
            }}
            onLedgerReports={() => setShowLedgerModal(true)}
            onGstReports={() => setActiveTab('gst')}
          />
        </div>
      </div>

      {/* Sub-Tabs Bar */}
      <div
        className="glass-subtabs-bar"
        data-screen-subtabs="primary"
        role="tablist"
        aria-label="Billing Department Sub-Tabs"
        style={{ marginBottom: '0.85rem' }}
      >
        {[
          { id: 'challans', label: isCorporateEntity ? 'Delivery Challan' : department === 'stitching' ? 'Stitching Challan' : 'Challan' },
          { id: 'invoices', label: 'Invoices', count: stats.totalInvoices },
          { id: 'purchase', label: 'Purchases' },
          { id: 'gst', label: 'GST Summary' },
          { id: 'balance_sheet', label: 'Balance Sheet' },
          ...(activeTab === 'create' ? [{ id: 'create', label: editingInvoiceId ? 'Edit Invoice' : 'New Invoice' }] : []),
          { id: 'expense', label: 'Expenses & Ledger' },
          { id: 'customers', label: `Customers (${customers.length})` },
          { id: 'vendors', label: `Vendors (${vendorsList.length})` },
          { id: 'items', label: `Items (${itemsList.length})` }
        ].map(t => {
          const isActive = activeTab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={isActive}
              data-subtab={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`glass-subtab-btn ${isActive ? 'active' : ''}`}
            >
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* ── DATE FILTER & KPI CARDS BAR (Displayed on Invoices Directory) ──────── */}
      {activeTab === 'invoices' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', padding: '0.1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-muted)' }}>
              <Calendar size={15} color="#4f46e5" />
              <span>Reporting Period:</span>
              <span style={{ fontSize: '0.78rem', color: '#4f46e5', fontWeight: 700 }}>({activeRange.labelText})</span>
            </div>

            <DateRangePicker
              preset={datePreset}
              onChange={({ preset: p }) => setDatePreset(p)}
              customStart={customDateStart}
              customEnd={customDateEnd}
              onCustomChange={(s, e) => {
                setCustomDateStart(s);
                setCustomDateEnd(e);
              }}
            />
          </div>

          {/* KPI CARDS GRID */}
          <div className="ent-stat-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
            <div className="ent-stat-card" style={{
              background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.08), rgba(255, 255, 255, 0.02))',
              border: '1px solid rgba(59, 130, 246, 0.25)',
              borderLeft: '4px solid #3b82f6',
              borderRadius: 10,
              padding: '1rem',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5 }}>Net Receivable</span>
                <span style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(59, 130, 246, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#3b82f6', fontSize: '0.75rem' }}>🧾</span>
              </div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: 4 }}>{fmtINR(periodStats.totalInvoiced)}</div>
              <div style={{ fontSize: '0.72rem', color: '#3b82f6', marginTop: 4, fontWeight: 700 }}>{periodStats.totalInvoices} Invoices Generated</div>
            </div>

            <div className="ent-stat-card" style={{
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.08), rgba(255, 255, 255, 0.02))',
              border: '1px solid rgba(16, 185, 129, 0.25)',
              borderLeft: '4px solid #10b981',
              borderRadius: 10,
              padding: '1rem',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5 }}>Total Received</span>
                <span style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(16, 185, 129, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#10b981', fontSize: '0.75rem' }}>✓</span>
              </div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#10b981', marginTop: 4 }}>{fmtINR(periodStats.totalPaid)}</div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <span style={{ fontSize: '0.72rem', color: '#10b981', fontWeight: 700 }}>{periodStats.paidCount} Fully Paid</span>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                  {periodStats.totalInvoiced > 0 ? ((periodStats.totalPaid / periodStats.totalInvoiced) * 100).toFixed(0) : 0}% Collected
                </span>
              </div>
            </div>

            <div className="ent-stat-card" style={{
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08), rgba(255, 255, 255, 0.02))',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              borderLeft: '4px solid #f59e0b',
              borderRadius: 10,
              padding: '1rem',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5 }}>Pending Balance</span>
                <span style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(245, 158, 11, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f59e0b', fontSize: '0.75rem' }}>⏳</span>
              </div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#f59e0b', marginTop: 4 }}>{fmtINR(periodStats.totalBalanceDue)}</div>
              <div style={{ fontSize: '0.72rem', color: '#f59e0b', marginTop: 4, fontWeight: 700 }}>{periodStats.unpaidCount} Pending / Partial</div>
            </div>

            <div className="ent-stat-card" style={{
              background: 'linear-gradient(135deg, rgba(239, 68, 68, 0.08), rgba(255, 255, 255, 0.02))',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              borderLeft: '4px solid #ef4444',
              borderRadius: 10,
              padding: '1rem',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5 }}>Overdue Invoices</span>
                <span style={{ width: 24, height: 24, borderRadius: 6, background: 'rgba(239, 68, 68, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ef4444', fontSize: '0.75rem' }}>🚨</span>
              </div>
              <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#ef4444', marginTop: 4 }}>{periodStats.overdueCount}</div>
              <div style={{ fontSize: '0.72rem', color: '#ef4444', marginTop: 4, fontWeight: 700 }}>Past Due Date</div>
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 1: INVOICES DIRECTORY ───────────────────────────────────────── */}
      {activeTab === 'invoices' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {missingInvoiceSequences.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.5rem',
                padding: '0.55rem 0.9rem',
                borderRadius: '10px',
                background: 'rgba(245, 158, 11, 0.14)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                color: '#d97706',
                fontSize: '0.78rem',
                fontWeight: 700
              }}
            >
              <span>
                ⚠️ Missing Invoice Sequence Numbers Detected ({missingInvoiceSequences.length}): {missingInvoiceSequences.slice(0, 8).join(', ')}{missingInvoiceSequences.length > 8 ? ` +${missingInvoiceSequences.length - 8} more` : ''}
              </span>
              <span style={{ fontSize: '0.72rem', opacity: 0.9 }}>Check cancelled or deleted bills for GST audit trail</span>
            </div>
          )}

          {/* Search & Status Filters */}
          <div className="glass-panel" style={{ padding: '0.85rem 1.25rem', display: 'flex', gap: '0.8rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search Invoice No, Customer Name, Phone..."
                style={{ paddingLeft: 32, width: '100%', fontSize: '0.85rem' }}
              />
            </div>

            <div className="erp-filter-pills-track status-filter-group" data-subtab-container="secondary" data-inside-tabs="true" style={{ display: 'flex', gap: '0.35rem' }}>
              {['ALL', 'UNPAID', 'PARTIALLY_PAID', 'PAID'].map(st => (
                <button
                  key={st}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === st}
                  className={`status-pill filter-pill ${statusFilter === st ? 'active selected' : ''}`}
                  onClick={() => setStatusFilter(st)}
                  style={{
                    padding: '0.4rem 0.8rem',
                    borderRadius: '8px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    border: '1px solid',
                    borderColor: statusFilter === st ? '#2563eb' : '#cbd5e1',
                    background: statusFilter === st ? '#eff6ff' : '#ffffff',
                    color: statusFilter === st ? '#1d4ed8' : '#475569',
                    cursor: 'pointer',
                    boxShadow: statusFilter === st ? '0 1px 2px rgba(37,99,235,0.1)' : 'none',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {st}
                </button>
              ))}
            </div>

            {/* Customers Button */}
            <button
              type="button"
              onClick={() => setActiveTab('customers')}
              className="ent-tab-btn"
              title="View & Manage All Customers"
              style={{
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.8rem',
                border: '1px solid var(--border-light, #cbd5e1)',
                background: '#ffffff',
                color: '#475569',
                borderRadius: '8px',
                height: '34px',
                padding: '0 0.95rem',
                boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                whiteSpace: 'nowrap'
              }}
            >
              <span>Customers ({customers.length})</span>
            </button>

            {/* Signed Copy Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', marginLeft: 'auto' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Signed:</span>
              <select
                value={signedCopyFilter}
                onChange={e => setSignedCopyFilter(e.target.value)}
                style={{
                  padding: '0.4rem 0.6rem',
                  borderRadius: 'var(--radius-sm)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  border: '1px solid var(--border-light)',
                  background: 'var(--bg-input, rgba(15, 23, 42, 0.6))',
                  color: 'var(--text-primary)',
                  cursor: 'pointer'
                }}
              >
                <option value="All">All Signed Status</option>
                <option value="NOT_UPLOADED">⚪ Not Uploaded (Gray)</option>
                <option value="PENDING">🟡 In Process (Yellow)</option>
                <option value="APPROVED">🟢 Approved (Green)</option>
                <option value="REJECTED">🔴 Rejected (Red)</option>
              </select>
            </div>
          </div>

          {/* Bulk Invoices Selection Action Bar */}
          {selectedInvoiceIds.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.65rem 1.1rem', background: 'rgba(124, 58, 237, 0.18)', border: '1px solid #7c3aed', borderRadius: '10px', boxShadow: '0 4px 14px rgba(124, 58, 237, 0.25)' }}>
              <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#c084fc', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle size={16} color="#a78bfa" />
                <span>{selectedInvoiceIds.length} Invoice{selectedInvoiceIds.length > 1 ? 's' : ''} Selected for Bulk PDF Download</span>
              </div>
              <div style={{ display: 'flex', gap: '0.6rem' }}>
                <button
                  onClick={handleBulkDownloadInvoices}
                  disabled={bulkDownloading}
                  className="btn-primary"
                  style={{ padding: '0.45rem 1.1rem', fontSize: '0.82rem', background: 'linear-gradient(135deg, #7c3aed, #6366f1)', border: 'none', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <Download size={15} className={bulkDownloading ? 'spin-loader' : ''} />
                  {bulkDownloading ? 'Downloading Invoices...' : `Download ${selectedInvoiceIds.length} PDF${selectedInvoiceIds.length > 1 ? 's' : ''}`}
                </button>
                <button
                  onClick={() => setSelectedInvoiceIds([])}
                  className="btn-secondary"
                  style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}
                >
                  Clear Selection
                </button>
              </div>
            </div>
          )}

          {/* Invoices Table */}
          <div className="table-responsive-wrapper" style={{ margin: '0 0 1rem 0' }}>
            <div className="table-responsive" style={{ padding: 0 }}>
              {(() => {
                const displayedInvoices = periodInvoices
                  .filter(inv => matchSearchQuery(inv, search, [
                    'invoiceNo', 'ourChallanNo', 'challanNo', 'orderNo', 'dispatchDocNo',
                    'customer.name', 'customer.businessName', 'customer.phone', 'customer.gstin',
                    'items.itemName', 'items.jobNo', 'items.lotNo', 'items.partyChallan', 'items.ourChallanNo', 'items.hsnCode'
                  ]))
                  .filter(inv => {
                    if (!signedCopyFilter || signedCopyFilter === 'All') return true;
                    const sc = inv.signedCopy;
                    const st = sc?.status;
                    if (signedCopyFilter === 'NOT_UPLOADED') {
                      return !sc || !st || st === 'NONE' || (!sc.images?.length && !sc.pdfUrl && !sc.fileUrl && st !== 'APPROVED' && st !== 'PENDING' && st !== 'REJECTED');
                    }
                    if (signedCopyFilter === 'PENDING') {
                      return st === 'PENDING' || st === 'IN_PROCESS' || st === 'UPLOADED';
                    }
                    if (signedCopyFilter === 'APPROVED') {
                      return st === 'APPROVED';
                    }
                    if (signedCopyFilter === 'REJECTED') {
                      return st === 'REJECTED';
                    }
                    return true;
                  });
                const sortedInvoices = [...displayedInvoices];
                if (invoiceSortState?.columnKey && invoiceSortState?.order) {
                  const { columnKey, order } = invoiceSortState;
                  sortedInvoices.sort((a, b) => {
                    let vA = '';
                    let vB = '';
                    if (columnKey === 'invoiceNo') {
                      vA = a.invoiceNo || '';
                      vB = b.invoiceNo || '';
                    } else if (columnKey === 'challanNo') {
                      vA = a.ourChallanNo || (a.linkedChallanNos && a.linkedChallanNos[0]) || '';
                      vB = b.ourChallanNo || (b.linkedChallanNos && b.linkedChallanNos[0]) || '';
                    } else if (columnKey === 'customerName') {
                      vA = a.customer?.businessName || a.customer?.name || '';
                      vB = b.customer?.businessName || b.customer?.name || '';
                    } else if (columnKey === 'date') {
                      vA = new Date(a.invoiceDate || a.createdAt || 0).getTime();
                      vB = new Date(b.invoiceDate || b.createdAt || 0).getTime();
                      return order === 'asc' ? vA - vB : vB - vA;
                    } else if (columnKey === 'grandTotal' || columnKey === 'netReceivable') {
                      vA = getInvoiceNetReceivable(a);
                      vB = getInvoiceNetReceivable(b);
                      return order === 'asc' ? vA - vB : vB - vA;
                    } else if (columnKey === 'paidAmount') {
                      vA = Number(a.paidAmount || 0);
                      vB = Number(b.paidAmount || 0);
                      return order === 'asc' ? vA - vB : vB - vA;
                    } else if (columnKey === 'balanceDue') {
                      const getBal = (inv) => {
                        const net = getInvoiceNetReceivable(inv);
                        return Number(inv.balanceDue != null ? inv.balanceDue : Math.max(0, net - (inv.paidAmount || 0)));
                      };
                      vA = getBal(a);
                      vB = getBal(b);
                      return order === 'asc' ? vA - vB : vB - vA;
                    } else if (columnKey === 'status') {
                      vA = a.status || '';
                      vB = b.status || '';
                    } else if (columnKey === 'createdBy') {
                      vA = a.createdBy?.name || a.createdBy || '';
                      vB = b.createdBy?.name || b.createdBy || '';
                    }
                    const cmp = String(vA).localeCompare(String(vB), undefined, { numeric: true, sensitivity: 'base' });
                    return order === 'asc' ? cmp : -cmp;
                  });
                }
                const step = typeof invoicePageSize === 'number' ? invoicePageSize : 25;
                const totalInvPages = Math.max(1, Math.ceil(sortedInvoices.length / (invoicePageSize === 'all' ? Math.max(1, sortedInvoices.length) : step)));
                const currentVisible = invoicePageSize === 'all' ? sortedInvoices.length : Math.min(sortedInvoices.length, invoiceVisibleCount);
                const paginatedInvoices = sortedInvoices.slice(0, currentVisible);
                const currentInvPage = Math.min(totalInvPages, Math.max(1, Math.ceil(paginatedInvoices.length / (invoicePageSize === 'all' ? Math.max(1, sortedInvoices.length) : step))));
                return (
                  <>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '950px' }}>
                    <thead>
                      <tr>
                        <MasterCheckboxTh
                          style={{ position: 'sticky', left: 0, zIndex: 22, background: '#f8fafc' }}
                          allSelected={displayedInvoices.length > 0 && displayedInvoices.every(i => selectedInvoiceIds.includes(i._id))}
                          someSelected={displayedInvoices.some(i => selectedInvoiceIds.includes(i._id))}
                          onToggleAll={() => handleToggleSelectAllInvoices(displayedInvoices)}
                          totalCount={displayedInvoices.length}
                          title="Select All Invoices"
                        />
                        <ErpTh columnKey="invoiceNo" sortState={invoiceSortState} onSortChange={setInvoiceSortState} style={{ position: 'sticky', left: 42, zIndex: 22, background: '#f8fafc', boxShadow: '2px 0 6px rgba(0,0,0,0.05)' }}>Invoice No</ErpTh>
                        <ErpTh columnKey="challanNo" sortState={invoiceSortState} onSortChange={setInvoiceSortState}>Challan No</ErpTh>
                        <ErpTh columnKey="customerName" sortState={invoiceSortState} onSortChange={setInvoiceSortState}>Customer Name</ErpTh>
                        <ErpTh columnKey="date" sortState={invoiceSortState} onSortChange={setInvoiceSortState}>Date</ErpTh>
                        <ErpTh columnKey="netReceivable" sortState={invoiceSortState} onSortChange={setInvoiceSortState} align="right">Net Receivable</ErpTh>
                        <ErpTh columnKey="paidAmount" sortState={invoiceSortState} onSortChange={setInvoiceSortState} align="right">Paid Amount</ErpTh>
                        <ErpTh columnKey="balanceDue" sortState={invoiceSortState} onSortChange={setInvoiceSortState} align="right">Balance Due</ErpTh>
                        <ErpTh columnKey="status" sortState={invoiceSortState} onSortChange={setInvoiceSortState} align="center">Status</ErpTh>
                        <ErpTh columnKey="createdBy" sortState={invoiceSortState} onSortChange={setInvoiceSortState}>Created By</ErpTh>
                        <ErpTh hideSort align="center" style={{ position: 'sticky', right: 0, zIndex: 22, background: '#f8fafc', boxShadow: '-2px 0 6px rgba(0,0,0,0.06)' }}>Actions</ErpTh>
                      </tr>
                    </thead>
                    <tbody>
                      {loading && invoices.length === 0 ? (
                        [...Array(5)].map((_, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid #e2e8f0', animation: 'pulse 1.5s infinite' }}>
                            <td style={{ padding: '1rem', textAlign: 'center' }}><div style={{ width: '16px', height: '16px', background: '#e2e8f0', borderRadius: '4px', margin: 'auto' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '80px', height: '14px', background: '#e2e8f0', borderRadius: '4px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '70px', height: '14px', background: '#f1f5f9', borderRadius: '4px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '140px', height: '14px', background: '#e2e8f0', borderRadius: '4px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '70px', height: '14px', background: '#f1f5f9', borderRadius: '4px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '60px', height: '14px', background: '#e2e8f0', borderRadius: '4px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '60px', height: '14px', background: '#f1f5f9', borderRadius: '4px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '60px', height: '14px', background: '#e2e8f0', borderRadius: '4px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '70px', height: '20px', background: '#e2e8f0', borderRadius: '12px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '80px', height: '14px', background: '#f1f5f9', borderRadius: '4px' }} /></td>
                            <td style={{ padding: '1rem' }}><div style={{ width: '90px', height: '24px', background: '#e2e8f0', borderRadius: '6px', margin: 'auto' }} /></td>
                          </tr>
                        ))
                      ) : displayedInvoices.length === 0 ? (
                        <tr>
                          <td colSpan={11} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                            No invoices found for the selected date range ({activeRange.labelText}).
                            {datePreset !== 'all' && invoices.length > 0 && (
                              <div style={{ marginTop: '0.6rem', display: 'flex', justifyContent: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: '0.76rem', color: '#f59e0b', fontWeight: 700, alignSelf: 'center' }}>
                                  ({invoices.length} invoice(s) exist in other periods — widen range:)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setDatePreset('current_fiscal_year')}
                                  style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid rgba(99,102,241,0.4)', background: 'rgba(99,102,241,0.12)', color: '#6366f1', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  Current FY
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDatePreset('all')}
                                  style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid rgba(16,185,129,0.4)', background: 'rgba(16,185,129,0.12)', color: '#10b981', fontSize: '0.74rem', fontWeight: 800, cursor: 'pointer' }}
                                >
                                  All Time ({invoices.length})
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      ) : (
                        paginatedInvoices.map(inv => {
                          const rawChallanStr = inv.ourChallanNo || (Array.isArray(inv.linkedChallanNos) && inv.linkedChallanNos.length > 0 ? inv.linkedChallanNos.join(', ') : '') || (inv.items && inv.items.map(i => i.ourChallanNo || i.partyChallan).filter(Boolean).join(', ')) || '';
                          const challanList = rawChallanStr ? rawChallanStr.split(',').map(s => s.trim()).filter(Boolean) : [];

                          return (
                            <tr key={inv._id} style={{ borderBottom: '1px solid var(--border-light)', background: getRowHighlightStyle(selectedInvoiceIds.includes(inv._id)) }}>
                              <RowCheckboxTd
                                style={{ position: 'sticky', left: 0, zIndex: 11, background: 'var(--bg-card, #ffffff)' }}
                                checked={selectedInvoiceIds.includes(inv._id)}
                                onChange={() => handleToggleSelectInvoice(inv._id)}
                              />
                              <td style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', fontWeight: 800, color: '#a78bfa', verticalAlign: 'middle', position: 'sticky', left: 42, zIndex: 11, background: 'var(--bg-card, #ffffff)', boxShadow: '2px 0 6px rgba(0,0,0,0.05)' }}>
                                <button
                                  onClick={() => setViewInvoiceModal(inv)}
                                  style={{ background: 'none', border: 'none', color: '#a78bfa', fontWeight: 800, cursor: 'pointer', padding: 0, textDecoration: 'underline', outline: 'none', whiteSpace: 'nowrap' }}
                                >
                                  {inv.invoiceNo}
                                </button>
                              </td>
                              <td style={{ padding: '0.75rem 1rem', fontSize: '0.82rem', verticalAlign: 'middle', maxWidth: '220px' }}>
                                {challanList.length === 0 ? (
                                  <span style={{ color: 'var(--text-muted)' }}>—</span>
                                ) : challanList.length <= 2 ? (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                    {challanList.map((ch, idx) => (
                                      <span key={idx} style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(96, 165, 250, 0.12)', color: '#60a5fa', border: '1px solid rgba(96, 165, 250, 0.28)', fontSize: '0.75rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                        {ch}
                                      </span>
                                    ))}
                                  </div>
                                ) : (
                                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                                    {challanList.slice(0, 2).map((ch, idx) => (
                                      <span key={idx} style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(96, 165, 250, 0.12)', color: '#60a5fa', border: '1px solid rgba(96, 165, 250, 0.28)', fontSize: '0.75rem', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                        {ch}
                                      </span>
                                    ))}
                                    <span
                                      title={challanList.join(', ')}
                                      style={{ padding: '2px 8px', borderRadius: '4px', background: 'rgba(124, 58, 237, 0.15)', color: '#c084fc', border: '1px solid rgba(124, 58, 237, 0.35)', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer', whiteSpace: 'nowrap' }}
                                    >
                                      +{challanList.length - 2} more
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '0.75rem 1rem', fontSize: '0.82rem', color: 'var(--text-primary)', verticalAlign: 'middle' }}>
                                <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '200px' }}>{inv.customer?.businessName || inv.customer?.name || '—'}</div>
                                {inv.customer?.gstin && <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>GSTIN: {inv.customer.gstin}</div>}
                              </td>
                              <td style={{ padding: '0.75rem 1rem', fontSize: '0.82rem', color: 'var(--text-primary)', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                {formatDateDDMMYYYY(inv.invoiceDate)}
                              </td>
                              <td style={{ padding: '0.75rem 1rem', fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-primary)', verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                {(() => {
                                  const gross = inv.grandTotal != null ? Number(inv.grandTotal) : (inv.totalAmount != null ? Number(inv.totalAmount) : (getAmountWithoutGst ? getAmountWithoutGst(inv) : 0));
                                  const tds = (inv.enableTds && Number(inv.tdsAmount) > 0) ? Number(inv.tdsAmount) : 0;
                                  const netRec = Math.max(0, gross - tds);
                                  return (
                                    <>
                                      <div style={{ fontWeight: 800 }}>{fmtINR(netRec)}</div>
                                      {tds > 0 && (
                                        <div style={{ fontSize: '0.7rem', color: '#f59e0b', fontWeight: 600, marginTop: 2 }}>
                                          Gross: ₹{Math.round(gross).toLocaleString('en-IN')} (TDS -₹{Math.round(tds).toLocaleString('en-IN')})
                                        </div>
                                      )}
                                    </>
                                  );
                                })()}
                              </td>
                              <td style={{ padding: '0.75rem 1rem', fontSize: '0.82rem', color: '#34d399', fontWeight: 700, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                {fmtINR(inv.paidAmount)}
                              </td>
                              <td style={{ padding: '0.75rem 1rem', fontSize: '0.82rem', color: (inv.balanceDue != null ? inv.balanceDue : Math.max(0, getInvoiceNetReceivable(inv) - (inv.paidAmount || 0))) > 0 ? '#f87171' : 'var(--text-muted)', fontWeight: 700, verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                                {fmtINR(inv.balanceDue != null ? inv.balanceDue : Math.max(0, getInvoiceNetReceivable(inv) - (inv.paidAmount || 0)))}
                              </td>
                              <td style={{ padding: '0.75rem 1rem', verticalAlign: 'middle' }}>
                                <span style={{
                                  padding: '0.28rem 0.65rem',
                                  borderRadius: 20,
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  background: inv.paymentStatus === 'PAID' ? 'rgba(16,185,129,0.12)' : inv.paymentStatus === 'PARTIALLY_PAID' ? 'rgba(245,158,11,0.12)' : 'rgba(239,68,68,0.12)',
                                  color: inv.paymentStatus === 'PAID' ? '#10b981' : inv.paymentStatus === 'PARTIALLY_PAID' ? '#f59e0b' : '#ef4444',
                                  border: `1px solid ${inv.paymentStatus === 'PAID' ? 'rgba(16,185,129,0.25)' : inv.paymentStatus === 'PARTIALLY_PAID' ? 'rgba(245,158,11,0.25)' : 'rgba(239,68,68,0.25)'}`,
                                  whiteSpace: 'nowrap'
                                }}>
                                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'currentColor', display: 'inline-block' }} />
                                  {inv.paymentStatus === 'PARTIALLY_PAID' ? 'PARTIAL' : inv.paymentStatus}
                                </span>
                              </td>
                              <td style={{ padding: '0.75rem 1rem', fontSize: '0.82rem', verticalAlign: 'middle' }}>
                                <span style={{ padding: '0.25rem 0.65rem', borderRadius: '6px', background: 'rgba(124, 58, 237, 0.12)', color: '#a78bfa', fontWeight: 700, fontSize: '0.75rem', border: '1px solid rgba(124, 58, 237, 0.25)', whiteSpace: 'nowrap', display: 'inline-block' }}>
                                  {inv.createdByName || inv.createdBy || 'HASI'}
                                </span>
                              </td>
                              <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center', verticalAlign: 'middle', position: 'sticky', right: 0, zIndex: 11, background: 'var(--bg-card, #ffffff)', boxShadow: '-2px 0 6px rgba(0,0,0,0.06)' }}>
                                {(() => {
                                  const sc = inv.signedCopy;
                                  const status = sc?.status;
                                  const isApproved = status === 'APPROVED';
                                  const isPending = status === 'PENDING' || status === 'IN_PROCESS' || status === 'UPLOADED';
                                  const isRejected = status === 'REJECTED';

                                  let signedIconColor = '#94a3b8';
                                  let signedBgColor = 'rgba(148, 163, 184, 0.12)';
                                  let signedBorderColor = 'rgba(148, 163, 184, 0.3)';
                                  let signedTitle = 'Signed Copy: Not Uploaded (Click to upload)';
                                  let SignedIcon = FileText;

                                  if (isApproved) {
                                    signedIconColor = '#10b981';
                                    signedBgColor = 'rgba(16, 185, 129, 0.14)';
                                    signedBorderColor = 'rgba(16, 185, 129, 0.35)';
                                    signedTitle = `Signed Copy: Approved by Admin (${sc?.images?.length || 1} pages). Click to view.`;
                                    SignedIcon = CheckCircle;
                                  } else if (isRejected) {
                                    signedIconColor = '#ef4444';
                                    signedBgColor = 'rgba(239, 68, 68, 0.14)';
                                    signedBorderColor = 'rgba(239, 68, 68, 0.35)';
                                    signedTitle = `Signed Copy: Rejected (${sc?.rejectionReason || 'Please re-upload'}). Click to re-upload.`;
                                    SignedIcon = AlertCircle;
                                  } else if (isPending) {
                                    signedIconColor = '#f59e0b';
                                    signedBgColor = 'rgba(245, 158, 11, 0.14)';
                                    signedBorderColor = 'rgba(245, 158, 11, 0.35)';
                                    signedTitle = `Signed Copy: In Process / Pending Admin Review (${sc?.images?.length || 1} pages). Click to view.`;
                                    SignedIcon = Clock;
                                  }

                                  const invoiceActions = [
                                    {
                                      id: 'signed_copy',
                                      icon: SignedIcon,
                                      label: 'Signed Copy',
                                      tooltip: signedTitle,
                                      color: signedIconColor,
                                      bgColor: signedBgColor,
                                      borderColor: signedBorderColor,
                                      onClick: () => {
                                        if (isApproved || isPending) {
                                          setSignedPreviewTarget({
                                            _id: inv._id,
                                            docType: 'invoice',
                                            docNumber: inv.invoiceNo,
                                            partyName: inv.customer?.businessName || inv.customer?.name,
                                            signedCopy: inv.signedCopy
                                          });
                                        } else {
                                          setSignedUploadTarget({
                                            id: inv._id,
                                            docType: 'invoice',
                                            docNumber: inv.invoiceNo,
                                            partyName: inv.customer?.businessName || inv.customer?.name,
                                            existingSignedCopy: isRejected ? inv.signedCopy : null
                                          });
                                        }
                                      },
                                      isPrimary: true
                                    },
                                    {
                                      id: 'pdf',
                                      icon: Download,
                                      label: 'Download PDF',
                                      tooltip: 'Download Tax Invoice PDF',
                                      variant: 'purple',
                                      color: '#a78bfa',
                                      onClick: () => openPdfDialog(inv),
                                      isPrimary: true
                                    },
                                    {
                                      id: 'print-invoice',
                                      icon: Printer,
                                      label: 'Print Invoice',
                                      tooltip: 'Print Tax Invoice (Auto-loads images)',
                                      variant: 'blue',
                                      color: '#38bdf8',
                                      onClick: async () => {
                                        try {
                                          triggerPushNotification('🖨️ Preparing Invoice', `Generating GST Tax Invoice for #${inv.invoiceNo}...`, 'info');
                                          await api.downloadInvoicePdf(inv._id, inv.invoiceNo, true);
                                        } catch (err) {
                                          alert('Failed to prepare invoice for printing: ' + err.message);
                                        }
                                      },
                                      isPrimary: true
                                    },
                                    {
                                      id: 'view',
                                      icon: Eye,
                                      label: 'View Details',
                                      tooltip: 'View Invoice Details',
                                      variant: 'default',
                                      color: '#38bdf8',
                                      onClick: () => setViewInvoiceModal(inv),
                                      isPrimary: false
                                    },
                                    ...(inv.balanceDue > 0 ? [
                                      {
                                        id: 'payment',
                                        icon: CreditCard,
                                        label: 'Record Payment',
                                        tooltip: `Record Payment (Due: ₹${inv.balanceDue})`,
                                        variant: 'success',
                                        color: '#34d399',
                                        onClick: () => { setPaymentModalInvoice(inv); setPayAmount(inv.balanceDue); },
                                        isPrimary: false
                                      }
                                    ] : []),
                                    {
                                      id: 'history',
                                      icon: Clock,
                                      label: 'Audit History',
                                      tooltip: 'View Audit History & Staff Log',
                                      variant: 'warning',
                                      color: '#fbbf24',
                                      onClick: () => setSelectedInvoiceHistory(inv),
                                      isPrimary: false
                                    },
                                    {
                                      id: 'edit',
                                      icon: Edit2,
                                      label: 'Edit',
                                      tooltip: 'Edit Invoice',
                                      variant: 'primary',
                                      onClick: () => handleOpenCreateTab(inv),
                                      isPrimary: false
                                    },
                                    {
                                      id: 'clone',
                                      icon: Copy,
                                      label: 'Clone',
                                      tooltip: 'Clone / Duplicate Invoice (Reset Dates/Status)',
                                      variant: 'secondary',
                                      color: '#8b5cf6',
                                      onClick: () => handleCloneInvoice(inv),
                                      isPrimary: false
                                    },
                                    {
                                      id: 'delete',
                                      icon: Trash2,
                                      label: 'Delete',
                                      tooltip: 'Delete Invoice',
                                      variant: 'danger',
                                      color: '#f87171',
                                      onClick: () => handleDeleteInvoice(inv._id, inv.invoiceNo),
                                      isPrimary: false
                                    }
                                  ];

                                  return <SmartActionGroup actions={invoiceActions} maxInlineMobile={2} align="center" />;
                                })()}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>

                  </>
                );
              })()}
            </div>
          </div>

          {/* Clean Full-Width Infinite Scroll & Pagination Dock */}
          {(() => {
            const displayedInvoices = periodInvoices
              .filter(inv => matchSearchQuery(inv, search, [
                'invoiceNo', 'ourChallanNo', 'challanNo', 'orderNo', 'dispatchDocNo',
                'customer.name', 'customer.businessName', 'customer.phone', 'customer.gstin',
                'items.itemName', 'items.jobNo', 'items.lotNo', 'items.partyChallan', 'items.ourChallanNo', 'items.hsnCode'
              ]))
              .filter(inv => {
                if (!signedCopyFilter || signedCopyFilter === 'All') return true;
                const sc = inv.signedCopy;
                const st = sc?.status;
                if (signedCopyFilter === 'NOT_UPLOADED') {
                  return !sc || !st || st === 'NONE' || (!sc.images?.length && !sc.pdfUrl && !sc.fileUrl && st !== 'APPROVED' && st !== 'PENDING' && st !== 'REJECTED');
                }
                if (signedCopyFilter === 'PENDING') return st === 'PENDING' || st === 'IN_PROCESS' || st === 'UPLOADED';
                if (signedCopyFilter === 'APPROVED') return st === 'APPROVED';
                if (signedCopyFilter === 'REJECTED') return st === 'REJECTED';
                return true;
              });
            const totalCount = displayedInvoices.length;
            const step = typeof invoicePageSize === 'number' ? invoicePageSize : 25;
            const totalPages = Math.max(1, Math.ceil(totalCount / (invoicePageSize === 'all' ? Math.max(1, totalCount) : step)));
            const currentCount = invoicePageSize === 'all' ? totalCount : Math.min(totalCount, invoiceVisibleCount);
            const currentPage = Math.min(totalPages, Math.max(1, Math.ceil(currentCount / (invoicePageSize === 'all' ? Math.max(1, totalCount) : step))));

            if (totalCount === 0) return null;

            return (
              <InfiniteScrollPagination
                hasMore={currentCount < totalCount}
                loading={loading && invoices.length === 0}
                loadingMore={invoiceLoadingMore}
                onLoadMore={handleLoadMoreInvoices}
                page={currentPage}
                pages={totalPages}
                total={totalCount}
                currentCount={currentCount}
                itemName="invoices"
                pageSize={invoicePageSize}
                pageSizeOptions={[25, 50, 100, 250, 'All']}
                onPageSizeChange={(newSize) => {
                  const s = newSize === 'All' ? 'all' : Number(newSize);
                  setInvoicePageSize(s);
                  setInvoiceVisibleCount(s === 'all' ? totalCount : s);
                }}
                onLoadAll={() => {
                  setInvoicePageSize('all');
                  setInvoiceVisibleCount(totalCount);
                }}
                onPrevPage={() => {
                  setInvoiceVisibleCount(v => Math.max(step, v - step));
                }}
                onNextPage={() => {
                  setInvoiceVisibleCount(v => Math.min(totalCount, v + step));
                }}
                onFirstPage={() => {
                  setInvoiceVisibleCount(step);
                }}
                onLastPage={() => {
                  setInvoiceVisibleCount(totalCount);
                }}
              />
            );
          })()}
        </div>
      )}

      {/* ── TAB: DELIVERY CHALLANS HUB ─────────────────────────────────────── */}
      {activeTab === 'challans' && (
        <Suspense fallback={<SkeletonTable rows={6} cols={5} />}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {isCorporateEntity ? (
              <CorporateDeliveryChallanPanel
                companyEntity={companyEntity}
                onNavigateToBilling={(newInv) => {
                  loadData();
                  setActiveTab('invoices');
                }}
              />
            ) : department === 'stitching' ? (
              <StitchingChallanPanel
                onNavigateToBilling={(ch) => {
                  loadInvoiceFromChallan(ch);
                  setActiveTab('create');
                }}
              />
            ) : (
              <FabricInventoryPanel
                department="digital_print"
                onlyChallan={true}
                onNavigateToBilling={(ch) => {
                  loadInvoiceFromChallan(ch);
                  setActiveTab('create');
                }}
              />
            )}
          </div>
        </Suspense>
      )}

      {/* ── TAB 2: INVOICE GENERATOR / EDITOR (myBillBook style) ────────────── */}
      {activeTab === 'create' && (
        <div className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', position: 'relative', background: 'rgba(15, 23, 42, 0.72)', borderRadius: '16px', border: '1px solid rgba(255, 255, 255, 0.12)', boxShadow: '0 8px 32px rgba(2, 6, 23, 0.45)', backdropFilter: 'blur(18px)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ width: 38, height: 38, borderRadius: 10, background: 'linear-gradient(135deg, #7c3aed, #6366f1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', boxShadow: '0 4px 12px rgba(124, 58, 237, 0.25)' }}>
                <Receipt size={20} />
              </div>
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800, color: '#ffffff', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {editingInvoiceId ? `Edit Tax Invoice — ${invoiceForm.invoiceNo}` : 'New GST Tax Invoice Generator'}
                </h3>
              </div>
              <EntityBrandBadge entityId={invoiceForm.issuingCompany || companyEntity} />
            </div>
            <div style={{ display: 'flex', gap: '0.65rem' }}>
              <button
                className="btn-secondary"
                onClick={() => setActiveTab('invoices')}
                style={{ padding: '0.5rem 1.1rem', borderRadius: 8, fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#e2e8f0' }}
              >
                Cancel
              </button>
              <button
                className="btn-primary"
                onClick={handleSaveInvoice}
                disabled={loading}
                style={{
                  padding: '0.55rem 1.3rem',
                  borderRadius: 8,
                  fontWeight: 800,
                  fontSize: '0.88rem',
                  background: 'linear-gradient(135deg, #7c3aed, #6366f1)',
                  color: '#ffffff',
                  border: 'none',
                  boxShadow: '0 4px 14px rgba(124, 58, 237, 0.3)',
                  cursor: loading ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px'
                }}
              >
                <CheckCircle size={16} />
                {loading ? 'Saving...' : editingInvoiceId ? 'Update Invoice' : 'Save & Issue Invoice'}
              </button>
            </div>
          </div>

          {/* Core Metadata */}
          <div id="inv-sec-meta" data-form-section="true" data-section-title="Metadata & Taxes" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div>
              <label style={{ ...labelStyle, color: '#a78bfa', fontWeight: 800 }}>🏢 ISSUING COMPANY (SELLER) *</label>
              <select
                value={invoiceForm.issuingCompany || companyEntity}
                onChange={async e => {
                  const selected = normalizeCompanyEntity(e.target.value);
                  const isCorp = ['Sobise', 'Elite Edition', 'Elite Fabtex', 'Elite Online', 'Ethno wear', 'Yamunaji', 'EXEDP'].includes(selected);
                  setInvoiceForm(f => ({
                    ...f,
                    issuingCompany: selected,
                    notes: `Thank you for doing business with ${selected}!`,
                    customer: editingInvoiceId ? f.customer : {
                      customerId: '',
                      name: '',
                      businessName: '',
                      phone: '',
                      email: '',
                      gstin: '',
                      billingAddress: '',
                      shippingAddress: '',
                      state: 'Gujarat',
                      stateCode: '24'
                    },
                    items: editingInvoiceId ? f.items : (isCorp ? [
                      { itemName: '', hsnCode: '', qty: 1, unit: 'Pcs', unitPrice: 0, discountPct: 0, taxRate: 5, totalAmount: 0 }
                    ] : [
                      { itemName: 'Digital Printing Service (Fabric)', hsnCode: '998821', qty: 100, unit: 'Meters', unitPrice: 45, discountPct: 0, taxRate: 5, butterPaper: false, jobNo: '', lotNo: '', partyChallan: '', ourChallanNo: '', imageUrl: '', totalAmount: 4500 }
                    ])
                  }));
                  api.getNextInvoiceNo(selected).then(nextRes => {
                    if (nextRes?.invoiceNo) {
                      setInvoiceForm(f => ({ ...f, invoiceNo: nextRes.invoiceNo, invoiceSeq: nextRes.nextSeq }));
                    }
                  }).catch(() => { });
                  fetchMasterData(selected);
                }}
                style={{
                  ...inputStyle,
                  fontWeight: '800',
                  color: '#c4b5fd',
                  background: 'rgba(124, 58, 237, 0.14)',
                  border: '1px solid rgba(167, 139, 250, 0.45)',
                  cursor: 'pointer'
                }}
              >
                <option value="Elite Edition">🏢 Elite Edition</option>
                <option value="Elite Digital Prints">🏢 Elite Digital Prints</option>
                <option value="EXEDP">🏢 EXEDP (Old Data)</option>
                <option value="Elite Fabtex">🏢 Elite Fabtex</option>
                <option value="Sobise">🏢 Sobise</option>
                <option value="Elite Stitching">🏢 Elite Stitching</option>
                <option value="Elite Online">🏢 Elite Online</option>
                <option value="Ethno wear">🏢 Ethno wear</option>
                <option value="Yamunaji">🏢 Yamunaji</option>
              </select>
            </div>
            <div>
              <label style={labelStyle}>Invoice No. *</label>
              <input
                type="text"
                value={invoiceForm.invoiceNo}
                onChange={e => setInvoiceForm(f => ({ ...f, invoiceNo: e.target.value }))}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Challan No.</label>
              <input
                type="text"
                value={invoiceForm.ourChallanNo || ''}
                onChange={e => setInvoiceForm(f => ({ ...f, ourChallanNo: e.target.value }))}
                placeholder={isCorporateInvoice ? "e.g. EE/DC/001" : "e.g. EDP-101"}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Invoice Date *</label>
              <input
                type="date"
                value={formatForInputDate(invoiceForm.invoiceDate)}
                onChange={e => setInvoiceForm(f => ({ ...f, invoiceDate: e.target.value }))}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={labelStyle}>Due Date</label>
              <input
                type="date"
                value={formatForInputDate(invoiceForm.dueDate)}
                onChange={e => setInvoiceForm(f => ({ ...f, dueDate: e.target.value }))}
                style={inputStyle}
              />
            </div>
            <div>
              <label style={{ ...labelStyle, color: '#a78bfa', fontWeight: 800 }}>⚡ GST Tax Type (Dynamic)</label>
              <select
                value={invoiceForm.taxType}
                onChange={e => setInvoiceForm(f => ({ ...f, taxType: e.target.value }))}
                style={{
                  ...inputStyle,
                  fontWeight: '700',
                  color: '#a78bfa',
                  background: 'rgba(124, 58, 237, 0.15)',
                  border: '1px solid rgba(167, 139, 250, 0.5)'
                }}
              >
                <option value="CGST_SGST">Intra-State (CGST + SGST)</option>
                <option value="IGST">Inter-State (IGST)</option>
              </select>
            </div>
          </div>

          {/* Customer Selection */}
          <div id="inv-sec-customer" data-form-section="true" data-section-title="Customer / Party" style={{ background: 'rgba(11, 17, 32, 0.55)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '12px', padding: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#60a5fa', textTransform: 'uppercase' }}>🏢 Billed To (Customer Details)</div>
              <button type="button" onClick={() => setShowCustomerModal(true)} style={{ background: 'none', border: 'none', color: '#a78bfa', fontSize: '0.75rem', cursor: 'pointer', textDecoration: 'underline' }}>
                + Add New Customer
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <div>
                <label style={labelStyle}>Select Saved Customer</label>
                <select
                  onChange={e => handleCustomerSelect(e.target.value)}
                  style={inputStyle}
                >
                  <option value="">-- Choose Customer --</option>
                  {customers.map(c => (
                    <option key={c._id} value={c.name}>{c.businessName ? `${c.businessName} (${c.name})` : c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={labelStyle}>Customer / Party Name *</label>
                <input
                  id="invoice-customer-name"
                  type="text"
                  required
                  value={invoiceForm.customer.name}
                  onChange={e => setInvoiceForm(f => ({ ...f, customer: { ...f.customer, name: e.target.value } }))}
                  style={inputStyle}
                  placeholder="e.g. Acme Prints Ltd."
                />
              </div>

              <div>
                <label style={labelStyle}>GSTIN Number</label>
                <input
                  type="text"
                  value={invoiceForm.customer.gstin || ''}
                  onChange={handleInvoiceCustGstinChange}
                  style={inputStyle}
                  placeholder="e.g. 24AAAFE1234F1Z5"
                />
              </div>

              <div>
                <label style={labelStyle}>Billing Address</label>
                <input
                  type="text"
                  value={invoiceForm.customer.billingAddress || ''}
                  onChange={e => setInvoiceForm(f => ({ ...f, customer: { ...f.customer, billingAddress: e.target.value } }))}
                  style={inputStyle}
                  placeholder="Street / Area / Complex"
                />
              </div>

              <div>
                <label style={labelStyle}>
                  PIN Code {pincodeLoadingInvoice && <RefreshCw size={11} className="spin" color="#a78bfa" style={{ display: 'inline', marginLeft: 4 }} />}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={invoiceForm.customer.pincode || ''}
                  onChange={handleInvoiceCustPincodeChange}
                  onBlur={() => resolveInvoiceCustPincode(invoiceForm.customer.pincode)}
                  style={{ ...inputStyle, fontWeight: 700, letterSpacing: '1px' }}
                  placeholder="e.g. 395006 or 110024"
                />
              </div>

              <div>
                <label style={labelStyle}>City / District</label>
                <input
                  type="text"
                  value={invoiceForm.customer.city || ''}
                  onChange={handleInvoiceCustCityChange}
                  onBlur={() => handleInvoiceCustCityChange({ target: { value: invoiceForm.customer.city } })}
                  style={inputStyle}
                  placeholder="e.g. Surat, Delhi, Mumbai"
                />
              </div>

              <div>
                <label style={labelStyle}>State & Code</label>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input
                    type="text"
                    value={invoiceForm.customer.state || ''}
                    onChange={handleInvoiceCustStateChange}
                    style={{ ...inputStyle, flex: 1 }}
                    placeholder="e.g. Gujarat"
                  />
                  <input
                    type="text"
                    value={invoiceForm.customer.stateCode || ''}
                    onChange={e => {
                      const code = e.target.value;
                      setInvoiceForm(f => ({
                        ...f,
                        customer: { ...f.customer, stateCode: code },
                        taxType: code && code !== '24' ? 'IGST' : 'CGST_SGST'
                      }));
                    }}
                    style={{ ...inputStyle, width: '48px', textAlign: 'center', fontWeight: 700 }}
                    placeholder="24"
                  />
                </div>
              </div>

              <div>
                <label style={labelStyle}>Country</label>
                <input
                  type="text"
                  value={invoiceForm.customer.country || 'India'}
                  onChange={e => setInvoiceForm(f => ({ ...f, customer: { ...f.customer, country: e.target.value } }))}
                  style={inputStyle}
                  placeholder="India"
                />
              </div>
            </div>
          </div>

          {/* Dynamic Products / Line Items Table */}
          <div id="inv-sec-items" data-form-section="true" data-section-title="Line Items" style={{ background: 'rgba(11, 17, 32, 0.55)', border: '1px solid rgba(255, 255, 255, 0.1)', borderRadius: '12px', padding: '1rem', overflowX: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 800, color: '#60a5fa', textTransform: 'uppercase' }}>📦 Invoice Line Items</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                {!isCorporateInvoice && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', fontWeight: 700, color: '#fbbf24', cursor: 'pointer', background: 'rgba(251,191,36,0.12)', padding: '0.3rem 0.65rem', borderRadius: '5px', border: '1px solid rgba(251,191,36,0.3)' }}>
                    <input
                      type="checkbox"
                      checked={invoiceForm.items.length > 0 && invoiceForm.items.every(it => it.butterPaper)}
                      ref={el => { if (el) el.indeterminate = invoiceForm.items.some(it => it.butterPaper) && !invoiceForm.items.every(it => it.butterPaper); }}
                      onChange={e => {
                        const checked = e.target.checked;
                        setInvoiceForm(f => ({
                          ...f,
                          isButterPaperUsed: checked,
                          items: f.items.map(item => ({ ...item, butterPaper: checked }))
                        }));
                      }}
                    />
                    🧈 Butter Paper Used (+ ₹3/m Rate)
                  </label>
                )}
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  {!isCorporateInvoice && (
                    <button
                      type="button"
                      onClick={handleResyncMetersFromChallans}
                      className="btn-secondary"
                      style={{
                        padding: '0.35rem 0.8rem',
                        fontSize: '0.75rem',
                        color: '#38bdf8',
                        borderColor: 'rgba(56, 189, 248, 0.4)',
                        background: 'rgba(56, 189, 248, 0.12)',
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.3rem'
                      }}
                      title="Fetch latest metres, fabric name & job details from linked Delivery Challan(s)"
                    >
                      <RefreshCw size={13} /> 🔄 Re-sync Fabric & Meters
                    </button>
                  )}
                  <button type="button" id="invoice-add-item-btn" onClick={handleAddItemRow} className="btn-secondary" style={{ padding: '0.35rem 0.8rem', fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <Plus size={13} /> Add Item Row
                  </button>
                </div>
              </div>
            </div>

            {/* Invoice Line Items Table with aligned heights and generous column widths */}
            <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', width: '100%' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: isCorporateInvoice ? '960px' : '1060px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.14)', fontSize: '0.72rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                    <th style={{ padding: '0.5rem 0.4rem', minWidth: '290px' }}>Item Description & Details</th>
                    <th style={{ padding: '0.5rem 0.4rem', width: '105px', minWidth: '105px' }}>HSN</th>
                    <th style={{ padding: '0.5rem 0.4rem', width: '95px', minWidth: '95px' }}>Qty</th>
                    <th style={{ padding: '0.5rem 0.4rem', width: '105px', minWidth: '105px' }}>Unit</th>
                    <th style={{ padding: '0.5rem 0.4rem', width: '105px', minWidth: '105px' }}>Price (₹)</th>
                    {!isCorporateInvoice && (
                      <th style={{ padding: '0.5rem 0.4rem', width: '80px', minWidth: '80px', textAlign: 'center' }}>🧈 Butter</th>
                    )}
                    <th style={{ padding: '0.5rem 0.4rem', width: '75px', minWidth: '75px' }}>Disc %</th>
                    <th style={{ padding: '0.5rem 0.4rem', width: '120px', minWidth: '120px', textAlign: 'right' }}>Total (₹)</th>
                    <th style={{ padding: '0.5rem 0.4rem', width: '38px', minWidth: '38px', textAlign: 'center' }}></th>
                  </tr>
                </thead>
                <tbody>
                  {calculatedInvoice.items.map((it, idx) => {
                    const rowInputStyle = {
                      width: '100%',
                      height: '36px',
                      padding: '0.35rem 0.5rem',
                      fontSize: '0.84rem',
                      fontWeight: 600,
                      background: 'rgba(11, 17, 32, 0.85)',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      borderRadius: '6px',
                      color: '#ffffff',
                      boxSizing: 'border-box',
                      outline: 'none'
                    };

                    return (
                      <tr key={idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', verticalAlign: 'top' }}>
                        <td style={{ padding: '0.4rem', verticalAlign: 'top' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', height: '36px' }}>
                              {it.imageUrl && (
                                <img
                                  src={convertDriveUrl(it.imageUrl, it.itemName)}
                                  alt="Design"
                                  style={{ width: 32, height: 32, borderRadius: 4, objectFit: 'cover', border: '1px solid rgba(255, 255, 255, 0.18)', flexShrink: 0 }}
                                  onError={e => { e.target.style.display = 'none'; }}
                                />
                              )}
                              <input
                                id={`invoice-item-name-${idx}`}
                                type="text"
                                list={`items-list-${idx}`}
                                value={it.itemName}
                                onChange={e => handleItemChange(idx, 'itemName', e.target.value)}
                                placeholder="Type item or select..."
                                style={{ ...rowInputStyle, fontWeight: 700 }}
                              />
                              <datalist id={`items-list-${idx}`}>
                                {itemsList.map(item => <option key={item._id} value={item.itemName} />)}
                              </datalist>
                            </div>

                            {/* Visible Fabric & Description badge */}
                            {(it.fabric || it.fabricName || it.description) && (
                              <div style={{ fontSize: '0.72rem', color: '#c7d2fe', background: 'rgba(99, 102, 241, 0.18)', padding: '2px 8px', borderRadius: 4, border: '1px solid rgba(129, 140, 248, 0.35)', display: 'flex', alignItems: 'center', gap: 5, width: 'fit-content' }}>
                                <span>🧵</span>
                                <span style={{ fontWeight: 700 }}>
                                  {it.fabric || it.fabricName ? `Fabric: ${it.fabric || it.fabricName}` : it.description}
                                </span>
                                {it.description && !it.description.includes(it.fabric || it.fabricName || '') && (
                                  <span style={{ color: '#94a3b8', fontWeight: 500 }}>({it.description})</span>
                                )}
                              </div>
                            )}

                            {/* Sub-inputs: General Note / Ref for Corporate entities, or Job No, Lot No, Party Challan for Digital Prints */}
                            {isCorporateInvoice ? (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center', marginTop: '1px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.15)', borderRadius: '4px', overflow: 'hidden', flex: '1 1 200px' }}>
                                  <span style={{ fontSize: '0.64rem', fontWeight: 800, background: 'rgba(30, 41, 59, 0.9)', color: '#cbd5e1', padding: '2px 6px', borderRight: '1px solid rgba(255, 255, 255, 0.14)', userSelect: 'none' }}>Note/Desc</span>
                                  <input
                                    type="text"
                                    value={it.description || ''}
                                    onChange={e => handleItemChange(idx, 'description', e.target.value)}
                                    placeholder="Optional description / details..."
                                    title="Item Description / Note"
                                    style={{ border: 'none', outline: 'none', fontSize: '0.74rem', padding: '2px 5px', width: '100%', color: '#ffffff', background: 'transparent' }}
                                  />
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.15)', borderRadius: '4px', overflow: 'hidden' }}>
                                  <span style={{ fontSize: '0.64rem', fontWeight: 800, background: 'rgba(30, 41, 59, 0.9)', color: '#cbd5e1', padding: '2px 6px', borderRight: '1px solid rgba(255, 255, 255, 0.14)', userSelect: 'none' }}>Ref / Challan</span>
                                  <input
                                    type="text"
                                    value={it.ourChallanNo || ''}
                                    onChange={e => handleItemChange(idx, 'ourChallanNo', e.target.value)}
                                    placeholder="e.g. DC-01"
                                    title="Challan or Reference No"
                                    style={{ border: 'none', outline: 'none', fontSize: '0.74rem', fontWeight: 700, padding: '2px 5px', width: '85px', color: '#ffffff', background: 'transparent' }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', alignItems: 'center', marginTop: '1px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.15)', borderRadius: '4px', overflow: 'hidden' }}>
                                  <span style={{ fontSize: '0.64rem', fontWeight: 800, background: 'rgba(30, 41, 59, 0.9)', color: '#cbd5e1', padding: '2px 5px', borderRight: '1px solid rgba(255, 255, 255, 0.14)', userSelect: 'none' }}>Job</span>
                                  <input
                                    type="text"
                                    value={it.jobNo || ''}
                                    onChange={e => handleItemChange(idx, 'jobNo', e.target.value)}
                                    placeholder="Job No"
                                    title="Job Card No"
                                    style={{ border: 'none', outline: 'none', fontSize: '0.74rem', fontWeight: 700, padding: '2px 5px', width: '65px', color: '#ffffff', background: 'transparent' }}
                                  />
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.15)', borderRadius: '4px', overflow: 'hidden' }}>
                                  <span style={{ fontSize: '0.64rem', fontWeight: 800, background: 'rgba(30, 41, 59, 0.9)', color: '#cbd5e1', padding: '2px 5px', borderRight: '1px solid rgba(255, 255, 255, 0.14)', userSelect: 'none' }}>Lot</span>
                                  <input
                                    type="text"
                                    value={it.lotNo || ''}
                                    onChange={e => handleItemChange(idx, 'lotNo', e.target.value)}
                                    placeholder="Lot No"
                                    title="Lot No"
                                    style={{ border: 'none', outline: 'none', fontSize: '0.74rem', fontWeight: 700, padding: '2px 5px', width: '60px', color: '#ffffff', background: 'transparent' }}
                                  />
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.15)', borderRadius: '4px', overflow: 'hidden' }}>
                                  <span style={{ fontSize: '0.64rem', fontWeight: 800, background: 'rgba(30, 41, 59, 0.9)', color: '#cbd5e1', padding: '2px 5px', borderRight: '1px solid rgba(255, 255, 255, 0.14)', userSelect: 'none' }}>Party Ch.</span>
                                  <input
                                    type="text"
                                    value={it.partyChallan || ''}
                                    onChange={e => handleItemChange(idx, 'partyChallan', e.target.value)}
                                    placeholder="Party Challan"
                                    title="Party / Vendor Challan"
                                    style={{ border: 'none', outline: 'none', fontSize: '0.74rem', fontWeight: 700, padding: '2px 5px', width: '85px', color: '#ffffff', background: 'transparent' }}
                                  />
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.15)', borderRadius: '4px', overflow: 'hidden' }}>
                                  <span style={{ fontSize: '0.64rem', fontWeight: 800, background: 'rgba(30, 41, 59, 0.9)', color: '#cbd5e1', padding: '2px 5px', borderRight: '1px solid rgba(255, 255, 255, 0.14)', userSelect: 'none' }}>Our Ch.</span>
                                  <input
                                    type="text"
                                    value={it.ourChallanNo || ''}
                                    onChange={e => handleItemChange(idx, 'ourChallanNo', e.target.value)}
                                    placeholder="Delivery Ch."
                                    title="Our Delivery Challan No"
                                    style={{ border: 'none', outline: 'none', fontSize: '0.74rem', fontWeight: 700, padding: '2px 5px', width: '85px', color: '#ffffff', background: 'transparent' }}
                                  />
                                </div>

                                <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.15)', borderRadius: '4px', overflow: 'hidden', flex: '1 1 110px' }}>
                                  <span style={{ fontSize: '0.64rem', fontWeight: 800, background: 'rgba(30, 41, 59, 0.9)', color: '#cbd5e1', padding: '2px 5px', borderRight: '1px solid rgba(255, 255, 255, 0.14)', userSelect: 'none' }}>Design URL</span>
                                  <input
                                    type="text"
                                    value={it.imageUrl || ''}
                                    onChange={e => handleItemChange(idx, 'imageUrl', e.target.value)}
                                    placeholder="Paste design link..."
                                    title={it.imageUrl || 'Design Image URL'}
                                    style={{ border: 'none', outline: 'none', fontSize: '0.74rem', padding: '2px 5px', width: '100%', color: '#ffffff', background: 'transparent' }}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '0.4rem', verticalAlign: 'top' }}>
                          <input
                            type="text"
                            value={it.hsnCode}
                            onChange={e => handleItemChange(idx, 'hsnCode', e.target.value)}
                            placeholder="HSN"
                            style={{ ...rowInputStyle, textAlign: 'center' }}
                          />
                        </td>
                        <td style={{ padding: '0.4rem', verticalAlign: 'top' }}>
                          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', height: '36px' }}>
                            <input
                              id={`invoice-item-qty-${idx}`}
                              data-primary-qty={idx === 0 ? "true" : undefined}
                              type="number"
                              step="0.01"
                              value={it.qty}
                              onChange={e => handleItemChange(idx, 'qty', e.target.value)}
                              placeholder="0"
                              style={{
                                ...rowInputStyle,
                                textAlign: 'right',
                                paddingRight: it.isLocked ? '24px' : '0.5rem',
                                backgroundColor: it.isLocked ? 'rgba(251, 191, 36, 0.12)' : undefined,
                                borderColor: it.isLocked ? 'rgba(251, 191, 36, 0.5)' : undefined
                              }}
                            />
                            {it.isLocked && (
                              <Lock size={12} style={{ position: 'absolute', right: 6, color: '#fbbf24', pointerEvents: 'none' }} title="Imported from Delivery Challan (editable anytime)" />
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '0.4rem', verticalAlign: 'top' }}>
                          <select
                            value={it.unit}
                            onChange={e => handleItemChange(idx, 'unit', e.target.value)}
                            style={{ ...rowInputStyle, padding: '0.35rem 0.35rem', cursor: 'pointer' }}
                          >
                            <option value="Meters">Meters</option>
                            <option value="KG">KG</option>
                            <option value="Kg">Kg</option>
                            <option value="Pcs">Pcs</option>
                            <option value="Rolls">Rolls</option>
                            <option value="Ltr">Ltr</option>
                            <option value="Boxes">Boxes</option>
                            <option value="Bags">Bags</option>
                            <option value="Set">Set</option>
                            <option value="Hours">Hours</option>
                          </select>
                        </td>
                        <td style={{ padding: '0.4rem', verticalAlign: 'top' }}>
                          <input
                            id={`invoice-item-price-${idx}`}
                            type="number"
                            value={it.unitPrice}
                            onChange={e => handleItemChange(idx, 'unitPrice', e.target.value)}
                            placeholder="0.00"
                            style={{ ...rowInputStyle, textAlign: 'right' }}
                          />
                          {!isCorporateInvoice && it.butterPaper && (
                            <span style={{ fontSize: '0.66rem', color: '#fbbf24', fontWeight: 800, display: 'block', textAlign: 'right', marginTop: '2px' }}>
                              Eff: ₹{(parseFloat(it.unitPrice || 0) + 3).toFixed(2)}
                            </span>
                          )}
                        </td>
                        {/* Per-item Butter Paper Toggle - Only for Digital Prints */}
                        {!isCorporateInvoice && (
                          <td style={{ padding: '0.4rem', verticalAlign: 'top', textAlign: 'center' }}>
                            <div style={{
                              height: '36px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: it.butterPaper ? 'rgba(251, 191, 36, 0.16)' : 'rgba(11, 17, 32, 0.85)',
                              border: `1px solid ${it.butterPaper ? 'rgba(251, 191, 36, 0.5)' : 'rgba(255, 255, 255, 0.16)'}`,
                              borderRadius: '6px',
                              padding: '0 4px',
                              boxSizing: 'border-box'
                            }}>
                              <label
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  cursor: 'pointer',
                                  margin: 0,
                                  userSelect: 'none'
                                }}
                                title="Toggle Butter Paper (+₹3/m)"
                              >
                                <input
                                  type="checkbox"
                                  checked={!!it.butterPaper}
                                  onChange={e => {
                                    const checked = e.target.checked;
                                    setInvoiceForm(f => ({
                                      ...f,
                                      items: f.items.map((item, i) => i === idx ? { ...item, butterPaper: checked } : item)
                                    }));
                                  }}
                                  style={{
                                    cursor: 'pointer',
                                    width: '16px',
                                    height: '16px',
                                    accentColor: '#f59e0b',
                                    margin: 0
                                  }}
                                />
                                <span style={{ fontSize: '0.68rem', color: it.butterPaper ? '#fbbf24' : '#94a3b8', fontWeight: 800 }}>
                                  {it.butterPaper ? '+₹3' : 'No'}
                                </span>
                              </label>
                            </div>
                          </td>
                        )}
                        <td style={{ padding: '0.4rem', verticalAlign: 'top' }}>
                          <input
                            type="number"
                            value={it.discountPct}
                            onChange={e => handleItemChange(idx, 'discountPct', e.target.value)}
                            placeholder="0"
                            style={{ ...rowInputStyle, textAlign: 'right' }}
                          />
                        </td>
                        <td style={{ padding: '0.4rem', verticalAlign: 'top', textAlign: 'right' }}>
                          <div style={{
                            height: '36px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            fontSize: '0.92rem',
                            fontWeight: 900,
                            color: '#ffffff',
                            fontVariantNumeric: 'tabular-nums',
                            whiteSpace: 'nowrap'
                          }}>
                            ₹ {(it.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        </td>
                        <td style={{ padding: '0.4rem', verticalAlign: 'top', textAlign: 'center' }}>
                          <div style={{ height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            <button
                              type="button"
                              onClick={() => handleRemoveItemRow(idx)}
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: '6px',
                                background: 'none',
                                border: 'none',
                                color: '#f87171',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                transition: 'background 0.15s'
                              }}
                              title="Remove line item"
                              onMouseEnter={e => e.currentTarget.style.background = 'rgba(239, 68, 68, 0.18)'}
                              onMouseLeave={e => e.currentTarget.style.background = 'none'}
                            >
                              <X size={15} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Financial Summary & Tax Breakdown Box */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem', marginTop: '1rem', alignItems: 'start' }}>
            {/* Left Card: Customer Notes & Contractual Terms */}
            <div id="inv-sec-notes" data-form-section="true" data-section-title="Notes & Terms" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem', background: 'rgba(11, 17, 32, 0.65)', border: '1px solid rgba(255, 255, 255, 0.12)', borderRadius: '12px', boxShadow: '0 4px 16px rgba(2, 6, 23, 0.35)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.6rem' }}>
                <FileText size={18} style={{ color: '#60a5fa' }} />
                <div style={{ fontSize: '0.88rem', fontWeight: 800, color: '#ffffff' }}>Customer Notes & Supply Terms</div>
              </div>

              <div>
                <label style={{ ...labelStyle, color: '#cbd5e1', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Notes for Customer</span>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 400 }}>Optional</span>
                </label>
                <textarea
                  rows={3}
                  value={invoiceForm.notes}
                  onChange={e => setInvoiceForm(f => ({ ...f, notes: e.target.value }))}
                  placeholder="e.g. Thank you for your business! Please quote invoice number during NEFT/RTGS payment transfer."
                  style={{ ...inputStyle, background: 'rgba(11, 17, 32, 0.88)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#ffffff', resize: 'vertical' }}
                />
              </div>

              <div>
                <label style={{ ...labelStyle, color: '#cbd5e1', display: 'flex', justifyContent: 'space-between' }}>
                  <span>Terms & Conditions</span>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 400 }}>Contractual</span>
                </label>
                <textarea
                  rows={3}
                  value={invoiceForm.terms}
                  onChange={e => setInvoiceForm(f => ({ ...f, terms: e.target.value }))}
                  placeholder="e.g. 1. Goods once sold will not be taken back. 2. Interest @ 18% p.a. will be charged after due date. 3. Subject to Surat jurisdiction only."
                  style={{ ...inputStyle, background: 'rgba(11, 17, 32, 0.88)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#ffffff', resize: 'vertical' }}
                />
              </div>

              <div style={{ fontSize: '0.73rem', color: '#cbd5e1', background: 'rgba(15, 23, 42, 0.65)', padding: '0.5rem 0.75rem', borderRadius: 6, border: '1px dashed rgba(255, 255, 255, 0.18)' }}>
                💡 <strong style={{ color: '#ffffff' }}>Audit Note:</strong> Standard legal declaration will accompany bank account details on the PDF.
              </div>
            </div>

            {/* Right Card: Financial Summary, Taxes, TDS & Settlement */}
            <div id="inv-sec-totals" data-form-section="true" data-section-title="Summary & Total" style={{
              padding: '0.85rem 1rem',
              background: 'rgba(11, 17, 32, 0.65)',
              border: '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '12px',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              boxShadow: '0 4px 16px rgba(2, 6, 23, 0.35)',
              fontFamily: "var(--font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif)"
            }}>

              {/* Financial Dock Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.45rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Calculator size={16} style={{ color: '#60a5fa' }} />
                  <span style={{ fontSize: '0.88rem', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.01em' }}>Tax & Financial Summary</span>
                </div>
                {(() => {
                  const activeGstRate = invoiceForm.gstRate !== undefined && invoiceForm.gstRate !== null
                    ? parseFloat(invoiceForm.gstRate)
                    : parseFloat(invoiceForm.items?.[0]?.taxRate ?? 5);
                  const safeRate = isNaN(activeGstRate) ? 5 : activeGstRate;
                  return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>
                        <span>GST:</span>
                        <select
                          value={safeRate}
                          onChange={e => {
                            const nextRate = parseFloat(e.target.value);
                            setInvoiceForm(f => ({
                              ...f,
                              gstRate: nextRate,
                              items: (f.items || []).map(item => ({ ...item, taxRate: nextRate }))
                            }));
                          }}
                          style={{
                            height: '26px',
                            padding: '0 0.4rem',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            background: 'rgba(15, 23, 42, 0.92)',
                            border: '1px solid rgba(59, 130, 246, 0.5)',
                            borderRadius: '6px',
                            color: '#93c5fd',
                            cursor: 'pointer',
                            outline: 'none'
                          }}
                          title="Select GST rate applied at bottom summary"
                        >
                          <option value={0}>0%</option>
                          <option value={5}>5%</option>
                          <option value={12}>12%</option>
                          <option value={18}>18%</option>
                          <option value={28}>28%</option>
                        </select>
                      </label>
                      <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '0.15rem 0.55rem', borderRadius: '9999px', background: 'rgba(59, 130, 246, 0.16)', color: '#93c5fd', border: '1px solid rgba(59, 130, 246, 0.35)' }}>
                        {invoiceForm.taxType === 'IGST' ? `⚡ IGST ${safeRate}%` : `⚡ CGST ${safeRate / 2}% + SGST ${safeRate / 2}%`}
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* Breakdown Rows */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.82rem' }}>
                {/* Subtotal */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#cbd5e1', fontWeight: 500 }}>Taxable Subtotal:</span>
                  <span style={{ fontWeight: 800, color: '#ffffff', fontVariantNumeric: 'tabular-nums' }}>₹ {calculatedInvoice.subtotal.toFixed(2)}</span>
                </div>

                {/* Discount if any */}
                {calculatedInvoice.discountTotal > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#34d399' }}>
                    <span style={{ fontWeight: 600 }}>Trade Discount:</span>
                    <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>- ₹ {calculatedInvoice.discountTotal.toFixed(2)}</span>
                  </div>
                )}

                {/* GST Breakdown */}
                {invoiceForm.taxType === 'IGST' ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ color: '#cbd5e1' }}>
                      IGST ({calculatedInvoice.netSubtotal > 0 ? ((calculatedInvoice.totalTax / calculatedInvoice.netSubtotal) * 100).toFixed(1) : 5}%):
                    </span>
                    <span style={{ fontWeight: 700, color: '#f1f5f9', fontVariantNumeric: 'tabular-nums' }}>₹ {calculatedInvoice.igstAmount.toFixed(2)}</span>
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: '#cbd5e1' }}>
                        CGST ({calculatedInvoice.netSubtotal > 0 ? ((calculatedInvoice.totalTax / calculatedInvoice.netSubtotal / 2) * 100).toFixed(1) : 2.5}%):
                      </span>
                      <span style={{ fontWeight: 700, color: '#f1f5f9', fontVariantNumeric: 'tabular-nums' }}>₹ {calculatedInvoice.cgstAmount.toFixed(2)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: '#cbd5e1' }}>
                        SGST ({calculatedInvoice.netSubtotal > 0 ? ((calculatedInvoice.totalTax / calculatedInvoice.netSubtotal / 2) * 100).toFixed(1) : 2.5}%):
                      </span>
                      <span style={{ fontWeight: 700, color: '#f1f5f9', fontVariantNumeric: 'tabular-nums' }}>₹ {calculatedInvoice.sgstAmount.toFixed(2)}</span>
                    </div>
                  </>
                )}

                {/* Round Off Adjustment */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: '#e2e8f0', paddingTop: '0.3rem', borderTop: '1px dashed rgba(255, 255, 255, 0.14)' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontWeight: 600, fontSize: '0.8rem', color: '#e2e8f0' }}>
                    <input
                      type="checkbox"
                      checked={true}
                      readOnly
                      disabled
                      style={{ accentColor: '#3b82f6' }}
                    />
                    Round Off Total (Mandatory)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    disabled={invoiceForm.enableRoundOff === false}
                    value={invoiceForm.manualRoundOff !== undefined ? invoiceForm.manualRoundOff : calculatedInvoice.roundOff}
                    onChange={e => setInvoiceForm(f => ({ ...f, manualRoundOff: e.target.value === '' ? undefined : parseFloat(e.target.value), enableRoundOff: true }))}
                    onBlur={e => { if (e.target.value === '') setInvoiceForm(f => ({ ...f, manualRoundOff: undefined })); }}
                    style={{
                      width: '72px',
                      height: '28px',
                      padding: '0.2rem 0.45rem',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      background: 'rgba(11, 17, 32, 0.88)',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      borderRadius: '5px',
                      color: '#ffffff',
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums'
                    }}
                    title="Auto-calculated. Edit to override round off."
                  />
                </div>
              </div>

              {/* TDS (Tax Deducted at Source) Compact Card */}
              <div style={{
                padding: '0.55rem 0.7rem',
                borderRadius: '8px',
                background: invoiceForm.enableTds ? 'rgba(245, 158, 11, 0.12)' : 'rgba(15, 23, 42, 0.65)',
                border: `1px solid ${invoiceForm.enableTds ? 'rgba(251, 191, 36, 0.42)' : 'rgba(255, 255, 255, 0.12)'}`,
                transition: 'all 0.15s ease'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem', color: invoiceForm.enableTds ? '#fde68a' : '#cbd5e1' }}>
                    <input
                      type="checkbox"
                      checked={!!invoiceForm.enableTds}
                      onChange={e => setInvoiceForm(f => ({ ...f, enableTds: e.target.checked, manualTdsAmount: undefined, tdsRate: f.tdsRate || 2, _tdsPreset: f._tdsPreset || '194C_2' }))}
                      style={{ accentColor: '#f59e0b' }}
                    />
                    <span>TDS</span>
                    <span style={{ fontSize: '0.66rem', padding: '1px 6px', borderRadius: 4, background: invoiceForm.enableTds ? 'rgba(251, 191, 36, 0.22)' : 'rgba(255, 255, 255, 0.08)', color: invoiceForm.enableTds ? '#fde68a' : '#94a3b8', border: invoiceForm.enableTds ? '1px solid rgba(251, 191, 36, 0.38)' : '1px solid rgba(255, 255, 255, 0.12)', fontWeight: 800 }}>
                      CBDT
                    </span>
                  </label>
                  {invoiceForm.enableTds && (
                    <span style={{ fontSize: '0.88rem', fontWeight: 800, color: '#fbbf24', fontVariantNumeric: 'tabular-nums' }}>
                      - ₹ {Math.round(calculatedInvoice.tdsAmount)}
                    </span>
                  )}
                </div>

                {invoiceForm.enableTds && (
                  <div style={{ marginTop: '0.45rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(120px, 1.8fr) minmax(55px, 0.75fr) minmax(75px, 1.15fr)', gap: '0.4rem', alignItems: 'center' }}>
                      <select
                        value={invoiceForm._tdsPreset || (invoiceForm.tdsSection === '194C' ? (Number(invoiceForm.tdsRate) === 1 ? '194C_1' : '194C_2') : invoiceForm.tdsSection === '194Q' ? '194Q' : invoiceForm.tdsSection === '194J' ? (Number(invoiceForm.tdsRate) === 10 ? '194J_10' : '194J_2') : '194C_2')}
                        onChange={e => {
                          const val = e.target.value;
                          let rate = 2;
                          let sec = '194C';
                          if (val === '194C_1') { sec = '194C'; rate = 1; }
                          else if (val === '194C_2') { sec = '194C'; rate = 2; }
                          else if (val === '194Q') { sec = '194Q'; rate = 0.1; }
                          else if (val === '194J_2') { sec = '194J'; rate = 2; }
                          else if (val === '194J_10') { sec = '194J'; rate = 10; }
                          else if (val === 'CUSTOM') { sec = 'Custom'; rate = invoiceForm.tdsRate || 2; }
                          setInvoiceForm(f => ({ ...f, tdsSection: sec, tdsRate: rate, manualTdsAmount: undefined, _tdsPreset: val }));
                        }}
                        style={{
                          width: '100%',
                          height: '30px',
                          padding: '0.15rem 0.4rem',
                          fontSize: '0.76rem',
                          fontWeight: 600,
                          borderRadius: '6px',
                          border: '1px solid rgba(255, 255, 255, 0.18)',
                          background: 'rgba(11, 17, 32, 0.92)',
                          color: '#ffffff'
                        }}
                      >
                        <option value="194C_2">Sec 194C (2% - Non Co / Firm)</option>
                        <option value="194C_1">Sec 194C (1% - Indv / HUF)</option>
                        <option value="194Q">Sec 194Q (0.1% - Goods Sale)</option>
                        <option value="194J_2">Sec 194J (2% - Tech Services)</option>
                        <option value="194J_10">Sec 194J (10% - Professional)</option>
                        <option value="CUSTOM">Custom % / Manual</option>
                      </select>

                      <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.92)', border: '1px solid rgba(255, 255, 255, 0.18)', borderRadius: '6px', padding: '0 0.4rem', height: '30px' }}>
                        <input
                          type="number"
                          step="0.01"
                          placeholder="Rate"
                          value={invoiceForm.tdsRate !== undefined ? invoiceForm.tdsRate : 2}
                          onChange={e => setInvoiceForm(f => ({ ...f, tdsRate: e.target.value === '' ? 0 : parseFloat(e.target.value), manualTdsAmount: undefined, _tdsPreset: 'CUSTOM' }))}
                          style={{
                            width: '100%',
                            padding: 0,
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            textAlign: 'right',
                            border: 'none',
                            background: 'transparent',
                            color: '#ffffff',
                            outline: 'none',
                            fontVariantNumeric: 'tabular-nums'
                          }}
                          title="TDS Rate %"
                        />
                        <span style={{ fontSize: '0.72rem', color: '#94a3b8', marginLeft: 3, fontWeight: 700 }}>%</span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', background: 'rgba(11, 17, 32, 0.92)', border: '1px solid rgba(251, 191, 36, 0.5)', borderRadius: '6px', padding: '0 0.4rem', height: '30px' }}>
                        <span style={{ fontSize: '0.76rem', color: '#fbbf24', marginRight: 3, fontWeight: 800 }}>₹</span>
                        <input
                          type="number"
                          step="1"
                          placeholder="Amount"
                          value={invoiceForm.manualTdsAmount !== undefined ? invoiceForm.manualTdsAmount : calculatedInvoice.tdsAmount}
                          onChange={e => setInvoiceForm(f => ({ ...f, manualTdsAmount: e.target.value === '' ? undefined : (Math.round(parseFloat(e.target.value)) || 0) }))}
                          onBlur={e => {
                            if (e.target.value === '') {
                              setInvoiceForm(f => ({ ...f, manualTdsAmount: undefined }));
                            } else {
                              setInvoiceForm(f => ({ ...f, manualTdsAmount: Math.round(parseFloat(e.target.value) || 0) }));
                            }
                          }}
                          style={{
                            width: '100%',
                            padding: 0,
                            fontSize: '0.8rem',
                            fontWeight: 800,
                            textAlign: 'right',
                            border: 'none',
                            background: 'transparent',
                            color: '#fbbf24',
                            outline: 'none',
                            fontVariantNumeric: 'tabular-nums'
                          }}
                          title="Auto-calculated from taxable value. Type to override."
                        />
                      </div>
                    </div>
                    <div style={{ fontSize: '0.71rem', color: '#fde68a', fontWeight: 600, paddingLeft: 2 }}>
                      ℹ️ Calculated on Taxable Subtotal (₹{calculatedInvoice.subtotal.toFixed(2)}). Deducted on payment.
                    </div>
                  </div>
                )}
              </div>

              {/* Unified Executive Summary Card (Grand Total + Net Receivable + In Words) */}
              <div style={{
                background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.92) 0%, rgba(30, 41, 59, 0.92) 100%)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                borderRadius: '8px',
                padding: '0.7rem 0.85rem',
                color: '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.45rem',
                boxShadow: '0 2px 8px rgba(2, 6, 23, 0.35)'
              }}>
                {/* Grand Total Row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      INVOICE GRAND TOTAL
                    </div>
                    <div style={{ fontSize: '0.66rem', color: '#94a3b8' }}>Inclusive of all taxes</div>
                  </div>
                  <div key={calculatedInvoice.grandTotal} className="reactive-value-pulse" style={{ fontSize: '1.25rem', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.01em', fontVariantNumeric: 'tabular-nums' }}>
                    ₹ {calculatedInvoice.grandTotal.toFixed(2)}
                  </div>
                </div>

                {/* Net Receivable Banner (if TDS is active) */}
                {invoiceForm.enableTds && calculatedInvoice.tdsAmount > 0 && (
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingTop: '0.35rem',
                    borderTop: '1px solid rgba(255, 255, 255, 0.12)'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <ShieldCheck size={14} style={{ color: '#34d399' }} />
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#a7f3d0' }}>Net Amount Receivable:</span>
                    </div>
                    <span style={{ fontSize: '1.05rem', fontWeight: 800, color: '#34d399', fontVariantNumeric: 'tabular-nums' }}>
                      ₹ {(calculatedInvoice.grandTotal - calculatedInvoice.tdsAmount).toFixed(2)}
                    </span>
                  </div>
                )}

                {/* Amount In Words */}
                <div style={{
                  fontSize: '0.7rem',
                  color: '#cbd5e1',
                  paddingTop: '0.35rem',
                  borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                  lineHeight: 1.3
                }}>
                  <strong style={{ color: '#ffffff' }}>In Words: </strong>
                  <span style={{ fontStyle: 'italic' }}>{numToWords(calculatedInvoice.grandTotal)}</span>
                </div>
              </div>

              {/* Advance Paid & Balance Due */}
              <div style={{ paddingTop: '0.45rem', borderTop: '1px dashed rgba(255, 255, 255, 0.14)', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', alignItems: 'center' }}>
                <div>
                  <label style={{ ...labelStyle, color: '#cbd5e1', fontSize: '0.7rem', marginBottom: '0.2rem' }}>Advance / Paid (₹)</label>
                  <input
                    type="number"
                    value={invoiceForm.paidAmount}
                    onChange={e => setInvoiceForm(f => ({ ...f, paidAmount: e.target.value }))}
                    placeholder="0.00"
                    style={{
                      ...inputStyle,
                      height: '32px',
                      padding: '0.2rem 0.5rem',
                      background: 'rgba(11, 17, 32, 0.88)',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      borderRadius: '6px',
                      color: '#ffffff',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  />
                </div>
                <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'center' }}>
                  <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 1 }}>
                    BALANCE DUE
                  </div>
                  <div
                    key={calculatedInvoice.balanceDue}
                    className="reactive-value-pulse"
                    style={{
                      fontSize: '1.15rem',
                      fontWeight: 900,
                      color: calculatedInvoice.balanceDue > 0 ? '#f87171' : '#34d399',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontVariantNumeric: 'tabular-nums'
                    }}
                  >
                    {calculatedInvoice.balanceDue <= 0 ? (
                      <span style={{ fontSize: '0.75rem', background: 'rgba(16, 185, 129, 0.16)', color: '#6ee7b7', padding: '0.2rem 0.5rem', borderRadius: 5, border: '1px solid rgba(52, 211, 153, 0.4)', fontWeight: 800 }}>
                        ✓ PAID IN FULL
                      </span>
                    ) : (
                      `₹ ${calculatedInvoice.balanceDue.toFixed(2)}`
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Quick Actions */}
              <div style={{ marginTop: '0.6rem', paddingTop: '0.85rem', borderTop: '1px solid rgba(255, 255, 255, 0.1)', display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setActiveTab('invoices')}
                  style={{ padding: '0.55rem 1.2rem', borderRadius: 8, fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#e2e8f0' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleSaveInvoice}
                  disabled={loading}
                  style={{
                    padding: '0.6rem 1.4rem',
                    borderRadius: 8,
                    fontWeight: 800,
                    fontSize: '0.88rem',
                    background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                    color: '#ffffff',
                    border: 'none',
                    boxShadow: '0 4px 14px rgba(37, 99, 235, 0.3)',
                    cursor: loading ? 'not-allowed' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <CheckCircle size={16} />
                  {loading ? 'Saving...' : editingInvoiceId ? 'Update Invoice' : 'Save & Issue Invoice'}
                </button>
              </div>

            </div>
          </div>

        </div>
      )}

      {/* ── TAB 3: FINANCIAL SUMMARY / DASHBOARD ────────────────────────────── */}
      {activeTab === 'dashboard' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="glass-panel" style={{ padding: '1.25rem' }}>
            <h3 style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '1rem' }}>
              📊 Payment Collection & Revenue Progress
            </h3>

            {/* Collection Progress Bar */}
            <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-light)', borderRadius: 8, padding: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', fontWeight: 700, marginBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-muted)' }}>Payment Collection Rate:</span>
                <span style={{ color: '#34d399' }}>
                  {stats.totalInvoiced > 0 ? ((stats.totalPaid / stats.totalInvoiced) * 100).toFixed(1) : 0}% Collected
                </span>
              </div>

              <div style={{ height: 10, background: 'rgba(255,255,255,0.06)', borderRadius: 5, overflow: 'hidden', display: 'flex' }}>
                <div style={{
                  height: '100%',
                  width: `${stats.totalInvoiced > 0 ? (stats.totalPaid / stats.totalInvoiced) * 100 : 0}%`,
                  background: 'linear-gradient(90deg, #10b981, #34d399)',
                  transition: 'width 0.5s ease'
                }} />
                <div style={{
                  height: '100%',
                  width: `${stats.totalInvoiced > 0 ? (stats.totalBalanceDue / stats.totalInvoiced) * 100 : 0}%`,
                  background: 'rgba(245,158,11,0.5)'
                }} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.75rem' }}>
                <div><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#34d399', marginRight: 5 }}></span> Collected: <strong>{fmtINR(stats.totalPaid)}</strong></div>
                <div><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: '#f59e0b', marginRight: 5 }}></span> Outstanding: <strong>{fmtINR(stats.totalBalanceDue)}</strong></div>
              </div>
            </div>
          </div>

          {/* Quick Metrics Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <h4 style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.75rem' }}>
                👥 Top Billed Customers
              </h4>
              {customers.length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No customers found.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {customers.slice(0, 5).map((c, idx) => (
                    <div key={c._id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.4rem 0', borderBottom: '1px solid rgba(255,255,255,0.04)', fontSize: '0.82rem' }}>
                      <span style={{ fontWeight: 700 }}>{c.businessName || c.name}</span>
                      <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>{c.phone || c.gstin || 'Active Client'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="glass-panel" style={{ padding: '1.25rem' }}>
              <h4 style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: '0.75rem' }}>
                📦 Top Billing Products & Services
              </h4>
              {itemsList.length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No products cataloged.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {itemsList.slice(0, 5).map((item, idx) => (
                    <div key={item._id || idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.4rem 0', borderBottom: '1px solid rgba(255,255,255,0.04)', fontSize: '0.82rem' }}>
                      <div>
                        <div style={{ fontWeight: 700 }}>{item.itemName}</div>
                        <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>HSN: {item.hsnCode || '998821'}</div>
                      </div>
                      <div style={{ fontWeight: 800, color: '#a78bfa' }}>₹ {item.unitPrice}/{item.unit}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── TAB 4: CUSTOMERS DIRECTORY ───────────────────────────────────────── */}
      {activeTab === 'customers' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="glass-panel" style={{ padding: '0.85rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={customerSearch}
                onChange={e => setCustomerSearch(e.target.value)}
                placeholder="Search Customer Name, Phone, GSTIN..."
                style={{ paddingLeft: 32, width: '100%', fontSize: '0.85rem' }}
              />
            </div>
            <button className="btn-primary" onClick={() => setShowCustomerModal(true)}>
              <PlusCircle size={15} /> Add New Customer
            </button>
          </div>

          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '850px' }}>
              <thead>
                <tr>
                  <MasterCheckboxTh
                    allSelected={filteredCustomers.length > 0 && filteredCustomers.every(c => !!selectedCustomerMap[c._id])}
                    someSelected={filteredCustomers.some(c => !!selectedCustomerMap[c._id])}
                    onToggleAll={e => {
                      if (e.target.checked) {
                        setSelectedCustomerMap(filteredCustomers.reduce((acc, c) => { acc[c._id] = true; return acc; }, {}));
                      } else {
                        setSelectedCustomerMap({});
                      }
                    }}
                    totalCount={filteredCustomers.length}
                  />
                  <ErpTh columnKey="name" sortState={customerSortState} onSortChange={setCustomerSortState}>Customer / Contact</ErpTh>
                  <ErpTh columnKey="businessName" sortState={customerSortState} onSortChange={setCustomerSortState}>Business Name</ErpTh>
                  <ErpTh columnKey="phone" sortState={customerSortState} onSortChange={setCustomerSortState}>Phone & Email</ErpTh>
                  <ErpTh columnKey="gstin" sortState={customerSortState} onSortChange={setCustomerSortState}>GSTIN</ErpTh>
                  <ErpTh columnKey="state" sortState={customerSortState} onSortChange={setCustomerSortState}>Address & State</ErpTh>
                  <ErpTh hideSort align="center">Actions</ErpTh>
                </tr>
              </thead>
              <tbody>
                {filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No customers found. Click "Add New Customer" to register your client!
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map(c => {
                    const isSelected = !!selectedCustomerMap[c._id];
                    return (
                      <tr key={c._id} style={{ borderBottom: '1px solid var(--border-light)', background: getRowHighlightStyle(isSelected) }}>
                        <RowCheckboxTd
                          checked={isSelected}
                          onChange={e => {
                            setSelectedCustomerMap(prev => {
                              const next = { ...prev };
                              if (e.target.checked) next[c._id] = true;
                              else delete next[c._id];
                              return next;
                            });
                          }}
                        />
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          <span
                            onClick={() => handleEditCustomer(c)}
                            style={{ cursor: 'pointer', color: 'var(--primary, #4f46e5)', textDecoration: 'none' }}
                            onMouseEnter={e => e.currentTarget.style.textDecoration = 'underline'}
                            onMouseLeave={e => e.currentTarget.style.textDecoration = 'none'}
                            title="Click to view customer details"
                          >
                            {c.name}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>{c.businessName || '—'}</td>
                        <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>
                          <div>{c.phone || '—'}</div>
                          {c.email && <div style={{ fontSize: '0.7rem' }}>{c.email}</div>}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: '#a78bfa' }}>{c.gstin || 'Unregistered'}</td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {c.billingAddress || '—'} ({c.state || 'Gujarat'})
                        </td>
                        <td style={{ padding: '0.5rem 1rem', textAlign: 'center' }}>
                          <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'center' }}>
                            <button onClick={() => handleEditCustomer(c)} className="btn-icon" title="View / Edit Customer Details">
                              <Eye size={14} color="#0284c7" />
                            </button>
                            <button onClick={() => handleEditCustomer(c)} className="btn-icon" title="Edit Customer">
                              <Edit2 size={14} color="var(--primary)" />
                            </button>
                            <button onClick={() => handleDeleteCustomer(c._id, c.name)} className="btn-icon" title="Delete Customer">
                              <Trash2 size={14} color="#f87171" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 4B: VENDORS DIRECTORY ─────────────────────────────────────────── */}
      {activeTab === 'vendors' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="glass-panel" style={{ padding: '0.85rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={vendorSearch}
                onChange={e => setVendorSearch(e.target.value)}
                placeholder="Search Vendor Name, Business, Phone, GSTIN..."
                style={{ paddingLeft: 32, width: '100%', fontSize: '0.85rem' }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setActiveTab('purchases')}
                style={{ fontSize: '0.8rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}
                title="Return to Purchase Inward"
              >
                <span>← Purchases</span>
              </button>
              <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted, #64748b)', padding: '5px 10px', background: 'var(--bg-input, #f8fafc)', border: '1px solid var(--border-light, #e2e8f0)', borderRadius: '6px' }}>
                Vendors ({vendorsList.length})
              </div>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  setEditingVendorId(null);
                  setVendorForm({ name: '', businessName: '', phone: '', email: '', gstin: '', billingAddress: '', state: 'Gujarat', stateCode: '24', vendorType: 'General Supplier' });
                  setShowVendorModal(true);
                }}
              >
                <PlusCircle size={15} /> Add New Vendor
              </button>
            </div>
          </div>

          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '850px' }}>
              <thead>
                <tr>
                  <MasterCheckboxTh
                    allSelected={(filteredVendors || []).length > 0 && (filteredVendors || []).every(v => !!selectedVendorMap[v._id || v.id])}
                    someSelected={(filteredVendors || []).some(v => !!selectedVendorMap[v._id || v.id])}
                    onToggleAll={e => {
                      if (e.target.checked) {
                        setSelectedVendorMap((filteredVendors || []).reduce((acc, v) => {
                          const k = v._id || v.id;
                          if (k) acc[k] = true;
                          return acc;
                        }, {}));
                      } else {
                        setSelectedVendorMap({});
                      }
                    }}
                    totalCount={(filteredVendors || []).length}
                  />
                  <ErpTh columnKey="name" sortState={vendorSortState} onSortChange={setVendorSortState}>Vendor / Contact</ErpTh>
                  <ErpTh columnKey="businessName" sortState={vendorSortState} onSortChange={setVendorSortState}>Business / Firm Name</ErpTh>
                  <ErpTh columnKey="phone" sortState={vendorSortState} onSortChange={setVendorSortState}>Phone & Email</ErpTh>
                  <ErpTh columnKey="gstin" sortState={vendorSortState} onSortChange={setVendorSortState}>GSTIN</ErpTh>
                  <ErpTh columnKey="state" sortState={vendorSortState} onSortChange={setVendorSortState}>Address & State</ErpTh>
                  <ErpTh hideSort align="center">Actions</ErpTh>
                </tr>
              </thead>
              <tbody>
                {(filteredVendors || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No vendors found. Click "Add New Vendor" to register your supplier!
                    </td>
                  </tr>
                ) : (
                  (filteredVendors || []).map(v => {
                    const vKey = v._id || v.id;
                    const isSelected = !!selectedVendorMap[vKey];
                    return (
                      <tr key={vKey} style={{ borderBottom: '1px solid var(--border-light)', background: getRowHighlightStyle(isSelected) }}>
                        <RowCheckboxTd
                          checked={isSelected}
                          onChange={e => {
                            setSelectedVendorMap(prev => {
                              const next = { ...prev };
                              if (e.target.checked) next[vKey] = true;
                              else delete next[vKey];
                              return next;
                            });
                          }}
                        />
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span
                              onClick={() => handleEditVendor(v)}
                              style={{ cursor: 'pointer', color: 'var(--primary, #4f46e5)', textDecoration: 'none' }}
                              onMouseEnter={e => e.currentTarget.style.textDecoration = 'underline'}
                              onMouseLeave={e => e.currentTarget.style.textDecoration = 'none'}
                              title="Click to view vendor details"
                            >
                              {v.name}
                            </span>
                            {v.vendorType && (
                              <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(79, 70, 229, 0.1)', color: '#4f46e5', fontWeight: 700 }}>
                                {v.vendorType}
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>{v.businessName || '—'}</td>
                        <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>
                          <div>{v.phone || '—'}</div>
                          {v.email && <div style={{ fontSize: '0.7rem' }}>{v.email}</div>}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: '#0284c7' }}>{v.gstin || 'Unregistered'}</td>
                        <td style={{ padding: '0.75rem 1rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {v.billingAddress || v.address || '—'} ({v.state || 'Gujarat'})
                        </td>
                        <td style={{ padding: '0.5rem 1rem', textAlign: 'center' }}>
                          <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'center' }}>
                            <button onClick={() => handleEditVendor(v)} className="btn-icon" title="View / Edit Vendor Details">
                              <Eye size={14} color="#0284c7" />
                            </button>
                            <button onClick={() => handleEditVendor(v)} className="btn-icon" title="Edit Vendor">
                              <Edit2 size={14} color="var(--primary)" />
                            </button>
                            <button onClick={() => handleDeleteVendor(v._id || v.id, v.name)} className="btn-icon" title="Delete Vendor">
                              <Trash2 size={14} color="#f87171" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── TAB 5: BILLING PRODUCTS CATALOG ──────────────────────────────────── */}
      {activeTab === 'items' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div className="glass-panel" style={{ padding: '0.85rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
            <div style={{ position: 'relative', flex: '1 1 240px' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                value={itemSearch}
                onChange={e => setItemSearch(e.target.value)}
                placeholder="Search Product Name, HSN Code, Category..."
                style={{ paddingLeft: 32, width: '100%', fontSize: '0.85rem' }}
              />
            </div>
            <button className="btn-primary" onClick={() => setShowItemModal(true)}>
              <PlusCircle size={15} /> Add Billing Product
            </button>
          </div>

          <div className="glass-panel" style={{ overflowX: 'auto', padding: 0 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '750px' }}>
              <thead>
                <tr>
                  <MasterCheckboxTh
                    allSelected={filteredItems.length > 0 && filteredItems.every(it => !!selectedItemMap[it._id])}
                    someSelected={filteredItems.some(it => !!selectedItemMap[it._id])}
                    onToggleAll={e => {
                      if (e.target.checked) {
                        setSelectedItemMap(filteredItems.reduce((acc, it) => { acc[it._id] = true; return acc; }, {}));
                      } else {
                        setSelectedItemMap({});
                      }
                    }}
                    totalCount={filteredItems.length}
                  />
                  <ErpTh columnKey="name" sortState={itemSortState} onSortChange={setItemSortState}>Product / Service</ErpTh>
                  <ErpTh columnKey="category" sortState={itemSortState} onSortChange={setItemSortState}>Category</ErpTh>
                  <ErpTh columnKey="hsnCode" sortState={itemSortState} onSortChange={setItemSortState}>HSN Code</ErpTh>
                  <ErpTh columnKey="unitPrice" sortState={itemSortState} onSortChange={setItemSortState} align="right">Unit Price</ErpTh>
                  <ErpTh columnKey="taxRate" sortState={itemSortState} onSortChange={setItemSortState} align="center">Default GST %</ErpTh>
                  <ErpTh hideSort align="center">Actions</ErpTh>
                </tr>
              </thead>
              <tbody>
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No billing products found. Click "Add Billing Product" to add your service items!
                    </td>
                  </tr>
                ) : (
                  filteredItems.map(item => {
                    const isSelected = !!selectedItemMap[item._id];
                    return (
                      <tr key={item._id} style={{ borderBottom: '1px solid var(--border-light)', background: getRowHighlightStyle(isSelected) }}>
                        <RowCheckboxTd
                          checked={isSelected}
                          onChange={e => {
                            setSelectedItemMap(prev => {
                              const next = { ...prev };
                              if (e.target.checked) next[item._id] = true;
                              else delete next[item._id];
                              return next;
                            });
                          }}
                        />
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          <span
                            onClick={() => handleEditItem(item)}
                            style={{ cursor: 'pointer', color: 'var(--primary, #4f46e5)', textDecoration: 'none' }}
                            onMouseEnter={e => e.currentTarget.style.textDecoration = 'underline'}
                            onMouseLeave={e => e.currentTarget.style.textDecoration = 'none'}
                            title="Click to view product details"
                          >
                            {item.itemName}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>{item.category || 'Printing Services'}</td>
                        <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>{item.hsnCode || '—'}</td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>₹{item.unitPrice} <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 400 }}>/ {item.unit || 'Meters'}</span></td>
                        <td style={{ padding: '0.75rem 1rem', fontWeight: 700 }}>{item.taxRate != null ? item.taxRate : 5}%</td>
                        <td style={{ padding: '0.5rem 1rem', textAlign: 'center' }}>
                          <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'center' }}>
                            <button onClick={() => handleEditItem(item)} className="btn-icon" title="View / Edit Product Details">
                              <Eye size={14} color="#0284c7" />
                            </button>
                            <button onClick={() => handleEditItem(item)} className="btn-icon" title="Edit Product">
                              <Edit2 size={14} color="var(--primary)" />
                            </button>
                            <button onClick={() => handleDeleteItem(item._id, item.itemName)} className="btn-icon" title="Delete Product">
                              <Trash2 size={14} color="#f87171" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}


      {/* ── TAB 6: EXPENSE & LEDGER MODULE ───────────────────────────────────── */}
      {activeTab === 'expense' && (
        <Suspense fallback={<SkeletonTable rows={6} cols={5} />}>
          <DigitalPrintExpenseModule
            companyEntity={companyEntity}
            autoOpenCreate={autoOpenExpenseModal}
            onModalOpened={() => setAutoOpenExpenseModal(false)}
            embedded={true}
          />
        </Suspense>
      )}
      {activeTab === 'purchase' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', marginTop: '1rem' }}>
          {/* ── TIER 3: SIDE SCROLLING CALCULATION & PURCHASE METRICS TRACK ── */}
          <div className="glass-scroll-track" style={{ marginBottom: '0.5rem' }}>
            {/* Card 1: Total Purchase Orders */}
            <div className="glass-card" style={{ minWidth: '220px', flex: '0 0 auto', padding: '0.9rem 1.15rem', borderRadius: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'rgba(255, 255, 255, 0.7)', textTransform: 'uppercase' }}>Purchase Orders</span>
                <Receipt size={16} color="#818cf8" />
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#818cf8', marginTop: '4px' }}>
                {purchases.length}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)', marginTop: '2px' }}>
                Logged Inward Bills
              </div>
            </div>

            {/* Card 2: Total Purchase Amount */}
            <div className="glass-card" style={{ minWidth: '220px', flex: '0 0 auto', padding: '0.9rem 1.15rem', borderRadius: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'rgba(255, 255, 255, 0.7)', textTransform: 'uppercase' }}>Total Purchase Cost</span>
                <DollarSign size={16} color="#38bdf8" />
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                ₹{totalPurchaseValue.toLocaleString('en-IN')}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)', marginTop: '2px' }}>
                Gross Material Cost
              </div>
            </div>

            {/* Card 3: Total Inward Volume */}
            <div className="glass-card" style={{ minWidth: '220px', flex: '0 0 auto', padding: '0.9rem 1.15rem', borderRadius: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'rgba(255, 255, 255, 0.7)', textTransform: 'uppercase' }}>Inward Volume</span>
                <Package size={16} color="#34d399" />
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#34d399', marginTop: '4px' }}>
                {totalInwardQty.toLocaleString('en-IN')} {filteredPurchases.some(p => (p.items || []).some(it => /m|meter/i.test(it.unit || ''))) ? 'Meters' : 'Units'}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)', marginTop: '2px' }}>
                Accumulated Material
              </div>
            </div>

            {/* Card 4: Active Vendors */}
            <div className="glass-card" style={{ minWidth: '220px', flex: '0 0 auto', padding: '0.9rem 1.15rem', borderRadius: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'rgba(255, 255, 255, 0.7)', textTransform: 'uppercase' }}>Active Vendors</span>
                <Users size={16} color="#c084fc" />
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#c084fc', marginTop: '4px' }}>
                {uniqueVendorsCount}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)', marginTop: '2px' }}>
                Registered Suppliers
              </div>
            </div>

            {/* Card 5: Contra Adjustments */}
            <div className="glass-card" style={{ minWidth: '220px', flex: '0 0 auto', padding: '0.9rem 1.15rem', borderRadius: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'rgba(255, 255, 255, 0.7)', textTransform: 'uppercase' }}>Contra Entries</span>
                <ArrowLeftRight size={16} color="#fbbf24" />
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 900, color: '#fbbf24', marginTop: '4px' }}>
                {purchases.filter(p => p.entryType === 'contra' || p.purchaseType === 'contra').length}
              </div>
              <div style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)', marginTop: '2px' }}>
                Party Offsets Recorded
              </div>
            </div>
          </div>

          {/* ── TIER 4: ACTION TOOLBAR WITH VIEW TOGGLE (Rule 5: Table | Cards) ── */}
          <div style={{
            background: 'rgba(255, 255, 255, 0.06)',
            backdropFilter: 'blur(16px)',
            WebkitBackdropFilter: 'blur(16px)',
            padding: '0.75rem 1rem',
            borderRadius: '12px',
            border: '1px solid rgba(255, 255, 255, 0.14)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}>
            <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flex: 1, flexWrap: 'wrap' }}>
              {/* Search Bar */}
              <div style={{ position: 'relative', minWidth: 220, flex: '1 1 220px', maxWidth: 320 }}>
                <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Search Purchase No (DP-01), Vendor, Item..."
                  value={purchaseSearch}
                  onChange={e => setPurchaseSearch(e.target.value)}
                  style={{
                    width: '100%',
                    paddingLeft: 32,
                    paddingRight: purchaseSearch ? 28 : 10,
                    paddingTop: 7,
                    paddingBottom: 7,
                    fontSize: '0.82rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(255, 255, 255, 0.18)',
                    background: 'rgba(15, 23, 42, 0.65)',
                    color: '#ffffff',
                    outline: 'none'
                  }}
                />
                {purchaseSearch && (
                  <X size={14} onClick={() => setPurchaseSearch('')} style={{ position: 'absolute', right: 9, top: '50%', transform: 'translateY(-50%)', cursor: 'pointer', color: '#94a3b8' }} />
                )}
              </div>

              {/* Standard ERP DateRangePicker */}
              <DateRangePicker
                preset={purchaseDatePreset}
                onChange={({ preset: p }) => {
                  setPurchaseDatePreset(p);
                  if (p !== 'custom') {
                    setCustomPurchaseDateStart('');
                    setCustomPurchaseDateEnd('');
                  }
                }}
                customStart={customPurchaseDateStart}
                customEnd={customPurchaseDateEnd}
                onCustomChange={(s, e) => {
                  setCustomPurchaseDateStart(s);
                  setCustomPurchaseDateEnd(e);
                }}
              />

              {/* Enterprise Unified Multi-Filter Popover */}
              <UnifiedFilterPopover
                categories={purchaseFilterCategories}
                activeFilters={purchaseFilters}
                onChange={setPurchaseFilters}
                placeholder="Filters"
                showChips={false}
              />

              {/* Clear Filters Button & Badge */}
              {hasActivePurchaseFilters && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <button
                    type="button"
                    onClick={clearPurchaseFilters}
                    style={{
                      display: 'flex', alignItems: 'center', gap: '4px', padding: '5px 9px',
                      fontSize: '0.76rem', fontWeight: 700, color: '#f87171', background: 'rgba(239, 68, 68, 0.16)',
                      border: '1px solid rgba(239, 68, 68, 0.35)', borderRadius: '6px', cursor: 'pointer'
                    }}
                    title="Reset all filters"
                  >
                    <RotateCcw size={12} /> Clear
                  </button>
                  <span style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)', fontWeight: 600 }}>
                    ({filteredPurchases.length} of {purchases.length})
                  </span>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setActiveTab('vendors')}
                title="View & Manage All Registered Vendors"
                style={{
                  cursor: 'pointer',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: 'rgba(255, 255, 255, 0.08)',
                  color: '#ffffff',
                  borderRadius: '8px',
                  height: '34px',
                  padding: '0 0.95rem',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  whiteSpace: 'nowrap'
                }}
              >
                <span>Vendors ({vendorsList.length})</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  setEditingPurchaseId(null);
                  setPurchaseEntryType('general');
                  let nextNo = computeNextPurchaseNo(purchases, companyEntity, false);
                  try {
                    const res = await api.getNextPurchaseNo(companyEntity);
                    if (res && res.purchaseNo) {
                      nextNo = res.purchaseNo;
                    }
                  } catch (e) {
                    console.warn('Using client calculated next purchase no', e);
                  }
                  setPurchaseForm({
                    purchaseNo: nextNo,
                    billNo: '',
                    purchaseType: 'inventory',
                    ourChallanNo: '',
                    date: new Date().toISOString().split('T')[0],
                    vendor: {
                      vendorId: '',
                      name: '',
                      businessName: '',
                      phone: '',
                      email: '',
                      gstin: '',
                      billingAddress: '',
                      shippingAddress: '',
                      state: 'Gujarat',
                      stateCode: '24'
                    },
                    vendorName: '',
                    items: [createEmptyPurchaseItem()],
                    enableRoundOff: true,
                    manualRoundOff: undefined,
                    discountType: 'flat',
                    discountValue: 0,
                    taxType: 'CGST_SGST',
                    gstRate: 5,
                    paidAmount: 0,
                    notes: 'Vendor purchase bill recorded in ERP.'
                  });
                  setShowPurchaseModal(true);
                }}
                style={{
                  padding: '0.5rem 1.1rem', fontSize: '0.82rem', fontWeight: 800, borderRadius: '8px',
                  border: 'none', background: 'linear-gradient(135deg, #0284c7, #2563eb)', color: '#ffffff',
                  cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem', boxShadow: '0 4px 12px rgba(2, 132, 199, 0.3)',
                  whiteSpace: 'nowrap'
                }}
              >
                <Plus size={16} /> + New Purchase Inward Entry
              </button>

              {/* View Mode Toggle: Table View vs Card View */}
              <div className="glass-view-toggle">
                <button
                  type="button"
                  className={purchaseViewMode === 'table' ? 'active' : ''}
                  onClick={() => setPurchaseViewMode('table')}
                  title="Switch to High-Density Table View"
                >
                  <FileText size={14} />
                  <span>Table</span>
                </button>
                <button
                  type="button"
                  className={purchaseViewMode === 'cards' ? 'active' : ''}
                  onClick={() => setPurchaseViewMode('cards')}
                  title="Switch to Card Grid View"
                >
                  <Layers size={14} />
                  <span>Cards</span>
                </button>
              </div>
            </div>
          </div>

          {/* Purchase Content: Table View vs Card View */}
          <div style={{ background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', borderRadius: '12px', border: '1px solid rgba(255, 255, 255, 0.12)', overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
              <thead>
                <tr>
                  <MasterCheckboxTh
                    allSelected={filteredPurchases.length > 0 && filteredPurchases.every(p => selectedPurchaseIds.includes(p._id || p.id))}
                    someSelected={filteredPurchases.some(p => selectedPurchaseIds.includes(p._id || p.id))}
                    onToggleAll={() => handleToggleSelectAllPurchases(filteredPurchases)}
                    totalCount={filteredPurchases.length}
                    title="Select All Purchases"
                  />
                  <ErpTh columnKey="purchaseNo" sortState={purchaseSortState} onSortChange={setPurchaseSortState}>Purchase No</ErpTh>
                  <ErpTh columnKey="date" sortState={purchaseSortState} onSortChange={setPurchaseSortState}>Date & Due</ErpTh>
                  <ErpTh columnKey="vendor" sortState={purchaseSortState} onSortChange={setPurchaseSortState}>Vendor / Supplier</ErpTh>
                  <ErpTh columnKey="items" sortState={purchaseSortState} onSortChange={setPurchaseSortState}>Items Breakdown</ErpTh>
                  <ErpTh columnKey="quantity" sortState={purchaseSortState} onSortChange={setPurchaseSortState} align="right">Qty / Mtr</ErpTh>
                  <ErpTh columnKey="grandTotal" sortState={purchaseSortState} onSortChange={setPurchaseSortState} align="right">Grand Total (₹)</ErpTh>
                  <ErpTh columnKey="paidAmount" sortState={purchaseSortState} onSortChange={setPurchaseSortState} align="right">Paid (₹)</ErpTh>
                  <ErpTh columnKey="balanceDue" sortState={purchaseSortState} onSortChange={setPurchaseSortState} align="right">Balance Due (₹)</ErpTh>
                  <ErpTh columnKey="status" sortState={purchaseSortState} onSortChange={setPurchaseSortState} align="center">Status</ErpTh>
                  <ErpTh hideSort align="center">Actions</ErpTh>
                </tr>
              </thead>
              <tbody>
                {filteredPurchases.length === 0 ? (
                  <tr>
                    <td colSpan={11} style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
                      {hasActivePurchaseFilters ? (
                        <div>
                          <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#64748b' }}>
                            🔍 No matching purchase bills found for the applied filters.
                          </div>
                          <button
                            type="button"
                            onClick={clearPurchaseFilters}
                            style={{ padding: '5px 12px', fontSize: '0.78rem', fontWeight: 700, color: '#4f46e5', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '6px', cursor: 'pointer', marginTop: '0.6rem' }}
                          >
                            Reset Filters
                          </button>
                        </div>
                      ) : (
                        '🛒 No purchase invoices found. Click "+ New Purchase Inward Entry" to log vendor bills.'
                      )}
                    </td>
                  </tr>
                ) : (
                  paginatedPurchases.map((p) => {
                    const billTotal = Number(p.grandTotal || p.totalAmount || 0);
                    const paidAmt = Number(p.paidAmount || 0);
                    const balDue = p.balanceDue != null ? Number(p.balanceDue) : (p.paymentStatus === 'PAID' ? 0 : Math.max(0, billTotal - paidAmt));
                    const isPaid = p.paymentStatus === 'PAID' || (paidAmt >= billTotal && billTotal > 0);
                    const isPartial = p.paymentStatus === 'PARTIALLY_PAID' || p.paymentStatus === 'PARTIAL' || (paidAmt > 0 && balDue > 0);

                    return (
                      <tr key={p._id || p.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', color: '#ffffff', background: getRowHighlightStyle(selectedPurchaseIds.includes(p._id || p.id)) }}>
                        <RowCheckboxTd
                          checked={selectedPurchaseIds.includes(p._id || p.id)}
                          onChange={() => handleToggleSelectPurchase(p._id || p.id)}
                        />
                        <td style={{ padding: '0.85rem 0.8rem', verticalAlign: 'top' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span style={{ fontWeight: 800, color: (p.entryType === 'contra' || p.purchaseType === 'contra') ? '#c084fc' : '#38bdf8', fontSize: '0.92rem' }}>{p.purchaseNo}</span>
                            <span style={{
                              fontSize: '0.67rem',
                              fontWeight: 700,
                              padding: '2px 7px',
                              borderRadius: '4px',
                              background: (p.entryType === 'contra' || p.purchaseType === 'contra') ? 'rgba(192, 132, 252, 0.16)' : (/asset/i.test(p.purchaseType) ? 'rgba(192, 132, 252, 0.16)' : /expense/i.test(p.purchaseType) ? 'rgba(251, 191, 36, 0.16)' : /inventory/i.test(p.purchaseType) ? 'rgba(56, 189, 248, 0.16)' : 'rgba(255, 255, 255, 0.08)'),
                              color: (p.entryType === 'contra' || p.purchaseType === 'contra') ? '#c084fc' : (/asset/i.test(p.purchaseType) ? '#c084fc' : /expense/i.test(p.purchaseType) ? '#fbbf24' : /inventory/i.test(p.purchaseType) ? '#38bdf8' : '#e2e8f0'),
                              border: (p.entryType === 'contra' || p.purchaseType === 'contra') ? '1px solid rgba(192, 132, 252, 0.35)' : (/asset/i.test(p.purchaseType) ? '1px solid rgba(192, 132, 252, 0.35)' : /expense/i.test(p.purchaseType) ? '1px solid rgba(251, 191, 36, 0.35)' : /inventory/i.test(p.purchaseType) ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(255, 255, 255, 0.15)')
                            }}>
                              {(p.entryType === 'contra' || p.purchaseType === 'contra') ? '⇄ CONTRA' : (/asset/i.test(p.purchaseType) ? '🏛️ Asset' : /expense/i.test(p.purchaseType) ? '💼 Expense' : /inventory/i.test(p.purchaseType) ? '📦 Inventory' : `🏷️ ${p.purchaseType || 'Purchase'}`)}
                            </span>
                          </div>
                          {p.billNo && (
                            <div style={{ fontSize: '0.74rem', color: 'rgba(255, 255, 255, 0.7)', marginTop: 3 }}>
                              Bill: <strong style={{ color: '#ffffff' }}>{p.billNo}</strong>
                            </div>
                          )}
                          {p.ourChallanNo && (
                            <div style={{ fontSize: '0.7rem', color: 'rgba(255, 255, 255, 0.7)', marginTop: 2 }}>
                              Challan: <strong style={{ color: '#38bdf8' }}>{p.ourChallanNo}</strong>
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', color: 'rgba(255, 255, 255, 0.85)', verticalAlign: 'top', fontSize: '0.78rem' }}>
                          <div>{p.date ? (typeof p.date === 'string' && p.date.includes('T') ? p.date.split('T')[0] : (p.date instanceof Date ? p.date.toISOString().split('T')[0] : p.date)) : ''}</div>
                          {p.dueDate && (
                            <div style={{ fontSize: '0.68rem', color: '#fbbf24', marginTop: 2 }}>
                              Due: {typeof p.dueDate === 'string' && p.dueDate.includes('T') ? p.dueDate.split('T')[0] : (p.dueDate instanceof Date ? p.dueDate.toISOString().split('T')[0] : p.dueDate)}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', verticalAlign: 'top' }}>
                          {(p.entryType === 'contra' || p.purchaseType === 'contra') && p.contraDetails ? (
                            <div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#34d399' }}>
                                Dr: {p.contraDetails.debitParty}
                              </div>
                              <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#f87171', marginTop: '3px' }}>
                                Cr: {p.contraDetails.creditParty}
                              </div>
                            </div>
                          ) : (
                            <>
                              <div style={{ fontWeight: 800, color: '#ffffff' }}>{p.vendor?.businessName || p.vendorName}</div>
                              {p.vendor?.name && p.vendor?.name !== p.vendor?.businessName && (
                                <div style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)' }}>Contact: {p.vendor.name}</div>
                              )}
                              {p.vendor?.gstin && (
                                <div style={{ fontSize: '0.68rem', color: '#c084fc', fontWeight: 700, marginTop: 2 }}>
                                  GSTIN: {p.vendor.gstin}
                                </div>
                              )}
                            </>
                          )}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', verticalAlign: 'top' }}>
                          {(p.entryType === 'contra' || p.purchaseType === 'contra') ? (
                            <div>
                              <div style={{ fontWeight: 800, color: '#c084fc', fontSize: '0.82rem' }}>
                                {p.contraDetails?.contraMode === 'party_offset' ? 'Party Settlement / Offset' : 'Internal Bank / Cash Transfer'}
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'rgba(255, 255, 255, 0.75)', marginTop: '3px', fontStyle: 'italic' }}>
                                "{p.contraDetails?.narration || p.notes || 'Internal fund transfer / adjustment'}"
                              </div>
                              {(p.contraDetails?.referenceNo || (p.billNo && p.billNo !== 'CONTRA')) && (
                                <div style={{ fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700, marginTop: '3px' }}>
                                  Ref: {p.contraDetails?.referenceNo || p.billNo}
                                </div>
                              )}
                            </div>
                          ) : Array.isArray(p.items) && p.items.length > 0 ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                              {p.items.slice(0, 3).map((it, idx) => (
                                <div key={idx} style={{ fontSize: '0.8rem', color: '#ffffff' }}>
                                  <span style={{ fontWeight: 700, color: '#ffffff' }}>• {it.itemName}</span>
                                  <span style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.75)', marginLeft: '5px' }}>
                                    ({it.qty || it.quantity || 1} {it.unit || 'Mtr'} @ ₹{it.unitPrice || it.rate || 0})
                                  </span>
                                  {it.description && (
                                    <div style={{ fontSize: '0.72rem', color: 'rgba(255, 255, 255, 0.65)', marginLeft: '10px' }}>
                                      {it.description}
                                    </div>
                                  )}
                                </div>
                              ))}
                              {p.items.length > 3 && (
                                <div style={{ fontSize: '0.7rem', color: '#818cf8', fontWeight: 700 }}>
                                  +{p.items.length - 3} more items
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ fontWeight: 700, color: '#ffffff' }}>{p.itemName || 'Material Purchase'}</span>
                          )}
                          {p.notes && !p.contraDetails && <div style={{ fontSize: '0.7rem', color: 'rgba(255, 255, 255, 0.65)', marginTop: '3px' }}>{p.notes}</div>}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', textAlign: 'right', fontWeight: 700, verticalAlign: 'top' }}>
                          {(() => {
                            if (Array.isArray(p.items) && p.items.length > 0) {
                              const totalQty = p.items.reduce((acc, it) => acc + (parseFloat(it.qty || it.quantity) || 0), 0);
                              const units = [...new Set(p.items.map(it => it.unit).filter(Boolean))];
                              const unitStr = units.length === 1 ? units[0] : 'Units';
                              return (
                                <div>
                                  <span style={{ fontWeight: 800, color: '#ffffff' }}>{totalQty > 0 ? `${totalQty} ${unitStr}` : `${p.items.length} Items`}</span>
                                  {p.items.length > 1 && (
                                    <div style={{ fontSize: '0.7rem', color: 'rgba(255, 255, 255, 0.65)' }}>({p.items.length} items)</div>
                                  )}
                                </div>
                              );
                            }
                            return `${p.quantity || 0} ${p.unit || 'Mtr'}`;
                          })()}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', textAlign: 'right', fontWeight: 900, color: '#38bdf8', verticalAlign: 'top' }}>
                          <div>₹{billTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                          {(p.taxType === 'IGST' ? p.igstAmount > 0 : p.totalTax > 0) && (
                            <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#c084fc', marginTop: 2 }}>
                              Tax: ₹{Number(p.totalTax || p.gstAmount || 0).toFixed(2)}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', textAlign: 'right', fontWeight: 700, color: '#34d399', verticalAlign: 'top' }}>
                          ₹{paidAmt.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', textAlign: 'right', fontWeight: 800, color: balDue > 0 ? '#f87171' : '#34d399', verticalAlign: 'top' }}>
                          ₹{balDue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', textAlign: 'center', verticalAlign: 'middle' }}>
                          {isPaid ? (
                            <span style={{ padding: '0.25rem 0.65rem', borderRadius: 20, fontSize: '0.68rem', fontWeight: 800, background: 'rgba(16,185,129,0.12)', color: '#10b981', border: '1px solid rgba(16,185,129,0.25)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} /> PAID
                            </span>
                          ) : isPartial ? (
                            <span style={{ padding: '0.25rem 0.65rem', borderRadius: 20, fontSize: '0.68rem', fontWeight: 800, background: 'rgba(245,158,11,0.12)', color: '#f59e0b', border: '1px solid rgba(245,158,11,0.25)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#f59e0b', display: 'inline-block' }} /> PARTIAL
                            </span>
                          ) : (
                            <span style={{ padding: '0.25rem 0.65rem', borderRadius: 20, fontSize: '0.68rem', fontWeight: 800, background: 'rgba(239,68,68,0.12)', color: '#ef4444', border: '1px solid rgba(239,68,68,0.25)', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#ef4444', display: 'inline-block' }} /> UNPAID
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '0.85rem 0.8rem', textAlign: 'center', verticalAlign: 'top' }}>
                          {(() => {
                            const sc = p.signedCopy;
                            const scStatus = sc?.status;
                            const isScApproved = scStatus === 'APPROVED';
                            const isScPending = scStatus === 'PENDING' || scStatus === 'IN_PROCESS' || scStatus === 'UPLOADED';
                            const isScRejected = scStatus === 'REJECTED';

                            let scColor = '#94a3b8';
                            let scBg = 'rgba(148, 163, 184, 0.12)';
                            let scBorder = 'rgba(148, 163, 184, 0.3)';
                            let scTitle = 'Soft Copy (Photo / PDF): Not Uploaded — Click to upload';
                            let ScIcon = FileText;

                            if (isScApproved) {
                              scColor = '#10b981';
                              scBg = 'rgba(16, 185, 129, 0.14)';
                              scBorder = 'rgba(16, 185, 129, 0.35)';
                              scTitle = `Soft Copy: Approved by Admin (${sc?.images?.length || 1} file). Click to view.`;
                              ScIcon = CheckCircle;
                            } else if (isScRejected) {
                              scColor = '#ef4444';
                              scBg = 'rgba(239, 68, 68, 0.14)';
                              scBorder = 'rgba(239, 68, 68, 0.35)';
                              scTitle = `Soft Copy: Rejected (${sc?.rejectionReason || 'Please re-upload'}). Click to re-upload.`;
                              ScIcon = AlertCircle;
                            } else if (isScPending) {
                              scColor = '#f59e0b';
                              scBg = 'rgba(245, 158, 11, 0.14)';
                              scBorder = 'rgba(245, 158, 11, 0.35)';
                              scTitle = `Soft Copy: Pending Admin Approval (${sc?.images?.length || 1} file). Click to view.`;
                              ScIcon = Clock;
                            }

                            const purchaseActions = [
                              {
                                id: 'soft_copy',
                                icon: ScIcon,
                                label: 'Soft Copy',
                                tooltip: scTitle,
                                color: scColor,
                                bgColor: scBg,
                                borderColor: scBorder,
                                onClick: () => {
                                  if (isScApproved || isScPending) {
                                    setSignedPreviewTarget({
                                      _id: p._id || p.id,
                                      docType: 'purchase',
                                      docNumber: p.purchaseNo || p.billNo || 'Purchase',
                                      partyName: p.vendor?.businessName || p.vendorName,
                                      signedCopy: p.signedCopy
                                    });
                                  } else {
                                    setSignedUploadTarget({
                                      id: p._id || p.id,
                                      docType: 'purchase',
                                      docNumber: p.purchaseNo || p.billNo || 'Purchase',
                                      partyName: p.vendor?.businessName || p.vendorName,
                                      existingSignedCopy: isScRejected ? p.signedCopy : null
                                    });
                                  }
                                },
                                isPrimary: true
                              },
                              {
                                id: 'print-purchase',
                                icon: Printer,
                                label: 'Print Purchase',
                                tooltip: 'Print Purchase Voucher / Inward Bill',
                                variant: 'blue',
                                color: '#38bdf8',
                                onClick: () => handlePrintPurchase(p),
                                isPrimary: true
                              },
                              {
                                id: 'view',
                                icon: Eye,
                                label: 'View Details',
                                tooltip: 'View Purchase Details',
                                variant: 'default',
                                color: '#38bdf8',
                                onClick: () => setViewPurchaseModal(p),
                                isPrimary: false
                              },
                              {
                                id: 'edit',
                                icon: Edit2,
                                label: 'Edit',
                                tooltip: 'Edit Purchase Entry',
                                variant: 'primary',
                                color: '#fbbf24',
                                onClick: () => handleEditPurchase(p),
                                isPrimary: false
                              },
                              {
                                id: 'delete',
                                icon: Trash2,
                                label: 'Delete',
                                tooltip: 'Delete Purchase Entry',
                                variant: 'danger',
                                color: '#f87171',
                                onClick: () => handleDeletePurchase(p._id || p.id, p.purchaseNo, p.vendorName),
                                isPrimary: false
                              }
                            ];

                            return <SmartActionGroup actions={purchaseActions} maxInlineMobile={2} align="center" />;
                          })()}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── GST & TAX CREDIT RECONCILIATION HUB ───────────────────────────── */}
      {activeTab === 'gst' && (
        <Suspense fallback={<SkeletonTable rows={6} cols={5} />}>
          <GstCreditAnalysisPanel
            invoices={invoices}
            purchases={purchases}
            companyEntity={companyEntity}
            onViewInvoice={(inv) => setViewInvoiceModal(inv)}
            onViewPurchase={(pur) => setViewPurchaseModal(pur)}
            refreshData={() => {
              loadData();
              fetchPurchases();
            }}
          />
        </Suspense>
      )}

      {/* ── COMPANY-ISOLATED BALANCE SHEET & P&L ──────────────────────────── */}
      {activeTab === 'balance_sheet' && (
        <Suspense fallback={<SkeletonTable rows={6} cols={5} />}>
          <BalanceSheetPanel key={companyEntity} companyEntity={companyEntity} />
        </Suspense>
      )}

      {/* ── NEW / EDIT PURCHASE ENTRY GENERATOR MODAL (MIRRORING INVOICE WITH VENDOR DETAILS) ── */}
      {showPurchaseModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}>
          <div className="glass-modal-card" style={{ width: '100%', maxWidth: '1080px', maxHeight: '92vh', overflowY: 'auto', background: 'rgba(15, 23, 42, 0.92)', borderRadius: '14px', border: '1px solid rgba(255, 255, 255, 0.14)', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.65)', color: '#ffffff', backdropFilter: 'blur(20px)' }}>

            {/* Header */}
            <div style={{ padding: '1.1rem 1.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.12)', background: 'linear-gradient(135deg, rgba(37, 99, 235, 0.85), rgba(29, 78, 216, 0.85))', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'sticky', top: 0, zIndex: 20, backdropFilter: 'blur(16px)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <ShoppingBag size={22} />
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 800, color: '#ffffff' }}>
                    {editingPurchaseId ? `Edit Purchase Bill — ${purchaseForm.purchaseNo}` : `New Purchase Bill (${purchaseForm.purchaseNo || 'DP-01'})`}
                  </h3>
                  <EntityBrandBadge entityId={companyEntity} />
                </div>
              </div>
              <button onClick={() => setShowPurchaseModal(false)} style={{ background: 'rgba(255, 255, 255, 0.12)', border: '1px solid rgba(255, 255, 255, 0.2)', borderRadius: '8px', width: 32, height: 32, color: '#ffffff', fontSize: '1.1rem', cursor: 'pointer', lineHeight: 1, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
            </div>

            <form onSubmit={handleCreatePurchase} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {purchaseEntryType === 'contra' ? (
                /* ── CONTRA ENTRY FORM ── */
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {/* Mode Selector */}
                  <div style={{
                    display: 'flex',
                    gap: '1.5rem',
                    background: 'rgba(124, 58, 237, 0.1)',
                    padding: '0.85rem 1.1rem',
                    borderRadius: '10px',
                    border: '1px solid rgba(167, 139, 250, 0.28)',
                    flexWrap: 'wrap'
                  }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.88rem', color: contraForm.contraMode === 'bank_cash' ? '#c4b5fd' : '#94a3b8' }}>
                      <input
                        type="radio"
                        name="contraMode"
                        checked={contraForm.contraMode === 'bank_cash'}
                        onChange={() => setContraForm(c => ({
                          ...c,
                          contraMode: 'bank_cash',
                          debitPartyType: 'bank',
                          debitParty: c.debitParty && c.debitPartyType === 'bank' ? c.debitParty : 'Kotak Mahindra Bank',
                          creditPartyType: 'bank',
                          creditParty: c.creditParty && c.creditPartyType === 'bank' ? c.creditParty : 'HDFC Bank Current A/c'
                        }))}
                      />
                      <span>Internal Bank / Cash Transfer</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.88rem', color: contraForm.contraMode === 'party_offset' ? '#c4b5fd' : '#94a3b8' }}>
                      <input
                        type="radio"
                        name="contraMode"
                        checked={contraForm.contraMode === 'party_offset'}
                        onChange={() => setContraForm(c => ({
                          ...c,
                          contraMode: 'party_offset',
                          debitPartyType: 'vendor',
                          debitParty: '',
                          creditPartyType: 'customer',
                          creditParty: ''
                        }))}
                      />
                      <span>Party Settlement / Offset</span>
                    </label>
                  </div>

                  {/* Metadata Row: Voucher No, Date, Entity */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', background: 'rgba(11, 17, 32, 0.65)', padding: '1rem', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                    <div>
                      <label style={labelStyle}>Voucher No. *</label>
                      <input
                        type="text"
                        value={contraForm.voucherNo}
                        onChange={e => setContraForm(c => ({ ...c, voucherNo: e.target.value }))}
                        placeholder="e.g. CNTR-01"
                        style={{ ...inputStyle, fontWeight: 700, color: '#c4b5fd' }}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Voucher Date *</label>
                      <input
                        type="date"
                        value={contraForm.date}
                        onChange={e => setContraForm(c => ({ ...c, date: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Purchasing Entity</label>
                      <input
                        type="text"
                        disabled
                        value={companyEntity || 'Elite Digital Prints'}
                        style={{ ...inputStyle, background: 'rgba(15, 23, 42, 0.6)', cursor: 'not-allowed', color: '#94a3b8' }}
                      />
                    </div>
                  </div>

                  {/* Double-Entry Account Selection (Debit vs Credit) */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
                    {/* Debit Box */}
                    <div style={{
                      background: 'rgba(16, 185, 129, 0.08)',
                      padding: '1.1rem',
                      borderRadius: '10px',
                      border: '1.5px solid rgba(52, 211, 153, 0.35)'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#34d399', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          Debit (Dr.) Account
                        </span>
                        <span style={{ fontSize: '0.68rem', color: '#6ee7b7', background: 'rgba(16, 185, 129, 0.16)', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                          Received In / To Account
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        <div>
                          <label style={{ ...labelStyle, fontSize: '0.72rem' }}>Account Type</label>
                          <select
                            value={contraForm.debitPartyType}
                            onChange={e => setContraForm(c => ({ ...c, debitPartyType: e.target.value, debitParty: '' }))}
                            style={{ ...inputStyle, padding: '0.45rem', fontSize: '0.82rem', fontWeight: 700 }}
                          >
                            <option value="bank">Bank Account</option>
                            <option value="cash">Cash Account</option>
                            <option value="vendor">Vendor</option>
                            <option value="customer">Customer</option>
                          </select>
                        </div>

                        <div>
                          <label style={{ ...labelStyle, fontSize: '0.72rem' }}>Account Name *</label>
                          {contraForm.debitPartyType === 'vendor' ? (
                            <select
                              value={contraForm.debitParty}
                              onChange={e => setContraForm(c => ({ ...c, debitParty: e.target.value }))}
                              style={{ ...inputStyle, fontWeight: 700 }}
                            >
                              <option value="">-- Select Vendor --</option>
                              {vendorsList.map((v, i) => (
                                <option key={i} value={v.businessName || v.name}>
                                  {v.businessName || v.name} {v.gstin ? `(${v.gstin})` : ''}
                                </option>
                              ))}
                            </select>
                          ) : contraForm.debitPartyType === 'customer' ? (
                            <select
                              value={contraForm.debitParty}
                              onChange={e => setContraForm(c => ({ ...c, debitParty: e.target.value }))}
                              style={{ ...inputStyle, fontWeight: 700 }}
                            >
                              <option value="">-- Select Customer --</option>
                              {customers.map((c, i) => (
                                <option key={i} value={c.businessName || c.name}>
                                  {c.businessName || c.name} {c.phone ? `(${c.phone})` : ''}
                                </option>
                              ))}
                            </select>
                          ) : contraForm.debitPartyType === 'bank' ? (
                            <div>
                              <input
                                list="debitBankList"
                                type="text"
                                value={contraForm.debitParty}
                                onChange={e => setContraForm(c => ({ ...c, debitParty: e.target.value }))}
                                placeholder="Select or type internal Bank Account..."
                                style={{ ...inputStyle, fontWeight: 700 }}
                              />
                              <datalist id="debitBankList">
                                <option value="Kotak Mahindra Bank" />
                                <option value="HDFC Bank Current A/c" />
                                <option value="ICICI Bank Current A/c" />
                                <option value="State Bank of India (SBI)" />
                                <option value="Bank of Baroda (BOB)" />
                                <option value="Axis Bank" />
                                <option value="Punjab National Bank (PNB)" />
                              </datalist>
                            </div>
                          ) : (
                            <input
                              type="text"
                              value={contraForm.debitParty || 'Cash in Hand'}
                              onChange={e => setContraForm(c => ({ ...c, debitParty: e.target.value }))}
                              placeholder="Cash in Hand"
                              style={{ ...inputStyle, fontWeight: 700 }}
                            />
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Credit Box */}
                    <div style={{
                      background: 'rgba(239, 68, 68, 0.08)',
                      padding: '1.1rem',
                      borderRadius: '10px',
                      border: '1.5px solid rgba(248, 113, 113, 0.35)'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                        <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#f87171', display: 'flex', alignItems: 'center', gap: '4px' }}>
                          Credit (Cr.) Account
                        </span>
                        <span style={{ fontSize: '0.68rem', color: '#fca5a5', background: 'rgba(239, 68, 68, 0.16)', padding: '2px 6px', borderRadius: '4px', fontWeight: 700 }}>
                          Paid Out / From Account
                        </span>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                        <div>
                          <label style={{ ...labelStyle, fontSize: '0.72rem' }}>Account Type</label>
                          <select
                            value={contraForm.creditPartyType}
                            onChange={e => setContraForm(c => ({ ...c, creditPartyType: e.target.value, creditParty: '' }))}
                            style={{ ...inputStyle, padding: '0.45rem', fontSize: '0.82rem', fontWeight: 700 }}
                          >
                            <option value="bank">Bank Account</option>
                            <option value="cash">Cash Account</option>
                            <option value="customer">Customer</option>
                            <option value="vendor">Vendor</option>
                          </select>
                        </div>

                        <div>
                          <label style={{ ...labelStyle, fontSize: '0.72rem' }}>Account Name *</label>
                          {contraForm.creditPartyType === 'customer' ? (
                            <select
                              value={contraForm.creditParty}
                              onChange={e => setContraForm(c => ({ ...c, creditParty: e.target.value }))}
                              style={{ ...inputStyle, fontWeight: 700 }}
                            >
                              <option value="">-- Select Customer --</option>
                              {customers.map((c, i) => (
                                <option key={i} value={c.businessName || c.name}>
                                  {c.businessName || c.name} {c.phone ? `(${c.phone})` : ''}
                                </option>
                              ))}
                            </select>
                          ) : contraForm.creditPartyType === 'vendor' ? (
                            <select
                              value={contraForm.creditParty}
                              onChange={e => setContraForm(c => ({ ...c, creditParty: e.target.value }))}
                              style={{ ...inputStyle, fontWeight: 700 }}
                            >
                              <option value="">-- Select Vendor --</option>
                              {vendorsList.map((v, i) => (
                                <option key={i} value={v.businessName || v.name}>
                                  {v.businessName || v.name} {v.gstin ? `(${v.gstin})` : ''}
                                </option>
                              ))}
                            </select>
                          ) : contraForm.creditPartyType === 'bank' ? (
                            <div>
                              <input
                                list="creditBankList"
                                type="text"
                                value={contraForm.creditParty}
                                onChange={e => setContraForm(c => ({ ...c, creditParty: e.target.value }))}
                                placeholder="Select or type internal Bank Account..."
                                style={{ ...inputStyle, fontWeight: 700 }}
                              />
                              <datalist id="creditBankList">
                                <option value="Kotak Mahindra Bank" />
                                <option value="HDFC Bank Current A/c" />
                                <option value="ICICI Bank Current A/c" />
                                <option value="State Bank of India (SBI)" />
                                <option value="Bank of Baroda (BOB)" />
                                <option value="Axis Bank" />
                                <option value="Punjab National Bank (PNB)" />
                              </datalist>
                            </div>
                          ) : (
                            <input
                              type="text"
                              value={contraForm.creditParty || 'Cash in Hand'}
                              onChange={e => setContraForm(c => ({ ...c, creditParty: e.target.value }))}
                              placeholder="Cash in Hand"
                              style={{ ...inputStyle, fontWeight: 700 }}
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Amount & Reference Details */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', background: 'rgba(11, 17, 32, 0.65)', padding: '1.1rem', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                    <div>
                      <label style={{ ...labelStyle, fontSize: '0.85rem', color: '#cbd5e1' }}>
                        Amount (₹) *
                      </label>
                      <div style={{ position: 'relative' }}>
                        <span style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', fontWeight: 800, fontSize: '1.1rem', color: '#a78bfa' }}>₹</span>
                        <input
                          type="number"
                          min="1"
                          step="0.01"
                          value={contraForm.amount}
                          onChange={e => setContraForm(c => ({ ...c, amount: e.target.value }))}
                          placeholder="0.00"
                          style={{
                            ...inputStyle,
                            paddingLeft: '28px',
                            fontSize: '1.25rem',
                            fontWeight: 800,
                            color: '#ffffff',
                            letterSpacing: '0.5px'
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ ...labelStyle, fontSize: '0.85rem', color: '#cbd5e1' }}>
                        Reference Bill / Invoice No.
                      </label>
                      <input
                        type="text"
                        value={contraForm.referenceNo}
                        onChange={e => setContraForm(c => ({ ...c, referenceNo: e.target.value }))}
                        placeholder="e.g. Bill #2092 / Inv #401 / Cheque #123456"
                        style={{ ...inputStyle, fontWeight: 700 }}
                      />
                    </div>
                  </div>

                  {/* Narration */}
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <label style={{ ...labelStyle, marginBottom: 0 }}>
                        Narration / Remarks
                      </label>
                      <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                        Quick Templates:
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginBottom: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setContraForm(c => ({
                          ...c,
                          narration: `Amount transferred from ${c.creditParty || 'Bank A'} to ${c.debitParty || 'Bank B'}${c.referenceNo ? ` (Ref: ${c.referenceNo})` : ''} for internal fund transfer.`
                        }))}
                        style={{ padding: '3px 8px', fontSize: '0.68rem', borderRadius: '4px', border: '1px solid rgba(255, 255, 255, 0.16)', background: 'rgba(15, 23, 42, 0.85)', color: '#cbd5e1', cursor: 'pointer' }}
                      >
                        + Bank Transfer
                      </button>
                      <button
                        type="button"
                        onClick={() => setContraForm(c => ({
                          ...c,
                          narration: `Cash deposited into ${c.debitParty || 'Bank Account'} from Cash in Hand.`
                        }))}
                        style={{ padding: '3px 8px', fontSize: '0.68rem', borderRadius: '4px', border: '1px solid rgba(255, 255, 255, 0.16)', background: 'rgba(15, 23, 42, 0.85)', color: '#cbd5e1', cursor: 'pointer' }}
                      >
                        + Cash Deposit
                      </button>
                      <button
                        type="button"
                        onClick={() => setContraForm(c => ({
                          ...c,
                          narration: `Cash withdrawn from ${c.creditParty || 'Bank Account'} for office cash expenses.`
                        }))}
                        style={{ padding: '3px 8px', fontSize: '0.68rem', borderRadius: '4px', border: '1px solid rgba(255, 255, 255, 0.16)', background: 'rgba(15, 23, 42, 0.85)', color: '#cbd5e1', cursor: 'pointer' }}
                      >
                        + Cash Withdrawal
                      </button>
                      <button
                        type="button"
                        onClick={() => setContraForm(c => ({
                          ...c,
                          narration: `Amount adjusted between ${c.debitParty || 'Party A'} and ${c.creditParty || 'Party B'}${c.referenceNo ? ` against Ref: ${c.referenceNo}` : ''}.`
                        }))}
                        style={{ padding: '3px 8px', fontSize: '0.68rem', borderRadius: '4px', border: '1px solid rgba(255, 255, 255, 0.16)', background: 'rgba(15, 23, 42, 0.85)', color: '#cbd5e1', cursor: 'pointer' }}
                      >
                        + Party Settlement
                      </button>
                    </div>
                    <textarea
                      rows={3}
                      value={contraForm.narration}
                      onChange={e => setContraForm(c => ({ ...c, narration: e.target.value }))}
                      placeholder="Enter transaction narration / explanation..."
                      style={{ ...inputStyle, width: '100%', resize: 'vertical' }}
                    />
                  </div>

                  {/* Buttons */}
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.75rem', borderTop: '1px solid rgba(255, 255, 255, 0.1)', paddingTop: '1rem' }}>
                    <button
                      type="button"
                      onClick={() => setShowPurchaseModal(false)}
                      style={{ padding: '0.55rem 1.2rem', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#e2e8f0', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingPurchase}
                      style={{
                        padding: '0.6rem 1.8rem',
                        background: 'linear-gradient(135deg, #7c3aed, #6366f1)',
                        color: '#ffffff',
                        border: 'none',
                        borderRadius: '6px',
                        fontWeight: 800,
                        cursor: isSavingPurchase ? 'not-allowed' : 'pointer',
                        boxShadow: '0 4px 12px rgba(124, 58, 237, 0.3)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px'
                      }}
                    >
                      <ArrowLeftRight size={16} />
                      {isSavingPurchase ? 'Saving Contra...' : editingPurchaseId ? 'Update Contra Voucher' : `Save Contra Voucher (₹${parseFloat(contraForm.amount || 0).toFixed(2)})`}
                    </button>
                  </div>
                </div>
              ) : (
                /* ── GENERAL PURCHASE FORM (TALLY F9) ── */
                <>

              {/* Top Metadata Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.85rem', background: 'rgba(11, 17, 32, 0.65)', padding: '1rem', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                <div>
                  <label style={labelStyle}>Purchasing Entity</label>
                  <select
                    disabled
                    value={companyEntity || 'Elite Digital Prints'}
                    style={{
                      ...inputStyle,
                      fontWeight: 700,
                      color: '#a5b4fc',
                      background: 'rgba(79, 70, 229, 0.15)',
                      border: '1px solid rgba(129, 140, 248, 0.35)',
                      cursor: 'not-allowed'
                    }}
                  >
                    <option value={companyEntity || 'Elite Digital Prints'}>🏢 {companyEntity || 'Elite Digital Prints'}</option>
                  </select>
                </div>

                <div>
                  <label style={labelStyle}>Type of Purchase</label>
                  <select
                    value={purchaseForm.purchaseType || 'inventory'}
                    onChange={e => setPurchaseForm(f => ({ ...f, purchaseType: e.target.value }))}
                    style={{
                      ...inputStyle,
                      fontWeight: 700,
                      color: /asset/i.test(purchaseForm.purchaseType) ? '#c4b5fd' : /expense/i.test(purchaseForm.purchaseType) ? '#fbbf24' : '#93c5fd',
                      background: /asset/i.test(purchaseForm.purchaseType) ? 'rgba(124, 58, 237, 0.15)' : /expense/i.test(purchaseForm.purchaseType) ? 'rgba(245, 158, 11, 0.15)' : 'rgba(37, 99, 235, 0.15)',
                      border: /asset/i.test(purchaseForm.purchaseType) ? '1px solid rgba(167, 139, 250, 0.4)' : /expense/i.test(purchaseForm.purchaseType) ? '1px solid rgba(251, 191, 36, 0.4)' : '1px solid rgba(96, 165, 250, 0.4)',
                      cursor: 'pointer'
                    }}
                  >
                    {dynamicPurchaseTypes.map((type, idx) => {
                      const typeLabel = typeof type === 'string' ? type : type.name || type.label;
                      const isInv = /inventory/i.test(typeLabel);
                      const isExp = /expense/i.test(typeLabel);
                      const isAst = /asset/i.test(typeLabel);
                      const typeVal = isInv ? 'inventory' : isExp ? 'expense' : isAst ? 'asset' : typeLabel;
                      const icon = isAst ? '🏛️' : isExp ? '💼' : isInv ? '📦' : /fabric|gray|yarn|textile/i.test(typeLabel) ? '🧵' : '🏷️';
                      return (
                        <option key={idx} value={typeVal}>
                          {icon} {typeLabel}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <label style={{ ...labelStyle, marginBottom: 0 }}>Purchase No. *</label>
                    <button
                      type="button"
                      onClick={() => {
                        const nextNo = computeNextPurchaseNo(purchases, companyEntity);
                        setPurchaseForm(f => ({ ...f, purchaseNo: nextNo }));
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#93c5fd',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        padding: 0
                      }}
                      title={`Auto-generate next ${companyEntity === 'Ethno wear' ? 'EWP' : 'DP'} series purchase number`}
                    >
                      ⚡ Auto {companyEntity === 'Ethno wear' ? 'EWP' : 'DP'} Number
                    </button>
                  </div>
                  <input
                    id="purchase-bill-no"
                    type="text"
                    required
                    value={purchaseForm.purchaseNo}
                    onChange={e => setPurchaseForm(f => ({ ...f, purchaseNo: e.target.value }))}
                    style={{ ...inputStyle, fontWeight: 700, letterSpacing: '0.02em', color: '#93c5fd' }}
                    placeholder={companyEntity === 'Ethno wear' ? "e.g. EWP-01, EWP-02" : "e.g. DP-01, DP-02"}
                  />
                </div>

                <div>
                  <label style={labelStyle}>Vendor Bill / Invoice No.</label>
                  <input
                    type="text"
                    value={purchaseForm.billNo || ''}
                    onChange={e => setPurchaseForm(f => ({ ...f, billNo: e.target.value }))}
                    placeholder="e.g. 2092/26-27 or 1881/26-27"
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label style={labelStyle}>Challan No. / Ref</label>
                  <input
                    type="text"
                    value={purchaseForm.ourChallanNo || ''}
                    onChange={e => setPurchaseForm(f => ({ ...f, ourChallanNo: e.target.value }))}
                    placeholder="e.g. EDP-101 / VEN-44"
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label style={labelStyle}>Inward Date *</label>
                  <input
                    type="date"
                    required
                    value={formatForInputDate(purchaseForm.date)}
                    onChange={e => setPurchaseForm(f => ({ ...f, date: e.target.value }))}
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label style={labelStyle}>
                    Supplier Bill Date
                    {(() => {
                      const refStr = purchaseForm.billDate || purchaseForm.date;
                      const d = refStr ? new Date(refStr) : new Date();
                      if (isNaN(d.getTime())) return null;
                      const sy = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
                      return (
                        <span style={{ marginLeft: '6px', fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(99,102,241,0.2)', color: '#c7d2fe' }}>
                          FY {sy}-{String(sy + 1).slice(-2)}
                        </span>
                      );
                    })()}
                  </label>
                  <input
                    type="date"
                    value={formatForInputDate(purchaseForm.billDate || purchaseForm.date)}
                    onChange={e => setPurchaseForm(f => ({ ...f, billDate: e.target.value }))}
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label style={{ ...labelStyle, color: '#a5b4fc', fontWeight: 800 }}>⚡ GST Tax Type (Dynamic)</label>
                  <select
                    value={purchaseForm.taxType}
                    onChange={e => setPurchaseForm(f => ({ ...f, taxType: e.target.value }))}
                    style={{
                      ...inputStyle,
                      fontWeight: '700',
                      color: '#a5b4fc',
                      background: 'rgba(79, 70, 229, 0.18)',
                      border: '1px solid rgba(129, 140, 248, 0.45)'
                    }}
                  >
                    <option value="CGST_SGST">Intra-State (CGST + SGST)</option>
                    <option value="IGST">Inter-State (IGST)</option>
                  </select>
                  {(() => {
                    const vCode = String(purchaseForm.vendor?.stateCode || '').trim() || (/^[0-9]{2}/.test(purchaseForm.vendor?.gstin || '') ? purchaseForm.vendor.gstin.slice(0, 2) : '24');
                    const expectedIgst = vCode !== '24';
                    const isMismatched = (expectedIgst && purchaseForm.taxType !== 'IGST') || (!expectedIgst && purchaseForm.taxType === 'IGST');
                    if (!isMismatched) return null;
                    return (
                      <div style={{ fontSize: '0.68rem', color: '#fbbf24', marginTop: '3px', fontWeight: 700 }}>
                        ⚠️ State Code {vCode} suggests {expectedIgst ? 'IGST' : 'CGST + SGST'}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Vendor Details (Supplied By) - Mirrors Customer Details */}
              <div style={{ background: 'rgba(11, 17, 32, 0.65)', border: '1px solid rgba(255, 255, 255, 0.12)', borderRadius: '10px', padding: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#93c5fd', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    🏢 Supplied By (Vendor / Supplier Details)
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                      {vendorsList.length} Registered Vendors
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingVendorId(null);
                        setVendorForm({ name: '', businessName: '', phone: '', email: '', gstin: '', billingAddress: '', state: 'Gujarat', stateCode: '24', vendorType: 'General Supplier' });
                        setShowVendorModal(true);
                      }}
                      style={{
                        background: 'rgba(99, 102, 241, 0.2)',
                        color: '#c7d2fe',
                        border: '1px solid rgba(129, 140, 248, 0.45)',
                        borderRadius: '6px',
                        padding: '3px 9px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      + Add New Vendor
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.8rem' }}>
                  <div>
                    <label style={labelStyle}>Select Saved Vendor</label>
                    <select
                      value={purchaseForm.vendorName}
                      onChange={e => handlePurchaseVendorSelect(e.target.value)}
                      style={{ ...inputStyle, fontWeight: 700 }}
                    >
                      <option value="">-- Choose or Enter Vendor --</option>
                      {vendorOptions.map((v, idx) => (
                        <option key={idx} value={v}>{v}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label style={labelStyle}>Vendor / Contact Person *</label>
                    <input
                      id="purchase-vendor-name"
                      type="text"
                      required
                      value={purchaseForm.vendor.name}
                      onChange={e => setPurchaseForm(f => ({
                        ...f,
                        vendorName: f.vendor.businessName || e.target.value,
                        vendor: { ...f.vendor, name: e.target.value }
                      }))}
                      style={inputStyle}
                      placeholder="e.g. Ramesh Bhai"
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>Business / Firm Name</label>
                    <input
                      type="text"
                      value={purchaseForm.vendor.businessName}
                      onChange={e => setPurchaseForm(f => ({
                        ...f,
                        vendorName: e.target.value || f.vendor.name,
                        vendor: { ...f.vendor, businessName: e.target.value }
                      }))}
                      style={inputStyle}
                      placeholder="e.g. Shree Ram Textiles Pvt Ltd"
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>GSTIN Number</label>
                    <input
                      type="text"
                      value={purchaseForm.vendor?.gstin || ''}
                      onChange={handlePurchaseVendorGstinChange}
                      style={inputStyle}
                      placeholder="e.g. 24AAAFE1234F1Z5"
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>Phone / Mobile</label>
                    <input
                      type="text"
                      value={purchaseForm.vendor.phone}
                      onChange={e => setPurchaseForm(f => ({
                        ...f,
                        vendor: { ...f.vendor, phone: e.target.value }
                      }))}
                      style={inputStyle}
                      placeholder="e.g. +91 9876543210"
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>Email Address</label>
                    <input
                      type="email"
                      value={purchaseForm.vendor.email}
                      onChange={e => setPurchaseForm(f => ({
                        ...f,
                        vendor: { ...f.vendor, email: e.target.value }
                      }))}
                      style={inputStyle}
                      placeholder="e.g. supplier@domain.com"
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>Billing / Supplier Address</label>
                    <input
                      type="text"
                      value={purchaseForm.vendor?.billingAddress || ''}
                      onChange={e => setPurchaseForm(f => ({
                        ...f,
                        vendor: { ...f.vendor, billingAddress: e.target.value }
                      }))}
                      style={inputStyle}
                      placeholder="Street / Mill Complex / Ring Road"
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>
                      PIN Code {pincodeLoadingPurchase && <RefreshCw size={11} className="spin" color="#93c5fd" style={{ display: 'inline', marginLeft: 4 }} />}
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      value={purchaseForm.vendor?.pincode || ''}
                      onChange={handlePurchaseVendorPincodeChange}
                      onBlur={() => resolvePurchaseVendorPincode(purchaseForm.vendor?.pincode)}
                      style={{ ...inputStyle, fontWeight: 700, letterSpacing: '1px' }}
                      placeholder="e.g. 395006 or 110024"
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>City / District</label>
                    <input
                      type="text"
                      value={purchaseForm.vendor?.city || ''}
                      onChange={handlePurchaseVendorCityChange}
                      onBlur={() => handlePurchaseVendorCityChange({ target: { value: purchaseForm.vendor?.city } })}
                      style={inputStyle}
                      placeholder="e.g. Surat, Delhi, Mumbai"
                    />
                  </div>

                  <div>
                    <label style={labelStyle}>State & Code</label>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <input
                        type="text"
                        value={purchaseForm.vendor?.state || ''}
                        onChange={handlePurchaseVendorStateChange}
                        style={{ ...inputStyle, flex: 1 }}
                        placeholder="e.g. Gujarat"
                      />
                      <input
                        type="text"
                        value={purchaseForm.vendor?.stateCode || ''}
                        onChange={e => {
                          const code = e.target.value;
                          setPurchaseForm(f => ({
                            ...f,
                            vendor: { ...f.vendor, stateCode: code },
                            taxType: code && code !== '24' ? 'IGST' : (f.taxType || 'CGST_SGST')
                          }));
                        }}
                        style={{ ...inputStyle, width: '48px', textAlign: 'center', fontWeight: 700 }}
                        placeholder="24"
                      />
                    </div>
                  </div>

                  <div>
                    <label style={labelStyle}>Country</label>
                    <input
                      type="text"
                      value={purchaseForm.vendor?.country || 'India'}
                      onChange={e => setPurchaseForm(f => ({ ...f, vendor: { ...f.vendor, country: e.target.value } }))}
                      style={inputStyle}
                      placeholder="India"
                    />
                  </div>
                </div>
              </div>

              {/* Dynamic Purchase Line Items Table */}
              <div style={{ background: 'rgba(11, 17, 32, 0.65)', border: '1px solid rgba(255, 255, 255, 0.12)', borderRadius: '10px', padding: '1rem', overflowX: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#93c5fd', textTransform: 'uppercase' }}>
                    📦 Purchase Line Items ({(purchaseForm.items || []).length})
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                    <button
                      type="button"
                      id="purchase-quick-new-item-btn"
                      onClick={() => {
                        setItemForm({
                          itemName: '',
                          hsnCode: isCorporateEntity ? '' : department === 'stitching' ? '6204' : '998821',
                          unitPrice: '',
                          unit: isCorporateEntity ? 'Pcs' : 'Meters',
                          taxRate: purchaseForm.gstRate || 5,
                          category: purchaseForm.purchaseType === 'asset' ? 'Capital Assets' : purchaseForm.purchaseType === 'expense' ? 'Operating Expenses' : (isCorporateEntity ? 'Garments & Apparel' : 'Raw Materials')
                        });
                        setShowItemModal(true);
                      }}
                      className="btn-secondary"
                      style={{
                        padding: '0.35rem 0.8rem',
                        fontSize: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.3rem',
                        background: 'rgba(16, 185, 129, 0.15)',
                        color: '#6ee7b7',
                        border: '1px solid rgba(52, 211, 153, 0.4)',
                        fontWeight: 700,
                        cursor: 'pointer'
                      }}
                    >
                      <Plus size={13} /> + Direct Add New Item
                    </button>
                    <button
                      type="button"
                      id="purchase-add-item-btn"
                      onClick={handleAddPurchaseItem}
                      className="btn-secondary"
                      style={{ padding: '0.35rem 0.8rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem', background: 'rgba(59, 130, 246, 0.15)', color: '#93c5fd', border: '1px solid rgba(96, 165, 250, 0.4)' }}
                    >
                      <Plus size={13} /> Add Item Row
                    </button>
                  </div>
                </div>

                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', minWidth: '880px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.14)', fontSize: '0.74rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>
                      <th style={{ padding: '0.6rem 0.5rem' }}>Item Description & Details</th>
                      <th style={{ padding: '0.6rem 0.5rem', width: '120px' }}>HSN / SAC</th>
                      <th style={{ padding: '0.6rem 0.5rem', width: '85px', textAlign: 'center' }}>Qty</th>
                      <th style={{ padding: '0.6rem 0.5rem', width: '115px' }}>Unit</th>
                      <th style={{ padding: '0.6rem 0.5rem', width: '115px', textAlign: 'right' }}>Price (₹)</th>
                      <th style={{ padding: '0.6rem 0.5rem', width: '95px', textAlign: 'center' }}>GST %</th>
                      <th style={{ padding: '0.6rem 0.5rem', width: '120px', textAlign: 'right' }}>Total (₹)</th>
                      <th style={{ padding: '0.6rem 0.5rem', width: '40px' }}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {calculatedPurchase.items.map((it, idx) => (
                      <tr key={it.id || idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', verticalAlign: 'top' }}>
                        <td style={{ padding: '0.5rem 0.4rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                          <input
                            id={`purchase-item-name-${idx}`}
                            type="text"
                            list={`purchase-items-list-${idx}`}
                            value={it.itemName}
                            onChange={e => handlePurchaseItemChange(idx, 'itemName', e.target.value)}
                            placeholder="Type item or select from catalog..."
                            style={{
                              width: '100%',
                              padding: '0.45rem 0.6rem',
                              fontSize: '0.84rem',
                              fontWeight: 600,
                              background: 'rgba(11, 17, 32, 0.88)',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              borderRadius: '6px',
                              color: '#ffffff',
                              boxSizing: 'border-box',
                              outline: 'none'
                            }}
                            required
                          />
                          <datalist id={`purchase-items-list-${idx}`}>
                            {itemsList.map(item => <option key={item._id} value={item.itemName} />)}
                          </datalist>

                          <input
                            type="text"
                            value={it.description || ''}
                            onChange={e => handlePurchaseItemChange(idx, 'description', e.target.value)}
                            placeholder="Description (optional)..."
                            style={{
                              width: '100%',
                              padding: '0.35rem 0.5rem',
                              fontSize: '0.78rem',
                              background: 'rgba(11, 17, 32, 0.72)',
                              border: '1px solid rgba(255, 255, 255, 0.12)',
                              borderRadius: '5px',
                              color: '#cbd5e1',
                              boxSizing: 'border-box',
                              outline: 'none'
                            }}
                          />

                          {it.itemName && it.itemName.trim() && !itemsList.some(cat => cat.itemName?.trim().toLowerCase() === it.itemName.trim().toLowerCase()) && (
                            <div style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '0.4rem',
                              background: 'rgba(16, 185, 129, 0.14)',
                              border: '1px solid rgba(52, 211, 153, 0.35)',
                              borderRadius: '4px',
                              padding: '0.2rem 0.45rem',
                              marginTop: '2px'
                            }}>
                              <span style={{ fontSize: '0.69rem', color: '#6ee7b7', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '3px' }}>
                                ✨ New Item &bull; Auto-saves on Submit
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDirectSaveItemToCatalog(idx)}
                                disabled={savingCatalogItemId === (it.id || idx)}
                                style={{
                                  background: '#059669',
                                  color: '#ffffff',
                                  border: 'none',
                                  borderRadius: '4px',
                                  padding: '0.15rem 0.45rem',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  whiteSpace: 'nowrap'
                                }}
                                title="Immediately save this item with its HSN, Price, Unit and GST% into Item Master"
                              >
                                <Plus size={11} /> {savingCatalogItemId === (it.id || idx) ? 'Saving...' : 'Save to Items Now'}
                              </button>
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.5rem 0.4rem' }}>
                          <input
                            type="text"
                            value={it.hsnCode}
                            onChange={e => handlePurchaseItemChange(idx, 'hsnCode', e.target.value)}
                            placeholder="HSN"
                            style={{
                              width: '100%',
                              padding: '0.45rem 0.5rem',
                              fontSize: '0.84rem',
                              fontWeight: 700,
                              background: 'rgba(11, 17, 32, 0.88)',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              borderRadius: '6px',
                              color: '#ffffff',
                              boxSizing: 'border-box',
                              textAlign: 'center',
                              letterSpacing: '0.4px',
                              outline: 'none'
                            }}
                          />
                        </td>
                        <td style={{ padding: '0.5rem 0.4rem' }}>
                          <input
                            id={`purchase-item-qty-${idx}`}
                            data-primary-qty={idx === 0 ? "true" : undefined}
                            type="number"
                            step="any"
                            value={it.qty}
                            onChange={e => handlePurchaseItemChange(idx, 'qty', e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.45rem 0.4rem',
                              fontSize: '0.84rem',
                              fontWeight: 700,
                              background: 'rgba(11, 17, 32, 0.88)',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              borderRadius: '6px',
                              color: '#ffffff',
                              boxSizing: 'border-box',
                              textAlign: 'center',
                              outline: 'none'
                            }}
                          />
                        </td>
                        <td style={{ padding: '0.5rem 0.4rem' }}>
                          <select
                            value={it.unit}
                            onChange={e => handlePurchaseItemChange(idx, 'unit', e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.45rem 0.4rem',
                              fontSize: '0.82rem',
                              fontWeight: 600,
                              background: 'rgba(11, 17, 32, 0.88)',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              borderRadius: '6px',
                              color: '#ffffff',
                              boxSizing: 'border-box',
                              cursor: 'pointer',
                              outline: 'none'
                            }}
                          >
                            <option value="Meters">Meters</option>
                            <option value="Mtr">Mtr</option>
                            <option value="Pcs">Pcs</option>
                            <option value="Rolls">Rolls</option>
                            <option value="KG">KG</option>
                            <option value="Kg">Kg</option>
                            <option value="Ltr">Ltr</option>
                            <option value="Boxes">Boxes</option>
                            <option value="Bags">Bags</option>
                            <option value="Set">Set</option>
                            <option value="Hours">Hours</option>
                          </select>
                        </td>
                        <td style={{ padding: '0.5rem 0.4rem' }}>
                          <input
                            id={`purchase-item-price-${idx}`}
                            type="number"
                            step="any"
                            value={it.unitPrice}
                            onChange={e => handlePurchaseItemChange(idx, 'unitPrice', e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.45rem 0.5rem',
                              fontSize: '0.84rem',
                              fontWeight: 700,
                              background: 'rgba(11, 17, 32, 0.88)',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              borderRadius: '6px',
                              color: '#ffffff',
                              boxSizing: 'border-box',
                              textAlign: 'right',
                              outline: 'none'
                            }}
                          />
                        </td>
                        <td style={{ padding: '0.5rem 0.4rem' }}>
                          <select
                            value={it.taxRate}
                            onChange={e => handlePurchaseItemChange(idx, 'taxRate', e.target.value)}
                            style={{
                              width: '100%',
                              padding: '0.45rem 0.35rem',
                              fontSize: '0.82rem',
                              fontWeight: 700,
                              background: 'rgba(11, 17, 32, 0.88)',
                              border: '1px solid rgba(255, 255, 255, 0.16)',
                              borderRadius: '6px',
                              color: '#a5b4fc',
                              boxSizing: 'border-box',
                              cursor: 'pointer',
                              textAlign: 'center',
                              outline: 'none'
                            }}
                          >
                            <option value={0}>0%</option>
                            <option value={5}>5%</option>
                            <option value={12}>12%</option>
                            <option value={18}>18%</option>
                            <option value={28}>28%</option>
                          </select>
                        </td>
                        <td style={{ padding: '0.5rem 0.4rem', textAlign: 'right', fontWeight: 800, color: '#ffffff', fontSize: '0.88rem' }}>
                          ₹ {(it.totalAmount || 0).toFixed(2)}
                        </td>
                        <td style={{ padding: '0.5rem 0.2rem', textAlign: 'center' }}>
                          {(purchaseForm.items || []).length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemovePurchaseItem(idx)}
                              style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: '4px' }}
                              title="Remove Row"
                            >
                              <X size={16} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Financial Summary & Tax Breakdown Box (mirroring Invoice) */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem', marginTop: '0.2rem' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  <div>
                    <label style={labelStyle}>Notes for Vendor / Inward Remarks</label>
                    <textarea
                      rows={3}
                      value={purchaseForm.notes}
                      onChange={e => setPurchaseForm(f => ({ ...f, notes: e.target.value }))}
                      style={{ ...inputStyle, background: 'rgba(11, 17, 32, 0.88)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#ffffff' }}
                      placeholder="e.g. Delivery challan verified, fabric quality approved, transporter: XYZ Logistics"
                    />
                  </div>
                </div>

                <div style={{ padding: '1.1rem', background: 'rgba(11, 17, 32, 0.65)', border: '1px solid rgba(255, 255, 255, 0.12)', borderRadius: '10px', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem' }}>
                    <span style={{ color: '#cbd5e1', fontWeight: 600 }}>Subtotal:</span>
                    <span style={{ fontWeight: 800, color: '#ffffff' }}>₹ {calculatedPurchase.subtotal.toFixed(2)}</span>
                  </div>

                  {/* Bottom Level Discount Configuration Row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem', background: 'rgba(16, 185, 129, 0.1)', padding: '0.45rem 0.65rem', borderRadius: '7px', border: '1px solid rgba(52, 211, 153, 0.3)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ color: '#34d399', fontWeight: 800 }}>Discount:</span>
                      <select
                        value={purchaseForm.discountType || 'flat'}
                        onChange={e => setPurchaseForm(f => ({ ...f, discountType: e.target.value }))}
                        style={{
                          padding: '0.2rem 0.45rem',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          borderRadius: '5px',
                          border: '1px solid rgba(52, 211, 153, 0.45)',
                          background: 'rgba(11, 17, 32, 0.9)',
                          color: '#6ee7b7',
                          cursor: 'pointer',
                          outline: 'none'
                        }}
                        title="Choose Flat Amount or Percentage Discount"
                      >
                        <option value="flat">₹ Flat (Cash)</option>
                        <option value="percentage">% Percentage</option>
                      </select>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="0"
                        value={purchaseForm.discountValue === 0 || purchaseForm.discountValue === '0' ? '' : purchaseForm.discountValue}
                        onChange={e => {
                          const val = e.target.value === '' ? 0 : parseFloat(e.target.value) || 0;
                          setPurchaseForm(f => ({ ...f, discountValue: val }));
                        }}
                        style={{
                          width: '90px',
                          padding: '0.25rem 0.5rem',
                          fontSize: '0.85rem',
                          fontWeight: 800,
                          background: 'rgba(11, 17, 32, 0.9)',
                          border: '1px solid rgba(52, 211, 153, 0.45)',
                          borderRadius: '5px',
                          color: '#34d399',
                          textAlign: 'right',
                          outline: 'none'
                        }}
                      />
                      {calculatedPurchase.discountTotal > 0 && (
                        <span style={{ fontSize: '0.84rem', fontWeight: 800, color: '#34d399', minWidth: '75px', textAlign: 'right' }}>
                          - ₹{calculatedPurchase.discountTotal.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>

                  {calculatedPurchase.discountTotal > 0 && (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: '#cbd5e1', paddingTop: '0.1rem' }}>
                      <span style={{ color: '#94a3b8' }}>Taxable Net Subtotal:</span>
                      <span style={{ fontWeight: 700, color: '#ffffff' }}>₹ {calculatedPurchase.netSubtotal.toFixed(2)}</span>
                    </div>
                  )}

                  {purchaseForm.taxType === 'IGST' ? (
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                      <span style={{ color: '#cbd5e1' }}>
                        IGST Tax ({calculatedPurchase.netSubtotal > 0 ? ((calculatedPurchase.totalTax / calculatedPurchase.netSubtotal) * 100).toFixed(1) : 5}%):
                      </span>
                      <span style={{ fontWeight: 700, color: '#93c5fd' }}>₹ {calculatedPurchase.igstAmount.toFixed(2)}</span>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span style={{ color: '#cbd5e1' }}>
                          CGST Tax ({calculatedPurchase.netSubtotal > 0 ? ((calculatedPurchase.totalTax / calculatedPurchase.netSubtotal / 2) * 100).toFixed(1) : 2.5}%):
                        </span>
                        <span style={{ fontWeight: 700, color: '#93c5fd' }}>₹ {calculatedPurchase.cgstAmount.toFixed(2)}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                        <span style={{ color: '#cbd5e1' }}>
                          SGST Tax ({calculatedPurchase.netSubtotal > 0 ? ((calculatedPurchase.totalTax / calculatedPurchase.netSubtotal / 2) * 100).toFixed(1) : 2.5}%):
                        </span>
                        <span style={{ fontWeight: 700, color: '#93c5fd' }}>₹ {calculatedPurchase.sgstAmount.toFixed(2)}</span>
                      </div>
                    </>
                  )}

                  {/* Freight / Transport Charges & Round Off */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: '#cbd5e1', marginTop: '0.2rem', paddingTop: '0.3rem', borderTop: '1px dashed rgba(255, 255, 255, 0.14)' }}>
                    <span style={{ fontWeight: 600 }}>Freight / Transport (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0.00"
                      value={purchaseForm.freightCharges === 0 || purchaseForm.freightCharges === '0' ? '' : (purchaseForm.freightCharges ?? '')}
                      onChange={e => setPurchaseForm(f => ({ ...f, freightCharges: e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0) }))}
                      style={{ width: '90px', padding: '0.25rem 0.5rem', fontSize: '0.85rem', fontWeight: 700, background: 'rgba(11, 17, 32, 0.88)', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: '5px', color: '#ffffff', textAlign: 'right' }}
                    />
                  </div>

                  {/* Round Off Checkbox & Value (Clamped ±₹10) */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', color: '#cbd5e1', marginTop: '0.2rem', paddingTop: '0.3rem', borderTop: '1px dashed rgba(255, 255, 255, 0.14)' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={purchaseForm.enableRoundOff !== false}
                        onChange={e => setPurchaseForm(f => ({ ...f, enableRoundOff: e.target.checked, manualRoundOff: undefined }))}
                      />
                      Round Off Total (±₹10 max)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="-10"
                      max="10"
                      disabled={purchaseForm.enableRoundOff === false}
                      value={purchaseForm.manualRoundOff !== undefined ? purchaseForm.manualRoundOff : calculatedPurchase.roundOff}
                      onChange={e => {
                        if (e.target.value === '') {
                          setPurchaseForm(f => ({ ...f, manualRoundOff: undefined, enableRoundOff: true }));
                          return;
                        }
                        const parsed = parseFloat(e.target.value);
                        if (!isNaN(parsed) && Math.abs(parsed) > 10) {
                          triggerPushNotification('⚠️ Round-Off Limit', 'Manual round-off is capped at ±₹10.00.', 'warning');
                          return;
                        }
                        setPurchaseForm(f => ({ ...f, manualRoundOff: parsed, enableRoundOff: true }));
                      }}
                      onBlur={e => { if (e.target.value === '') setPurchaseForm(f => ({ ...f, manualRoundOff: undefined })); }}
                      style={{ width: '90px', padding: '0.25rem 0.5rem', fontSize: '0.85rem', fontWeight: 700, background: 'rgba(11, 17, 32, 0.88)', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: '5px', color: '#ffffff', textAlign: 'right' }}
                      title="Auto-calculated (±₹10 cap)."
                    />
                  </div>

                  <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.14)', paddingTop: '0.5rem', display: 'flex', justifyContent: 'space-between', fontSize: '1.15rem', fontWeight: 900, color: '#60a5fa' }}>
                    <span>Grand Total:</span>
                    <span>₹ {calculatedPurchase.grandTotal.toFixed(2)}</span>
                  </div>

                  {/* Optional TDS Deduction (NOT selected by default) */}
                  <div style={{ marginTop: '0.4rem', paddingTop: '0.45rem', borderTop: '1px dashed rgba(255, 255, 255, 0.14)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, color: purchaseForm.enableTds ? '#fbbf24' : '#cbd5e1' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(purchaseForm.enableTds)}
                          onChange={e => setPurchaseForm(f => ({ ...f, enableTds: e.target.checked }))}
                        />
                        Apply TDS Deduction
                      </label>
                      {purchaseForm.enableTds && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <select
                            value={purchaseForm.tdsSection || '194C'}
                            onChange={e => {
                              const sec = e.target.value;
                              const defRate = sec === '194C (Ind)' ? 1 : sec === '194J' ? 10 : sec === '194Q' ? 0.1 : 2;
                              setPurchaseForm(f => ({ ...f, tdsSection: sec, tdsRate: defRate }));
                            }}
                            style={{ padding: '0.22rem 0.4rem', fontSize: '0.75rem', fontWeight: 700, background: 'rgba(11, 17, 32, 0.9)', border: '1px solid rgba(251, 191, 36, 0.4)', borderRadius: '5px', color: '#fbbf24' }}
                          >
                            <option value="194C">194C (2%)</option>
                            <option value="194C (Ind)">194C Ind (1%)</option>
                            <option value="194J">194J (10%)</option>
                            <option value="194Q">194Q (0.1%)</option>
                          </select>
                          <input
                            type="number"
                            step="0.1"
                            min="0"
                            max="30"
                            value={purchaseForm.tdsRate ?? 2}
                            onChange={e => setPurchaseForm(f => ({ ...f, tdsRate: e.target.value }))}
                            style={{ width: '58px', padding: '0.22rem 0.4rem', fontSize: '0.8rem', fontWeight: 700, background: 'rgba(11, 17, 32, 0.9)', border: '1px solid rgba(251, 191, 36, 0.4)', borderRadius: '5px', color: '#ffffff', textAlign: 'right' }}
                          />
                          <span style={{ fontSize: '0.78rem', color: '#fbbf24', fontWeight: 700 }}>%</span>
                        </div>
                      )}
                    </div>
                    {purchaseForm.enableTds && calculatedPurchase.tdsAmount > 0 && (
                      <div style={{ marginTop: '0.35rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', color: '#fbbf24', fontWeight: 700 }}>
                          <span>TDS ({purchaseForm.tdsSection || '194C'} @ {purchaseForm.tdsRate}%):</span>
                          <span>- ₹ {calculatedPurchase.tdsAmount.toFixed(2)}</span>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.95rem', color: '#34d399', fontWeight: 800 }}>
                          <span>Net Payable (After TDS):</span>
                          <span>₹ {calculatedPurchase.netPayable.toFixed(2)}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontStyle: 'italic', marginTop: '0.1rem' }}>
                    Amount in Words: {numToWords(calculatedPurchase.grandTotal)}
                  </div>

                  <div style={{ marginTop: '0.6rem', paddingTop: '0.6rem', borderTop: '1px dashed rgba(255, 255, 255, 0.14)', display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                    <div style={{ flex: 1 }}>
                      <label style={labelStyle}>Advance / Paid Amount (₹)</label>
                      <input
                        type="number"
                        step="any"
                        value={purchaseForm.paidAmount}
                        onChange={e => setPurchaseForm(f => ({ ...f, paidAmount: e.target.value }))}
                        style={inputStyle}
                        placeholder="0.00"
                      />
                    </div>
                    <div style={{ flex: 1, textAlign: 'right' }}>
                      <div style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 700 }}>BALANCE DUE</div>
                      <div style={{ fontSize: '1.15rem', fontWeight: 900, color: calculatedPurchase.balanceDue > 0 ? '#f87171' : '#34d399' }}>
                        ₹ {calculatedPurchase.balanceDue.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Duplicate Purchase Bill Alert Banner */}
              {duplicatePurchaseMatch && (
                <div style={{
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1.5px solid rgba(248, 113, 113, 0.45)',
                  borderRadius: '10px',
                  padding: '1rem 1.25rem',
                  color: '#fca5a5',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.6rem',
                  boxShadow: '0 4px 14px rgba(239, 68, 68, 0.2)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 800, fontSize: '0.95rem', color: '#f87171' }}>
                      <AlertTriangle size={20} />
                      <span>Duplicate Purchase Bill Detected!</span>
                    </div>
                    <span style={{
                      background: 'rgba(239, 68, 68, 0.25)',
                      color: '#fecaca',
                      border: '1px solid rgba(248, 113, 113, 0.45)',
                      padding: '3px 10px',
                      borderRadius: '4px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      letterSpacing: '0.04em'
                    }}>
                      ENTRY BLOCKED
                    </span>
                  </div>

                  <div style={{ fontSize: '0.82rem', color: '#e2e8f0', lineHeight: 1.4 }}>
                    A vendor purchase entry with these matching parameters already exists in the system:
                  </div>

                  <div style={{
                    background: 'rgba(11, 17, 32, 0.85)',
                    border: '1px solid rgba(248, 113, 113, 0.35)',
                    borderRadius: '8px',
                    padding: '0.75rem 1rem',
                    fontSize: '0.82rem',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '0.5rem',
                    color: '#f1f5f9'
                  }}>
                    <div><strong>Purchase No:</strong> <span style={{ color: '#93c5fd', fontWeight: 800 }}>{duplicatePurchaseMatch.purchaseNo}</span></div>
                    <div><strong>Vendor:</strong> {duplicatePurchaseMatch.vendorName || duplicatePurchaseMatch.vendor?.businessName || duplicatePurchaseMatch.vendor?.name}</div>
                    <div><strong>Vendor Bill No:</strong> <span style={{ color: '#f87171', fontWeight: 700 }}>{duplicatePurchaseMatch.billNo || 'None'}</span></div>
                    <div><strong>Challan No / Ref:</strong> {duplicatePurchaseMatch.ourChallanNo || 'None'}</div>
                    <div><strong>Bill Date:</strong> {duplicatePurchaseMatch.date ? new Date(duplicatePurchaseMatch.date).toLocaleDateString('en-GB') : 'N/A'}</div>
                    <div><strong>Total Amount:</strong> <span style={{ fontWeight: 800, color: '#34d399' }}>₹ {(Number(duplicatePurchaseMatch.grandTotal || duplicatePurchaseMatch.totalAmount || 0)).toFixed(2)}</span></div>
                    <div style={{ gridColumn: '1 / -1', fontSize: '0.78rem', color: '#cbd5e1', borderTop: '1px dashed rgba(255, 255, 255, 0.14)', paddingTop: '0.4rem' }}>
                      <strong>Items on Existing Bill:</strong>{' '}
                      {Array.isArray(duplicatePurchaseMatch.items) && duplicatePurchaseMatch.items.length > 0
                        ? duplicatePurchaseMatch.items.map(it => `${it.itemName || it.fabric || 'Item'} (${it.qty || it.quantity || 0} ${it.unit || 'm'} @ ₹${it.rate || it.unitPrice || 0})`).join('; ')
                        : duplicatePurchaseMatch.itemName || 'N/A'}
                    </div>
                  </div>

                  <div style={{ fontSize: '0.78rem', color: '#fca5a5', fontWeight: 600 }}>
                    ⚠️ Saving is blocked to prevent duplicate GST input tax credit and double-booked vendor payables.
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.75rem' }}>
                <button type="button" onClick={() => setShowPurchaseModal(false)} style={{ padding: '0.55rem 1.2rem', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#e2e8f0', borderRadius: '6px', fontWeight: 700, cursor: 'pointer' }}>
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingPurchase || !!duplicatePurchaseMatch}
                  style={{
                    padding: '0.6rem 1.6rem',
                    background: (isSavingPurchase || !!duplicatePurchaseMatch) ? 'rgba(71, 85, 105, 0.6)' : 'linear-gradient(135deg, #4f46e5, #3b82f6)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '6px',
                    fontWeight: 800,
                    cursor: (isSavingPurchase || !!duplicatePurchaseMatch) ? 'not-allowed' : 'pointer',
                    boxShadow: (isSavingPurchase || !!duplicatePurchaseMatch) ? 'none' : '0 4px 12px rgba(79, 70, 229, 0.3)',
                    opacity: (isSavingPurchase || !!duplicatePurchaseMatch) ? 0.7 : 1
                  }}
                >
                  {isSavingPurchase ? 'Saving...' : duplicatePurchaseMatch ? '⚠️ Duplicate Purchase Bill Detected' : editingPurchaseId ? 'Update Purchase Entry' : 'Save Purchase Inward Entry'}
                </button>
              </div>
            </>
          )}
        </form>
          </div>
        </div>
      )}

      {/* ── VIEW PURCHASE ENTRY DETAILS MODAL ────────────────────────── */}
      {viewPurchaseModal && (
        <div
          onClick={(e) => { if (e.target === e.currentTarget) setViewPurchaseModal(null); }}
          style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}
        >
          <div className="glass-modal-card" style={{ width: '100%', maxWidth: '680px', maxHeight: '90vh', overflowY: 'auto', overflowX: 'hidden', background: 'rgba(15, 23, 42, 0.94)', borderRadius: '14px', border: '1px solid rgba(255, 255, 255, 0.14)', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.65)', color: '#ffffff', backdropFilter: 'blur(20px)' }}>
            <div style={{ padding: '1.1rem 1.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.12)', background: (viewPurchaseModal.entryType === 'contra' || viewPurchaseModal.purchaseType === 'contra') ? 'linear-gradient(135deg, rgba(124, 58, 237, 0.85), rgba(79, 70, 229, 0.85))' : 'linear-gradient(135deg, rgba(30, 64, 175, 0.85), rgba(37, 99, 235, 0.85))', color: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#ffffff' }}>
                {(viewPurchaseModal.entryType === 'contra' || viewPurchaseModal.purchaseType === 'contra') ? (
                  <>
                    <ArrowLeftRight size={20} /> Contra Entry — {viewPurchaseModal.purchaseNo}
                  </>
                ) : (
                  <>
                    <ShoppingBag size={20} /> Purchase Inward Details — {viewPurchaseModal.purchaseNo}
                  </>
                )}
              </h3>
              <button onClick={() => setViewPurchaseModal(null)} style={{ background: 'rgba(255, 255, 255, 0.12)', border: '1px solid rgba(255, 255, 255, 0.2)', borderRadius: '8px', width: 32, height: 32, color: '#ffffff', fontSize: '1.1rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>✕</button>
            </div>

            {(viewPurchaseModal.entryType === 'contra' || viewPurchaseModal.purchaseType === 'contra') ? (
              <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', color: '#ffffff' }}>
                {/* Contra Overview */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', background: 'rgba(11, 17, 32, 0.65)', padding: '1.1rem', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#34d399', textTransform: 'uppercase', marginBottom: 4 }}>DEBIT (Dr.) ACCOUNT</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#ffffff' }}>{viewPurchaseModal.contraDetails?.debitParty || viewPurchaseModal.vendorName}</div>
                    <div style={{ fontSize: '0.75rem', color: '#6ee7b7', marginTop: 3 }}>Received In / To Account</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#f87171', textTransform: 'uppercase', marginBottom: 4 }}>CREDIT (Cr.) ACCOUNT</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#ffffff' }}>{viewPurchaseModal.contraDetails?.creditParty || viewPurchaseModal.vendor?.businessName || '-'}</div>
                    <div style={{ fontSize: '0.75rem', color: '#fca5a5', marginTop: 3 }}>Paid Out / From Account</div>
                  </div>
                </div>

                {/* Amount & Status Card */}
                <div style={{ background: 'rgba(124, 58, 237, 0.15)', border: '1.5px solid rgba(167, 139, 250, 0.45)', borderRadius: '10px', padding: '1.25rem', textAlign: 'center' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#c4b5fd', textTransform: 'uppercase' }}>CONTRA AMOUNT</div>
                  <div style={{ fontSize: '2rem', fontWeight: 900, color: '#ffffff', marginTop: '0.3rem' }}>
                    ₹ {Number(viewPurchaseModal.grandTotal || viewPurchaseModal.totalAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#cbd5e1', fontStyle: 'italic', marginTop: '0.2rem' }}>
                    {numToWords(Number(viewPurchaseModal.grandTotal || viewPurchaseModal.totalAmount || 0))}
                  </div>
                </div>

                {/* Details Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', background: 'rgba(11, 17, 32, 0.65)', border: '1px solid rgba(255, 255, 255, 0.12)', borderRadius: '8px', padding: '0.85rem' }}>
                  <div>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>VOUCHER DATE:</span>
                    <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#ffffff' }}>{viewPurchaseModal.date ? (typeof viewPurchaseModal.date === 'string' && viewPurchaseModal.date.includes('T') ? viewPurchaseModal.date.split('T')[0] : (viewPurchaseModal.date instanceof Date ? viewPurchaseModal.date.toISOString().split('T')[0] : viewPurchaseModal.date)) : ''}</div>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>REF / BILL NO:</span>
                    <div style={{ fontWeight: 800, fontSize: '0.85rem', color: '#38bdf8' }}>{viewPurchaseModal.contraDetails?.referenceNo || viewPurchaseModal.billNo || 'None'}</div>
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <span style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 700 }}>NARRATION / REMARKS:</span>
                    <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#e2e8f0', marginTop: 2, fontStyle: 'italic' }}>"{viewPurchaseModal.contraDetails?.narration || viewPurchaseModal.notes || 'None'}"</div>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setViewPurchaseModal(null)}
                    style={{ padding: '0.55rem 1.25rem', background: 'linear-gradient(135deg, #7c3aed, #6366f1)', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: 800, cursor: 'pointer' }}
                  >
                    Close Voucher
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', color: '#ffffff' }}>
              {/* Metadata & Vendor Info */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', background: 'rgba(11, 17, 32, 0.65)', padding: '1.1rem', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 4 }}>SUPPLIED BY VENDOR</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#ffffff' }}>{viewPurchaseModal.vendor?.businessName || viewPurchaseModal.vendorName}</div>
                  {viewPurchaseModal.vendor?.name && viewPurchaseModal.vendor?.name !== viewPurchaseModal.vendor?.businessName && (
                    <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginTop: 2 }}>Contact: <strong>{viewPurchaseModal.vendor.name}</strong></div>
                  )}
                  {viewPurchaseModal.vendor?.gstin && (
                    <div style={{ fontSize: '0.78rem', color: '#a5b4fc', fontWeight: 700, marginTop: 3 }}>
                      GSTIN: {viewPurchaseModal.vendor.gstin}
                    </div>
                  )}
                  {viewPurchaseModal.vendor?.billingAddress && (
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: 3 }}>
                      {viewPurchaseModal.vendor.billingAddress}
                      {viewPurchaseModal.vendor?.state ? `, ${viewPurchaseModal.vendor.state}` : ''}
                    </div>
                  )}
                  {viewPurchaseModal.vendor?.phone && (
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: 2 }}>
                      Phone: {viewPurchaseModal.vendor.phone}
                    </div>
                  )}
                  {viewPurchaseModal.vendor?.email && (
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: 2 }}>
                      Email: {viewPurchaseModal.vendor.email}
                    </div>
                  )}
                </div>

                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 4 }}>PURCHASE NO / BILL DETAILS</div>
                  <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#93c5fd' }}>{viewPurchaseModal.purchaseNo}</div>
                  {viewPurchaseModal.billNo && (
                    <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginTop: 2 }}>
                      Vendor Bill: <strong style={{ color: '#ffffff' }}>{viewPurchaseModal.billNo}</strong>
                    </div>
                  )}
                  <div style={{ fontSize: '0.76rem', fontWeight: 700, color: /asset/i.test(viewPurchaseModal.purchaseType) ? '#c4b5fd' : /expense/i.test(viewPurchaseModal.purchaseType) ? '#fbbf24' : '#60a5fa', marginTop: 2 }}>
                    Type: {/asset/i.test(viewPurchaseModal.purchaseType) ? '🏛️ Asset Purchase' : /expense/i.test(viewPurchaseModal.purchaseType) ? '💼 Expense Purchase' : /inventory/i.test(viewPurchaseModal.purchaseType) ? '📦 Inventory Purchase' : `🏷️ ${viewPurchaseModal.purchaseType}`}
                  </div>
                  {viewPurchaseModal.ourChallanNo && (
                    <div style={{ fontSize: '0.8rem', color: '#38bdf8', fontWeight: 700, marginTop: 2 }}>
                      Challan / Ref: {viewPurchaseModal.ourChallanNo}
                    </div>
                  )}
                  <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginTop: 4 }}>
                    Inward Date: <strong>{viewPurchaseModal.date ? (typeof viewPurchaseModal.date === 'string' && viewPurchaseModal.date.includes('T') ? viewPurchaseModal.date.split('T')[0] : (viewPurchaseModal.date instanceof Date ? viewPurchaseModal.date.toISOString().split('T')[0] : viewPurchaseModal.date)) : ''}</strong>
                  </div>
                  {viewPurchaseModal.dueDate && (
                    <div style={{ fontSize: '0.78rem', color: '#fbbf24', marginTop: 2 }}>
                      Due Date: {typeof viewPurchaseModal.dueDate === 'string' && viewPurchaseModal.dueDate.includes('T') ? viewPurchaseModal.dueDate.split('T')[0] : (viewPurchaseModal.dueDate instanceof Date ? viewPurchaseModal.dueDate.toISOString().split('T')[0] : viewPurchaseModal.dueDate)}
                    </div>
                  )}
                  <div style={{ marginTop: '0.5rem' }}>
                    <span style={{
                      padding: '3px 10px',
                      borderRadius: 6,
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      display: 'inline-block',
                      background: viewPurchaseModal.paymentStatus === 'PAID' ? 'rgba(16, 185, 129, 0.16)' : (viewPurchaseModal.paymentStatus === 'PARTIALLY_PAID' || viewPurchaseModal.paymentStatus === 'PARTIAL') ? 'rgba(245, 158, 11, 0.16)' : 'rgba(239, 68, 68, 0.16)',
                      color: viewPurchaseModal.paymentStatus === 'PAID' ? '#34d399' : (viewPurchaseModal.paymentStatus === 'PARTIALLY_PAID' || viewPurchaseModal.paymentStatus === 'PARTIAL') ? '#fbbf24' : '#f87171',
                      border: `1px solid ${viewPurchaseModal.paymentStatus === 'PAID' ? 'rgba(52, 211, 153, 0.4)' : (viewPurchaseModal.paymentStatus === 'PARTIALLY_PAID' || viewPurchaseModal.paymentStatus === 'PARTIAL') ? 'rgba(251, 191, 36, 0.4)' : 'rgba(248, 113, 113, 0.4)'}`
                    }}>
                      {viewPurchaseModal.paymentStatus || 'UNPAID'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Items Breakdown Table */}
              <div>
                <h4 style={{ margin: '0 0 0.6rem 0', fontSize: '0.88rem', fontWeight: 800, color: '#e2e8f0' }}>
                  📦 Purchased Items Breakdown ({Array.isArray(viewPurchaseModal.items) ? viewPurchaseModal.items.length : 1})
                </h4>
                <div style={{ borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.14)', overflowX: 'auto', background: 'rgba(11, 17, 32, 0.65)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left', minWidth: '600px' }}>
                    <thead>
                      <tr style={{ background: 'rgba(15, 23, 42, 0.85)', borderBottom: '1px solid rgba(255, 255, 255, 0.14)', color: '#94a3b8', fontWeight: 800, fontSize: '0.72rem', textTransform: 'uppercase' }}>
                        <th style={{ padding: '0.6rem 0.8rem', width: '30px' }}>#</th>
                        <th style={{ padding: '0.6rem 0.8rem' }}>Item Description</th>
                        <th style={{ padding: '0.6rem 0.8rem' }}>HSN</th>
                        <th style={{ padding: '0.6rem 0.8rem', textAlign: 'right' }}>Qty</th>
                        <th style={{ padding: '0.6rem 0.8rem' }}>Unit</th>
                        <th style={{ padding: '0.6rem 0.8rem', textAlign: 'right' }}>Rate (₹)</th>
                        <th style={{ padding: '0.6rem 0.8rem', textAlign: 'right' }}>GST %</th>
                        <th style={{ padding: '0.6rem 0.8rem', textAlign: 'right' }}>Amount (₹)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.isArray(viewPurchaseModal.items) && viewPurchaseModal.items.length > 0 ? (
                        viewPurchaseModal.items.map((it, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)' }}>
                            <td style={{ padding: '0.6rem 0.8rem', color: '#94a3b8', fontWeight: 700 }}>{idx + 1}</td>
                            <td style={{ padding: '0.6rem 0.8rem', fontWeight: 700, color: '#ffffff' }}>
                              <div>{it.itemName}</div>
                              {it.description && (
                                <div style={{ fontSize: '0.75rem', color: '#cbd5e1', fontWeight: 500, marginTop: 2 }}>
                                  {it.description}
                                </div>
                              )}
                              {(it.jobNo || it.lotNo || it.partyChallan || it.ourChallanNo) && (
                                <div style={{ fontSize: '0.7rem', color: '#cbd5e1', display: 'flex', gap: '0.4rem', marginTop: 2, flexWrap: 'wrap' }}>
                                  {it.jobNo && <span style={{ background: 'rgba(255, 255, 255, 0.08)', padding: '1px 5px', borderRadius: 3 }}>Job: {it.jobNo}</span>}
                                  {it.lotNo && <span style={{ background: 'rgba(255, 255, 255, 0.08)', padding: '1px 5px', borderRadius: 3 }}>Lot: {it.lotNo}</span>}
                                  {it.partyChallan && <span style={{ background: 'rgba(255, 255, 255, 0.08)', padding: '1px 5px', borderRadius: 3 }}>Vendor Ch: {it.partyChallan}</span>}
                                  {it.ourChallanNo && <span style={{ background: 'rgba(255, 255, 255, 0.08)', padding: '1px 5px', borderRadius: 3 }}>Challan: {it.ourChallanNo}</span>}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '0.6rem 0.8rem', color: '#cbd5e1' }}>{it.hsnCode || '998821'}</td>
                            <td style={{ padding: '0.6rem 0.8rem', textAlign: 'right', fontWeight: 700, color: '#ffffff' }}>{it.qty || it.quantity}</td>
                            <td style={{ padding: '0.6rem 0.8rem', color: '#cbd5e1' }}>{it.unit || 'Meters'}</td>
                            <td style={{ padding: '0.6rem 0.8rem', textAlign: 'right', color: '#ffffff' }}>₹{it.unitPrice || it.rate}</td>
                            <td style={{ padding: '0.6rem 0.8rem', textAlign: 'right', color: '#cbd5e1' }}>{it.taxRate != null ? `${it.taxRate}%` : `${viewPurchaseModal.gstRate || 0}%`}</td>
                            <td style={{ padding: '0.6rem 0.8rem', textAlign: 'right', fontWeight: 800, color: '#38bdf8' }}>₹{Number(it.totalAmount || it.amount || ((it.qty || it.quantity || 1) * (it.unitPrice || it.rate || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td style={{ padding: '0.6rem 0.8rem', color: '#94a3b8' }}>1</td>
                          <td style={{ padding: '0.6rem 0.8rem', fontWeight: 700, color: '#ffffff' }}>{viewPurchaseModal.itemName}</td>
                          <td style={{ padding: '0.6rem 0.8rem', color: '#cbd5e1' }}>998821</td>
                          <td style={{ padding: '0.6rem 0.8rem', textAlign: 'right', fontWeight: 700, color: '#ffffff' }}>{viewPurchaseModal.quantity}</td>
                          <td style={{ padding: '0.6rem 0.8rem', color: '#cbd5e1' }}>{viewPurchaseModal.unit}</td>
                          <td style={{ padding: '0.6rem 0.8rem', textAlign: 'right', color: '#ffffff' }}>{viewPurchaseModal.rate !== '-' ? `₹${viewPurchaseModal.rate}` : '-'}</td>
                          <td style={{ padding: '0.6rem 0.8rem', textAlign: 'right', color: '#cbd5e1' }}>{viewPurchaseModal.gstRate || 0}%</td>
                          <td style={{ padding: '0.6rem 0.8rem', textAlign: 'right', fontWeight: 800, color: '#38bdf8' }}>₹{Number(viewPurchaseModal.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Financial Calculation Breakdown */}
              <div style={{ background: 'rgba(11, 17, 32, 0.65)', border: '1.5px solid rgba(59, 130, 246, 0.35)', borderRadius: '10px', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span style={{ color: '#cbd5e1' }}>Subtotal:</span>
                  <strong style={{ color: '#ffffff' }}>
                    ₹{Number(viewPurchaseModal.subtotal || viewPurchaseModal.subtotalAmount || (viewPurchaseModal.totalAmount - (viewPurchaseModal.totalTax || viewPurchaseModal.gstAmount || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </div>

                {viewPurchaseModal.discountTotal > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#34d399' }}>
                    <span>Discount:</span>
                    <strong>- ₹{Number(viewPurchaseModal.discountTotal).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                  </div>
                )}

                {viewPurchaseModal.taxType === 'IGST' ? (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                    <span style={{ color: '#cbd5e1' }}>IGST Tax ({viewPurchaseModal.gstRate || 5}%):</span>
                    <strong style={{ color: '#93c5fd' }}>
                      + ₹{Number(viewPurchaseModal.igstAmount || viewPurchaseModal.totalTax || viewPurchaseModal.gstAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </strong>
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                      <span style={{ color: '#cbd5e1' }}>CGST Tax:</span>
                      <strong style={{ color: '#93c5fd' }}>
                        + ₹{Number(viewPurchaseModal.cgstAmount || ((viewPurchaseModal.totalTax || viewPurchaseModal.gstAmount || 0) / 2)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                      <span style={{ color: '#cbd5e1' }}>SGST Tax:</span>
                      <strong style={{ color: '#93c5fd' }}>
                        + ₹{Number(viewPurchaseModal.sgstAmount || ((viewPurchaseModal.totalTax || viewPurchaseModal.gstAmount || 0) / 2)).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </strong>
                    </div>
                  </>
                )}

                {viewPurchaseModal.roundOff !== 0 && viewPurchaseModal.roundOff != null && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                    <span style={{ color: '#cbd5e1' }}>Round Off:</span>
                    <strong style={{ color: '#93c5fd' }}>
                      {viewPurchaseModal.roundOff > 0 ? `+ ₹${Number(viewPurchaseModal.roundOff).toFixed(2)}` : `- ₹${Math.abs(Number(viewPurchaseModal.roundOff)).toFixed(2)}`}
                    </strong>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1.5px solid rgba(255, 255, 255, 0.14)', paddingTop: '0.6rem', marginTop: '0.2rem' }}>
                  <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#93c5fd' }}>Grand Total:</span>
                  <span style={{ fontSize: '1.35rem', fontWeight: 900, color: '#38bdf8' }}>₹{Number(viewPurchaseModal.grandTotal || viewPurchaseModal.totalAmount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', borderTop: '1px dashed rgba(255, 255, 255, 0.14)', paddingTop: '0.5rem', marginTop: '0.2rem' }}>
                  <span style={{ color: '#34d399', fontWeight: 700 }}>Advance / Paid Amount:</span>
                  <strong style={{ color: '#34d399' }}>₹{Number(viewPurchaseModal.paidAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
                  <span style={{ color: '#f87171', fontWeight: 800 }}>Balance Due:</span>
                  <strong style={{ color: (viewPurchaseModal.balanceDue > 0 || (viewPurchaseModal.grandTotal || viewPurchaseModal.totalAmount) > (viewPurchaseModal.paidAmount || 0)) ? '#f87171' : '#34d399' }}>
                    ₹{Number(viewPurchaseModal.balanceDue != null ? viewPurchaseModal.balanceDue : Math.max(0, (viewPurchaseModal.grandTotal || viewPurchaseModal.totalAmount || 0) - (viewPurchaseModal.paidAmount || 0))).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </strong>
                </div>
              </div>

              {viewPurchaseModal.notes && (
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#94a3b8', marginBottom: 2 }}>Notes / Remarks</div>
                  <div style={{ fontSize: '0.85rem', color: '#e2e8f0', background: 'rgba(11, 17, 32, 0.65)', padding: '0.6rem 0.8rem', borderRadius: '6px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>{viewPurchaseModal.notes}</div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={async () => {
                    const p = viewPurchaseModal;
                    const amtStr = window.prompt(`Enter Purchase Return / Debit Note Amount (₹) for Bill #${p.purchaseNo}:`, '0');
                    const amt = parseFloat(amtStr || '0');
                    if (!amt || amt <= 0) return;
                    if (amt > Number(p.grandTotal || p.totalAmount || 0)) {
                      alert('Debit Note amount cannot exceed the original bill total.');
                      return;
                    }
                    const reason = window.prompt('Return / Debit Note Reason (e.g. Defective cloth / Rate difference):', 'Goods Returned / Rate Difference') || 'Goods Returned';
                    const existingNotes = Array.isArray(p.debitNotes) ? p.debitNotes : [];
                    const dnNo = `DN-${String(existingNotes.length + 1).padStart(2, '0')}/${p.purchaseNo || 'PUR'}`;
                    const nextGrand = Math.max(0, Number(p.grandTotal || p.totalAmount || 0) - amt);
                    const nextBal = Math.max(0, nextGrand - Number(p.paidAmount || 0) - Number(p.tdsAmount || 0));
                    const nextDebitNotes = [...existingNotes, { debitNoteNo: dnNo, date: new Date().toISOString(), amount: amt, reason, createdBy: currentUser?.name || 'Admin' }];
                    try {
                      const res = await api.updateBillingPurchase(p._id || p.id, {
                        debitNotes: nextDebitNotes,
                        grandTotal: nextGrand,
                        totalAmount: nextGrand,
                        balanceDue: nextBal,
                        paymentStatus: nextBal <= 0 ? 'PAID' : (Number(p.paidAmount || 0) > 0 ? 'PARTIALLY_PAID' : 'UNPAID'),
                        notes: `${p.notes ? p.notes + ' | ' : ''}Debit Note ${dnNo}: -₹${amt} (${reason})`
                      });
                      if (res?.requiresApproval) {
                        triggerPushNotification('Sent for Approval ⏳', `Debit Note ${dnNo} submitted for Admin approval.`, 'info');
                        return;
                      }
                      const updated = res?.data || { ...p, debitNotes: nextDebitNotes, grandTotal: nextGrand, totalAmount: nextGrand, balanceDue: nextBal };
                      setPurchases(prev => prev.map(x => ((x._id || x.id) === (p._id || p.id) ? updated : x)));
                      setViewPurchaseModal(updated);
                      triggerPushNotification('Debit Note Recorded 📝', `${dnNo} (-₹${amt.toFixed(2)}) posted cleanly.`, 'success');
                    } catch (err) {
                      alert(err.message || 'Failed to record Debit Note');
                    }
                  }}
                  style={{ padding: '0.5rem 1.05rem', background: 'rgba(239, 68, 68, 0.16)', color: '#f87171', border: '1px solid rgba(239, 68, 68, 0.4)', borderRadius: '6px', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <RotateCcw size={14} /> Purchase Return / Debit Note
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = viewPurchaseModal;
                    setViewPurchaseModal(null);
                    handleEditPurchase(p);
                  }}
                  style={{ padding: '0.5rem 1.1rem', background: '#d97706', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
                >
                  <Edit2 size={15} /> Edit Purchase Entry
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = viewPurchaseModal;
                    handlePrintPurchase(p);
                  }}
                  style={{ padding: '0.5rem 1.1rem', background: 'linear-gradient(135deg, #3b82f6, #2563eb)', color: '#ffffff', border: 'none', borderRadius: '6px', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '5px' }}
                >
                  <Printer size={15} /> Print Purchase Voucher
                </button>
                <button type="button" onClick={() => setViewPurchaseModal(null)} style={{ padding: '0.5rem 1.2rem', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#e2e8f0', borderRadius: '6px', fontWeight: 800, cursor: 'pointer' }}>
                  Close
                </button>
              </div>
            </div>
            )}
          </div>
        </div>
      )}

      {/* ── TAX INVOICE PREVIEW / VIEW MODAL ────────────────────────────────── */}
      {viewInvoiceModal && (
        <div
          className="modal-overlay"
          onClick={(e) => { if (e.target === e.currentTarget) setViewInvoiceModal(null); }}
          style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '1rem' }}
        >
          <div className="glass-modal-card" style={{ width: '100%', maxWidth: '860px', maxHeight: '94vh', overflowY: 'auto', padding: '1.5rem', background: 'rgba(15, 23, 42, 0.94)', color: '#ffffff', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: 14, boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)', backdropFilter: 'blur(20px)' }}>

            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.12)', paddingBottom: '0.9rem', marginBottom: '1.1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  <h3 style={{ margin: 0, color: '#93c5fd', fontWeight: 900, fontSize: '1.25rem' }}>
                    🧾 Tax Invoice — {viewInvoiceModal.invoiceNo}
                  </h3>
                  <div style={{ display: 'inline-flex', background: 'rgba(11, 17, 32, 0.85)', padding: '3px', borderRadius: '8px', border: '1px solid rgba(255, 255, 255, 0.16)' }}>
                    <button
                      onClick={() => setInvoiceViewTab('master')}
                      style={{
                        padding: '4px 12px',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        border: 'none',
                        cursor: 'pointer',
                        background: invoiceViewTab === 'master' ? 'rgba(59, 130, 246, 0.25)' : 'transparent',
                        color: invoiceViewTab === 'master' ? '#93c5fd' : '#94a3b8'
                      }}
                    >
                      📄 Master PDF View
                    </button>
                    <button
                      onClick={() => setInvoiceViewTab('details')}
                      style={{
                        padding: '4px 12px',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        border: 'none',
                        cursor: 'pointer',
                        background: invoiceViewTab === 'details' ? 'rgba(59, 130, 246, 0.25)' : 'transparent',
                        color: invoiceViewTab === 'details' ? '#93c5fd' : '#94a3b8'
                      }}
                    >
                      📋 Quick Summary
                    </button>
                  </div>
                </div>
                <span style={{ fontSize: '0.8rem', color: '#cbd5e1', fontWeight: 500, marginTop: 4, display: 'block' }}>
                  Invoice Date: <strong style={{ color: '#ffffff' }}>{formatDateDDMMYYYY(viewInvoiceModal.invoiceDate)}</strong> {viewInvoiceModal.dueDate ? `| Due Date: ${formatDateDDMMYYYY(viewInvoiceModal.dueDate)}` : ''}
                  {(viewInvoiceModal.ourChallanNo || viewInvoiceModal.challanNo) ? ` | Challan No: ${viewInvoiceModal.ourChallanNo || viewInvoiceModal.challanNo}` : ''}
                </span>
              </div>
              <button onClick={() => setViewInvoiceModal(null)} style={{ background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.18)', color: '#e2e8f0', borderRadius: 8, padding: '0.4rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} />
              </button>
            </div>

            {invoiceViewTab === 'master' ? (
              <div style={{ marginBottom: '1.25rem', overflowX: 'auto' }}>
                <MasterInvoiceTemplate
                  invoice={viewInvoiceModal}
                  printConfig={companyPrintConfig || {}}
                />
              </div>
            ) : (
              <>
            {/* Billed To & Status Box */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem', background: 'rgba(11, 17, 32, 0.65)', padding: '1.1rem', borderRadius: 10, border: '1px solid rgba(255, 255, 255, 0.12)', fontSize: '0.85rem' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 4, letterSpacing: '0.04em' }}>BILLED TO CUSTOMER</div>
                <div style={{ fontWeight: 900, fontSize: '1.05rem', color: '#ffffff' }}>{viewInvoiceModal.customer?.businessName || viewInvoiceModal.customer?.name || 'Walk-in Client'}</div>
                {viewInvoiceModal.customer?.gstin && <div style={{ color: '#c4b5fd', fontWeight: 700, marginTop: 3 }}>GSTIN: {viewInvoiceModal.customer.gstin}</div>}
                {viewInvoiceModal.customer?.billingAddress && <div style={{ color: '#cbd5e1', marginTop: 3, lineHeight: '1.35' }}>{viewInvoiceModal.customer.billingAddress}</div>}
                {viewInvoiceModal.customer?.phone && <div style={{ color: '#cbd5e1', marginTop: 3 }}>Phone: {viewInvoiceModal.customer.phone}</div>}
              </div>

              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', marginBottom: 4, letterSpacing: '0.04em' }}>INVOICE DETAILS & STATUS</div>
                <span style={{
                  padding: '4px 12px',
                  borderRadius: 6,
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  display: 'inline-block',
                  background: viewInvoiceModal.paymentStatus === 'PAID' ? 'rgba(16, 185, 129, 0.16)' : viewInvoiceModal.paymentStatus === 'PARTIALLY_PAID' ? 'rgba(245, 158, 11, 0.16)' : 'rgba(239, 68, 68, 0.16)',
                  color: viewInvoiceModal.paymentStatus === 'PAID' ? '#34d399' : viewInvoiceModal.paymentStatus === 'PARTIALLY_PAID' ? '#fbbf24' : '#f87171',
                  border: `1px solid ${viewInvoiceModal.paymentStatus === 'PAID' ? 'rgba(52, 211, 153, 0.4)' : viewInvoiceModal.paymentStatus === 'PARTIALLY_PAID' ? 'rgba(251, 191, 36, 0.4)' : 'rgba(248, 113, 113, 0.4)'}`
                }}>
                  {viewInvoiceModal.paymentStatus || 'UNPAID'}
                </span>
                {(viewInvoiceModal.ourChallanNo || viewInvoiceModal.challanNo) && (
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#60a5fa', marginTop: 5 }}>
                    Challan No: {viewInvoiceModal.ourChallanNo || viewInvoiceModal.challanNo}
                  </div>
                )}
                <div style={{ marginTop: '0.5rem', fontSize: '1.2rem', fontWeight: 900, color: '#ffffff' }}>
                  Total: {fmtINR(viewInvoiceModal.grandTotal)}
                </div>
                {viewInvoiceModal.balanceDue > 0 && (
                  <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#f87171', marginTop: 2 }}>
                    Balance Due: {fmtINR(viewInvoiceModal.balanceDue)}
                  </div>
                )}
              </div>
            </div>

            {/* Line Items Table */}
            <div style={{ marginBottom: '1.25rem', overflowX: 'auto', border: '1px solid rgba(255, 255, 255, 0.14)', borderRadius: 8, background: 'rgba(11, 17, 32, 0.65)' }}>
              <table style={{ width: '100%', fontSize: '0.83rem', borderCollapse: 'collapse', textAlign: 'left', background: 'transparent' }}>
                <thead>
                  <tr style={{ background: 'rgba(15, 23, 42, 0.85)', borderBottom: '1px solid rgba(255, 255, 255, 0.14)' }}>
                    <th style={{ padding: '0.65rem 0.6rem', color: '#94a3b8', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase' }}>Sr.</th>
                    <th style={{ padding: '0.65rem 0.6rem', color: '#94a3b8', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase', width: '50px' }}>Image</th>
                    <th style={{ padding: '0.65rem 0.6rem', color: '#94a3b8', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase' }}>Item Description & Details</th>
                    <th style={{ padding: '0.65rem 0.6rem', color: '#94a3b8', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase' }}>HSN</th>
                    <th style={{ padding: '0.65rem 0.6rem', textAlign: 'right', color: '#94a3b8', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase' }}>Qty</th>
                    <th style={{ padding: '0.65rem 0.6rem', textAlign: 'right', color: '#94a3b8', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase' }}>Rate</th>
                    <th style={{ padding: '0.65rem 0.6rem', textAlign: 'right', color: '#94a3b8', fontWeight: 800, fontSize: '0.75rem', textTransform: 'uppercase' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {(viewInvoiceModal.items || []).map((it, idx) => {
                    const jobDisplay = formatJobDisplay(it.jobNo);
                    const secondaryBadges = [];
                    if (it.lotNo) secondaryBadges.push(`Lot: ${it.lotNo}`);
                    if (it.partyChallan) secondaryBadges.push(`Vendor Challan: ${it.partyChallan}`);
                    if (it.ourChallanNo) secondaryBadges.push(`Challan: ${it.ourChallanNo}`);

                    return (
                      <tr key={idx} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.08)', verticalAlign: 'top' }}>
                        <td style={{ padding: '0.7rem 0.6rem', color: '#94a3b8', fontWeight: 700 }}>{idx + 1}</td>
                        <td style={{ padding: '0.7rem 0.6rem' }}>
                          {it.imageUrl ? (
                            <div
                              style={{ position: 'relative', width: 44, height: 44, cursor: 'pointer', borderRadius: 8, overflow: 'hidden', border: '1.5px solid rgba(255, 255, 255, 0.2)', background: 'rgba(15, 23, 42, 0.8)' }}
                              onClick={() => setPreviewImageModal({ url: convertDriveUrl(it.imageUrl, it.itemName), title: it.itemName, jobNo: it.jobNo, fabric: it.fabric })}
                              title="Click to view full design preview"
                            >
                              <img
                                src={convertDriveUrl(it.imageUrl, it.itemName)}
                                alt="Item"
                                style={{ width: '100%', height: '100%', objectFit: 'cover', transition: 'transform 0.18s ease' }}
                                onMouseEnter={e => e.currentTarget.style.transform = 'scale(1.12)'}
                                onMouseLeave={e => e.currentTarget.style.transform = 'scale(1)'}
                                onError={e => {
                                  e.target.style.display = 'none';
                                  if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex';
                                }}
                              />
                              <div style={{ display: 'none', width: '100%', height: '100%', background: 'rgba(15, 23, 42, 0.8)', alignItems: 'center', justifyContent: 'center', fontSize: '0.65rem', color: '#94a3b8', fontWeight: 600 }}>
                                No Img
                              </div>
                            </div>
                          ) : (
                            <div style={{ width: 44, height: 44, borderRadius: 8, background: 'rgba(15, 23, 42, 0.8)', border: '1px dashed rgba(255, 255, 255, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.65rem', color: '#94a3b8', fontWeight: 600 }}>
                              No Img
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.7rem 0.6rem' }}>
                          <div style={{ fontWeight: 800, fontSize: '0.9rem', color: '#ffffff' }}>{it.itemName}</div>
                          {jobDisplay && (
                            <div style={{ fontSize: '0.76rem', color: '#c4b5fd', fontWeight: 700, marginTop: 3, display: 'inline-block', background: 'rgba(124, 58, 237, 0.2)', padding: '2px 8px', borderRadius: 4, border: '1px solid rgba(167, 139, 250, 0.4)' }}>
                              📋 {jobDisplay}
                            </div>
                          )}
                          {secondaryBadges.length > 0 && (
                            <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: 5 }}>
                              {secondaryBadges.map((b, bIdx) => (
                                <span key={bIdx} style={{ fontSize: '0.7rem', padding: '2px 7px', borderRadius: 4, background: 'rgba(255, 255, 255, 0.08)', color: '#cbd5e1', border: '1px solid rgba(255, 255, 255, 0.14)', fontWeight: 600 }}>
                                  {b}
                                </span>
                              ))}
                            </div>
                          )}
                          {it.description && <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: 4 }}>{it.description}</div>}
                        </td>
                        <td style={{ padding: '0.7rem 0.6rem', fontWeight: 800, color: '#c4b5fd' }}>{it.hsnCode || '998821'}</td>
                        <td style={{ padding: '0.7rem 0.6rem', textAlign: 'right', fontWeight: 800, color: '#ffffff' }}>{it.qty} {it.unit || 'Meters'}</td>
                        <td style={{ padding: '0.7rem 0.6rem', textAlign: 'right', color: '#cbd5e1', fontWeight: 600 }}>₹ {it.unitPrice}</td>
                        <td style={{ padding: '0.7rem 0.6rem', textAlign: 'right', fontWeight: 900, color: '#60a5fa' }}>₹ {Number(it.totalAmount || 0).toFixed(2)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr style={{ background: 'rgba(15, 23, 42, 0.85)', borderTop: '1px solid rgba(255, 255, 255, 0.16)', fontWeight: 800 }}>
                    <td colSpan={4} style={{ padding: '0.65rem', textAlign: 'right', color: '#cbd5e1', fontSize: '0.8rem' }}>Total Qty:</td>
                    <td style={{ padding: '0.65rem 0.6rem', textAlign: 'right', color: '#c4b5fd', fontSize: '0.9rem', fontWeight: 900 }}>
                      {(viewInvoiceModal.items || []).reduce((sum, item) => sum + (parseFloat(item.qty) || 0), 0).toFixed(2)} {viewInvoiceModal.items?.[0]?.unit || 'MTR'}
                    </td>
                    <td colSpan={2} style={{ padding: '0.65rem' }}></td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Financial Totals Breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '1rem', marginBottom: '1.25rem', fontSize: '0.85rem' }}>
              <div>
                {viewInvoiceModal.notes && (
                  <div style={{ marginBottom: '0.6rem' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.04em' }}>NOTES:</span>
                    <div style={{ color: '#e2e8f0', fontSize: '0.83rem', marginTop: 2, background: 'rgba(11, 17, 32, 0.65)', padding: '0.6rem', borderRadius: 6, border: '1px solid rgba(255, 255, 255, 0.12)' }}>{viewInvoiceModal.notes}</div>
                  </div>
                )}
                <div style={{ fontSize: '0.8rem', color: '#c4b5fd', fontWeight: 700, background: 'rgba(124, 58, 237, 0.15)', padding: '0.65rem 0.85rem', borderRadius: 8, border: '1px solid rgba(167, 139, 250, 0.35)' }}>
                  Amount in Words: <strong style={{ color: '#ffffff' }}>{numToWords(viewInvoiceModal.grandTotal)}</strong>
                </div>
              </div>

              <div style={{ background: 'rgba(11, 17, 32, 0.65)', padding: '1rem 1.25rem', borderRadius: 10, border: '1px solid rgba(255, 255, 255, 0.12)', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#cbd5e1', fontWeight: 600 }}>Subtotal:</span>
                  <span style={{ color: '#ffffff', fontWeight: 700 }}>{fmtINR(viewInvoiceModal.subtotal)}</span>
                </div>
                {(() => {
                  const taxable = Number(viewInvoiceModal.subtotal || viewInvoiceModal.taxableAmount || 0);
                  const totalTax = Number(viewInvoiceModal.totalTax || (viewInvoiceModal.cgstAmount || 0) + (viewInvoiceModal.sgstAmount || 0) + (viewInvoiceModal.igstAmount || 0));
                  const declaredGstRate = viewInvoiceModal.items?.find(it => Number(it.gstRate) > 0)?.gstRate || (taxable > 0 && totalTax > 0 ? Number(((totalTax / taxable) * 100).toFixed(2)) : 5);
                  const splitRate = (declaredGstRate / 2).toFixed(2).replace(/\.00$/, '').replace(/(\.[1-9])0$/, '$1');
                  const fullRate = Number(declaredGstRate).toFixed(2).replace(/\.00$/, '').replace(/(\.[1-9])0$/, '$1');

                  return viewInvoiceModal.igstAmount > 0 ? (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#cbd5e1', fontWeight: 600 }}>IGST Tax ({fullRate}%):</span>
                      <span style={{ color: '#ffffff', fontWeight: 700 }}>{fmtINR(viewInvoiceModal.igstAmount)}</span>
                    </div>
                  ) : (
                    <>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#cbd5e1', fontWeight: 600 }}>CGST Tax ({splitRate}%):</span>
                        <span style={{ color: '#ffffff', fontWeight: 700 }}>{fmtINR(viewInvoiceModal.cgstAmount || (viewInvoiceModal.totalTax / 2))}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#cbd5e1', fontWeight: 600 }}>SGST Tax ({splitRate}%):</span>
                        <span style={{ color: '#ffffff', fontWeight: 700 }}>{fmtINR(viewInvoiceModal.sgstAmount || (viewInvoiceModal.totalTax / 2))}</span>
                      </div>
                    </>
                  );
                })()}

                {/* Round Off Details Row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#c4b5fd', fontWeight: 600 }}>
                  <span>Round Off:</span>
                  <span style={{ fontWeight: 700 }}>{viewInvoiceModal.roundOff != null ? (viewInvoiceModal.roundOff > 0 ? '+' : '') + ' ₹ ' + Number(viewInvoiceModal.roundOff).toFixed(2) : '₹ 0.00'}</span>
                </div>

                {viewInvoiceModal.enableTds && Number(viewInvoiceModal.tdsAmount) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#fbbf24', fontWeight: 600 }}>
                    <span>Less: TDS ({viewInvoiceModal.tdsSection || '194C'} @ {viewInvoiceModal.tdsRate || 0}%):</span>
                    <span style={{ fontWeight: 700 }}>- ₹ {Math.round(Number(viewInvoiceModal.tdsAmount || 0)).toLocaleString('en-IN')}</span>
                  </div>
                )}

                <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.14)', paddingTop: '0.45rem', marginTop: '0.2rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ color: '#c4b5fd', fontWeight: 800, fontSize: '1.05rem' }}>Grand Total:</span>
                  <span style={{ color: '#34d399', fontWeight: 900, fontSize: '1.25rem' }}>{fmtINR(viewInvoiceModal.grandTotal)}</span>
                </div>

                {viewInvoiceModal.enableTds && Number(viewInvoiceModal.tdsAmount) > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'rgba(245, 158, 11, 0.15)', border: '1px solid rgba(251, 191, 36, 0.35)', padding: '0.35rem 0.6rem', borderRadius: 6 }}>
                    <span style={{ color: '#fde68a', fontWeight: 700 }}>Net Receivable:</span>
                    <span style={{ color: '#fbbf24', fontWeight: 800, fontSize: '1.1rem' }}>{fmtINR(Math.max(0, (viewInvoiceModal.grandTotal || 0) - (viewInvoiceModal.tdsAmount || 0)))}</span>
                  </div>
                )}
              </div>
            </div>
            </>
            )}

            {/* Modal Actions */}
            <div style={{ display: 'flex', gap: '0.65rem', justifyContent: 'flex-end', flexWrap: 'wrap', borderTop: '1px solid rgba(255, 255, 255, 0.12)', paddingTop: '1rem' }}>
              <button style={{ padding: '0.5rem 1.1rem', background: 'rgba(15, 23, 42, 0.8)', color: '#e2e8f0', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: 8, fontWeight: 700, cursor: 'pointer' }} onClick={() => setViewInvoiceModal(null)}>Close</button>
              <button
                style={{ padding: '0.5rem 1.1rem', background: 'linear-gradient(135deg,#3b82f6,#2563eb)', color: '#ffffff', border: 'none', borderRadius: 8, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                disabled={printingInvoiceId === viewInvoiceModal._id}
                onClick={async () => {
                  setPrintingInvoiceId(viewInvoiceModal._id);
                  try {
                    triggerPushNotification('🖨️ Preparing Invoice', `Generating GST Tax Invoice for #${viewInvoiceModal.invoiceNo}...`, 'info');
                    await api.downloadInvoicePdf(viewInvoiceModal._id, viewInvoiceModal.invoiceNo, true);
                  } catch (err) {
                    alert('Failed to load invoice for printing: ' + err.message);
                  } finally {
                    setPrintingInvoiceId(null);
                  }
                }}
              >
                <Printer size={15} /> {printingInvoiceId === viewInvoiceModal._id ? 'Loading Images...' : 'Print Invoice'}
              </button>
              <button style={{ padding: '0.5rem 1.1rem', background: 'linear-gradient(135deg,#10b981,#059669)', color: '#ffffff', border: 'none', borderRadius: 8, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }} onClick={() => openPdfDialog(viewInvoiceModal)}>
                <Download size={15} /> Download PDF
              </button>
              {viewInvoiceModal.balanceDue > 0 && (
                <button style={{ padding: '0.5rem 1.1rem', background: 'linear-gradient(135deg,#7c3aed,#6366f1)', color: '#ffffff', border: 'none', borderRadius: 8, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }} onClick={() => { const inv = viewInvoiceModal; setViewInvoiceModal(null); setPaymentModalInvoice(inv); setPayAmount(inv.balanceDue); }}>
                  <CreditCard size={15} /> Record Payment
                </button>
              )}
              <button style={{ padding: '0.5rem 1.1rem', background: 'rgba(15, 23, 42, 0.8)', color: '#e2e8f0', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: 8, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }} onClick={() => { const inv = viewInvoiceModal; setViewInvoiceModal(null); handleOpenCreateTab(inv); }}>
                <Edit2 size={15} /> Edit Invoice
              </button>
              <button style={{ padding: '0.5rem 1.1rem', background: 'rgba(139, 92, 246, 0.18)', color: '#c4b5fd', border: '1px solid rgba(167, 139, 250, 0.4)', borderRadius: 8, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '5px' }} onClick={() => { const inv = viewInvoiceModal; setViewInvoiceModal(null); handleCloneInvoice(inv); }}>
                <Copy size={15} /> Clone Invoice
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── RECORD PAYMENT MODAL ────────────────────────────────────────────── */}
      {paymentModalInvoice && (
        <div className="modal-overlay" style={{ alignItems: 'center' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '420px', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: '#ffffff' }}>Record Payment — {paymentModalInvoice.invoiceNo}</h3>
              <button onClick={() => setPaymentModalInvoice(null)} className="btn-icon"><X size={16} /></button>
            </div>

            {paymentModalInvoice.enableTds && Number(paymentModalInvoice.tdsAmount) > 0 && (
              <div style={{ fontSize: '0.78rem', color: '#fde68a', background: 'rgba(245, 158, 11, 0.15)', padding: '0.4rem 0.6rem', borderRadius: 6, border: '1px solid rgba(251, 191, 36, 0.35)' }}>
                ℹ️ TDS Deducted: <strong style={{ color: '#fbbf24' }}>₹ {Math.round(Number(paymentModalInvoice.tdsAmount || 0)).toLocaleString('en-IN')}</strong> ({paymentModalInvoice.tdsSection || '194C'} @ {paymentModalInvoice.tdsRate || 0}%)
              </div>
            )}

            <div>
              <label style={labelStyle}>Payment Amount (₹) *</label>
              <input
                type="number"
                value={payAmount}
                onChange={e => setPayAmount(e.target.value)}
                style={inputStyle}
              />
            </div>

            <div>
              <label style={labelStyle}>Payment Mode</label>
              <select value={payMethod} onChange={e => setPayMethod(e.target.value)} style={inputStyle}>
                <option value="UPI / GPay / PhonePe">UPI / GPay / PhonePe</option>
                <option value="Bank Transfer (NEFT/RTGS)">Bank Transfer (NEFT/RTGS)</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Transaction / Reference No</label>
              <input
                type="text"
                value={payRef}
                onChange={e => setPayRef(e.target.value)}
                placeholder="e.g. UTR123456789"
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button className="btn-secondary" onClick={() => setPaymentModalInvoice(null)}>Cancel</button>
              <button className="btn-primary" onClick={handleSavePayment} disabled={submittingPay} style={{ background: '#10b981' }}>
                {submittingPay ? 'Recording...' : 'Confirm Payment'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CREATE CUSTOMER MODAL ───────────────────────────────────────────── */}
      {showCustomerModal && (
        <div className="modal-overlay" style={{ alignItems: 'center' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '450px', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>
                {editingCustomerId ? 'Customer / Client Details' : 'Add New Customer / Client'}
              </h3>
              <button onClick={() => setShowCustomerModal(false)} className="btn-icon"><X size={16} /></button>
            </div>

            <div>
              <label style={labelStyle}>Contact Person Name *</label>
              <input type="text" value={custForm.name} onChange={e => setCustForm(f => ({ ...f, name: e.target.value }))} style={inputStyle} />
            </div>

            <div>
              <label style={labelStyle}>Business / Company Name</label>
              <input type="text" value={custForm.businessName} onChange={e => setCustForm(f => ({ ...f, businessName: e.target.value }))} style={inputStyle} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>Phone Number</label>
                <input type="text" value={custForm.phone} onChange={e => setCustForm(f => ({ ...f, phone: e.target.value }))} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>GSTIN Number</label>
                <input type="text" value={custForm.gstin} onChange={handleCustGstinChange} style={inputStyle} placeholder="e.g. 24AAAAA0000A1Z5" />
              </div>
            </div>

            <div>
              <label style={labelStyle}>GST Tax Treatment (C-089)</label>
              <select
                value={custForm.taxTreatment || (custForm.gstin ? 'Registered B2B' : 'Unregistered B2C')}
                onChange={e => setCustForm(f => ({ ...f, taxTreatment: e.target.value }))}
                style={inputStyle}
              >
                <option value="Registered B2B">Registered B2B (Regular)</option>
                <option value="Unregistered B2C">Unregistered B2C (Consumer)</option>
                <option value="SEZ">SEZ Supply (Zero-Rated)</option>
                <option value="Export / LUT">Export / Under LUT</option>
                <option value="Deemed Export">Deemed Export</option>
                <option value="Composite">Composition Scheme</option>
              </select>
            </div>

            <div>
              <label style={labelStyle}>Billing Address</label>
              <textarea rows={2} value={custForm.billingAddress} onChange={e => setCustForm(f => ({ ...f, billingAddress: e.target.value }))} style={inputStyle} />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>
                  PIN Code {pincodeLoadingCust && <RefreshCw size={11} className="spin" color="#6366f1" style={{ display: 'inline', marginLeft: 4 }} />}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={custForm.pincode || ''}
                  onChange={handleCustPincodeChange}
                  onBlur={() => resolveCustPincode(custForm.pincode)}
                  style={{ ...inputStyle, fontWeight: 700, letterSpacing: '1px' }}
                  placeholder="e.g. 395006 or 110024"
                />
                <span style={{ fontSize: '0.65rem', color: '#6366f1', display: 'block', marginTop: 2 }}>⚡ Auto-fetches City & State</span>
              </div>
              <div>
                <label style={labelStyle}>City / District</label>
                <input
                  type="text"
                  value={custForm.city || ''}
                  onChange={handleCustCityChange}
                  onBlur={() => handleCustCityChange({ target: { value: custForm.city } })}
                  style={inputStyle}
                  placeholder="e.g. Surat, Delhi, Mumbai"
                />
                <span style={{ fontSize: '0.65rem', color: '#94a3b8', display: 'block', marginTop: 2 }}>⚡ Auto-sets State & Pincode</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>State</label>
                <input
                  type="text"
                  value={custForm.state || ''}
                  onChange={handleCustStateChange}
                  style={inputStyle}
                  placeholder="e.g. Gujarat"
                />
              </div>
              <div>
                <label style={labelStyle}>State Code</label>
                <input
                  type="text"
                  value={custForm.stateCode || ''}
                  onChange={e => setCustForm(f => ({ ...f, stateCode: e.target.value }))}
                  style={inputStyle}
                  placeholder="24"
                />
              </div>
              <div>
                <label style={labelStyle}>Country</label>
                <input
                  type="text"
                  value={custForm.country || 'India'}
                  onChange={e => setCustForm(f => ({ ...f, country: e.target.value }))}
                  style={inputStyle}
                  placeholder="India"
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button className="btn-secondary" onClick={() => setShowCustomerModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={handleSaveCustomer}>
                {editingCustomerId ? 'Update Customer' : 'Save Customer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CREATE / EDIT VENDOR MODAL ────────────────────────────────────────── */}
      {showVendorModal && (
        <div className="modal-overlay" style={{ alignItems: 'center' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>
                {editingVendorId ? 'Edit Vendor / Supplier' : 'Add New Vendor / Supplier'}
              </h3>
              <button onClick={() => setShowVendorModal(false)} className="btn-icon"><X size={16} /></button>
            </div>

            <div>
              <label style={labelStyle}>Contact Person / Representative Name *</label>
              <input
                type="text"
                value={vendorForm.name}
                onChange={e => setVendorForm(f => ({ ...f, name: e.target.value }))}
                style={inputStyle}
                placeholder="e.g. Ramesh Patel"
              />
            </div>

            <div>
              <label style={labelStyle}>Business / Supplier Firm Name</label>
              <input
                type="text"
                value={vendorForm.businessName}
                onChange={e => setVendorForm(f => ({ ...f, businessName: e.target.value }))}
                style={inputStyle}
                placeholder="e.g. Surat Textile Mills Pvt Ltd"
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>Phone Number</label>
                <input
                  type="text"
                  value={vendorForm.phone}
                  onChange={e => setVendorForm(f => ({ ...f, phone: e.target.value }))}
                  style={inputStyle}
                  placeholder="e.g. 9876543210"
                />
              </div>
              <div>
                <label style={labelStyle}>GSTIN Number</label>
                <input
                  type="text"
                  value={vendorForm.gstin}
                  onChange={handleVendorGstinChange}
                  style={inputStyle}
                  placeholder="e.g. 24AAAAA0000A1Z5"
                />
              </div>
            </div>

            <div>
              <label style={labelStyle}>Vendor Tax Treatment</label>
              <select
                value={vendorForm.taxTreatment || (vendorForm.gstin ? 'Registered B2B' : 'Unregistered B2C')}
                onChange={e => setVendorForm(f => ({ ...f, taxTreatment: e.target.value }))}
                style={inputStyle}
              >
                <option value="Registered B2B">Registered B2B (Regular)</option>
                <option value="Unregistered B2C">Unregistered B2C</option>
                <option value="SEZ">SEZ Supplier</option>
                <option value="Composite">Composition Scheme</option>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>Email Address</label>
                <input
                  type="email"
                  value={vendorForm.email}
                  onChange={e => setVendorForm(f => ({ ...f, email: e.target.value }))}
                  style={inputStyle}
                  placeholder="vendor@company.com"
                />
              </div>
              <div>
                <label style={labelStyle}>Vendor Category</label>
                <select
                  value={vendorForm.vendorType}
                  onChange={e => setVendorForm(f => ({ ...f, vendorType: e.target.value }))}
                  style={inputStyle}
                >
                  <option value="Fabric">Fabric Supplier</option>
                  <option value="Inks & Chemicals">Inks & Chemicals</option>
                  <option value="Packaging & Accessories">Packaging & Accessories</option>
                  <option value="Machinery & Spares">Machinery & Spares</option>
                  <option value="General Supplier">General Supplier</option>
                </select>
              </div>
            </div>

            <div>
              <label style={labelStyle}>Billing / Factory Address</label>
              <textarea
                rows={2}
                value={vendorForm.billingAddress}
                onChange={e => setVendorForm(f => ({ ...f, billingAddress: e.target.value }))}
                style={inputStyle}
                placeholder="Plot no, GIDC, Ring Road, Surat..."
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>
                  PIN Code {pincodeLoadingVendor && <RefreshCw size={11} className="spin" color="#6366f1" style={{ display: 'inline', marginLeft: 4 }} />}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={vendorForm.pincode || ''}
                  onChange={handleVendorPincodeChange}
                  onBlur={() => resolveVendorPincode(vendorForm.pincode)}
                  style={{ ...inputStyle, fontWeight: 700, letterSpacing: '1px' }}
                  placeholder="e.g. 395006 or 110024"
                />
                <span style={{ fontSize: '0.65rem', color: '#6366f1', display: 'block', marginTop: 2 }}>⚡ Auto-fetches City & State</span>
              </div>
              <div>
                <label style={labelStyle}>City / District</label>
                <input
                  type="text"
                  value={vendorForm.city || ''}
                  onChange={handleVendorCityChange}
                  onBlur={() => handleVendorCityChange({ target: { value: vendorForm.city } })}
                  style={inputStyle}
                  placeholder="e.g. Surat, Delhi, Mumbai"
                />
                <span style={{ fontSize: '0.65rem', color: '#94a3b8', display: 'block', marginTop: 2 }}>⚡ Auto-sets State & Pincode</span>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 0.8fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>State</label>
                <input
                  type="text"
                  value={vendorForm.state || ''}
                  onChange={handleVendorStateChange}
                  style={inputStyle}
                  placeholder="e.g. Gujarat"
                />
              </div>
              <div>
                <label style={labelStyle}>State Code</label>
                <input
                  type="text"
                  value={vendorForm.stateCode || ''}
                  onChange={e => setVendorForm(f => ({ ...f, stateCode: e.target.value }))}
                  style={inputStyle}
                  placeholder="24"
                />
              </div>
              <div>
                <label style={labelStyle}>Country</label>
                <input
                  type="text"
                  value={vendorForm.country || 'India'}
                  onChange={e => setVendorForm(f => ({ ...f, country: e.target.value }))}
                  style={inputStyle}
                  placeholder="India"
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button className="btn-secondary" onClick={() => setShowVendorModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={handleSaveVendor}>
                {editingVendorId ? 'Update Vendor' : 'Save Vendor'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CREATE ITEM MODAL ──────────────────────────────────────────────── */}
      {showItemModal && (
        <div className="modal-overlay" style={{ alignItems: 'center', zIndex: 10005 }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800 }}>
                {showPurchaseModal ? 'Add New Item to Catalog & Purchase' : editingItemId ? 'Billing Product / Service Details' : 'Add Billing Product / Service'}
              </h3>
              <button onClick={() => setShowItemModal(false)} className="btn-icon"><X size={16} /></button>
            </div>

            <div>
              <label style={labelStyle}>Product / Service / Asset Name *</label>
              <input type="text" value={itemForm.itemName} onChange={e => setItemForm(f => ({ ...f, itemName: e.target.value }))} style={inputStyle} placeholder="e.g. Digital Printing Service, Fabric, Machine" />
            </div>

            <div>
              <label style={labelStyle}>Category</label>
              <select
                value={itemForm.category || 'Printing Services'}
                onChange={e => setItemForm(f => ({ ...f, category: e.target.value }))}
                style={inputStyle}
              >
                <optgroup label="Finished Goods & Apparel">
                  <option value="Ethnic Wear (Sarees, Kurtis, Suits)">Ethnic Wear (Sarees, Kurtis, Suits)</option>
                  <option value="Readymade Garments & Apparel">Readymade Garments & Apparel</option>
                  <option value="Finished Fabric & Textiles">Finished Fabric & Textiles</option>
                  <option value="Trading Goods & Merchandise">Trading Goods & Merchandise</option>
                </optgroup>
                <optgroup label="Services & Job Work">
                  <option value="Printing Services">Digital Printing Services</option>
                  <option value="Stitching & Tailoring Services">Stitching & Tailoring Services</option>
                  <option value="Embroidery & Handwork Services">Embroidery & Handwork Services</option>
                  <option value="Dyeing & Bleaching Services">Dyeing & Bleaching Services</option>
                  <option value="Design & Sampling Services">Design & Sampling Services</option>
                  <option value="Job Work Charges">Job Work Charges</option>
                </optgroup>
                <optgroup label="Raw Materials & Packaging">
                  <option value="Raw Materials">Raw Materials (Inventory)</option>
                  <option value="Grey Fabric / Raw Cloth">Grey Fabric / Raw Cloth</option>
                  <option value="Yarns & Threads">Yarns & Threads</option>
                  <option value="Printing Papers & Inks">Printing Papers & Inks</option>
                  <option value="Trims, Laces & Accessories">Trims, Laces & Accessories</option>
                  <option value="Packing Materials & Boxes">Packing Materials & Boxes</option>
                </optgroup>
                <optgroup label="Operations & Capital Assets">
                  <option value="Operating Expenses">Operating Expenses</option>
                  <option value="Capital Assets">Capital Assets (Plant & Machinery / IT)</option>
                  <option value="Consumables & Spares">Consumables & Spares</option>
                  <option value="Logistics & Freight Charges">Logistics & Freight Charges</option>
                  <option value="Other">Other</option>
                </optgroup>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>HSN / SAC Code * (4-8 digits)</label>
                <input type="text" required value={itemForm.hsnCode} onChange={e => setItemForm(f => ({ ...f, hsnCode: e.target.value }))} style={inputStyle} placeholder="e.g. 998821 or 5407" />
              </div>
              <div>
                <label style={labelStyle}>Unit Price (₹) *</label>
                <input type="number" value={itemForm.unitPrice} onChange={e => setItemForm(f => ({ ...f, unitPrice: e.target.value }))} style={inputStyle} />
              </div>
            </div>

            <div>
              <label style={labelStyle}>Tax Treatment / Supply Preference</label>
              <select value={itemForm.taxTreatment || 'Taxable'} onChange={e => setItemForm(f => ({ ...f, taxTreatment: e.target.value }))} style={inputStyle}>
                <option value="Taxable">Taxable Supply</option>
                <option value="Nil Rated">Nil Rated (0%)</option>
                <option value="Exempted">Exempted Supply</option>
                <option value="Non-GST">Non-GST Supply</option>
              </select>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
              <div>
                <label style={labelStyle}>Unit</label>
                <select value={itemForm.unit} onChange={e => setItemForm(f => ({ ...f, unit: e.target.value }))} style={inputStyle}>
                  <option value="Meters">Meters</option>
                  <option value="KG">KG</option>
                  <option value="Kg">Kg</option>
                  <option value="Pcs">Pcs</option>
                  <option value="Rolls">Rolls</option>
                  <option value="Ltr">Ltr</option>
                  <option value="Boxes">Boxes</option>
                  <option value="Bags">Bags</option>
                  <option value="Set">Set</option>
                  <option value="Hours">Hours</option>
                </select>
              </div>
              <div>
                <label style={labelStyle}>Default GST %</label>
                <select value={itemForm.taxRate} onChange={e => setItemForm(f => ({ ...f, taxRate: e.target.value }))} style={inputStyle}>
                  <option value={5}>5%</option>
                  <option value={12}>12%</option>
                  <option value={18}>18%</option>
                  <option value={28}>28%</option>
                </select>
              </div>
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={itemForm.isActive !== false}
                onChange={e => setItemForm(f => ({ ...f, isActive: e.target.checked }))}
              />
              Item Active (available in new invoice / purchase dropdowns)
            </label>

            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button className="btn-secondary" onClick={() => setShowItemModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={handleSaveItem}>
                {editingItemId ? 'Update Product' : 'Save Product'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── PDF DUPLICATE COPY DIALOG ─────────────────────────────────── */}
      {pdfDuplicateModal && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 9999,
          background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{
            background: 'var(--bg-card, #1a2035)',
            border: '1px solid rgba(124,58,237,0.35)',
            borderRadius: '16px',
            padding: '2rem',
            width: '380px',
            boxShadow: '0 20px 60px rgba(76,29,149,0.4)',
          }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.2rem' }}>
              <div style={{ width: 36, height: 36, borderRadius: '50%', background: 'linear-gradient(135deg,#7c3aed,#4c1d95)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <Download size={18} color="#fff" />
              </div>
              <div>
                <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary, #f7fafc)' }}>Download Invoice PDF</div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, #94a3b8)' }}>
                  Invoice: {pdfDuplicateModal.invoiceNo}
                </div>
              </div>
            </div>

            {/* Checkbox option */}
            <label style={{
              display: 'flex', alignItems: 'flex-start', gap: '0.75rem',
              background: pdfDuplicateChecked ? 'rgba(124,58,237,0.12)' : 'rgba(255,255,255,0.04)',
              border: `1.5px solid ${pdfDuplicateChecked ? '#7c3aed' : 'rgba(255,255,255,0.1)'}`,
              borderRadius: '10px', padding: '0.85rem 1rem',
              cursor: 'pointer', transition: 'all 0.2s',
            }}>
              <input
                type="checkbox"
                checked={pdfDuplicateChecked}
                onChange={e => setPdfDuplicateChecked(e.target.checked)}
                style={{ width: 18, height: 18, marginTop: 2, accentColor: '#7c3aed', cursor: 'pointer' }}
              />
              <div>
                <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary, #f7fafc)', marginBottom: '0.2rem' }}>
                  Include Duplicate Copy
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, #94a3b8)', lineHeight: 1.4 }}>
                  Adds a 2nd page — <b style={{ color: '#a78bfa' }}>black &amp; white</b> duplicate copy of this invoice for your records.
                </div>
              </div>
            </label>

            {/* Info note */}
            <div style={{ fontSize: '0.73rem', color: 'var(--text-muted, #94a3b8)', margin: '0.8rem 0 1.4rem', paddingLeft: '0.3rem' }}>
              {pdfDuplicateChecked
                ? '📄 You will get a 2-page PDF: Page 1 (Original — Company Brand Colour) + Page 2 (Duplicate — Black & White)'
                : '📄 You will get a 1-page PDF: Original company brand colour copy only'}
            </div>

            {/* Actions */}
            <div style={{ display: 'flex', gap: '0.7rem', justifyContent: 'flex-end' }}>
              <button
                className="btn-secondary"
                onClick={() => setPdfDuplicateModal(null)}
                disabled={pdfDownloading}
                style={{ minWidth: 80 }}
              >
                Cancel
              </button>
              <button
                className="btn-primary"
                onClick={handleConfirmDownloadPdf}
                disabled={pdfDownloading}
                style={{ background: 'linear-gradient(135deg,#10b981,#059669)', display: 'inline-flex', alignItems: 'center', gap: '6px', minWidth: 130 }}
              >
                {pdfDownloading ? (
                  <>⏳ Generating...</>
                ) : (
                  <><Download size={15} /> Download PDF</>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── DOWNLOAD ACCOUNTS & PARTY LEDGER MODAL (DARK GLASS THEME) ─────────────── */}
      {showLedgerModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 1050, background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-modal-card" style={{ background: 'rgba(15, 23, 42, 0.94)', border: '1.5px solid rgba(59, 130, 246, 0.35)', borderRadius: '16px', width: '100%', maxWidth: '750px', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)', color: '#ffffff', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.2rem', backdropFilter: 'blur(20px)' }}>

            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.12)', paddingBottom: '0.8rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.18)', border: '1px solid rgba(96, 165, 250, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#60a5fa' }}>
                  <BookOpen size={22} color="#60a5fa" />
                </div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: 0, color: '#ffffff' }}>Ledger Export &amp; Accounts Statement</h3>
              </div>
              <button onClick={() => setShowLedgerModal(false)} style={{ background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: '8px', color: '#cbd5e1', cursor: 'pointer', padding: '0.35rem 0.45rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <X size={18} />
              </button>
            </div>

            {/* Mode Selector Tabs */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', background: 'rgba(11, 17, 32, 0.85)', border: '1px solid rgba(255, 255, 255, 0.14)', padding: '0.35rem', borderRadius: '10px' }}>
              <button
                onClick={() => setLedgerMode('party')}
                style={{
                  padding: '0.65rem',
                  borderRadius: '7px',
                  border: 'none',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  background: ledgerMode === 'party' ? 'linear-gradient(135deg, #0284c7, #2563eb)' : 'transparent',
                  color: ledgerMode === 'party' ? '#ffffff' : '#94a3b8',
                  boxShadow: ledgerMode === 'party' ? '0 4px 12px rgba(37, 99, 235, 0.3)' : 'none',
                  transition: 'all 0.2s'
                }}
              >
                👤 Mode A: Party-Wise Detailed Ledger
              </button>
              <button
                onClick={() => setLedgerMode('master')}
                style={{
                  padding: '0.65rem',
                  borderRadius: '7px',
                  border: 'none',
                  fontWeight: 800,
                  fontSize: '0.82rem',
                  cursor: 'pointer',
                  background: ledgerMode === 'master' ? 'linear-gradient(135deg, #0284c7, #2563eb)' : 'transparent',
                  color: ledgerMode === 'master' ? '#ffffff' : '#94a3b8',
                  boxShadow: ledgerMode === 'master' ? '0 4px 12px rgba(37, 99, 235, 0.3)' : 'none',
                  transition: 'all 0.2s'
                }}
              >
                🌐 Mode B: All-Parties Master Ledger
              </button>
            </div>

            {/* Mode A: Select Party */}
            {ledgerMode === 'party' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1' }}>Select Customer / Party Account</label>
                <select
                  value={selectedPartyId}
                  onChange={e => setSelectedPartyId(e.target.value)}
                  style={{ width: '100%', padding: '0.65rem 0.85rem', background: 'rgba(11, 17, 32, 0.88)', border: '1.5px solid rgba(255, 255, 255, 0.16)', borderRadius: '8px', color: '#ffffff', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
                >
                  <option value="ALL">All Parties (Combined)</option>
                  {customers.map(c => (
                    <option key={c._id} value={c._id}>
                      {c.businessName || c.name} {c.phone ? `(${c.phone})` : ''} {c.gstin ? `— GSTIN: ${c.gstin}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Date Range Presets */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1' }}>Date Range Filter</label>
              <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {[
                  { id: 'this_month', label: 'This Month' },
                  { id: 'last_month', label: 'Last Month' },
                  { id: 'last_quarter', label: 'Last Quarter' },
                  { id: 'fy_ytd', label: 'Financial Year (YTD)' },
                  { id: 'all_time', label: 'All Time' },
                  { id: 'custom', label: 'Custom Date' }
                ].map(preset => {
                  const isSel = ledgerPreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      onClick={() => setLedgerPreset(preset.id)}
                      style={{
                        padding: '0.4rem 0.85rem',
                        borderRadius: '6px',
                        border: '1.5px solid',
                        borderColor: isSel ? '#38bdf8' : 'rgba(255, 255, 255, 0.16)',
                        background: isSel ? 'rgba(56, 189, 248, 0.2)' : 'rgba(11, 17, 32, 0.85)',
                        color: isSel ? '#38bdf8' : '#94a3b8',
                        fontSize: '0.78rem',
                        fontWeight: isSel ? 800 : 600,
                        cursor: 'pointer'
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {ledgerPreset === 'custom' && (
                <div style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '0.85rem',
                  marginTop: '0.4rem',
                  padding: '0.85rem 1rem',
                  background: 'rgba(56, 189, 248, 0.08)',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.28)'
                }}>
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700, marginBottom: '0.3rem' }}>
                      <Calendar size={13} /> FROM DATE
                    </label>
                    <input
                      type="date"
                      value={ledgerDateStart}
                      onChange={e => setLedgerDateStart(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.5rem 0.65rem',
                        background: 'rgba(11, 17, 32, 0.88)',
                        border: '1.5px solid rgba(255, 255, 255, 0.16)',
                        borderRadius: '6px',
                        color: '#ffffff',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                  <div>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.72rem', color: '#38bdf8', fontWeight: 700, marginBottom: '0.3rem' }}>
                      <Calendar size={13} /> TO DATE
                    </label>
                    <input
                      type="date"
                      value={ledgerDateEnd}
                      onChange={e => setLedgerDateEnd(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.5rem 0.65rem',
                        background: 'rgba(11, 17, 32, 0.88)',
                        border: '1.5px solid rgba(255, 255, 255, 0.16)',
                        borderRadius: '6px',
                        color: '#ffffff',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Export Format Selector — 5 Formats (Excel, PDF, CSV, Tally XML, Quick Print) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#cbd5e1' }}>Select Export Format</label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '0.5rem' }}>
                {[
                  { id: 'excel', label: '📊 Excel (.xlsx)', icon: FileSpreadsheet },
                  { id: 'pdf', label: '📄 PDF Document', icon: FileText },
                  { id: 'csv', label: '📁 CSV File', icon: Download },
                  { id: 'tally', label: '🏛️ Tally (XML)', icon: FileCode },
                  { id: 'print', label: '🖨️ Quick Print', icon: Printer }
                ].map(fmt => {
                  const Icon = fmt.icon;
                  const isSel = ledgerFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      onClick={() => setLedgerFormat(fmt.id)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.35rem',
                        padding: '0.75rem 0.4rem',
                        borderRadius: '10px',
                        border: isSel ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.16)',
                        background: isSel ? 'rgba(56, 189, 248, 0.18)' : 'rgba(11, 17, 32, 0.85)',
                        color: isSel ? '#38bdf8' : '#cbd5e1',
                        fontWeight: isSel ? 800 : 700,
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                        boxShadow: isSel ? '0 4px 12px rgba(56, 189, 248, 0.25)' : 'none',
                        transition: 'all 0.15s'
                      }}
                    >
                      <Icon size={20} color={isSel ? '#38bdf8' : '#94a3b8'} />
                      <span style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>{fmt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Live Calculated Summary Box (Dark Glass) */}
            {(() => {
              const { startD, endD } = getLedgerDateRange();
              if (ledgerMode === 'party') {
                const ledger = computePartyLedger(selectedPartyId, startD, endD);
                return (
                  <div style={{ background: 'rgba(11, 17, 32, 0.65)', borderRadius: '12px', padding: '1rem', border: '1.5px solid rgba(255, 255, 255, 0.14)', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', textAlign: 'center' }}>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>Opening Balance</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#ffffff', marginTop: 2 }}>{fmtINR(ledger.openingBalance)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>Total Debit (Billed)</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#38bdf8', marginTop: 2 }}>{fmtINR(ledger.totalDebit)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>Total Credit (Paid)</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#34d399', marginTop: 2 }}>{fmtINR(ledger.totalCredit)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>Closing Balance</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: ledger.closingBalance > 0 ? '#fbbf24' : '#34d399', marginTop: 2 }}>{fmtINR(ledger.closingBalance)} ({ledger.closingBalance >= 0 ? 'Dr' : 'Cr'})</div>
                    </div>
                  </div>
                );
              } else {
                let grandBilled = 0;
                let grandPaid = 0;
                let grandBal = 0;
                customers.forEach(cust => {
                  const pL = computePartyLedger(cust._id, startD, endD);
                  grandBilled += pL.totalDebit;
                  grandPaid += pL.totalCredit;
                  grandBal += pL.closingBalance;
                });
                return (
                  <div style={{ background: 'rgba(11, 17, 32, 0.65)', borderRadius: '12px', padding: '1rem', border: '1.5px solid rgba(255, 255, 255, 0.14)', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem', textAlign: 'center' }}>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>Parties Count</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#ffffff', marginTop: 2 }}>{customers.length} Accounts</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>Period Billed</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#38bdf8', marginTop: 2 }}>{fmtINR(grandBilled)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>Period Collected</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#34d399', marginTop: 2 }}>{fmtINR(grandPaid)}</div>
                    </div>
                    <div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 800, textTransform: 'uppercase' }}>Total Outstanding</div>
                      <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fbbf24', marginTop: 2 }}>{fmtINR(grandBal)}</div>
                    </div>
                  </div>
                );
              }
            })()}

            {/* Modal Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.5rem' }}>
              <button onClick={() => setShowLedgerModal(false)} disabled={isExportingLedger} style={{ padding: '0.6rem 1.2rem', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.16)', color: '#e2e8f0', fontWeight: 700, cursor: isExportingLedger ? 'not-allowed' : 'pointer' }}>Cancel</button>
              <button
                onClick={handleGenerateLedgerExport}
                disabled={isExportingLedger}
                style={{ padding: '0.6rem 1.5rem', borderRadius: '8px', background: isExportingLedger ? 'rgba(37, 99, 235, 0.5)' : 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)', border: 'none', color: '#ffffff', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '0.5rem', cursor: isExportingLedger ? 'not-allowed' : 'pointer', boxShadow: '0 4px 14px rgba(37, 99, 235, 0.3)' }}
              >
                <Download size={16} /> {isExportingLedger ? 'Generating PDF...' : 'Generate & Download Ledger'}
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Tax Invoice Staff Audit History Modal */}
      {selectedInvoiceHistory && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 99999,
          background: 'rgba(2, 6, 23, 0.78)', backdropFilter: 'blur(8px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem'
        }}>
          <div className="glass-modal-card" style={{
            width: '100%', maxWidth: '600px', background: 'rgba(15, 23, 42, 0.94)', border: '1px solid rgba(255, 255, 255, 0.14)',
            borderRadius: '14px', padding: '1.25rem', color: '#ffffff', boxShadow: '0 25px 50px rgba(0,0,0,0.65)', backdropFilter: 'blur(20px)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255, 255, 255, 0.12)', paddingBottom: '0.75rem', marginBottom: '1rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={18} /> Tax Invoice #{selectedInvoiceHistory.invoiceNo} — Staff Audit Log
              </h3>
              <button className="btn-icon" onClick={() => setSelectedInvoiceHistory(null)} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '1.25rem', borderRadius: '10px', background: 'rgba(11, 17, 32, 0.65)', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#e2e8f0' }}>Generated By (Staff):</span>
                <span style={{ padding: '3px 10px', borderRadius: '6px', background: 'rgba(59, 130, 246, 0.18)', color: '#93c5fd', fontWeight: 800, fontSize: '0.85rem', border: '1px solid rgba(96, 165, 250, 0.4)' }}>
                  {selectedInvoiceHistory.createdByName || selectedInvoiceHistory.createdBy || 'HASI'}
                </span>
              </div>
              <div style={{ fontSize: '0.82rem', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '0.75rem' }}>
                <div>Customer: <strong style={{ color: '#ffffff' }}>{selectedInvoiceHistory.customer?.businessName || selectedInvoiceHistory.customer?.name || 'Client'}</strong></div>
                <div>Grand Total: <strong style={{ color: '#34d399' }}>{fmtINR(selectedInvoiceHistory.grandTotal)}</strong></div>
                <div>Invoice Date: <strong style={{ color: '#ffffff' }}>{formatDateDDMMYYYY(selectedInvoiceHistory.invoiceDate)}</strong></div>
                <div>Payment Status: <strong style={{ color: selectedInvoiceHistory.paymentStatus === 'PAID' ? '#34d399' : '#f87171' }}>{selectedInvoiceHistory.paymentStatus}</strong></div>
              </div>
            </div>
          </div>
        </div>
      )}

      {signedUploadTarget && (
        <SignedDocumentUploadModal
          isOpen={!!signedUploadTarget}
          onClose={() => setSignedUploadTarget(null)}
          docType={signedUploadTarget.docType || "invoice"}
          docId={signedUploadTarget.id}
          docNumber={signedUploadTarget.docNumber}
          partyName={signedUploadTarget.partyName}
          existingSignedCopy={signedUploadTarget.existingSignedCopy}
          onSuccess={() => { loadData(); fetchDigitalChallans(); fetchPurchases(); }}
        />
      )}

      {signedPreviewTarget && (
        <SignedDocumentPreviewModal
          isOpen={!!signedPreviewTarget}
          onClose={() => setSignedPreviewTarget(null)}
          documentData={signedPreviewTarget}
          isAdmin={currentUser?.role === 'admin' || currentUser?.isMainAdmin}
          onStatusUpdated={() => { loadData(); fetchDigitalChallans(); fetchPurchases(); }}
          onReupload={(docData) => {
            setSignedPreviewTarget(null);
            setSignedUploadTarget({
              id: docData._id,
              docType: docData.docType || 'invoice',
              docNumber: docData.docNumber,
              partyName: docData.partyName,
              existingSignedCopy: docData.signedCopy
            });
          }}
        />
      )}

      {previewImageModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.82)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100000,
            padding: '1.5rem',
            animation: 'fadeIn 0.2s ease-out'
          }}
          onClick={() => setPreviewImageModal(null)}
        >
          <div
            className="glass-modal-card"
            style={{
              background: 'rgba(15, 23, 42, 0.94)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: 16,
              padding: '1.25rem',
              maxWidth: '92vw',
              maxHeight: '92vh',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.65)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              position: 'relative',
              backdropFilter: 'blur(20px)'
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', marginBottom: '1rem', borderBottom: '1px solid rgba(255, 255, 255, 0.12)', paddingBottom: '0.75rem' }}>
              <div>
                <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#ffffff' }}>{previewImageModal.title || 'Design Artwork Preview'}</h4>
                <div style={{ display: 'flex', gap: '0.5rem', marginTop: 4 }}>
                  {previewImageModal.jobNo && <span style={{ fontSize: '0.75rem', color: '#c4b5fd', background: 'rgba(124, 58, 237, 0.2)', border: '1px solid rgba(167, 139, 250, 0.4)', padding: '2px 8px', borderRadius: 4, fontWeight: 700 }}>Job: {previewImageModal.jobNo}</span>}
                  {previewImageModal.fabric && <span style={{ fontSize: '0.75rem', color: '#38bdf8', background: 'rgba(56, 189, 248, 0.18)', border: '1px solid rgba(56, 189, 248, 0.4)', padding: '2px 8px', borderRadius: 4, fontWeight: 700 }}>Fabric: {previewImageModal.fabric}</span>}
                </div>
              </div>
              <button
                onClick={() => setPreviewImageModal(null)}
                style={{ background: 'rgba(15, 23, 42, 0.8)', border: '1px solid rgba(255, 255, 255, 0.16)', borderRadius: 8, padding: '0.45rem 0.85rem', fontWeight: 700, cursor: 'pointer', color: '#e2e8f0' }}
              >
                ✕ Close
              </button>
            </div>
            <img
              src={previewImageModal.url}
              alt="Design Preview"
              style={{ maxWidth: '82vw', maxHeight: '70vh', objectFit: 'contain', borderRadius: 10, border: '1px solid rgba(255, 255, 255, 0.16)' }}
            />
          </div>
        </div>
      )}

      {/* ── NON-BLOCKING VALIDATION PILL DOCK ── */}
      <ValidationDock errors={validationErrors} onDismiss={clearValidationErrors} />

    </div>
  );
}

const labelStyle = {
  fontSize: '0.7rem',
  fontWeight: 700,
  color: '#cbd5e1',
  textTransform: 'uppercase',
  marginBottom: '0.3rem',
  display: 'block'
};

const inputStyle = {
  width: '100%',
  padding: '0.5rem 0.7rem',
  fontSize: '0.85rem',
  background: 'rgba(11, 17, 32, 0.88)',
  border: '1px solid rgba(255, 255, 255, 0.16)',
  borderRadius: 'var(--radius-sm, 6px)',
  color: '#ffffff',
  boxSizing: 'border-box'
};
