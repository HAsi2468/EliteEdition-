import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { api, getBaseUrl, isLocalhost } from '../services/api';
import {
  Plus, PlusCircle, Search, RefreshCw, Edit2, Trash2, X, Save, Image as ImageIcon,
  CheckCircle, ShieldAlert, Download, Filter, Eye, AlertCircle, Clock, CheckCircle2,
  User, FileText, ArrowRight, Calendar, Wallet, TrendingUp, TrendingDown, DollarSign, CreditCard,
  Users, Building2, CheckSquare, Square, ShoppingBag, Settings, Landmark, ArrowUpRight, ArrowDownLeft,
  ChevronLeft, ChevronRight, Table, LayoutGrid, ArrowLeftRight
} from 'lucide-react';
import imageCompression from 'browser-image-compression';
import { triggerEliteAlert, triggerEliteConfirm } from './EliteModalDialog';
import DateRangePicker, { getDatePresetRange, DATE_PRESETS } from './DateRangePicker';
import UnifiedFilterPopover from './common/UnifiedFilterPopover';
import { triggerGlobalDataRefresh } from './NotificationToast';
import { SmartThumbnail } from './common/SmartThumbnail';
import { StandardNumericInput } from './common/StandardNumericInput';
import { formatDateDDMMYYYY, formatDateTimeDDMMYYYY, toLocalYMD } from '../utils/dateUtils';
import { ErpTh, MasterCheckboxTh, RowCheckboxTd, getRowHighlightStyle } from './common/ErpTableParts';
import { EntityBrandBadge } from './common/EntityBrandBadge';
import QuickActionMenu from './common/QuickActionMenu';
import {
  ERP_DEEPLINK_EVENT,
  peekErpDeepLink,
  clearErpDeepLink,
  normalizeDeepLinkEntity,
} from '../utils/erpDeepLink';

const DEFAULT_IN_CATEGORIES = [
  'Petty Cash Top-up',
  'Client Payment / Advance',
  'Scrap / Waste Sale',
  'Refund / Cashback',
  'Other Receipt'
];

const DEFAULT_OUT_CATEGORIES = [
  'Machine Maintenance & Service',
  'Ink & Consumables',
  'Spare Parts & Repairs',
  'Paper & Transfer Film',
  'Tea & Refreshments',
  'Carriage & Freight',
  'Salary / Daily Wages',
  'Electricity & Utility',
  'Stationery & Office',
  'Other Expense'
];

const DEFAULT_PAYMENT_MODES = ['Cash', 'UPI / GPay / PhonePe', 'Bank Transfer (NEFT/RTGS)', 'Cheque', 'Credit / Debit Card', 'Other'];

const PRESET_OPTIONS = DATE_PRESETS;

function formatLedgerINR(val, { showPlus = false } = {}) {
  const n = Number(val) || 0;
  const formatted = Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
  if (n < 0) return `-₹${formatted}`;
  if (n > 0 && showPlus) return `+₹${formatted}`;
  return `₹${formatted}`;
}

function formatDateISO(d) {
  if (!d) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export default function DigitalPrintExpenseModule({ autoOpenCreate = false, onModalOpened = null, companyEntity = 'Elite Digital Print', embedded = false }) {
  const [expenses, setExpenses] = useState([]);
  const [expenseSortState, setExpenseSortState] = useState({ columnKey: 'date', order: 'desc' });
  const [selectedExpenseMap, setSelectedExpenseMap] = useState({});
  const [summary, setSummary] = useState({ totalIn: 0, totalOut: 0, netBalance: 0, totalVouchers: 0 });
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'cards'

  // ── Chartered Ledger Balances State (Cash/Bank Opening, Movements & Closing) ──
  // Selected Bank Ledger Filter ('ALL' or specific Bank Name)
  const [selectedBank, setSelectedBank] = useState('ALL');

  const [ledgerBalances, setLedgerBalances] = useState({
    cashOpening: 0,
    bankOpening: 0,
    cashIn: 0,
    cashExpense: 0,
    cashClosing: 0,
    bankIn: 0,
    bankExpense: 0,
    bankClosing: 0,
    banks: {},
    availableBanks: [],
    totalTransactions: 0,
    bankAccountName: '',
    effectiveDate: ''
  });

  // Settings Modal State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsForm, setSettingsForm] = useState({
    businessUnit: '',
    companyEntity: companyEntity || 'Elite Digital Print',
    initialCashOpening: 0,
    initialBankOpening: 0,
    banks: [], // [{ id, name, accountNo, ifsc, opening }]
    bankOpenings: {},
    effectiveDate: '2024-04-01',
    bankAccountName: '',
    notes: ''
  });

  // Inline Quick Add Bank in Expense Form
  const [showInlineAddBank, setShowInlineAddBank] = useState(false);
  const [inlineBankForm, setInlineBankForm] = useState({ name: '', accountNo: '', ifsc: '', opening: '' });
  const [addingInlineBank, setAddingInlineBank] = useState(false);

  // Dynamic Categories from PrintConfig
  const [inCategories, setInCategories] = useState(DEFAULT_IN_CATEGORIES);
  const [outCategories, setOutCategories] = useState(DEFAULT_OUT_CATEGORIES);
  const [paymentModes, setPaymentModes] = useState(DEFAULT_PAYMENT_MODES);

  // Load Print Config & Ledger Settings
  useEffect(() => {
    loadLedgerSettings();
    api.getPrintConfig(companyEntity)
      .then(cfg => {
        if (cfg) {
          if (Array.isArray(cfg.expenseInCategories) && cfg.expenseInCategories.length > 0) {
            setInCategories(cfg.expenseInCategories);
          }
          if (Array.isArray(cfg.expenseOutCategories) && cfg.expenseOutCategories.length > 0) {
            setOutCategories(cfg.expenseOutCategories);
          }
          if (Array.isArray(cfg.expensePaymentModes) && cfg.expensePaymentModes.length > 0) {
            setPaymentModes(cfg.expensePaymentModes);
          }
        }
      })
      .catch(err => console.warn('Failed to load print config for expense categories:', err));
  }, [companyEntity]);

  const loadLedgerSettings = async () => {
    try {
      const res = await api.getLedgerSettings({ companyEntity });
      if (res && res.settings) {
        const s = res.settings;
        let loadedBanks = [];
        if (Array.isArray(s.banks) && s.banks.length > 0) {
          loadedBanks = s.banks.map((b, idx) => ({
            id: b._id || b.id || `bank_${idx}_${Date.now()}`,
            name: typeof b === 'string' ? b : (b.name || ''),
            accountNo: b.accountNo || '',
            ifsc: b.ifsc || '',
            opening: Number(b.opening) || 0
          })).filter(b => b.name && b.name.trim());
        } else if (s.bankOpenings && Object.keys(s.bankOpenings).length > 0) {
          loadedBanks = Object.entries(s.bankOpenings).map(([name, op], idx) => ({
            id: `bank_${idx}_${Date.now()}`,
            name,
            accountNo: '',
            ifsc: '',
            opening: Number(op) || 0
          })).filter(b => b.name && b.name.trim());
        } else {
          const isEDP = companyEntity.toLowerCase().includes('digital');
          if (isEDP) {
            loadedBanks = [
              { id: 'b_kotak', name: 'KOTAK EDP', accountNo: '', ifsc: '', opening: s.initialBankOpening || 0 },
              { id: 'b_icici', name: 'ELITE ICICI', accountNo: '', ifsc: '', opening: 0 }
            ];
          } else {
            loadedBanks = [
              { id: `b_${Date.now()}`, name: s.bankAccountName || `${companyEntity} Bank`, accountNo: '', ifsc: '', opening: s.initialBankOpening || 0 }
            ];
          }
        }

        // Also fetch company-level configured banks from Company Settings
        let companyConfigBanks = [];
        try {
          const compRes = await api.getCompanySettings(companyEntity);
          if (compRes?.data?.companyBanks && Array.isArray(compRes.data.companyBanks)) {
            companyConfigBanks = compRes.data.companyBanks;
          }
        } catch (e) {}

        // If company has configured banks in Settings, merge them into loadedBanks so they are immediately available
        companyConfigBanks.forEach((cb, idx) => {
          const bName = (cb.bankName || '').trim();
          if (bName && !loadedBanks.some(lb => lb.name.toLowerCase() === bName.toLowerCase())) {
            loadedBanks.push({
              id: `comp_bank_${idx}_${Date.now()}`,
              name: bName,
              accountNo: cb.accountNo || '',
              ifsc: cb.ifscCode || '',
              opening: 0
            });
          }
        });

        const bOpeningsObj = {};
        loadedBanks.forEach(b => {
          bOpeningsObj[b.name] = b.opening;
        });

        setSettingsForm({
          businessUnit: s.businessUnit || '',
          companyEntity: s.companyEntity || companyEntity,
          initialCashOpening: s.initialCashOpening || 0,
          initialBankOpening: s.initialBankOpening || 0,
          banks: loadedBanks,
          bankOpenings: bOpeningsObj,
          effectiveDate: s.effectiveDate || '2024-04-01',
          bankAccountName: s.bankAccountName || loadedBanks[0]?.name || '',
          notes: s.notes || ''
        });
      }
    } catch (err) {
      console.warn('Failed to load ledger settings:', err);
    }
  };

  const handleSaveLedgerSettings = async (e, customBanks = null) => {
    if (e && e.preventDefault) e.preventDefault();
    setSavingSettings(true);
    try {
      const banksToSave = customBanks || settingsForm.banks || [];
      const cleanBanks = banksToSave
        .map(b => ({
          name: (b.name || '').trim(),
          accountNo: (b.accountNo || '').trim(),
          ifsc: (b.ifsc || '').trim(),
          opening: Number(b.opening) || 0
        }))
        .filter(b => b.name);

      const bankOpeningsObj = {};
      let totalBank = 0;
      cleanBanks.forEach(b => {
        bankOpeningsObj[b.name] = b.opening;
        totalBank += b.opening;
      });

      const primaryBank = cleanBanks[0]?.name || settingsForm.bankAccountName || 'Bank Account';

      await api.saveLedgerSettings({
        ...settingsForm,
        companyEntity,
        initialCashOpening: Number(settingsForm.initialCashOpening) || 0,
        initialBankOpening: totalBank,
        banks: cleanBanks,
        bankOpenings: bankOpeningsObj,
        bankAccountName: primaryBank
      });

      triggerEliteAlert('✅ Initial Opening Balances configured successfully!');
      setShowSettingsModal(false);
      triggerGlobalDataRefresh('expenses');
      await loadLedgerSettings();
      fetchExpenses();
    } catch (err) {
      console.error('Failed to save ledger settings:', err);
      triggerEliteAlert(`Failed to save initial balances: ${err.message}`);
    } finally {
      setSavingSettings(false);
    }
  };

  // Inline Quick Bank Creation from Expense Entry
  const handleInlineCreateBank = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    const name = (inlineBankForm.name || '').trim();
    if (!name) {
      triggerEliteAlert('Please enter a valid Bank Name');
      return;
    }

    setAddingInlineBank(true);
    try {
      const currentBanks = settingsForm.banks || [];
      const exists = currentBanks.some(b => (b.name || '').toLowerCase() === name.toLowerCase());
      const newBankObj = {
        id: `bank_${Date.now()}`,
        name,
        accountNo: (inlineBankForm.accountNo || '').trim(),
        ifsc: (inlineBankForm.ifsc || '').trim(),
        opening: Number(inlineBankForm.opening) || 0
      };

      const updatedBanks = exists
        ? currentBanks.map(b => (b.name || '').toLowerCase() === name.toLowerCase() ? { ...b, ...newBankObj } : b)
        : [...currentBanks, newBankObj];

      const bankOpeningsObj = {};
      let totalBank = 0;
      updatedBanks.forEach(b => {
        const op = Number(b.opening) || 0;
        bankOpeningsObj[b.name] = op;
        totalBank += op;
      });

      await api.saveLedgerSettings({
        ...settingsForm,
        companyEntity,
        initialCashOpening: Number(settingsForm.initialCashOpening) || 0,
        initialBankOpening: totalBank,
        banks: updatedBanks,
        bankOpenings: bankOpeningsObj,
        bankAccountName: updatedBanks[0]?.name || name
      });

      setSettingsForm(prev => ({
        ...prev,
        banks: updatedBanks,
        bankOpenings: bankOpeningsObj
      }));

      // Auto-select this newly created bank in current form
      setFormVal(prev => ({
        ...prev,
        bankAccount: name,
        paymentMode: prev.paymentMode === 'Cash' ? 'Bank Transfer (NEFT/RTGS)' : prev.paymentMode
      }));

      setInlineBankForm({ name: '', accountNo: '', ifsc: '', opening: '' });
      setShowInlineAddBank(false);
      triggerGlobalDataRefresh('expenses');
      fetchExpenses();
      triggerEliteAlert(`✅ Bank account "${name}" added and selected!`);
    } catch (err) {
      console.error('Failed to add bank inline:', err);
      triggerEliteAlert(`Failed to add bank: ${err.message}`);
    } finally {
      setAddingInlineBank(false);
    }
  };

  // Harmonized dynamic bank palette generator
  const BANK_PALETTES = [
    { bg: '#0284c7', lightBg: 'rgba(2,132,199,0.12)', border: '#0284c7', text: '#0284c7' },
    { bg: '#ea580c', lightBg: 'rgba(234,88,12,0.12)', border: '#ea580c', text: '#ea580c' },
    { bg: '#7c3aed', lightBg: 'rgba(124,58,237,0.12)', border: '#7c3aed', text: '#7c3aed' },
    { bg: '#0d9488', lightBg: 'rgba(13,148,136,0.12)', border: '#0d9488', text: '#0d9488' },
    { bg: '#d97706', lightBg: 'rgba(217,119,6,0.12)', border: '#d97706', text: '#d97706' },
    { bg: '#e11d48', lightBg: 'rgba(225,29,72,0.12)', border: '#e11d48', text: '#e11d48' },
    { bg: '#4f46e5', lightBg: 'rgba(79,70,229,0.12)', border: '#4f46e5', text: '#4f46e5' },
    { bg: '#059669', lightBg: 'rgba(5,150,105,0.12)', border: '#059669', text: '#059669' }
  ];

  const getBankPalette = useCallback((bankName, index = 0) => {
    if (!bankName || bankName === 'Cash in Hand') {
      return { bg: '#10b981', lightBg: 'rgba(16,185,129,0.12)', border: '#10b981', text: '#10b981' };
    }
    let hash = 0;
    for (let i = 0; i < bankName.length; i++) {
      hash = (hash << 5) - hash + bankName.charCodeAt(i);
      hash |= 0;
    }
    const idx = Math.abs(hash + index) % BANK_PALETTES.length;
    return BANK_PALETTES[idx];
  }, []);

  // Compute all effective unique banks for the active company
  const effectiveBanks = useMemo(() => {
    const list = [];
    const seen = new Set();
    if (Array.isArray(ledgerBalances.availableBanks)) {
      ledgerBalances.availableBanks.forEach(b => {
        if (b && !seen.has(b.toLowerCase()) && b !== 'Cash in Hand') {
          seen.add(b.toLowerCase());
          list.push(b);
        }
      });
    }
    if (Array.isArray(settingsForm.banks)) {
      settingsForm.banks.forEach(b => {
        const name = typeof b === 'string' ? b : b?.name;
        if (name && !seen.has(name.toLowerCase()) && name !== 'Cash in Hand') {
          seen.add(name.toLowerCase());
          list.push(name);
        }
      });
    }
    return list;
  }, [ledgerBalances.availableBanks, settingsForm.banks]);

  // Dynamically resolve metrics for the currently selected bank dropdown
  const currentBankData = React.useMemo(() => {
    if (selectedBank === 'ALL') {
      return {
        name: 'All Banks (Consolidated)',
        opening: Number(ledgerBalances.bankOpening || 0),
        bankIn: Number(ledgerBalances.bankIn || 0),
        bankExpense: Number(ledgerBalances.bankExpense || 0),
        bankClosing: Number(ledgerBalances.bankClosing || 0)
      };
    }
    const bData = ledgerBalances.banks?.[selectedBank];
    if (bData) {
      return {
        name: selectedBank,
        opening: Number(bData.opening || 0),
        bankIn: Number(bData.bankIn || 0),
        bankExpense: Number(bData.bankExpense || 0),
        bankClosing: Number(bData.bankClosing || 0)
      };
    }
    return {
      name: selectedBank,
      opening: Number(settingsForm.bankOpenings?.[selectedBank] || 0),
      bankIn: 0,
      bankExpense: 0,
      bankClosing: Number(settingsForm.bankOpenings?.[selectedBank] || 0)
    };
  }, [selectedBank, ledgerBalances, settingsForm.bankOpenings]);

  // Dedicated metrics for Kotak EDP Bank (backward compatibility)
  const kotakBankData = React.useMemo(() => {
    const bData = ledgerBalances.banks?.['KOTAK EDP'];
    if (bData) {
      return {
        name: 'KOTAK EDP',
        opening: Number(bData.opening ?? 0),
        bankIn: Number(bData.bankIn ?? 0),
        bankExpense: Number(bData.bankExpense ?? 0),
        bankClosing: Number(bData.bankClosing ?? 0)
      };
    }
    return {
      name: 'KOTAK EDP',
      opening: Number(ledgerBalances.bankOpening || 0),
      bankIn: Number(ledgerBalances.bankIn || 0),
      bankExpense: Number(ledgerBalances.bankExpense || 0),
      bankClosing: Number(ledgerBalances.bankClosing || 0)
    };
  }, [ledgerBalances]);

  // Dedicated metrics for Elite ICICI Bank (backward compatibility)
  const iciciBankData = React.useMemo(() => {
    const bData = ledgerBalances.banks?.['ELITE ICICI'];
    if (bData) {
      return {
        name: 'ELITE ICICI',
        opening: Number(bData.opening ?? 0),
        bankIn: Number(bData.bankIn ?? 0),
        bankExpense: Number(bData.bankExpense ?? 0),
        bankClosing: Number(bData.bankClosing ?? 0)
      };
    }
    return {
      name: 'ELITE ICICI',
      opening: 0,
      bankIn: 0,
      bankExpense: 0,
      bankClosing: 0
    };
  }, [ledgerBalances]);

  // Dedicated metrics for All Banks Consolidated
  const consolidatedBankData = React.useMemo(() => {
    return {
      name: 'All Banks (Consolidated)',
      opening: Number(ledgerBalances.bankOpening || 0),
      bankIn: Number(ledgerBalances.bankIn || 0),
      bankExpense: Number(ledgerBalances.bankExpense || 0),
      bankClosing: Number(ledgerBalances.bankClosing || 0)
    };
  }, [ledgerBalances]);

  // Scroll ref & handler for horizontal scrolling ledger cards
  const ledgerScrollRef = useRef(null);
  const scrollLedger = useCallback((direction) => {
    if (ledgerScrollRef.current) {
      const card = ledgerScrollRef.current.querySelector('.ledger-bank-card');
      const scrollAmount = card ? (card.offsetWidth + 16) : (ledgerScrollRef.current.clientWidth / 2);
      ledgerScrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth'
      });
    }
  }, []);

  // Trigger modal auto open if requested
  useEffect(() => {
    if (autoOpenCreate) {
      handleOpenCreate('OUT');
      if (onModalOpened) onModalOpened();
    }
  }, [autoOpenCreate]);

  // Filters
  const [search, setSearch] = useState('');
  const [expenseFilters, setExpenseFilters] = useState({ type: [], category: [], paymentMode: [] });
  const [datePreset, setDatePreset] = useState('this_month');
  const [customDateStart, setCustomDateStart] = useState('');
  const [customDateEnd, setCustomDateEnd] = useState('');
  const [isDateDropdownOpen, setIsDateDropdownOpen] = useState(false);

  const activeRange = getDatePresetRange(datePreset, customDateStart, customDateEnd);
  const dateStart = activeRange?.dateStart || (activeRange?.start ? toLocalYMD(activeRange.start) : '');
  const dateEnd = activeRange?.dateEnd || (activeRange?.end ? toLocalYMD(activeRange.end) : '');

  // Modals
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState(null); // null = create
  const [showViewModal, setShowViewModal] = useState(null);
  const [zoomImg, setZoomImg] = useState(null);

  useEffect(() => {
    const applyDeepLink = (dl) => {
      if (!dl || dl.moduleKey !== 'expenses') return;
      const targetEntity = normalizeDeepLinkEntity(dl.companyEntity);
      if (targetEntity && normalizeDeepLinkEntity(companyEntity) !== targetEntity) return;
      setDatePreset('all');
      if (dl.recordRef || dl.docNumber) setSearch(String(dl.recordRef || dl.docNumber));
      const targetId = String(dl.recordId || dl.docId || '');
      const match = (expenses || []).find(
        (it) => (targetId && String(it._id) === targetId) || (dl.recordRef && it.voucherNo === dl.recordRef)
      );
      if (match) {
        setShowViewModal(match);
        clearErpDeepLink(dl.recordId || dl.recordRef);
      }
    };
    const pending = peekErpDeepLink('expenses');
    if (pending) applyDeepLink(pending);
    const onDeepLink = (e) => applyDeepLink(e?.detail || peekErpDeepLink('expenses'));
    window.addEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
    return () => window.removeEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
  }, [companyEntity, expenses]);

  // Form State
  const [transactionMode, setTransactionMode] = useState('OUT'); // 'IN' | 'OUT' | 'PARTY' | 'VENDOR' | 'CONTRA'
  const [entryTypeFilter, setEntryTypeFilter] = useState('all'); // 'all' | 'general' | 'contra'
  const [contraForm, setContraForm] = useState({
    contraMode: 'bank_to_cash', // 'bank_to_cash' | 'cash_to_bank' | 'bank_to_bank' | 'party_offset'
    fromAccount: '',
    toAccount: 'Cash in Hand',
    debitParty: '',
    creditParty: '',
    referenceNo: '',
    narration: ''
  });
  const [partiesList, setPartiesList] = useState([]);
  const [allInvoices, setAllInvoices] = useState([]);
  const [vendorsList, setVendorsList] = useState([]);
  const [selectedParty, setSelectedParty] = useState('');
  const [selectedVendor, setSelectedVendor] = useState('');
  const [selectedInvoicesMap, setSelectedInvoicesMap] = useState({});
  const [loadingPartiesData, setLoadingPartiesData] = useState(false);
  const [showAllPartyInvoices, setShowAllPartyInvoices] = useState(false);
  const [partySearchTerm, setPartySearchTerm] = useState('');
  const [allPurchases, setAllPurchases] = useState([]);
  const [selectedPurchasesMap, setSelectedPurchasesMap] = useState({});
  const [showAllVendorPurchases, setShowAllVendorPurchases] = useState(false);

  const [formVal, setFormVal] = useState({
    companyEntity,
    voucherNo: '',
    date: formatDateISO(new Date()),
    type: 'OUT',
    category: 'Ink & Consumables',
    title: '',
    amount: '',
    paymentMode: 'Cash',
    bankAccount: 'Cash in Hand',
    paidToOrReceivedFrom: '',
    vendorGstin: '',
    gstRate: 0,
    gstAmount: '',
    itcEligible: false,
    billNo: '',
    description: '',
    receiptUrls: []
  });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchExpenses();
    const handleDataRefresh = (e) => {
      if (!e || !e.detail || e.detail === 'expenses') {
        fetchExpenses();
      }
    };
    window.addEventListener('elite-data-refresh', handleDataRefresh);
    return () => window.removeEventListener('elite-data-refresh', handleDataRefresh);
  }, [search, expenseFilters, dateStart, dateEnd, companyEntity]);

  const loadPartiesAndVendors = async () => {
    setLoadingPartiesData(true);
    try {
      const [cRes, iRes, vRes, fvRes] = await Promise.allSettled([
        api.getBillingCustomers(companyEntity),
        api.getBillingInvoices({ companyEntity, limit: 250 }),
        api.getVendors(),
        api.getFabricVendors()
      ]);

      const customers = cRes.status === 'fulfilled' && cRes.value ? (cRes.value.data || cRes.value || []) : [];
      const invoices = iRes.status === 'fulfilled' && iRes.value ? (iRes.value.data || iRes.value || []) : [];
      const vendors = vRes.status === 'fulfilled' && vRes.value ? (Array.isArray(vRes.value) ? vRes.value : (vRes.value.data || [])) : [];
      const fabricVendors = fvRes.status === 'fulfilled' && fvRes.value ? (Array.isArray(fvRes.value) ? fvRes.value : (fvRes.value.data || [])) : [];

      const invList = Array.isArray(invoices) ? invoices : [];
      setAllInvoices(invList);

      // Build consolidated party list
      const partyMap = new Map();
      (customers || []).forEach(c => {
        const name = (c.name || c.businessName || '').trim();
        if (name && !partyMap.has(name.toLowerCase())) {
          partyMap.set(name.toLowerCase(), {
            name,
            businessName: c.businessName || '',
            phone: c.phone || '',
            pendingCount: 0,
            pendingAmount: 0
          });
        }
      });

      invList.forEach(inv => {
        const cName = (inv.customer?.name || '').trim();
        if (cName) {
          const key = cName.toLowerCase();
          if (!partyMap.has(key)) {
            partyMap.set(key, {
              name: cName,
              businessName: inv.customer?.businessName || '',
              phone: inv.customer?.phone || '',
              pendingCount: 0,
              pendingAmount: 0
            });
          }
          const due = inv.balanceDue != null ? Number(inv.balanceDue) : Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));
          if (inv.paymentStatus !== 'PAID' && due > 0) {
            const entry = partyMap.get(key);
            entry.pendingCount = (entry.pendingCount || 0) + 1;
            entry.pendingAmount = (entry.pendingAmount || 0) + due;
          }
        }
      });

      const sortedParties = Array.from(partyMap.values()).sort((a, b) => {
        if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount;
        return a.name.localeCompare(b.name);
      });
      setPartiesList(sortedParties);

      // Load purchases from localStorage
      const loadedPurchases = [];
      const seenPurchaseIds = new Set();
      try {
        const pKeys = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('elite_purchases_')) pKeys.push(k);
        }
        if (pKeys.length === 0) {
          pKeys.push(`elite_purchases_${companyEntity || 'edp'}`);
        }
        pKeys.forEach(k => {
          try {
            const raw = localStorage.getItem(k);
            if (raw) {
              const arr = JSON.parse(raw);
              if (Array.isArray(arr)) {
                arr.forEach(p => {
                  const id = p.id || p.purchaseNo || `${p.vendorName}_${p.date}_${p.totalAmount}`;
                  if (!seenPurchaseIds.has(id)) {
                    seenPurchaseIds.add(id);
                    loadedPurchases.push({ ...p, id, _storageKey: k });
                  }
                });
              }
            }
          } catch (e) {}
        });
      } catch (err) {
        console.warn('Failed reading purchases from storage', err);
      }
      setAllPurchases(loadedPurchases);

      // Build vendor list with purchase aggregates
      const vendorMap = new Map();
      [...vendors, ...fabricVendors].forEach(v => {
        const vName = (v.name || v.vendorName || '').trim();
        if (vName && !vendorMap.has(vName.toLowerCase())) {
          vendorMap.set(vName.toLowerCase(), {
            name: vName,
            category: v.category || v.fabricType || 'Vendor / Supplier',
            pendingCount: 0,
            pendingAmount: 0,
            totalPurchaseCount: 0,
            totalPurchaseAmount: 0
          });
        }
      });

      // Integrate purchases with vendors
      loadedPurchases.forEach(p => {
        const vName = (p.vendorName || '').trim();
        if (vName) {
          const key = vName.toLowerCase();
          if (!vendorMap.has(key)) {
            vendorMap.set(key, {
              name: vName,
              category: 'Material / Fabric Supplier',
              pendingCount: 0,
              pendingAmount: 0,
              totalPurchaseCount: 0,
              totalPurchaseAmount: 0
            });
          }
          const vEntry = vendorMap.get(key);
          const totalAmt = Number(p.totalAmount) || 0;
          const paidAmt = Number(p.paidAmount) || 0;
          const due = p.balanceDue != null ? Number(p.balanceDue) : Math.max(0, totalAmt - paidAmt);
          vEntry.totalPurchaseCount = (vEntry.totalPurchaseCount || 0) + 1;
          vEntry.totalPurchaseAmount = (vEntry.totalPurchaseAmount || 0) + totalAmt;

          if (p.paymentStatus !== 'PAID' && due > 0) {
            vEntry.pendingCount = (vEntry.pendingCount || 0) + 1;
            vEntry.pendingAmount = (vEntry.pendingAmount || 0) + due;
          }
        }
      });

      const sortedVendors = Array.from(vendorMap.values()).sort((a, b) => {
        if (b.pendingCount !== a.pendingCount) return b.pendingCount - a.pendingCount;
        return a.name.localeCompare(b.name);
      });
      setVendorsList(sortedVendors);
    } catch (err) {
      console.warn('Error loading parties and vendors:', err);
    } finally {
      setLoadingPartiesData(false);
    }
  };

  const currentPartyInvoices = React.useMemo(() => {
    if (!selectedParty) return [];
    const partyNameLower = selectedParty.trim().toLowerCase();
    const invs = (allInvoices || []).filter(inv => {
      const cName = (inv.customer?.name || '').trim().toLowerCase();
      return cName === partyNameLower;
    });

    const filtered = showAllPartyInvoices 
      ? invs 
      : invs.filter(inv => {
          const isSelected = !!selectedInvoicesMap[inv._id]?.selected;
          const due = inv.balanceDue != null ? Number(inv.balanceDue) : Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));
          return isSelected || (inv.paymentStatus !== 'PAID' && due > 0);
        });

    // Show oldest invoices first (ascending by invoiceDate / createdAt / invoiceNo)
    return [...filtered].sort((a, b) => {
      const timeA = a.invoiceDate ? new Date(a.invoiceDate).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
      const timeB = b.invoiceDate ? new Date(b.invoiceDate).getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
      if (timeA !== timeB) return timeA - timeB;
      return String(a.invoiceNo || '').localeCompare(String(b.invoiceNo || ''), undefined, { numeric: true });
    });
  }, [allInvoices, selectedParty, showAllPartyInvoices, selectedInvoicesMap]);

  const syncFormWithSelectedInvoices = (map, partyName, explicitAmount = null) => {
    const selectedEntries = Object.values(map).filter(e => e && e.selected && Number(e.payingAmount) > 0);
    const totalAmount = selectedEntries.reduce((sum, e) => sum + (Number(e.payingAmount) || 0), 0);
    const invoiceNos = selectedEntries.map(e => e.invoice?.invoiceNo).filter(Boolean);

    const billNoStr = invoiceNos.join(', ');
    const titleStr = partyName 
      ? `Bill Payment - ${partyName}${invoiceNos.length ? ` (${billNoStr})` : ''}`
      : `Bill Payment${invoiceNos.length ? ` (${billNoStr})` : ''}`;

    setFormVal(prev => {
      const finalAmount = explicitAmount != null 
        ? (Number(explicitAmount) > 0 ? Number(explicitAmount).toFixed(2) : '')
        : (totalAmount > 0 ? totalAmount.toFixed(2) : prev.amount);

      return {
        ...prev,
        type: 'IN', // Strictly Cash IN for Party Bill Payment
        category: inCategories.find(c => c.toLowerCase().includes('client') || c.toLowerCase().includes('payment')) || inCategories[0] || 'Client Payment / Advance',
        paidToOrReceivedFrom: partyName || prev.paidToOrReceivedFrom,
        amount: finalAmount,
        billNo: billNoStr,
        title: titleStr
      };
    });
  };

  const autoMatchInvoicesToAmount = (targetAmt, partyName) => {
    const pName = partyName || selectedParty;
    if (!pName) return;
    const numAmt = parseFloat(targetAmt);
    if (!numAmt || numAmt <= 0) return;

    const partyNameLower = pName.trim().toLowerCase();
    // Get all unpaid invoices for this party sorted oldest first
    const pendingInvs = (allInvoices || [])
      .filter(inv => {
        const cName = (inv.customer?.name || '').trim().toLowerCase();
        const due = inv.balanceDue != null ? Number(inv.balanceDue) : Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));
        return cName === partyNameLower && inv.paymentStatus !== 'PAID' && due > 0;
      })
      .sort((a, b) => {
        const timeA = a.invoiceDate ? new Date(a.invoiceDate).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const timeB = b.invoiceDate ? new Date(b.invoiceDate).getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        if (timeA !== timeB) return timeA - timeB; // Oldest first
        return String(a.invoiceNo || '').localeCompare(String(b.invoiceNo || ''), undefined, { numeric: true });
      });

    if (pendingInvs.length === 0) return;

    let remaining = Math.round(numAmt * 100) / 100;
    const newMap = {};
    const unallocatedInvs = [...pendingInvs];

    while (remaining > 0.001 && unallocatedInvs.length > 0) {
      // 1. Check if any single remaining invoice has due exactly equal to remaining
      const exactMatchIdx = unallocatedInvs.findIndex(inv => {
        const due = Math.round((inv.balanceDue != null ? Number(inv.balanceDue) : Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0))) * 100) / 100;
        return Math.abs(due - remaining) < 0.01;
      });

      if (exactMatchIdx !== -1) {
        const matchedInv = unallocatedInvs.splice(exactMatchIdx, 1)[0];
        const due = Math.round((matchedInv.balanceDue != null ? Number(matchedInv.balanceDue) : Math.max(0, Number(matchedInv.grandTotal || 0) - Number(matchedInv.paidAmount || 0))) * 100) / 100;
        newMap[matchedInv._id] = {
          selected: true,
          payingAmount: due,
          invoice: matchedInv
        };
        remaining = 0;
        break;
      }

      // 2. Otherwise take the oldest unallocated invoice
      const oldestInv = unallocatedInvs.shift();
      const due = Math.round((oldestInv.balanceDue != null ? Number(oldestInv.balanceDue) : Math.max(0, Number(oldestInv.grandTotal || 0) - Number(oldestInv.paidAmount || 0))) * 100) / 100;
      if (due <= 0) continue;

      if (remaining >= due) {
        newMap[oldestInv._id] = {
          selected: true,
          payingAmount: due,
          invoice: oldestInv
        };
        remaining = Math.round((remaining - due) * 100) / 100;
      } else {
        // Partial allocation for the remaining amount
        newMap[oldestInv._id] = {
          selected: true,
          payingAmount: remaining,
          invoice: oldestInv
        };
        remaining = 0;
        break;
      }
    }

    setSelectedInvoicesMap(newMap);
    syncFormWithSelectedInvoices(newMap, pName, numAmt);
  };

  const handlePartyChange = (partyName) => {
    setSelectedParty(partyName);
    if (!partyName) {
      setSelectedInvoicesMap({});
      setFormVal(prev => ({
        ...prev,
        paidToOrReceivedFrom: '',
        title: 'Bill Payment',
        billNo: ''
      }));
      return;
    }

    const currentAmount = parseFloat(formVal.amount);
    if (currentAmount > 0) {
      // Auto-match oldest invoices to entered amount immediately
      autoMatchInvoicesToAmount(currentAmount, partyName);
    } else {
      setSelectedInvoicesMap({});
      setFormVal(prev => ({
        ...prev,
        type: 'IN', // Always stored as Cash IN
        category: inCategories.find(c => c.toLowerCase().includes('client') || c.toLowerCase().includes('payment')) || inCategories[0] || 'Client Payment / Advance',
        paidToOrReceivedFrom: partyName,
        title: `Bill Payment - ${partyName}`,
        billNo: ''
      }));
    }
  };

  const handleToggleInvoice = (inv) => {
    const invId = inv._id;
    const isCurrentlySelected = !!selectedInvoicesMap[invId]?.selected;
    const newSelected = !isCurrentlySelected;
    const due = inv.balanceDue != null ? Number(inv.balanceDue) : Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));

    const updatedMap = {
      ...selectedInvoicesMap,
      [invId]: {
        selected: newSelected,
        payingAmount: newSelected ? due : 0,
        invoice: inv
      }
    };
    if (!newSelected) {
      delete updatedMap[invId];
    }
    setSelectedInvoicesMap(updatedMap);
    syncFormWithSelectedInvoices(updatedMap, selectedParty);
  };

  const handleInvoicePayingAmountChange = (inv, val) => {
    const invId = inv._id;
    const numVal = Math.max(0, parseFloat(val) || 0);
    const updatedMap = {
      ...selectedInvoicesMap,
      [invId]: {
        selected: true,
        payingAmount: numVal,
        invoice: inv
      }
    };
    setSelectedInvoicesMap(updatedMap);
    syncFormWithSelectedInvoices(updatedMap, selectedParty);
  };

  const handleSelectAllPending = () => {
    if (!selectedParty) return;
    const partyNameLower = selectedParty.trim().toLowerCase();
    const pendingInvs = (allInvoices || [])
      .filter(inv => {
        const cName = (inv.customer?.name || '').trim().toLowerCase();
        const due = inv.balanceDue != null ? Number(inv.balanceDue) : Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));
        return cName === partyNameLower && inv.paymentStatus !== 'PAID' && due > 0;
      })
      .sort((a, b) => {
        const timeA = a.invoiceDate ? new Date(a.invoiceDate).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const timeB = b.invoiceDate ? new Date(b.invoiceDate).getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        if (timeA !== timeB) return timeA - timeB; // Oldest first
        return String(a.invoiceNo || '').localeCompare(String(b.invoiceNo || ''), undefined, { numeric: true });
      });

    const newMap = {};
    pendingInvs.forEach(inv => {
      const due = inv.balanceDue != null ? Number(inv.balanceDue) : Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));
      newMap[inv._id] = {
        selected: true,
        payingAmount: due,
        invoice: inv
      };
    });
    setSelectedInvoicesMap(newMap);
    syncFormWithSelectedInvoices(newMap, selectedParty);
  };

  const handleDeselectAllInvoices = () => {
    setSelectedInvoicesMap({});
    syncFormWithSelectedInvoices({}, selectedParty);
  };

  const currentVendorPurchases = React.useMemo(() => {
    if (!selectedVendor) return [];
    const vendorNameLower = selectedVendor.trim().toLowerCase();
    const purs = (allPurchases || []).filter(p => {
      const vName = (p.vendorName || '').trim().toLowerCase();
      return vName === vendorNameLower;
    });

    const filtered = showAllVendorPurchases
      ? purs
      : purs.filter(p => {
          const purKey = p.id || p.purchaseNo;
          const isSelected = !!selectedPurchasesMap[purKey]?.selected;
          const totalAmt = Number(p.totalAmount) || 0;
          const paidAmt = Number(p.paidAmount) || 0;
          const due = p.balanceDue != null ? Number(p.balanceDue) : Math.max(0, totalAmt - paidAmt);
          return isSelected || (p.paymentStatus !== 'PAID' && (due > 0 || totalAmt > 0));
        });

    // Show oldest purchases first
    return [...filtered].sort((a, b) => {
      const dateA = a.billDate || a.purchaseDate || a.date || a.createdAt;
      const dateB = b.billDate || b.purchaseDate || b.date || b.createdAt;
      const timeA = dateA ? new Date(dateA).getTime() : 0;
      const timeB = dateB ? new Date(dateB).getTime() : 0;
      if (timeA !== timeB) return timeA - timeB;
      return String(a.purchaseNo || a.billNo || '').localeCompare(String(b.purchaseNo || b.billNo || ''), undefined, { numeric: true });
    });
  }, [allPurchases, selectedVendor, showAllVendorPurchases, selectedPurchasesMap]);

  const syncFormWithSelectedPurchases = (map, vendorName, explicitAmount = null) => {
    const selectedEntries = Object.values(map).filter(e => e && e.selected && Number(e.payingAmount) > 0);
    const totalAmount = selectedEntries.reduce((sum, e) => sum + (Number(e.payingAmount) || 0), 0);
    const billNos = selectedEntries.map(e => e.purchase?.purchaseNo).filter(Boolean);

    const billNoStr = billNos.join(', ');
    const titleStr = vendorName 
      ? `Vendor Payment - ${vendorName}${billNos.length ? ` (${billNoStr})` : ''}`
      : `Vendor Payment${billNos.length ? ` (${billNoStr})` : ''}`;

    setFormVal(prev => {
      const finalAmount = explicitAmount != null 
        ? (Number(explicitAmount) > 0 ? Number(explicitAmount).toFixed(2) : '')
        : (totalAmount > 0 ? totalAmount.toFixed(2) : prev.amount);

      return {
        ...prev,
        type: 'OUT', // Strictly Cash OUT for Vendor Purchase Payment
        category: outCategories.find(c => c.toLowerCase().includes('ink') || c.toLowerCase().includes('maintenance') || c.toLowerCase().includes('paper') || c.toLowerCase().includes('expense')) || outCategories[0] || 'Ink & Consumables',
        paidToOrReceivedFrom: vendorName || prev.paidToOrReceivedFrom,
        amount: finalAmount,
        billNo: billNoStr,
        title: titleStr
      };
    });
  };

  const autoMatchPurchasesToAmount = (targetAmt, vendorName) => {
    const vName = vendorName || selectedVendor;
    if (!vName) return;
    const numAmt = parseFloat(targetAmt);
    if (!numAmt || numAmt <= 0) return;

    const vendorNameLower = vName.trim().toLowerCase();
    const pendingPurs = (allPurchases || [])
      .filter(p => {
        const name = (p.vendorName || '').trim().toLowerCase();
        const totalAmt = Number(p.totalAmount) || 0;
        const paidAmt = Number(p.paidAmount) || 0;
        const due = p.balanceDue != null ? Number(p.balanceDue) : Math.max(0, totalAmt - paidAmt);
        return name === vendorNameLower && p.paymentStatus !== 'PAID' && due > 0;
      })
      .sort((a, b) => {
        const dateA = a.billDate || a.purchaseDate || a.date || a.createdAt;
        const dateB = b.billDate || b.purchaseDate || b.date || b.createdAt;
        const timeA = dateA ? new Date(dateA).getTime() : 0;
        const timeB = dateB ? new Date(dateB).getTime() : 0;
        if (timeA !== timeB) return timeA - timeB; // Oldest first
        return String(a.purchaseNo || a.billNo || '').localeCompare(String(b.purchaseNo || b.billNo || ''), undefined, { numeric: true });
      });

    if (pendingPurs.length === 0) return;

    let remaining = Math.round(numAmt * 100) / 100;
    const newMap = {};
    const unallocatedPurs = [...pendingPurs];

    while (remaining > 0.001 && unallocatedPurs.length > 0) {
      // 1. Check if any single remaining purchase bill has due exactly equal to remaining
      const exactMatchIdx = unallocatedPurs.findIndex(p => {
        const totalAmt = Number(p.totalAmount) || 0;
        const paidAmt = Number(p.paidAmount) || 0;
        const due = Math.round((p.balanceDue != null ? Number(p.balanceDue) : Math.max(0, totalAmt - paidAmt)) * 100) / 100;
        return Math.abs(due - remaining) < 0.01;
      });

      if (exactMatchIdx !== -1) {
        const matchedPur = unallocatedPurs.splice(exactMatchIdx, 1)[0];
        const purKey = matchedPur.id || matchedPur.purchaseNo;
        const totalAmt = Number(matchedPur.totalAmount) || 0;
        const paidAmt = Number(matchedPur.paidAmount) || 0;
        const due = Math.round((matchedPur.balanceDue != null ? Number(matchedPur.balanceDue) : Math.max(0, totalAmt - paidAmt)) * 100) / 100;
        newMap[purKey] = {
          selected: true,
          payingAmount: due > 0 ? due : totalAmt,
          purchase: matchedPur
        };
        remaining = 0;
        break;
      }

      // 2. Otherwise take the oldest unallocated purchase bill
      const oldestPur = unallocatedPurs.shift();
      const purKey = oldestPur.id || oldestPur.purchaseNo;
      const totalAmt = Number(oldestPur.totalAmount) || 0;
      const paidAmt = Number(oldestPur.paidAmount) || 0;
      const due = Math.round((oldestPur.balanceDue != null ? Number(oldestPur.balanceDue) : Math.max(0, totalAmt - paidAmt)) * 100) / 100;
      if (due <= 0 && totalAmt <= 0) continue;
      const effectiveDue = due > 0 ? due : totalAmt;

      if (remaining >= effectiveDue) {
        newMap[purKey] = {
          selected: true,
          payingAmount: effectiveDue,
          purchase: oldestPur
        };
        remaining = Math.round((remaining - effectiveDue) * 100) / 100;
      } else {
        // Partial allocation for the remaining amount
        newMap[purKey] = {
          selected: true,
          payingAmount: remaining,
          purchase: oldestPur
        };
        remaining = 0;
        break;
      }
    }

    setSelectedPurchasesMap(newMap);
    syncFormWithSelectedPurchases(newMap, vName, numAmt);
  };

  const handleVendorChange = (vendorName) => {
    setSelectedVendor(vendorName);
    if (!vendorName) {
      setSelectedPurchasesMap({});
      setFormVal(prev => ({
        ...prev,
        paidToOrReceivedFrom: '',
        title: 'Vendor Payment',
        billNo: ''
      }));
      return;
    }

    const currentAmount = parseFloat(formVal.amount);
    if (currentAmount > 0) {
      // Auto-match oldest purchases to entered amount immediately
      autoMatchPurchasesToAmount(currentAmount, vendorName);
    } else {
      setSelectedPurchasesMap({});
      setFormVal(prev => ({
        ...prev,
        type: 'OUT', // Stored as Cash OUT
        category: outCategories.find(c => c.toLowerCase().includes('ink') || c.toLowerCase().includes('maintenance') || c.toLowerCase().includes('paper') || c.toLowerCase().includes('expense')) || outCategories[0] || 'Ink & Consumables',
        paidToOrReceivedFrom: vendorName,
        title: `Vendor Payment - ${vendorName}`,
        billNo: ''
      }));
    }
  };

  const handleTogglePurchase = (pur) => {
    const purKey = pur.id || pur.purchaseNo;
    const isCurrentlySelected = !!selectedPurchasesMap[purKey]?.selected;
    const newSelected = !isCurrentlySelected;
    const totalAmt = Number(pur.totalAmount) || 0;
    const paidAmt = Number(pur.paidAmount) || 0;
    const due = pur.balanceDue != null ? Number(pur.balanceDue) : Math.max(0, totalAmt - paidAmt);

    const updatedMap = {
      ...selectedPurchasesMap,
      [purKey]: {
        selected: newSelected,
        payingAmount: newSelected ? (due > 0 ? due : totalAmt) : 0,
        purchase: pur
      }
    };
    if (!newSelected) {
      delete updatedMap[purKey];
    }
    setSelectedPurchasesMap(updatedMap);
    syncFormWithSelectedPurchases(updatedMap, selectedVendor);
  };

  const handlePurchasePayingAmountChange = (pur, val) => {
    const purKey = pur.id || pur.purchaseNo;
    const numVal = Math.max(0, parseFloat(val) || 0);
    const updatedMap = {
      ...selectedPurchasesMap,
      [purKey]: {
        selected: true,
        payingAmount: numVal,
        purchase: pur
      }
    };
    setSelectedPurchasesMap(updatedMap);
    syncFormWithSelectedPurchases(updatedMap, selectedVendor);
  };

  const handleSelectAllPendingPurchases = () => {
    if (!selectedVendor) return;
    const vendorNameLower = selectedVendor.trim().toLowerCase();
    const pendingPurs = (allPurchases || []).filter(p => {
      const vName = (p.vendorName || '').trim().toLowerCase();
      const totalAmt = Number(p.totalAmount) || 0;
      const paidAmt = Number(p.paidAmount) || 0;
      const due = p.balanceDue != null ? Number(p.balanceDue) : Math.max(0, totalAmt - paidAmt);
      return vName === vendorNameLower && p.paymentStatus !== 'PAID' && (due > 0 || totalAmt > 0);
    }).sort((a, b) => {
      const dateA = a.billDate || a.purchaseDate || a.date || a.createdAt;
      const dateB = b.billDate || b.purchaseDate || b.date || b.createdAt;
      const timeA = dateA ? new Date(dateA).getTime() : 0;
      const timeB = dateB ? new Date(dateB).getTime() : 0;
      if (timeA !== timeB) return timeA - timeB; // Oldest first
      return String(a.purchaseNo || a.billNo || '').localeCompare(String(b.purchaseNo || b.billNo || ''), undefined, { numeric: true });
    });

    const newMap = {};
    pendingPurs.forEach(p => {
      const totalAmt = Number(p.totalAmount) || 0;
      const paidAmt = Number(p.paidAmount) || 0;
      const due = p.balanceDue != null ? Number(p.balanceDue) : Math.max(0, totalAmt - paidAmt);
      const purKey = p.id || p.purchaseNo;
      newMap[purKey] = {
        selected: true,
        payingAmount: due > 0 ? due : totalAmt,
        purchase: p
      };
    });
    setSelectedPurchasesMap(newMap);
    syncFormWithSelectedPurchases(newMap, selectedVendor);
  };

  const handleDeselectAllPurchases = () => {
    setSelectedPurchasesMap({});
    syncFormWithSelectedPurchases({}, selectedVendor);
  };

  const handleModeSelect = (mode) => {
    setTransactionMode(mode);
    if (mode === 'PARTY') {
      setFormVal(prev => ({
        ...prev,
        type: 'IN', // STORED AS CASH IN
        category: inCategories.find(c => c.toLowerCase().includes('client') || c.toLowerCase().includes('payment')) || inCategories[0] || 'Client Payment / Advance',
        title: selectedParty ? `Bill Payment - ${selectedParty}` : 'Bill Payment'
      }));
      loadPartiesAndVendors();
    } else if (mode === 'VENDOR') {
      setFormVal(prev => ({
        ...prev,
        type: 'OUT', // STORED AS CASH OUT
        category: outCategories.find(c => c.toLowerCase().includes('ink') || c.toLowerCase().includes('maintenance') || c.toLowerCase().includes('expense')) || outCategories[0] || 'Ink & Consumables',
        title: selectedVendor ? `Vendor Payment - ${selectedVendor}` : 'Vendor Payment'
      }));
      loadPartiesAndVendors();
    } else if (mode === 'IN') {
      setFormVal(prev => ({
        ...prev,
        type: 'IN',
        category: inCategories?.[0] || DEFAULT_IN_CATEGORIES[0]
      }));
    } else if (mode === 'OUT') {
      setFormVal(prev => ({
        ...prev,
        type: 'OUT',
        category: outCategories?.[0] || DEFAULT_OUT_CATEGORIES[0]
      }));
    }
  };

  const fetchExpenses = async () => {
    setLoading(true);
    try {
      const effectiveType = expenseFilters.type && expenseFilters.type.length > 0 ? expenseFilters.type.join(',') : 'All';
      const effectiveCategory = expenseFilters.category && expenseFilters.category.length > 0 ? expenseFilters.category.join(',') : 'All';
      const effectivePaymentMode = expenseFilters.paymentMode && expenseFilters.paymentMode.length > 0 ? expenseFilters.paymentMode.join(',') : undefined;

      const params = {
        companyEntity,
        search,
        type: effectiveType,
        category: effectiveCategory,
        paymentMode: effectivePaymentMode,
        dateStart,
        dateEnd,
        limit: 5000
      };
      const res = await api.getExpenses(params);
      if (res && res.data) {
        setExpenses(Array.isArray(res.data) ? res.data : []);
        setSummary({
          totalIn: res.totalIn || 0,
          totalOut: res.totalOut || 0,
          netBalance: res.netBalance || 0,
          totalVouchers: res.total || (Array.isArray(res.data) ? res.data.length : 0)
        });
        if (res.ledgerSummary) {
          setLedgerBalances(res.ledgerSummary);
        }
      }

      // If ledgerSummary wasn't returned in getExpenses, fetch directly via dedicated endpoint
      if (!res?.ledgerSummary) {
        try {
          const lRes = await api.getLedgerSummary({
            companyEntity,
            dateStart,
            dateEnd
          });
          if (lRes && lRes.cashClosing !== undefined) {
            setLedgerBalances(lRes);
          }
        } catch (e) {
          console.warn('Failed to load standalone ledger summary:', e);
        }
      }
    } catch (err) {
      console.error('Failed to fetch expense records:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreate = async (defaultType = 'OUT', defaultMode = null) => {
    setEditingItem(null);
    setSelectedParty('');
    setSelectedVendor('');
    setSelectedInvoicesMap({});
    setShowAllPartyInvoices(false);
    setPartySearchTerm('');
    setSelectedPurchasesMap({});
    setShowAllVendorPurchases(false);

    const initialMode = defaultMode || (defaultType === 'IN' ? 'IN' : 'OUT');
    setTransactionMode(initialMode);

    const defaultCat = (defaultType === 'IN' || initialMode === 'PARTY') 
      ? (inCategories && inCategories[0] ? inCategories[0] : DEFAULT_IN_CATEGORIES[0]) 
      : (outCategories && outCategories[0] ? outCategories[0] : DEFAULT_OUT_CATEGORIES[0]);

    setFormVal({
      companyEntity,
      voucherNo: 'EXP-...',
      date: formatDateISO(new Date()),
      type: (defaultType === 'IN' || initialMode === 'PARTY') ? 'IN' : 'OUT',
      category: defaultCat,
      title: '',
      amount: '',
      paymentMode: 'Cash',
      bankAccount: 'Cash in Hand',
      paidToOrReceivedFrom: '',
      vendorGstin: '',
      gstRate: 0,
      gstAmount: '',
      itcEligible: false,
      billNo: '',
      description: '',
      receiptUrls: []
    });
    setShowModal(true);
    loadPartiesAndVendors();

    try {
      const numRes = await api.getNextExpenseVoucherNo(companyEntity);
      if (numRes && numRes.nextVoucherNo) {
        setFormVal(prev => ({ ...prev, voucherNo: numRes.nextVoucherNo }));
      } else {
        setFormVal(prev => ({ ...prev, voucherNo: `EXP-${Date.now().toString().slice(-4)}` }));
      }
    } catch (e) {
      console.error('Failed to fetch next voucher number:', e);
      setFormVal(prev => ({ ...prev, voucherNo: `EXP-${Date.now().toString().slice(-4)}` }));
    }
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    let detectedMode = item.type === 'IN' ? 'IN' : 'OUT';
    if (item.entryType === 'contra') {
      detectedMode = 'CONTRA';
      setContraForm({
        contraMode: item.contraDetails?.contraMode || 'bank_to_cash',
        fromAccount: item.contraDetails?.fromAccount || '',
        toAccount: item.contraDetails?.toAccount || 'Cash in Hand',
        debitParty: item.contraDetails?.debitParty || '',
        creditParty: item.contraDetails?.creditParty || '',
        referenceNo: item.contraDetails?.referenceNo || '',
        narration: item.contraDetails?.narration || item.description || ''
      });
    } else if (item.type === 'IN' && (item.category === 'Client Payment / Advance' || item.title?.toLowerCase().includes('bill payment') || item.title?.toLowerCase().includes('party'))) {
      detectedMode = 'PARTY';
    } else if (item.type === 'OUT' && (item.title?.toLowerCase().includes('vendor payment') || item.category?.toLowerCase().includes('vendor'))) {
      detectedMode = 'VENDOR';
    }
    setTransactionMode(detectedMode);
    setSelectedParty(item.paidToOrReceivedFrom || '');
    setSelectedVendor(item.paidToOrReceivedFrom || '');
    setSelectedInvoicesMap({});
    setSelectedPurchasesMap({});
    setShowAllVendorPurchases(false);
    loadPartiesAndVendors();

    const defaultCat = item.type === 'IN' 
      ? (inCategories && inCategories[0] ? inCategories[0] : DEFAULT_IN_CATEGORIES[0]) 
      : (outCategories && outCategories[0] ? outCategories[0] : DEFAULT_OUT_CATEGORIES[0]);

    setFormVal({
      companyEntity: item.companyEntity || companyEntity,
      voucherNo: item.voucherNo || '',
      date: item.date || formatDateISO(new Date()),
      type: item.type || 'OUT',
      category: item.category || defaultCat,
      title: item.title || '',
      amount: item.amount || '',
      paymentMode: item.paymentMode || 'Cash',
      bankAccount: item.bankAccount || (
        item.paymentMode === 'Cash' 
          ? 'Cash in Hand' 
          : (effectiveBanks[0] || ledgerBalances.settings?.bankAccountName || 'Bank Account')
      ),
      paidToOrReceivedFrom: item.paidToOrReceivedFrom || '',
      vendorGstin: item.vendorGstin || '',
      gstRate: Number(item.gstRate) || 0,
      gstAmount: item.gstAmount ? String(item.gstAmount) : '',
      itcEligible: Boolean(item.itcEligible),
      billNo: item.billNo || '',
      description: item.description || '',
      receiptUrls: item.receiptUrls || []
    });
    setShowModal(true);
  };

  const handlePhotoUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    for (let file of files) {
      if (file.name && (file.name.toLowerCase().endsWith('.tif') || file.name.toLowerCase().endsWith('.tiff'))) {
        triggerEliteAlert('TIFF images are not supported. Please upload JPG, PNG, or WEBP.');
        return;
      }
    }

    setUploading(true);
    const uploadedUrls = [...(formVal.receiptUrls || [])];

    for (let file of files) {
      if (!file.type.startsWith('image/')) continue;
      try {
        const options = { maxSizeMB: 1.5, maxWidthOrHeight: 2048, useWebWorker: true };
        const compressedFile = await imageCompression(file, options);
        const formData = new FormData();
        formData.append('image', compressedFile, file.name);

        const uploadRes = await api.uploadImage(formData);
        if (uploadRes && (uploadRes.url || uploadRes.imageUrl)) {
          uploadedUrls.push(uploadRes.url || uploadRes.imageUrl);
        }
      } catch (err) {
        console.error('Image compression/upload failed:', err);
      }
    }

    setFormVal(prev => ({ ...prev, receiptUrls: uploadedUrls }));
    setUploading(false);
  };

  const handleRemovePhoto = (idx) => {
    setFormVal(prev => ({
      ...prev,
      receiptUrls: (prev.receiptUrls || []).filter((_, i) => i !== idx)
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const isContraSubmit = transactionMode === 'CONTRA';
    if (!isContraSubmit && !formVal.title.trim()) {
      triggerEliteAlert('Please enter Title / Purpose of this transaction.');
      return;
    }
    if (!formVal.amount || isNaN(formVal.amount) || Number(formVal.amount) <= 0) {
      triggerEliteAlert('Please enter a valid positive Amount (₹).');
      return;
    }

    setSaving(true);
    try {
      const effectiveType = (transactionMode === 'PARTY' || formVal.type === 'IN') ? 'IN' : 'OUT';
      const contraTitle = isContraSubmit
        ? (formVal.title.trim() || (contraForm.contraMode === 'party_offset'
            ? `Contra: Dr. ${contraForm.debitParty || 'Party'} ⇄ Cr. ${contraForm.creditParty || 'Party'}`
            : `Contra: ${contraForm.fromAccount || 'Source'} → ${contraForm.toAccount || 'Target'}`))
        : formVal.title;
      const payload = {
        ...formVal,
        title: contraTitle,
        entryType: isContraSubmit ? 'contra' : 'general',
        contraDetails: isContraSubmit ? contraForm : undefined,
        category: isContraSubmit ? 'Contra Entry' : formVal.category,
        paymentMode: isContraSubmit ? 'Contra' : formVal.paymentMode,
        type: effectiveType,
        amount: Number(formVal.amount)
      };

      if (editingItem) {
        const res = await api.updateExpense(editingItem._id, payload);
        if (res?.requiresApproval) {
          setShowModal(false);
          triggerEliteAlert('⏳ Sent for Admin Approval — expense edit will apply once approved.');
          fetchExpenses();
          return;
        }
        triggerEliteAlert('✨ Expense entry updated successfully!');
      } else {
        await api.createExpense(payload);
      }

      // If Party mode with selected invoices, apply payments to each selected invoice in Billing system
      if (transactionMode === 'PARTY') {
        const selectedEntries = Object.values(selectedInvoicesMap).filter(
          e => e && e.selected && Number(e.payingAmount) > 0
        );
        if (selectedEntries.length > 0) {
          let updatedCount = 0;
          for (const entry of selectedEntries) {
            try {
              await api.recordInvoicePayment(entry.invoice._id, {
                amount: Number(entry.payingAmount),
                method: formVal.paymentMode || 'Cash',
                referenceNo: formVal.voucherNo,
                notes: `Payment received via Cash IN Voucher #${formVal.voucherNo}`
              });
              updatedCount++;
            } catch (payErr) {
              console.error(`Failed to record payment for invoice ${entry.invoice?.invoiceNo}:`, payErr);
            }
          }
          triggerGlobalDataRefresh('billing');
          triggerEliteAlert(`✨ Transaction saved as Cash IN and payment applied to ${updatedCount} invoice(s)!`);
        } else if (!editingItem) {
          triggerEliteAlert('✨ Transaction logged as Cash IN successfully!');
        }
      } else if (transactionMode === 'VENDOR') {
        const selectedEntries = Object.values(selectedPurchasesMap).filter(
          e => e && e.selected && Number(e.payingAmount) > 0
        );
        if (selectedEntries.length > 0) {
          try {
            const pKeys = [];
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              if (k && k.startsWith('elite_purchases_')) pKeys.push(k);
            }
            if (pKeys.length === 0) {
              pKeys.push(`elite_purchases_${companyEntity || 'edp'}`);
            }

            let updatedCount = 0;
            pKeys.forEach(k => {
              try {
                const raw = localStorage.getItem(k);
                if (raw) {
                  let arr = JSON.parse(raw);
                  if (Array.isArray(arr)) {
                    let changed = false;
                    arr = arr.map(p => {
                      const purKey = p.id || p.purchaseNo;
                      const entry = selectedPurchasesMap[purKey];
                      if (entry && entry.selected && Number(entry.payingAmount) > 0) {
                        const paying = Number(entry.payingAmount);
                        const prevPaid = Number(p.paidAmount) || 0;
                        const total = Number(p.totalAmount) || 0;
                        const newPaid = prevPaid + paying;
                        const newDue = Math.max(0, total - newPaid);
                        changed = true;
                        updatedCount++;
                        return {
                          ...p,
                          paidAmount: Number(newPaid.toFixed(2)),
                          balanceDue: Number(newDue.toFixed(2)),
                          paymentStatus: newDue <= 0 ? 'PAID' : (newPaid > 0 ? 'PARTIAL' : 'UNPAID'),
                          lastPaymentDate: formVal.date,
                          lastPaymentVoucher: formVal.voucherNo
                        };
                      }
                      return p;
                    });
                    if (changed) {
                      localStorage.setItem(k, JSON.stringify(arr));
                    }
                  }
                }
              } catch (e) {}
            });

            window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: 'billing' }));
            triggerGlobalDataRefresh('billing');
            triggerEliteAlert(`✨ Transaction saved as Cash OUT and payment applied to ${selectedEntries.length} purchase bill(s)!`);
          } catch (pErr) {
            console.error('Failed to update purchase records:', pErr);
          }
        } else if (!editingItem) {
          triggerEliteAlert('✨ Transaction logged as Cash OUT successfully!');
        }
      } else if (!editingItem) {
        triggerEliteAlert('✨ Transaction logged successfully!');
      }

      setShowModal(false);
      triggerGlobalDataRefresh('expenses');
      fetchExpenses();
    } catch (err) {
      console.error('Failed to save expense entry:', err);
      triggerEliteAlert(`Failed to save expense record: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id, voucherNo) => {
    const confirmDelete = await triggerEliteConfirm(
      `Are you sure you want to delete expense record ${voucherNo}? This action cannot be undone.`
    );
    if (!confirmDelete) return;

    try {
      const res = await api.deleteExpense(id);
      if (res?.requiresApproval) {
        triggerEliteAlert('⏳ Delete request sent for Admin Approval.');
      } else {
        triggerEliteAlert('Expense record deleted successfully.');
      }
      triggerGlobalDataRefresh('expenses');
      fetchExpenses();
    } catch (err) {
      console.error('Failed to delete expense record:', err);
      triggerEliteAlert(`Failed to delete expense entry: ${err.message || 'Server error'}`);
    }
  };

  const exportToPDF = () => {
    if (!expenses.length) {
      triggerEliteAlert('No expense records available for the selected filters to export.');
      return;
    }

    const printWin = window.open('', '_blank');
    if (!printWin) {
      triggerEliteAlert('Please allow popups in your browser to view and download the PDF report.');
      return;
    }

    // Compute PDF summary strictly from current filtered expenses
    const pdfTotalIn = expenses.filter(e => e.type === 'IN').reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const pdfTotalOut = expenses.filter(e => e.type === 'OUT').reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const pdfNetBalance = pdfTotalIn - pdfTotalOut;

    const typeLabel = (expenseFilters.type && expenseFilters.type.length > 0)
      ? expenseFilters.type.join(', ')
      : 'All Ledger (IN & OUT)';

    const categoryLabel = (expenseFilters.category && expenseFilters.category.length > 0)
      ? expenseFilters.category.join(', ')
      : 'All Categories';

    const paymentModeLabel = (expenseFilters.paymentMode && expenseFilters.paymentMode.length > 0)
      ? expenseFilters.paymentMode.join(', ')
      : 'All Modes';

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Department Expense Ledger Report - Elite Digital Prints</title>
        <style>
          body { font-family: 'Helvetica Neue', Arial, sans-serif; padding: 25px; color: #1e293b; background: #fff; margin: 0; }
          .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0284c7; padding-bottom: 12px; margin-bottom: 20px; }
          .company-title { font-size: 20px; font-weight: 900; color: #0f172a; letter-spacing: 0.5px; }
          .report-title { font-size: 13px; font-weight: 700; color: #0284c7; text-transform: uppercase; margin-top: 4px; }
          .meta-info { font-size: 11px; color: #475569; text-align: right; line-height: 1.5; }
          
          .summary-cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 22px; }
          .card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 14px; }
          .card-label { font-size: 10px; font-weight: 800; color: #64748b; text-transform: uppercase; }
          .card-val { font-size: 16px; font-weight: 900; margin-top: 3px; }
          .in-val { color: #059669; }
          .out-val { color: #dc2626; }
          .bal-val { color: #0284c7; }

          table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 11px; }
          th { background: #0f172a; color: #fff; text-transform: uppercase; font-size: 10px; font-weight: 800; padding: 8px 10px; text-align: left; }
          td { padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #334155; }
          tr:nth-child(even) { background: #f8fafc; }
          .badge-in { background: #d1fae5; color: #065f46; font-weight: 800; padding: 2px 6px; border-radius: 4px; font-size: 9px; }
          .badge-out { background: #fee2e2; color: #991b1b; font-weight: 800; padding: 2px 6px; border-radius: 4px; font-size: 9px; }
          .amt-in { color: #059669; font-weight: 800; text-align: right; }
          .amt-out { color: #dc2626; font-weight: 800; text-align: right; }
          
          .footer { margin-top: 25px; padding-top: 10px; border-top: 1px solid #e2e8f0; font-size: 10px; color: #94a3b8; display: flex; justify-content: space-between; }
          @media print {
            body { padding: 0; }
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <div class="company-title">${(companyEntity || 'ELITE DIGITAL PRINTS').toUpperCase()}</div>
            <div class="report-title">DEPARTMENT EXPENSE & CASH LEDGER REPORT</div>
          </div>
          <div class="meta-info">
            <div><strong>Date Range:</strong> ${activeRange.labelText}</div>
            <div><strong>Ledger Filter:</strong> ${typeLabel}</div>
            <div><strong>Category:</strong> ${categoryLabel}</div>
            <div><strong>Payment Mode:</strong> ${paymentModeLabel}</div>
            ${search ? `<div><strong>Search Filter:</strong> "${search}"</div>` : ''}
            <div><strong>Generated On:</strong> ${new Date().toLocaleString('en-IN')}</div>
          </div>
        </div>

        <div class="summary-cards">
          <div class="card">
            <div class="card-label">Filtered Cash IN</div>
            <div class="card-val in-val">₹${pdfTotalIn.toLocaleString('en-IN')}</div>
          </div>
          <div class="card">
            <div class="card-label">Filtered Cash OUT</div>
            <div class="card-val out-val">₹${pdfTotalOut.toLocaleString('en-IN')}</div>
          </div>
          <div class="card">
            <div class="card-label">Filtered Balance</div>
            <div class="card-val bal-val">₹${pdfNetBalance.toLocaleString('en-IN')}</div>
          </div>
          <div class="card">
            <div class="card-label">Total Records</div>
            <div class="card-val">${expenses.length}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>Voucher No</th>
              <th>Date</th>
              <th>Type</th>
              <th>Title / Purpose</th>
              <th>Category</th>
              <th>Payment Mode</th>
              <th>Paid To / Received From</th>
              <th style="text-align: right;">Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${expenses.map(e => {
              const isIN = e.type === 'IN';
              return `
                <tr>
                  <td><strong>${e.voucherNo || ''}</strong></td>
                  <td>${formatDateDDMMYYYY(e.date, '')}</td>
                  <td><span class="${isIN ? 'badge-in' : 'badge-out'}">${isIN ? 'IN' : 'OUT'}</span></td>
                  <td>${e.title || ''}${e.billNo ? `<br><small style="color:#64748b">Bill: ${e.billNo}</small>` : ''}</td>
                  <td>${e.category || ''}</td>
                  <td>${e.paymentMode || 'Cash'}</td>
                  <td>${e.paidToOrReceivedFrom || '-'}</td>
                  <td class="${isIN ? 'amt-in' : 'amt-out'}">${isIN ? '+' : '-'} ₹${(e.amount || 0).toLocaleString('en-IN')}</td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <div class="footer">
          <div>Elite Edition ERP System &bull; Confidential Department Ledger</div>
          <div>Report Generated (${expenses.length} records)</div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `;

    printWin.document.open();
    printWin.document.write(htmlContent);
    printWin.document.close();
  };

  const currentUser = api.getCurrentUser();
  const perms = currentUser?.permissions || [];
  const isAdmin = !currentUser || 
    currentUser.role === 'admin' || 
    currentUser.role === 'super_admin' || 
    currentUser.role === 'main_admin' || 
    currentUser.isAdmin === true || 
    currentUser.isMainAdmin === true ||
    perms.includes('*') ||
    isLocalhost;

  const canViewDashboard = isAdmin || perms.includes('expense_dashboard') || perms.includes('jobcards');
  const canCreateExpense = isAdmin || perms.includes('expense_create') || perms.includes('jobcards');

  const categories = formVal.type === 'IN' ? inCategories : outCategories;

  const expenseFilterCategories = React.useMemo(() => [
    {
      id: 'type',
      label: 'Ledger Type',
      name: 'Ledger Type',
      multi: true,
      options: [
        { value: 'IN', label: '🟢 Cash IN (Receipt)' },
        { value: 'OUT', label: '🔴 Cash OUT (Expense)' }
      ]
    },
    {
      id: 'category',
      label: 'Category',
      name: 'Category',
      multi: true,
      options: [
        ...inCategories.map(c => ({ value: c, label: `🟢 ${c}` })),
        ...outCategories.map(c => ({ value: c, label: `🔴 ${c}` }))
      ]
    },
    {
      id: 'paymentMode',
      label: 'Payment Mode',
      name: 'Payment Mode',
      multi: true,
      options: (paymentModes || []).map(m => ({ value: m, label: m }))
    }
  ], [inCategories, outCategories, paymentModes]);

  // Calculate Cash IN vs Bank IN & Cash OUT vs Bank OUT breakdowns
  const cashInAmount = expenses
    .filter(e => e.type === 'IN' && (e.paymentMode || '').toLowerCase() === 'cash')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const bankInAmount = expenses
    .filter(e => e.type === 'IN' && (e.paymentMode || '').toLowerCase() !== 'cash')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const cashOutAmount = expenses
    .filter(e => e.type === 'OUT' && (e.paymentMode || '').toLowerCase() === 'cash')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const bankOutAmount = expenses
    .filter(e => e.type === 'OUT' && (e.paymentMode || '').toLowerCase() !== 'cash')
    .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);

  const sortedExpenses = useMemo(() => {
    if (!Array.isArray(expenses)) return [];
    const entryFiltered = entryTypeFilter === 'all'
      ? expenses
      : entryTypeFilter === 'contra'
        ? expenses.filter((e) => e.entryType === 'contra')
        : expenses.filter((e) => e.entryType !== 'contra');
    if (!expenseSortState.columnKey || !expenseSortState.order) return entryFiltered;
    const { columnKey, order } = expenseSortState;
    const mult = order === 'asc' ? 1 : -1;
    return [...entryFiltered].sort((a, b) => {
      let valA = a[columnKey];
      let valB = b[columnKey];
      if (columnKey === 'amount') {
        const diff = ((Number(valA) || 0) - (Number(valB) || 0)) * mult;
        if (diff !== 0) return diff;
      }
      if (columnKey === 'date') {
        const parseExpTime = (v) => {
          if (!v) return 0;
          const str = String(v).trim();
          const dmy = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
          if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
          const t = new Date(str).getTime();
          return Number.isFinite(t) ? t : 0;
        };
        const timeA = parseExpTime(valA);
        const timeB = parseExpTime(valB);
        if (timeA !== timeB) return (timeA - timeB) * mult;
        // Deterministic tie-breaker for same-day expenses: voucher number then createdAt
        const vDiff = String(a.voucherNo || '').localeCompare(String(b.voucherNo || ''), undefined, { numeric: true });
        if (vDiff !== 0) return vDiff * mult;
        return (new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()) * mult;
      }
      if (columnKey === 'voucherNo') {
        return String(valA || '').localeCompare(String(valB || ''), undefined, { numeric: true }) * mult;
      }
      return String(valA || '').localeCompare(String(valB || '')) * mult;
    });
  }, [expenses, expenseSortState, entryTypeFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
      {!embedded && (
        <>
          {/* ── TIER 1: CLEAN HEADER (No Extra Text, Quick Action on Right) ── */}
          <div className="glass-screen-header">
            <div className="glass-title-capsule">
              <div className="glass-title-icon" style={{ background: 'linear-gradient(135deg, #10b981, #059669)' }}>
                <Wallet size={16} color="#ffffff" />
              </div>
              <span className="glass-screen-title">Expenses &amp; Ledger</span>
              <EntityBrandBadge entityId={companyEntity} />
            </div>

            <div className="ent-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <QuickActionMenu />
            </div>
          </div>

          {/* ── TIER 2: SUB-SCREEN BUTTONS BAR (Under Header) ── */}
          <div className="glass-subtabs-bar">
            {[
              { id: 'ALL', label: `All Vouchers (${expenses.length})` },
              { id: 'CASH', label: 'Cash in Hand' },
              ...effectiveBanks.map(b => ({ id: b, label: b }))
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                className={`glass-subtab-btn ${selectedBank === tab.id ? 'active' : ''}`}
                onClick={() => setSelectedBank(tab.id)}
              >
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </>
      )}

      {canViewDashboard ? (
        <>
          {/* Summary KPI Cards - Horizontally Scrollable Ledger Cards Row */}
          {/* ── Structured Balance Cards Header with Left/Right Scroll Controls ── */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.15rem', padding: '0 2px', maxWidth: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap', minWidth: 0, maxWidth: '100%' }}>
              <span style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted, #64748b)' }}>
                Financial Ledgers &amp; Bank Accounts
              </span>
              <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', background: 'rgba(99,102,241,0.08)', color: '#6366f1', border: '1px solid rgba(99,102,241,0.2)', maxWidth: '100%', overflowWrap: 'anywhere' }}>
                Cash in Hand{effectiveBanks.length > 0 ? ` • ${effectiveBanks.join(' • ')}` : ''}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap', maxWidth: '100%' }}>
              <button
                type="button"
                onClick={() => {
                  loadLedgerSettings();
                  setShowSettingsModal(true);
                }}
                className="glass-button"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.28rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(255,255,255,0.18)',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#ffffff',
                  cursor: 'pointer'
                }}
                title="Configure Initial Opening Balances & Bank Accounts"
              >
                <Settings size={13} color="#93c5fd" />
                <span>Setup Openings &amp; Banks</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  loadLedgerSettings();
                  setShowSettingsModal(true);
                }}
                className="glass-button"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  padding: '0.28rem 0.65rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(56,189,248,0.35)',
                  background: 'rgba(56,189,248,0.12)',
                  color: '#38bdf8',
                  cursor: 'pointer'
                }}
                title="Add New Bank Account"
              >
                <Plus size={13} />
                <span>+ Add Bank</span>
              </button>

              <div style={{ display: 'flex', gap: '2px', background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.14)', borderRadius: '8px', padding: '2px' }}>
                <button
                  type="button"
                  onClick={() => scrollLedger('left')}
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '6px',
                    border: 'none',
                    background: 'transparent',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'background 0.15s ease'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.12)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  title="Scroll Left"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  onClick={() => scrollLedger('right')}
                  style={{
                    width: 26,
                    height: 26,
                    borderRadius: '6px',
                    border: 'none',
                    background: 'transparent',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transition: 'background 0.15s ease'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.12)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                  title="Scroll Right"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>

          {/* Negative Cash / Bank Overdraft Warning Banner (C-048) */}
          {(() => {
            const negCash = Number(ledgerBalances.cashClosing || 0) < -0.01;
            const negBanks = effectiveBanks.filter(b => Number(ledgerBalances.banks?.[b]?.bankClosing || 0) < -0.01);
            if (!negCash && negBanks.length === 0) return null;
            return (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  padding: '0.55rem 0.9rem',
                  borderRadius: '10px',
                  background: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.38)',
                  color: '#fca5a5',
                  fontSize: '0.78rem',
                  fontWeight: 700
                }}
              >
                <span>
                  ⚠️ Negative Closing Balance Alert:
                  {negCash ? ` Cash in Hand is ₹${Number(ledgerBalances.cashClosing).toLocaleString('en-IN', { minimumFractionDigits: 2 })}` : ''}
                  {negCash && negBanks.length > 0 ? ' • ' : ''}
                  {negBanks.length > 0 ? `Overdrawn Bank(s): ${negBanks.map(b => `${b} (₹${Number(ledgerBalances.banks[b].bankClosing).toLocaleString('en-IN', { minimumFractionDigits: 2 })})`).join(', ')}` : ''}
                  {' — verify Opening Balances or missing Cash IN / Contra receipts.'}
                </span>
                <button
                  type="button"
                  onClick={() => { loadLedgerSettings(); setShowSettingsModal(true); }}
                  style={{
                    padding: '3px 10px',
                    borderRadius: '6px',
                    border: '1px solid rgba(248, 113, 113, 0.5)',
                    background: 'rgba(239, 68, 68, 0.25)',
                    color: '#ffffff',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    cursor: 'pointer'
                  }}
                >
                  Review Openings
                </button>
              </div>
            );
          })()}

          {/* ── Horizontally Scrollable Ledger Cards Container (2 Cards per Page / View) ── */}
          <div
            ref={ledgerScrollRef}
            className="horizontal-scroll-container ledger-cards-scroll-track"
            style={{
              display: 'flex',
              gap: '1rem',
              overflowX: 'auto',
              overflowY: 'hidden',
              paddingBottom: '8px',
              marginBottom: '0.25rem',
              scrollSnapType: 'x mandatory',
              WebkitOverflowScrolling: 'touch',
              scrollbarWidth: 'none',
              msOverflowStyle: 'none'
            }}
          >
            {/* 1. Cash in Hand Ledger */}
            <div
              className="glass-panel ledger-bank-card"
              style={{
                flex: '0 0 calc(50% - 0.5rem)',
                width: 'calc(50% - 0.5rem)',
                minWidth: '460px',
                padding: '0.95rem 1.15rem',
                borderRadius: '14px',
                border: '1px solid var(--border-light, #e2e8f0)',
                background: 'var(--bg-card, #ffffff)',
                boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                scrollSnapAlign: 'start',
                boxSizing: 'border-box'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-light, #f1f5f9)', paddingBottom: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <div style={{ width: 34, height: 34, borderRadius: '10px', background: '#ecfdf5', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#059669', border: '1px solid #a7f3d0' }}>
                    <Wallet size={18} />
                  </div>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <h4 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-primary, #0f172a)' }}>
                        Cash in Hand Ledger
                      </h4>
                      <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', background: Number(ledgerBalances.cashOpening || 0) < 0 ? 'rgba(248, 113, 113, 0.14)' : '#f1f5f9', color: Number(ledgerBalances.cashOpening || 0) < 0 ? '#f87171' : '#475569', border: Number(ledgerBalances.cashOpening || 0) < 0 ? '1px solid rgba(248, 113, 113, 0.35)' : '1px solid #e2e8f0' }}>
                        Opening: {formatLedgerINR(ledgerBalances.cashOpening)}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted, #94a3b8)', fontWeight: 500 }}>
                      Physical Cash Flow &amp; Petty Cash Movement
                    </span>
                  </div>
                </div>
              </div>

              {/* 4 Metrics Horizontal Track (Opening, Cash IN, Cash OUT, Closing) */}
              <div className="glass-scroll-track" style={{ gap: '0.45rem', paddingBottom: '4px' }}>
                {/* 1. Opening */}
                <div style={{ padding: '0.55rem 0.5rem', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0, overflow: 'hidden' }}>
                  <span style={{ fontSize: '0.66rem', fontWeight: 800, color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
                    Opening
                  </span>
                  <div style={{ fontSize: 'clamp(0.7rem, 0.85vw, 0.84rem)', fontWeight: 900, color: Number(ledgerBalances.cashOpening || 0) < 0 ? '#fca5a5' : '#ffffff', margin: '4px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} title={formatLedgerINR(ledgerBalances.cashOpening)}>
                    {formatLedgerINR(ledgerBalances.cashOpening)}
                  </div>
                  <span style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.5)', whiteSpace: 'nowrap' }}>Pre-Period Bal</span>
                </div>

                {/* 2. Cash IN */}
                <div style={{ padding: '0.55rem 0.5rem', borderRadius: '10px', background: 'rgba(52, 211, 153, 0.14)', border: '1px solid rgba(52, 211, 153, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
                      Cash IN
                    </span>
                    <TrendingUp size={13} color="#34d399" />
                  </div>
                  <div style={{ fontSize: 'clamp(0.7rem, 0.85vw, 0.84rem)', fontWeight: 900, color: '#34d399', margin: '4px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} title={formatLedgerINR(ledgerBalances.cashIn, { showPlus: true })}>
                    {formatLedgerINR(ledgerBalances.cashIn, { showPlus: true })}
                  </div>
                  <span style={{ fontSize: '0.62rem', color: '#6ee7b7', fontWeight: 600, whiteSpace: 'nowrap' }}>Receipts</span>
                </div>

                {/* 3. Cash OUT */}
                <div style={{ padding: '0.55rem 0.5rem', borderRadius: '10px', background: 'rgba(248, 113, 113, 0.14)', border: '1px solid rgba(248, 113, 113, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0, overflow: 'hidden' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#f87171', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
                      Cash OUT
                    </span>
                    <TrendingDown size={13} color="#f87171" />
                  </div>
                  <div style={{ fontSize: 'clamp(0.7rem, 0.85vw, 0.84rem)', fontWeight: 900, color: '#f87171', margin: '4px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} title={`-${formatLedgerINR(Math.abs(Number(ledgerBalances.cashExpense || 0)))}`}>
                    -{formatLedgerINR(Math.abs(Number(ledgerBalances.cashExpense || 0)))}
                  </div>
                  <span style={{ fontSize: '0.62rem', color: '#fca5a5', fontWeight: 600, whiteSpace: 'nowrap' }}>Outflows</span>
                </div>

                {/* 4. Closing */}
                <div style={{
                  padding: '0.55rem 0.5rem',
                  borderRadius: '10px',
                  background: Number(ledgerBalances.cashClosing || 0) >= 0 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(248, 113, 113, 0.14)',
                  border: Number(ledgerBalances.cashClosing || 0) >= 0 ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(248, 113, 113, 0.35)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  minWidth: 0,
                  overflow: 'hidden'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: '0.66rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.03em', color: Number(ledgerBalances.cashClosing || 0) >= 0 ? '#38bdf8' : '#f87171', whiteSpace: 'nowrap' }}>
                      Closing
                    </span>
                    <Wallet size={13} color={Number(ledgerBalances.cashClosing || 0) >= 0 ? '#38bdf8' : '#f87171'} />
                  </div>
                  <div style={{ fontSize: 'clamp(0.7rem, 0.85vw, 0.84rem)', fontWeight: 900, color: Number(ledgerBalances.cashClosing || 0) >= 0 ? '#38bdf8' : '#f87171', margin: '4px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} title={formatLedgerINR(ledgerBalances.cashClosing)}>
                    {formatLedgerINR(ledgerBalances.cashClosing)}
                  </div>
                  <span style={{ fontSize: '0.62rem', fontWeight: 700, color: Number(ledgerBalances.cashClosing || 0) >= 0 ? '#7dd3fc' : '#fca5a5', whiteSpace: 'nowrap' }}>Net Cash</span>
                </div>
              </div>
            </div>

            {/* Dynamic Company Bank Ledger Cards */}
            {effectiveBanks.map((bName, bIdx) => {
              const bData = ledgerBalances.banks?.[bName] || {
                name: bName,
                opening: Number(settingsForm.bankOpenings?.[bName] || 0),
                bankIn: 0,
                bankExpense: 0,
                bankClosing: Number(settingsForm.bankOpenings?.[bName] || 0)
              };
              const palette = getBankPalette(bName, bIdx);
              const isPositive = Number(bData.bankClosing || 0) >= 0;

              return (
                <div
                  key={bName}
                  className="glass-panel ledger-bank-card"
                  style={{
                    flex: '0 0 calc(50% - 0.5rem)',
                    width: 'calc(50% - 0.5rem)',
                    minWidth: '460px',
                    padding: '0.95rem 1.15rem',
                    borderRadius: '14px',
                    border: '1px solid var(--border-light, #e2e8f0)',
                    background: 'var(--bg-card, #ffffff)',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.75rem',
                    scrollSnapAlign: 'start',
                    boxSizing: 'border-box'
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-light, #f1f5f9)', paddingBottom: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                      <div style={{ width: 34, height: 34, borderRadius: '10px', background: palette.lightBg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: palette.text, border: `1px solid ${palette.border}30` }}>
                        <Landmark size={18} />
                      </div>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <h4 style={{ margin: 0, fontSize: '0.84rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-primary, #0f172a)' }}>
                            {bName} Ledger
                          </h4>
                          <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: '12px', background: Number(bData.opening || 0) < 0 ? 'rgba(248, 113, 113, 0.14)' : '#f1f5f9', color: Number(bData.opening || 0) < 0 ? '#f87171' : '#475569', border: Number(bData.opening || 0) < 0 ? '1px solid rgba(248, 113, 113, 0.35)' : '1px solid #e2e8f0' }}>
                            Opening: {formatLedgerINR(bData.opening)}
                          </span>
                        </div>
                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted, #94a3b8)', fontWeight: 500 }}>
                          NEFT / RTGS / UPI / Settlements ({bName})
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 4 Metrics Horizontal Track (Opening, Cash IN, Cash OUT, Closing) */}
                  <div className="glass-scroll-track" style={{ gap: '0.45rem', paddingBottom: '4px' }}>
                    {/* 1. Opening */}
                    <div style={{ padding: '0.55rem 0.5rem', borderRadius: '10px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0, overflow: 'hidden' }}>
                      <span style={{ fontSize: '0.66rem', fontWeight: 800, color: 'rgba(255,255,255,0.7)', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
                        Opening
                      </span>
                      <div style={{ fontSize: 'clamp(0.7rem, 0.85vw, 0.84rem)', fontWeight: 900, color: Number(bData.opening || 0) < 0 ? '#fca5a5' : '#ffffff', margin: '4px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} title={formatLedgerINR(bData.opening)}>
                        {formatLedgerINR(bData.opening)}
                      </div>
                      <span style={{ fontSize: '0.62rem', color: 'rgba(255,255,255,0.5)', whiteSpace: 'nowrap' }}>Pre-Period Bal</span>
                    </div>

                    {/* 2. Cash IN */}
                    <div style={{ padding: '0.55rem 0.5rem', borderRadius: '10px', background: 'rgba(52, 211, 153, 0.14)', border: '1px solid rgba(52, 211, 153, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0, overflow: 'hidden' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
                          Cash IN
                        </span>
                        <TrendingUp size={13} color="#34d399" />
                      </div>
                      <div style={{ fontSize: 'clamp(0.7rem, 0.85vw, 0.84rem)', fontWeight: 900, color: '#34d399', margin: '4px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} title={formatLedgerINR(bData.bankIn, { showPlus: true })}>
                        {formatLedgerINR(bData.bankIn, { showPlus: true })}
                      </div>
                      <span style={{ fontSize: '0.62rem', color: '#6ee7b7', fontWeight: 600, whiteSpace: 'nowrap' }}>Deposits</span>
                    </div>

                    {/* 3. Cash OUT */}
                    <div style={{ padding: '0.55rem 0.5rem', borderRadius: '10px', background: 'rgba(248, 113, 113, 0.14)', border: '1px solid rgba(248, 113, 113, 0.35)', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minWidth: 0, overflow: 'hidden' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.66rem', fontWeight: 800, color: '#f87171', textTransform: 'uppercase', letterSpacing: '0.03em', whiteSpace: 'nowrap' }}>
                          Cash OUT
                        </span>
                        <TrendingDown size={13} color="#f87171" />
                      </div>
                      <div style={{ fontSize: 'clamp(0.7rem, 0.85vw, 0.84rem)', fontWeight: 900, color: '#f87171', margin: '4px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} title={`-${formatLedgerINR(Math.abs(Number(bData.bankExpense || 0)))}`}>
                        -{formatLedgerINR(Math.abs(Number(bData.bankExpense || 0)))}
                      </div>
                      <span style={{ fontSize: '0.62rem', color: '#fca5a5', fontWeight: 600, whiteSpace: 'nowrap' }}>Transfers</span>
                    </div>

                    {/* 4. Closing */}
                    <div style={{
                      padding: '0.55rem 0.5rem',
                      borderRadius: '10px',
                      background: isPositive ? 'rgba(56, 189, 248, 0.14)' : 'rgba(248, 113, 113, 0.14)',
                      border: isPositive ? '1px solid rgba(56, 189, 248, 0.35)' : '1px solid rgba(248, 113, 113, 0.35)',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      minWidth: 0,
                      overflow: 'hidden'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: '0.66rem', fontWeight: 900, textTransform: 'uppercase', letterSpacing: '0.03em', color: isPositive ? '#38bdf8' : '#f87171', whiteSpace: 'nowrap' }}>
                          Closing
                        </span>
                        <Landmark size={13} color={isPositive ? '#38bdf8' : '#f87171'} />
                      </div>
                      <div style={{ fontSize: 'clamp(0.7rem, 0.85vw, 0.84rem)', fontWeight: 900, color: isPositive ? '#38bdf8' : '#f87171', margin: '4px 0 2px 0', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontVariantNumeric: 'tabular-nums', letterSpacing: '-0.02em' }} title={formatLedgerINR(bData.bankClosing)}>
                        {formatLedgerINR(bData.bankClosing)}
                      </div>
                      <span style={{ fontSize: '0.62rem', fontWeight: 700, color: isPositive ? '#7dd3fc' : '#fca5a5', whiteSpace: 'nowrap' }}>
                        Net {bName}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* If company has no bank accounts yet */}
            {effectiveBanks.length === 0 && (
              <div
                className="glass-panel ledger-bank-card"
                style={{
                  flex: '0 0 calc(50% - 0.5rem)',
                  width: 'calc(50% - 0.5rem)',
                  minWidth: '460px',
                  padding: '1.25rem',
                  borderRadius: '14px',
                  border: '1.5px dashed var(--border-light, #e2e8f0)',
                  background: 'var(--bg-card, #ffffff)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  gap: '0.6rem'
                }}
              >
                <div style={{ width: 44, height: 44, borderRadius: '12px', background: 'rgba(2,132,199,0.08)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#0284c7' }}>
                  <Landmark size={24} />
                </div>
                <div>
                  <h4 style={{ margin: 0, fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    No Bank Accounts Configured for {companyEntity}
                  </h4>
                  <p style={{ margin: '4px 0 0 0', fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    Add your company's bank accounts to track deposits, transfers, and real-time ledger balances.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    loadLedgerSettings();
                    setShowSettingsModal(true);
                  }}
                  className="btn-primary"
                  style={{ fontSize: '0.75rem', padding: '0.35rem 0.9rem', borderRadius: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}
                >
                  <Plus size={14} />
                  <span>Configure Bank Accounts</span>
                </button>
              </div>
            )}
          </div>

          {/* Toolbar & Filters */}
          <div className="glass-panel" style={{ padding: '0.5rem 0.85rem', overflow: 'visible', position: 'relative', zIndex: 100 }}>
            <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', flexWrap: 'wrap' }}>
              {/* Search Bar */}
              <div style={{ position: 'relative', flex: '1 1 160px' }}>
                <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search Voucher, Title, Category, Vendor, Bill No..."
                  style={{ paddingLeft: 28, paddingRight: 8, paddingTop: 4, paddingBottom: 4, width: '100%', fontSize: '0.78rem', height: '32px', boxSizing: 'border-box' }}
                />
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

              {/* Unified Filters Popover */}
              <UnifiedFilterPopover
                categories={expenseFilterCategories}
                activeFilters={expenseFilters}
                onChange={setExpenseFilters}
                placeholder="Filters"
              />

              {/* PDF Download Button (Icon with tooltip) */}
              <button
                type="button"
                onClick={exportToPDF}
                className="glass-button"
                style={{ padding: '0.25rem 0.65rem', height: '32px', width: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '6px' }}
                title="Download Filtered Ledger PDF"
              >
                <FileText size={15} color="#38bdf8" />
              </button>

              {/* Segmented View Mode Toggle (Table vs Cards) */}
              <div className="glass-view-toggle">
                <button
                  type="button"
                  className={viewMode === 'table' ? 'active' : ''}
                  onClick={() => setViewMode('table')}
                  title="Table View (List)"
                >
                  <Table size={13} /> Table
                </button>
                <button
                  type="button"
                  className={viewMode === 'cards' ? 'active' : ''}
                  onClick={() => setViewMode('cards')}
                  title="Card View (Grid)"
                >
                  <LayoutGrid size={13} /> Cards
                </button>
              </div>

              {/* General vs Contra Filter Pills */}
              <div style={{ display: 'inline-flex', padding: '2px', background: 'rgba(255,255,255,0.06)', borderRadius: '8px', border: '1px solid rgba(255,255,255,0.14)', gap: '2px' }}>
                {[
                  { id: 'all', label: `All (${expenses.length})` },
                  { id: 'general', label: `General (${expenses.filter(e => e.entryType !== 'contra').length})` },
                  { id: 'contra', label: `⇄ Contra (${expenses.filter(e => e.entryType === 'contra').length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEntryTypeFilter(tab.id)}
                    style={{
                      padding: '4px 10px',
                      fontSize: '0.73rem',
                      fontWeight: entryTypeFilter === tab.id ? 800 : 600,
                      borderRadius: '6px',
                      border: entryTypeFilter === tab.id ? '1px solid rgba(168,85,247,0.45)' : '1px solid transparent',
                      background: entryTypeFilter === tab.id ? (tab.id === 'contra' ? 'rgba(168,85,247,0.22)' : 'rgba(56,189,248,0.2)') : 'transparent',
                      color: entryTypeFilter === tab.id ? (tab.id === 'contra' ? '#c084fc' : '#38bdf8') : 'var(--text-muted)',
                      cursor: 'pointer',
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Action Buttons: Customer Payment In, Vendor Payment Out, Contra Entry & General Entry */}
              {canCreateExpense && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginLeft: 'auto', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => handleOpenCreate('IN', 'PARTY')}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 800,
                      padding: '0.25rem 0.75rem', height: '32px', borderRadius: '6px',
                      border: '1px solid rgba(16, 185, 129, 0.45)', background: 'rgba(16, 185, 129, 0.16)', color: '#34d399',
                      cursor: 'pointer', whiteSpace: 'nowrap'
                    }}
                  >
                    <ArrowDownLeft size={14} /> + Customer Payment In
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenCreate('OUT', 'VENDOR')}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 800,
                      padding: '0.25rem 0.75rem', height: '32px', borderRadius: '6px',
                      border: '1px solid rgba(239, 68, 68, 0.45)', background: 'rgba(239, 68, 68, 0.16)', color: '#f87171',
                      cursor: 'pointer', whiteSpace: 'nowrap'
                    }}
                  >
                    <ArrowUpRight size={14} /> + Vendor Payment Out
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleOpenCreate('OUT');
                      setTransactionMode('CONTRA');
                      const firstBank = effectiveBanks[0] || '';
                      setContraForm({
                        contraMode: 'bank_to_cash',
                        fromAccount: firstBank,
                        toAccount: 'Cash in Hand',
                        debitParty: '',
                        creditParty: '',
                        referenceNo: '',
                        narration: ''
                      });
                    }}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 800,
                      padding: '0.25rem 0.75rem', height: '32px', borderRadius: '6px',
                      border: '1px solid rgba(168, 85, 247, 0.45)', background: 'rgba(168, 85, 247, 0.18)', color: '#c084fc',
                      cursor: 'pointer', whiteSpace: 'nowrap'
                    }}
                  >
                    <ArrowLeftRight size={14} /> + Contra Entry
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenCreate('OUT')}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.76rem', fontWeight: 800,
                      padding: '0.25rem 0.75rem', height: '32px', borderRadius: '6px', border: 'none',
                      background: 'linear-gradient(135deg, #2563eb, #1d4ed8)', color: '#ffffff',
                      cursor: 'pointer', boxShadow: '0 2px 8px rgba(37,99,235,0.3)', whiteSpace: 'nowrap'
                    }}
                  >
                    <PlusCircle size={14} /> + General Entry
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Transactions Ledger Table / Cards */}
          {loading ? (
            <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
              <RefreshCw size={30} className="spin-loader" color="var(--primary)" />
              <p style={{ marginTop: '0.75rem', color: 'var(--text-muted)' }}>Loading expense transactions...</p>
            </div>
          ) : expenses.length === 0 ? (
            <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
              <Wallet size={48} color="#60a5fa" style={{ opacity: 0.5 }} />
              <h3 style={{ marginTop: '1rem', color: 'var(--text-primary)' }}>No Expense Entries Found</h3>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 4 }}>Log your first department income or expense record to start tracking.</p>
            </div>
          ) : viewMode === 'table' ? (
            <div className="glass-panel" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: 'rgba(255,255,255,0.03)', borderBottom: '1px solid var(--border-light)' }}>
                      <MasterCheckboxTh
                        allSelected={sortedExpenses.length > 0 && sortedExpenses.every(e => !!selectedExpenseMap[e._id])}
                        someSelected={sortedExpenses.some(e => !!selectedExpenseMap[e._id])}
                        onToggleAll={e => {
                          if (e.target.checked) {
                            setSelectedExpenseMap(sortedExpenses.reduce((acc, it) => { acc[it._id] = true; return acc; }, {}));
                          } else {
                            setSelectedExpenseMap({});
                          }
                        }}
                        totalCount={sortedExpenses.length}
                      />
                      <ErpTh columnKey="voucherNo" sortState={expenseSortState} onSortChange={setExpenseSortState}>Voucher No</ErpTh>
                      <ErpTh columnKey="date" sortState={expenseSortState} onSortChange={setExpenseSortState}>Date</ErpTh>
                      <ErpTh columnKey="type" sortState={expenseSortState} onSortChange={setExpenseSortState}>Type</ErpTh>
                      <ErpTh columnKey="title" sortState={expenseSortState} onSortChange={setExpenseSortState}>Title / Purpose</ErpTh>
                      <ErpTh columnKey="category" sortState={expenseSortState} onSortChange={setExpenseSortState}>Category</ErpTh>
                      <ErpTh columnKey="amount" sortState={expenseSortState} onSortChange={setExpenseSortState} align="right">Amount (₹)</ErpTh>
                      <ErpTh columnKey="paymentMode" sortState={expenseSortState} onSortChange={setExpenseSortState}>Payment Mode</ErpTh>
                      <ErpTh columnKey="vendor" sortState={expenseSortState} onSortChange={setExpenseSortState}>Vendor / Person</ErpTh>
                      <ErpTh columnKey="createdBy" sortState={expenseSortState} onSortChange={setExpenseSortState}>Logged By</ErpTh>
                      <ErpTh hideSort align="center">Actions</ErpTh>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedExpenses.map((item, idx) => {
                      const isIN = item.type === 'IN';
                      const isSelected = !!selectedExpenseMap[item._id];

                      return (
                        <tr
                          key={item._id}
                          style={{
                            borderBottom: '1px solid rgba(255,255,255,0.04)',
                            background: getRowHighlightStyle(isSelected, idx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.015)')
                          }}
                        >
                          <RowCheckboxTd
                            checked={isSelected}
                            onChange={e => {
                              setSelectedExpenseMap(prev => {
                                const next = { ...prev };
                                if (e.target.checked) next[item._id] = true;
                                else delete next[item._id];
                                return next;
                              });
                            }}
                          />
                          <td style={{ padding: '0.75rem 1rem', fontWeight: 800, color: 'var(--primary)' }}>
                            {item.voucherNo}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>
                            {formatDateDDMMYYYY(item.date, '')}
                          </td>
                          <td style={{ padding: '0.75rem 1rem' }}>
                            {item.entryType === 'contra' ? (
                              <span style={{
                                fontSize: '0.68rem', fontWeight: 900, padding: '2px 8px', borderRadius: '12px',
                                background: 'rgba(168,85,247,0.18)', color: '#c084fc',
                                border: '1px solid rgba(168,85,247,0.35)',
                                display: 'inline-flex', alignItems: 'center', gap: '0.2rem'
                              }}>
                                ⇄ CONTRA
                              </span>
                            ) : (
                              <span style={{
                                fontSize: '0.68rem', fontWeight: 900, padding: '2px 8px', borderRadius: '12px',
                                background: isIN ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                                color: isIN ? '#34d399' : '#f87171',
                                border: `1px solid ${isIN ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`,
                                display: 'inline-flex', alignItems: 'center', gap: '0.2rem'
                              }}>
                                {isIN ? '↙ IN' : '↗ OUT'}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              {item.receiptUrls && item.receiptUrls.length > 0 && (
                                <SmartThumbnail
                                  src={getBaseUrl() + item.receiptUrls[0]}
                                  alt={item.title || 'Receipt'}
                                  title={item.title || 'Receipt Proof'}
                                  size="sm"
                                  aspectRatio="1:1"
                                  category="invoice"
                                  metadata={{
                                    Voucher: item.voucherNo,
                                    BillNo: item.billNo || 'N/A',
                                    Amount: `₹${(item.amount || 0).toLocaleString('en-IN')}`,
                                    Party: item.paidToOrReceivedFrom || 'N/A'
                                  }}
                                  onClick={() => setZoomImg(getBaseUrl() + item.receiptUrls[0])}
                                />
                              )}
                              <div>
                                <div>{item.title}</div>
                                {item.billNo && <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', display: 'block' }}>Bill No: {item.billNo}</span>}
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>
                            {item.category}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 900, fontSize: '0.9rem', color: isIN ? '#34d399' : '#f87171' }}>
                            <div>{isIN ? '+' : '-'} ₹{(item.amount || 0).toLocaleString('en-IN')}</div>
                            {Number(item.gstRate) > 0 && (
                              <div style={{ fontSize: '0.65rem', fontWeight: 700, color: item.itcEligible ? '#10b981' : '#94a3b8', marginTop: '2px' }}>
                                GST {item.gstRate}% (₹{Number(item.gstAmount || 0).toFixed(0)}){item.itcEligible ? ' · ITC' : ''}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: 'var(--text-muted)' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', alignItems: 'flex-start' }}>
                              <span style={{ background: 'rgba(255,255,255,0.06)', padding: '2px 6px', borderRadius: '4px', fontSize: '0.72rem' }}>
                                {item.paymentMode || 'Cash'}
                              </span>
                              {item.bankAccount && (() => {
                                const pal = getBankPalette(item.bankAccount);
                                return (
                                  <span style={{
                                    fontSize: '0.64rem', fontWeight: 800, padding: '1px 5px', borderRadius: '4px',
                                    background: pal.lightBg,
                                    color: pal.text,
                                    border: `1px solid ${pal.border}40`
                                  }}>
                                    {item.bankAccount === 'Cash in Hand' ? '💵 Cash in Hand' : `🏦 ${item.bankAccount}`}
                                  </span>
                                );
                              })()}
                            </div>
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: 'var(--text-primary)' }}>
                            {item.paidToOrReceivedFrom || 'N/A'}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: 'var(--text-primary)' }}>
                            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#0284c7', background: '#e0f2fe', padding: '2px 7px', borderRadius: '4px', border: '1px solid #bae6fd' }}>
                              👤 {item.createdByName || item.createdBy || 'Staff User'}
                            </span>
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
                              <button
                                type="button"
                                onClick={() => setShowViewModal(item)}
                                style={{ background: 'none', border: 'none', color: '#60a5fa', cursor: 'pointer', padding: '2px' }}
                                title="View Details"
                              >
                                <Eye size={15} />
                              </button>

                              {canCreateExpense && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenEdit(item)}
                                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                                    title="Edit Entry"
                                  >
                                    <Edit2 size={15} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(item._id, item.voucherNo)}
                                    style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: '2px' }}
                                    title="Delete Entry"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="glass-cards-grid" style={{ marginTop: '0.5rem' }}>
              {sortedExpenses.map((item) => {
                const isIN = item.type === 'IN';
                const isSelected = !!selectedExpenseMap[item._id];
                return (
                  <div
                    key={item._id}
                    className="glass-card-item"
                    style={{
                      background: isSelected ? 'rgba(37, 99, 235, 0.18)' : 'rgba(255, 255, 255, 0.10)',
                      borderColor: isSelected ? 'var(--primary)' : 'var(--glass-border)'
                    }}
                  >
                    {/* Header: Voucher No + Date + Type */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={e => {
                            setSelectedExpenseMap(prev => {
                              const next = { ...prev };
                              if (e.target.checked) next[item._id] = true;
                              else delete next[item._id];
                              return next;
                            });
                          }}
                        />
                        <span style={{ fontFamily: 'JetBrains Mono, monospace', fontWeight: 800, fontSize: '0.78rem', color: 'var(--primary)' }}>
                          {item.voucherNo}
                        </span>
                      </div>
                      <span style={{
                        fontSize: '0.68rem', fontWeight: 900, padding: '2px 8px', borderRadius: '8px',
                        background: isIN ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)',
                        color: isIN ? '#34d399' : '#f87171',
                        border: `1px solid ${isIN ? 'rgba(16,185,129,0.35)' : 'rgba(239,68,68,0.35)'}`
                      }}>
                        {isIN ? '↙ IN' : '↗ OUT'}
                      </span>
                    </div>

                    {/* Title & Receipt Thumbnail */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginTop: '4px' }}>
                      {item.receiptUrls && item.receiptUrls.length > 0 && (
                        <SmartThumbnail
                          src={getBaseUrl() + item.receiptUrls[0]}
                          alt={item.title || 'Receipt'}
                          title={item.title || 'Receipt Proof'}
                          size="sm"
                          aspectRatio="1:1"
                          category="invoice"
                          onClick={() => setZoomImg(getBaseUrl() + item.receiptUrls[0])}
                        />
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                          {item.title}
                        </div>
                        {item.billNo && (
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>Bill: {item.billNo}</span>
                        )}
                      </div>
                    </div>

                    {/* Amount & Date */}
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', margin: '4px 0' }}>
                      <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {formatDateDDMMYYYY(item.date, '')}
                      </span>
                      <span style={{
                        fontSize: '1.05rem', fontWeight: 900,
                        fontFamily: 'JetBrains Mono, monospace',
                        color: isIN ? '#34d399' : '#f87171'
                      }}>
                        {isIN ? '+' : '-'} ₹{(item.amount || 0).toLocaleString('en-IN')}
                      </span>
                    </div>

                    {/* Category & Payment Mode Badges */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.68rem', padding: '2px 7px', borderRadius: '4px', background: 'rgba(255,255,255,0.08)', color: 'var(--text-muted)' }}>
                        {item.category}
                      </span>
                      <span style={{ fontSize: '0.68rem', padding: '2px 7px', borderRadius: '4px', background: 'rgba(255,255,255,0.08)', color: 'var(--text-muted)' }}>
                        {item.paymentMode || 'Cash'}
                      </span>
                      {item.bankAccount && (
                        <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(37,99,235,0.15)', color: '#60a5fa' }}>
                          {item.bankAccount === 'Cash in Hand' ? '💵 Cash' : `🏦 ${item.bankAccount}`}
                        </span>
                      )}
                    </div>

                    {/* Footer: Party/Vendor + Actions */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '6px', marginTop: '4px' }}>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '160px' }}>
                        👤 {item.paidToOrReceivedFrom || 'N/A'}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <button
                          type="button"
                          onClick={() => setShowViewModal(item)}
                          style={{ background: 'none', border: 'none', color: '#60a5fa', cursor: 'pointer', padding: '2px' }}
                          title="View Details"
                        >
                          <Eye size={14} />
                        </button>
                        {canCreateExpense && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px' }}
                              title="Edit Entry"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item._id, item.voucherNo)}
                              style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: '2px' }}
                              title="Delete Entry"
                            >
                              <Trash2 size={14} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
          <ShieldAlert size={48} color="#f43f5e" style={{ margin: '0 auto 1rem' }} />
          <h3 style={{ color: 'var(--text-primary)' }}>Access Restricted</h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            You do not have permission to view the Department Expense Dashboard. Contact Administrator.
          </p>
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {showModal && (
        <div className="modal-backdrop" onClick={() => setShowModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div className="glass-panel modal-content" onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: transactionMode === 'PARTY' ? '680px' : '600px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', borderRadius: '12px', transition: 'max-width 0.2s ease' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-light)' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 900, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Wallet size={20} color={formVal.type === 'IN' ? '#34d399' : '#f87171'} />
                {editingItem ? 'Edit Expense Entry' : 'New Transaction'} ({formVal.voucherNo})
              </h3>
              <button onClick={() => setShowModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Type Switcher (5 Buttons: Cash IN, Cash OUT, Party, Vendor, Contra) */}
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>Transaction Type *</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: '0.45rem' }}>
                  {/* 1. Cash IN */}
                  <button
                    type="button"
                    onClick={() => handleModeSelect('IN')}
                    style={{
                      padding: '0.6rem 0.3rem', fontSize: '0.78rem', fontWeight: 800, borderRadius: '8px',
                      border: transactionMode === 'IN' ? '2px solid #10b981' : '1px solid var(--border-light)',
                      background: transactionMode === 'IN' ? 'rgba(16,185,129,0.18)' : 'rgba(255,255,255,0.03)',
                      color: transactionMode === 'IN' ? '#34d399' : 'var(--text-muted)', cursor: 'pointer',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                      boxShadow: transactionMode === 'IN' ? '0 0 10px rgba(16,185,129,0.2)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>🟢 Cash IN</span>
                    <span style={{ fontSize: '0.62rem', opacity: 0.8, fontWeight: 600 }}>Income / Receipt</span>
                  </button>

                  {/* 2. Cash OUT */}
                  <button
                    type="button"
                    onClick={() => handleModeSelect('OUT')}
                    style={{
                      padding: '0.6rem 0.3rem', fontSize: '0.78rem', fontWeight: 800, borderRadius: '8px',
                      border: transactionMode === 'OUT' ? '2px solid #ef4444' : '1px solid var(--border-light)',
                      background: transactionMode === 'OUT' ? 'rgba(239,68,68,0.18)' : 'rgba(255,255,255,0.03)',
                      color: transactionMode === 'OUT' ? '#f87171' : 'var(--text-muted)', cursor: 'pointer',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                      boxShadow: transactionMode === 'OUT' ? '0 0 10px rgba(239,68,68,0.2)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>🔴 Cash OUT</span>
                    <span style={{ fontSize: '0.62rem', opacity: 0.8, fontWeight: 600 }}>Expense / Pmt</span>
                  </button>

                  {/* 3. Party */}
                  <button
                    type="button"
                    onClick={() => handleModeSelect('PARTY')}
                    style={{
                      padding: '0.6rem 0.3rem', fontSize: '0.78rem', fontWeight: 800, borderRadius: '8px',
                      border: transactionMode === 'PARTY' ? '2px solid #2563eb' : '1px solid var(--border-light)',
                      background: transactionMode === 'PARTY' ? '#eff6ff' : 'rgba(255,255,255,0.03)',
                      color: transactionMode === 'PARTY' ? '#1d4ed8' : 'var(--text-muted)', cursor: 'pointer',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                      boxShadow: transactionMode === 'PARTY' ? '0 0 10px rgba(37,99,235,0.2)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>👥 Customer In</span>
                    <span style={{ fontSize: '0.62rem', opacity: 0.85, fontWeight: 600 }}>Customer Payment (IN)</span>
                  </button>

                  {/* 4. Vendor */}
                  <button
                    type="button"
                    onClick={() => handleModeSelect('VENDOR')}
                    style={{
                      padding: '0.6rem 0.3rem', fontSize: '0.78rem', fontWeight: 800, borderRadius: '8px',
                      border: transactionMode === 'VENDOR' ? '2px solid #2563eb' : '1px solid var(--border-light)',
                      background: transactionMode === 'VENDOR' ? '#eff6ff' : 'rgba(255,255,255,0.03)',
                      color: transactionMode === 'VENDOR' ? '#1d4ed8' : 'var(--text-muted)', cursor: 'pointer',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                      boxShadow: transactionMode === 'VENDOR' ? '0 0 10px rgba(37,99,235,0.2)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>🏢 Vendor Out</span>
                    <span style={{ fontSize: '0.62rem', opacity: 0.85, fontWeight: 600 }}>Vendor Payment (OUT)</span>
                  </button>

                  {/* 5. Contra Entry */}
                  <button
                    type="button"
                    onClick={() => {
                      setTransactionMode('CONTRA');
                      const firstBank = effectiveBanks[0] || '';
                      setContraForm((c) => ({ ...c, fromAccount: c.fromAccount || firstBank }));
                    }}
                    style={{
                      padding: '0.6rem 0.3rem', fontSize: '0.78rem', fontWeight: 800, borderRadius: '8px',
                      border: transactionMode === 'CONTRA' ? '2px solid #9333ea' : '1px solid var(--border-light)',
                      background: transactionMode === 'CONTRA' ? 'rgba(147,51,234,0.2)' : 'rgba(255,255,255,0.03)',
                      color: transactionMode === 'CONTRA' ? '#c084fc' : 'var(--text-muted)', cursor: 'pointer',
                      display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '3px',
                      boxShadow: transactionMode === 'CONTRA' ? '0 0 10px rgba(147,51,234,0.25)' : 'none',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>⇄ Contra</span>
                    <span style={{ fontSize: '0.62rem', opacity: 0.85, fontWeight: 600 }}>Bank / Cash / Havala</span>
                  </button>
                </div>
              </div>

              {/* CONTRA ENTRY MODE PANEL */}
              {transactionMode === 'CONTRA' && (
                <div style={{ background: 'rgba(124, 58, 237, 0.1)', border: '1.5px solid rgba(167, 139, 250, 0.35)', borderRadius: '10px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#c4b5fd', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <ArrowLeftRight size={15} /> Contra / Internal Fund Transfer &amp; Party Havala
                  </div>
                  <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '0.5rem' }}>
                    {[
                      { id: 'bank_to_cash', label: '🏦 Bank → 💵 Cash (Withdraw)' },
                      { id: 'cash_to_bank', label: '💵 Cash → 🏦 Bank (Deposit)' },
                      { id: 'bank_to_bank', label: '🏦 Bank → 🏦 Bank (Transfer)' },
                      { id: 'party_offset', label: '👥 Party Offset / Havala' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setContraForm((prev) => ({
                          ...prev,
                          contraMode: m.id,
                          fromAccount: m.id === 'cash_to_bank' ? 'Cash in Hand' : (effectiveBanks[0] || ''),
                          toAccount: m.id === 'bank_to_cash' ? 'Cash in Hand' : (effectiveBanks[1] || effectiveBanks[0] || ''),
                        }))}
                        style={{
                          padding: '0.45rem 0.6rem', borderRadius: '8px', fontSize: '0.76rem', fontWeight: 700, cursor: 'pointer',
                          border: contraForm.contraMode === m.id ? '1.5px solid #a855f7' : '1px solid rgba(148,163,184,0.25)',
                          background: contraForm.contraMode === m.id ? 'rgba(168,85,247,0.22)' : 'rgba(15,23,42,0.45)',
                          color: contraForm.contraMode === m.id ? '#e9d5ff' : '#cbd5e1',
                          textAlign: 'left',
                        }}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {contraForm.contraMode === 'party_offset' ? (
                    <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                      <div>
                        <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>Debit Party (Dr.)</label>
                        <input
                          value={contraForm.debitParty}
                          onChange={(e) => setContraForm({ ...contraForm, debitParty: e.target.value })}
                          placeholder="e.g. Vendor Name"
                          style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '7px', border: '1px solid rgba(148,163,184,0.3)', background: 'rgba(15,23,42,0.65)', color: '#fff', fontSize: '0.82rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>Credit Party (Cr.)</label>
                        <input
                          value={contraForm.creditParty}
                          onChange={(e) => setContraForm({ ...contraForm, creditParty: e.target.value })}
                          placeholder="e.g. Customer Name"
                          style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '7px', border: '1px solid rgba(148,163,184,0.3)', background: 'rgba(15,23,42,0.65)', color: '#fff', fontSize: '0.82rem' }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem' }}>
                      <div>
                        <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>From Account (Cr.)</label>
                        {contraForm.contraMode === 'cash_to_bank' ? (
                          <input readOnly value="Cash in Hand" style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '7px', border: '1px solid rgba(148,163,184,0.3)', background: 'rgba(15,23,42,0.45)', color: '#94a3b8', fontSize: '0.82rem' }} />
                        ) : (
                          <select
                            value={contraForm.fromAccount}
                            onChange={(e) => setContraForm({ ...contraForm, fromAccount: e.target.value })}
                            style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '7px', border: '1px solid rgba(148,163,184,0.3)', background: 'rgba(15,23,42,0.65)', color: '#fff', fontSize: '0.82rem' }}
                          >
                            {effectiveBanks.map((b) => <option key={b} value={b}>{b}</option>)}
                          </select>
                        )}
                      </div>
                      <div>
                        <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#cbd5e1' }}>To Account (Dr.)</label>
                        {contraForm.contraMode === 'bank_to_cash' ? (
                          <input readOnly value="Cash in Hand" style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '7px', border: '1px solid rgba(148,163,184,0.3)', background: 'rgba(15,23,42,0.45)', color: '#94a3b8', fontSize: '0.82rem' }} />
                        ) : (
                          <select
                            value={contraForm.toAccount}
                            onChange={(e) => setContraForm({ ...contraForm, toAccount: e.target.value })}
                            style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '7px', border: '1px solid rgba(148,163,184,0.3)', background: 'rgba(15,23,42,0.65)', color: '#fff', fontSize: '0.82rem' }}
                          >
                            {effectiveBanks.map((b) => <option key={b} value={b}>{b}</option>)}
                          </select>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* PARTY MODE: PARTY SELECTOR & INVOICE PAYMENT PICKER (WHITE & BLUE THEME) */}
              {transactionMode === 'PARTY' && (
                <div style={{ background: '#ffffff', border: '1.5px solid #bfdbfe', borderRadius: '10px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', boxShadow: '0 2px 10px rgba(37,99,235,0.05)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.4rem', margin: 0 }}>
                      <Users size={16} color="#1d4ed8" /> Select Party Name *
                    </label>
                    {loadingPartiesData && (
                      <span style={{ fontSize: '0.7rem', color: '#2563eb', fontWeight: 600 }}>Loading parties & invoices...</span>
                    )}
                  </div>

                  <div>
                    <select
                      value={selectedParty}
                      onChange={e => handlePartyChange(e.target.value)}
                      style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '6px', fontSize: '0.88rem', fontWeight: 700, background: '#ffffff', color: '#0f172a', border: '1.5px solid #bfdbfe' }}
                    >
                      <option value="">-- Select Party / Client --</option>
                      {partiesList.map((p, idx) => (
                        <option key={idx} value={p.name}>
                          {p.name} {p.pendingCount > 0 ? `(${p.pendingCount} unpaid bills • Due: ₹${p.pendingAmount.toLocaleString('en-IN')})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Party Invoices List */}
                  {selectedParty && (
                    <div style={{ borderTop: '1px solid #bfdbfe', paddingTop: '0.75rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1e3a8a' }}>
                            Select Invoices for Payment ({currentPartyInvoices.length} found):
                          </span>
                          <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', background: '#dbeafe', color: '#1e40af', borderRadius: '12px' }}>
                            Oldest First ⏳
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                          {Number(formVal.amount) > 0 && (
                            <button
                              type="button"
                              onClick={() => autoMatchInvoicesToAmount(formVal.amount, selectedParty)}
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                padding: '3px 10px',
                                borderRadius: '5px',
                                border: '1px solid #1d4ed8',
                                background: '#2563eb',
                                color: '#ffffff',
                                cursor: 'pointer',
                                boxShadow: '0 1px 3px rgba(37,99,235,0.3)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}
                              title="Auto-select oldest invoices matching the entered amount"
                            >
                              ⚡ Auto-Match ₹{Number(formVal.amount).toLocaleString('en-IN')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleSelectAllPending}
                            style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 10px', borderRadius: '5px', border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', cursor: 'pointer' }}
                          >
                            Select All Unpaid
                          </button>
                          <button
                            type="button"
                            onClick={handleDeselectAllInvoices}
                            style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 10px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', cursor: 'pointer' }}
                          >
                            Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowAllPartyInvoices(prev => !prev)}
                            style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 10px', borderRadius: '5px', border: '1px solid #bfdbfe', background: showAllPartyInvoices ? '#eff6ff' : '#ffffff', color: showAllPartyInvoices ? '#1d4ed8' : '#2563eb', cursor: 'pointer' }}
                          >
                            {showAllPartyInvoices ? 'Showing All' : 'Show All'}
                          </button>
                        </div>
                      </div>

                      {currentPartyInvoices.length === 0 ? (
                        <div style={{ padding: '0.85rem', textAlign: 'center', fontSize: '0.78rem', color: '#64748b', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                          No unpaid invoices found for {selectedParty}. (You can still record an advance or click "Show All" to view paid invoices)
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '220px', overflowY: 'auto', paddingRight: '4px' }}>
                          {currentPartyInvoices.map((inv, idx) => {
                            const isSelected = !!selectedInvoicesMap[inv._id]?.selected;
                            const due = inv.balanceDue != null ? Number(inv.balanceDue) : Math.max(0, Number(inv.grandTotal || 0) - Number(inv.paidAmount || 0));
                            const isPaid = inv.paymentStatus === 'PAID' || due <= 0;
                            const payingAmt = selectedInvoicesMap[inv._id]?.payingAmount ?? (isSelected ? due : '');
                            const invDate = inv.invoiceDate || inv.createdAt;
                            const formattedDate = invDate ? formatDateDDMMYYYY(invDate) : 'No Date';

                            return (
                              <div
                                key={inv._id}
                                style={{
                                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                  padding: '0.55rem 0.75rem', borderRadius: '8px',
                                  background: isSelected ? '#eff6ff' : '#ffffff',
                                  border: isSelected ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                                  boxShadow: isSelected ? '0 2px 6px rgba(37, 99, 235, 0.1)' : 'none',
                                  gap: '0.5rem'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: '1 1 auto', minWidth: 0 }}>
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => handleToggleInvoice(inv)}
                                    style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#2563eb' }}
                                  />
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                      <span style={{ fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>
                                        {inv.invoiceNo}
                                      </span>
                                      {idx === 0 && !isPaid && (
                                        <span style={{
                                          fontSize: '0.62rem', fontWeight: 800, padding: '1px 6px', borderRadius: '4px',
                                          background: '#fee2e2', color: '#b91c1c', border: '1px solid #fca5a5'
                                        }}>
                                          Oldest Bill
                                        </span>
                                      )}
                                      <span style={{
                                        fontSize: '0.65rem', fontWeight: 800, padding: '1px 6px', borderRadius: '6px',
                                        background: '#eff6ff',
                                        color: '#1d4ed8',
                                        border: '1px solid #bfdbfe'
                                      }}>
                                        {inv.paymentStatus || (isPaid ? 'PAID' : 'UNPAID')}
                                      </span>
                                    </div>
                                    <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2 }}>
                                      <span style={{ fontWeight: 600, color: '#334155' }}>📅 {formattedDate}</span> • Total: ₹{inv.grandTotal?.toLocaleString('en-IN')} • Due: <strong style={{ color: '#1d4ed8' }}>₹{due.toLocaleString('en-IN')}</strong>
                                    </div>
                                  </div>
                                </div>

                                <div style={{ width: '115px', flexShrink: 0 }}>
                                  <label style={{ fontSize: '0.65rem', fontWeight: 700, color: '#1e40af', display: 'block', marginBottom: 2 }}>
                                    Paying (₹)
                                  </label>
                                  <StandardNumericInput
                                    mode="currency"
                                    decimals={2}
                                    prefix="₹"
                                    disabled={!isSelected}
                                    value={payingAmt}
                                    onChange={e => handleInvoicePayingAmountChange(inv, e.target.value)}
                                    placeholder="0.00"
                                    size="sm"
                                    style={{
                                      width: '100%',
                                      fontSize: '0.88rem',
                                      fontWeight: 800,
                                      color: isSelected ? '#1d4ed8' : '#64748b',
                                      border: isSelected ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                                      background: '#ffffff',
                                      borderRadius: '6px',
                                      boxShadow: isSelected ? '0 1px 3px rgba(37,99,235,0.15)' : 'none'
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Selected Summary & Match Tracker (Pure White & Blue) */}
                      {(() => {
                        const selectedEntries = Object.values(selectedInvoicesMap).filter(e => e?.selected);
                        const totalAllocated = selectedEntries.reduce((sum, e) => sum + (Number(e.payingAmount) || 0), 0);
                        const targetAmt = Number(formVal.amount || 0);
                        const diff = Math.round((targetAmt - totalAllocated) * 100) / 100;
                        const isMatch = targetAmt > 0 && Math.abs(diff) < 0.01;

                        if (selectedEntries.length === 0 && targetAmt <= 0) return null;

                        return (
                          <div style={{
                            marginTop: '0.65rem', padding: '0.6rem 0.85rem',
                            background: isMatch ? '#f0fdf4' : (diff > 0.01 ? '#eff6ff' : '#fffbeb'),
                            border: isMatch ? '1.5px solid #86efac' : (diff > 0.01 ? '1.5px solid #93c5fd' : '1.5px solid #fde047'),
                            borderRadius: '8px',
                            display: 'flex', flexDirection: 'column', gap: '0.25rem'
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.3rem' }}>
                              <span style={{ fontSize: '0.75rem', fontWeight: 800, color: isMatch ? '#15803d' : '#1e40af' }}>
                                ✓ {selectedEntries.length} Invoice(s) Selected • Total Paying: ₹{totalAllocated.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                              {isMatch ? (
                                <span style={{ fontSize: '0.75rem', fontWeight: 900, color: '#16a34a', display: 'flex', alignItems: 'center', gap: '3px' }}>
                                  ✅ Exact Match to Entered Amount!
                                </span>
                              ) : targetAmt > 0 && diff > 0.01 ? (
                                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb' }}>
                                  Target: ₹{targetAmt.toLocaleString('en-IN')} (₹{diff.toLocaleString('en-IN')} unallocated / advance)
                                </span>
                              ) : targetAmt > 0 && diff < -0.01 ? (
                                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#b45309' }}>
                                  Target: ₹{targetAmt.toLocaleString('en-IN')} (Exceeds target by ₹{Math.abs(diff).toLocaleString('en-IN')})
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {/* VENDOR MODE: VENDOR SELECTOR & PURCHASE BILL PAYMENT PICKER (WHITE & BLUE THEME) */}
              {transactionMode === 'VENDOR' && (
                <div style={{ background: '#ffffff', border: '1.5px solid #bfdbfe', borderRadius: '10px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', boxShadow: '0 2px 10px rgba(37,99,235,0.05)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.4rem', margin: 0 }}>
                      <Building2 size={16} color="#1d4ed8" /> Select Vendor (Supplier / Inward) *
                    </label>
                    {loadingPartiesData && (
                      <span style={{ fontSize: '0.7rem', color: '#2563eb', fontWeight: 600 }}>Loading vendors & purchases...</span>
                    )}
                  </div>

                  <div>
                    <select
                      value={selectedVendor}
                      onChange={e => handleVendorChange(e.target.value)}
                      style={{ width: '100%', padding: '0.6rem 0.75rem', borderRadius: '6px', fontSize: '0.88rem', fontWeight: 700, background: '#ffffff', color: '#0f172a', border: '1.5px solid #bfdbfe' }}
                    >
                      <option value="">-- Choose Vendor / Supplier --</option>
                      {vendorsList.map((v, idx) => (
                        <option key={idx} value={v.name}>
                          {v.name} {v.pendingCount > 0 ? `(${v.pendingCount} unpaid bills • Due: ₹${v.pendingAmount.toLocaleString('en-IN')})` : (v.totalPurchaseCount > 0 ? `(${v.totalPurchaseCount} bills)` : `(${v.category})`)}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Vendor Purchases List */}
                  {selectedVendor && (
                    <div style={{ borderTop: '1px solid #bfdbfe', paddingTop: '0.75rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#1e3a8a' }}>
                            Select Purchase Bills for Payment ({currentVendorPurchases.length} found):
                          </span>
                          <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '2px 7px', background: '#dbeafe', color: '#1e40af', borderRadius: '12px' }}>
                            Oldest First ⏳
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
                          {Number(formVal.amount) > 0 && (
                            <button
                              type="button"
                              onClick={() => autoMatchPurchasesToAmount(formVal.amount, selectedVendor)}
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 800,
                                padding: '3px 10px',
                                borderRadius: '5px',
                                border: '1px solid #1d4ed8',
                                background: '#2563eb',
                                color: '#ffffff',
                                cursor: 'pointer',
                                boxShadow: '0 1px 3px rgba(37,99,235,0.3)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}
                              title="Auto-select oldest purchase bills matching the entered amount"
                            >
                              ⚡ Auto-Match ₹{Number(formVal.amount).toLocaleString('en-IN')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleSelectAllPendingPurchases}
                            style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 10px', borderRadius: '5px', border: '1px solid #bfdbfe', background: '#eff6ff', color: '#1d4ed8', cursor: 'pointer' }}
                          >
                            Select All Unpaid
                          </button>
                          <button
                            type="button"
                            onClick={handleDeselectAllPurchases}
                            style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 10px', borderRadius: '5px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', cursor: 'pointer' }}
                          >
                            Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowAllVendorPurchases(prev => !prev)}
                            style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 10px', borderRadius: '5px', border: '1px solid #bfdbfe', background: showAllVendorPurchases ? '#eff6ff' : '#ffffff', color: showAllVendorPurchases ? '#1d4ed8' : '#2563eb', cursor: 'pointer' }}
                          >
                            {showAllVendorPurchases ? 'Showing All' : 'Show All'}
                          </button>
                        </div>
                      </div>

                      {currentVendorPurchases.length === 0 ? (
                        <div style={{ padding: '0.85rem', textAlign: 'center', fontSize: '0.78rem', color: '#64748b', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
                          No unpaid purchase bills found for {selectedVendor}. (You can still record a manual payment/advance or click "Show All" to view paid bills)
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '220px', overflowY: 'auto', paddingRight: '4px' }}>
                          {currentVendorPurchases.map((pur, idx) => {
                            const purKey = pur.id || pur.purchaseNo;
                            const isSelected = !!selectedPurchasesMap[purKey]?.selected;
                            const totalAmt = Number(pur.totalAmount) || 0;
                            const paidAmt = Number(pur.paidAmount) || 0;
                            const due = pur.balanceDue != null ? Number(pur.balanceDue) : Math.max(0, totalAmt - paidAmt);
                            const isPaid = pur.paymentStatus === 'PAID' || due <= 0;
                            const payingAmt = selectedPurchasesMap[purKey]?.payingAmount ?? (isSelected ? (due > 0 ? due : totalAmt) : '');

                            // Item summary text
                            const itemsSummary = Array.isArray(pur.items) && pur.items.length > 0
                              ? pur.items.map(it => `${it.itemName || 'Item'} (${it.quantity || 0} ${it.unit || 'Mtr'})`).join(', ')
                              : (pur.itemName || 'Material Inward');

                            const purDate = pur.billDate || pur.purchaseDate || pur.date || pur.createdAt;
                            const formattedDate = purDate ? formatDateDDMMYYYY(purDate) : 'No Date';

                            return (
                              <div
                                key={purKey}
                                style={{
                                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                                  padding: '0.55rem 0.75rem', borderRadius: '8px',
                                  background: isSelected ? '#eff6ff' : '#ffffff',
                                  border: isSelected ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                                  boxShadow: isSelected ? '0 2px 6px rgba(37, 99, 235, 0.1)' : 'none',
                                  gap: '0.5rem'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: '1 1 auto', minWidth: 0 }}>
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => handleTogglePurchase(pur)}
                                    style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#2563eb' }}
                                  />
                                  <div style={{ minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                      <span style={{ fontWeight: 800, fontSize: '0.82rem', color: '#0f172a' }}>
                                        {pur.purchaseNo}
                                      </span>
                                      {idx === 0 && !isPaid && (
                                        <span style={{
                                          fontSize: '0.62rem', fontWeight: 800, padding: '1px 6px', borderRadius: '4px',
                                          background: '#fee2e2', color: '#b91c1c', border: '1px solid #fca5a5'
                                        }}>
                                          Oldest Bill
                                        </span>
                                      )}
                                      <span style={{
                                        fontSize: '0.65rem', fontWeight: 800, padding: '1px 6px', borderRadius: '6px',
                                        background: '#eff6ff',
                                        color: '#1d4ed8',
                                        border: '1px solid #bfdbfe'
                                      }}>
                                        {pur.paymentStatus || (isPaid ? 'PAID' : 'UNPAID')}
                                      </span>
                                      {pur.gstRate > 0 && (
                                        <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '1px 6px', borderRadius: '6px', background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe' }}>
                                          {pur.gstRate}% GST
                                        </span>
                                      )}
                                    </div>
                                    <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '300px' }}>
                                      {itemsSummary}
                                    </div>
                                    <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: 1 }}>
                                      <span style={{ fontWeight: 600, color: '#334155' }}>📅 {formattedDate}</span> • Bill Total: ₹{totalAmt.toLocaleString('en-IN')} • Due: <strong style={{ color: '#1d4ed8' }}>₹{due.toLocaleString('en-IN')}</strong>
                                    </div>
                                  </div>
                                </div>

                                <div style={{ width: '115px', flexShrink: 0 }}>
                                  <label style={{ fontSize: '0.65rem', fontWeight: 700, color: '#1e40af', display: 'block', marginBottom: 2 }}>
                                    Paying (₹)
                                  </label>
                                  <StandardNumericInput
                                    mode="currency"
                                    decimals={2}
                                    prefix="₹"
                                    disabled={!isSelected}
                                    value={payingAmt}
                                    onChange={e => handlePurchasePayingAmountChange(pur, e.target.value)}
                                    placeholder="0.00"
                                    size="sm"
                                    style={{
                                      width: '100%',
                                      fontSize: '0.88rem',
                                      fontWeight: 800,
                                      color: isSelected ? '#1d4ed8' : '#64748b',
                                      border: isSelected ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                                      background: '#ffffff',
                                      borderRadius: '6px',
                                      boxShadow: isSelected ? '0 1px 3px rgba(37,99,235,0.15)' : 'none'
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Selected Purchases Summary & Match Tracker (Pure White & Blue) */}
                      {(() => {
                        const selectedEntries = Object.values(selectedPurchasesMap).filter(e => e?.selected);
                        const totalAllocated = selectedEntries.reduce((sum, e) => sum + (Number(e.payingAmount) || 0), 0);
                        const targetAmt = Number(formVal.amount || 0);
                        const diff = Math.round((targetAmt - totalAllocated) * 100) / 100;
                        const isMatch = targetAmt > 0 && Math.abs(diff) < 0.01;

                        if (selectedEntries.length === 0 && targetAmt <= 0) return null;

                        return (
                          <div style={{
                            marginTop: '0.65rem', padding: '0.6rem 0.85rem',
                            background: isMatch ? '#f0fdf4' : (diff > 0.01 ? '#eff6ff' : '#fffbeb'),
                            border: isMatch ? '1.5px solid #86efac' : (diff > 0.01 ? '1.5px solid #93c5fd' : '1.5px solid #fde047'),
                            borderRadius: '8px',
                            display: 'flex', flexDirection: 'column', gap: '0.25rem'
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.3rem' }}>
                              <span style={{ fontSize: '0.75rem', fontWeight: 800, color: isMatch ? '#15803d' : '#1e40af' }}>
                                ✓ {selectedEntries.length} Purchase Bill(s) Selected • Total Paying: ₹{totalAllocated.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                              {isMatch ? (
                                <span style={{ fontSize: '0.75rem', fontWeight: 900, color: '#16a34a', display: 'flex', alignItems: 'center', gap: '3px' }}>
                                  ✅ Exact Match to Entered Amount!
                                </span>
                              ) : targetAmt > 0 && diff > 0.01 ? (
                                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb' }}>
                                  Target: ₹{targetAmt.toLocaleString('en-IN')} (₹{diff.toLocaleString('en-IN')} unallocated)
                                </span>
                              ) : targetAmt > 0 && diff < -0.01 ? (
                                <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#b45309' }}>
                                  Target: ₹{targetAmt.toLocaleString('en-IN')} (Exceeds target by ₹{Math.abs(diff).toLocaleString('en-IN')})
                                </span>
                              ) : null}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {/* Date & Amount */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Date *</label>
                  <input
                    type="date"
                    required
                    value={formVal.date}
                    onChange={e => setFormVal(prev => ({ ...prev, date: e.target.value }))}
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: formVal.type === 'IN' ? '#34d399' : '#f87171', textTransform: 'uppercase' }}>
                    Amount (₹) *
                  </label>
                  <StandardNumericInput
                    mode="currency"
                    decimals={2}
                    prefix="₹"
                    required
                    placeholder="0.00"
                    value={formVal.amount}
                    onChange={e => setFormVal(prev => ({ ...prev, amount: e.target.value }))}
                    onBlur={() => {
                      const num = parseFloat(formVal.amount);
                      if (num > 0) {
                        if (transactionMode === 'PARTY' && selectedParty) {
                          autoMatchInvoicesToAmount(num, selectedParty);
                        } else if (transactionMode === 'VENDOR' && selectedVendor) {
                          autoMatchPurchasesToAmount(num, selectedVendor);
                        }
                      }
                    }}
                    style={{ width: '100%', marginTop: 4, fontWeight: 900, fontSize: '1rem', color: formVal.type === 'IN' ? '#34d399' : '#f87171' }}
                  />
                  {((transactionMode === 'PARTY' && selectedParty) || (transactionMode === 'VENDOR' && selectedVendor)) && Number(formVal.amount) > 0 && (
                    <div style={{ marginTop: '4px', fontSize: '0.68rem', color: '#2563eb', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <span>⚡ Auto-allocates across oldest bills (FIFO)</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Title / Purpose */}
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Title / Purpose *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Grando Machine Belt Repair / Cyan Ink Bucket Purchase"
                  value={formVal.title}
                  onChange={e => setFormVal(prev => ({ ...prev, title: e.target.value }))}
                  style={{ width: '100%', marginTop: 4 }}
                />
              </div>

              {/* Category & Payment Mode */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Category *</label>
                  <select
                    value={formVal.category}
                    onChange={e => setFormVal(prev => ({ ...prev, category: e.target.value }))}
                    style={{ width: '100%', marginTop: 4 }}
                  >
                    {categories.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Payment Mode</label>
                  <select
                    value={formVal.paymentMode}
                    onChange={e => {
                      const newMode = e.target.value;
                      const isCash = newMode === 'Cash';
                      let targetBank = formVal.bankAccount;
                      if (isCash) {
                        targetBank = 'Cash in Hand';
                      } else {
                        const matchedBank = effectiveBanks.find(b => b.toLowerCase() === newMode.toLowerCase());
                        if (matchedBank) {
                          targetBank = matchedBank;
                        } else if (targetBank === 'Cash in Hand') {
                          targetBank = effectiveBanks[0] || 'Bank Account';
                        }
                      }
                      setFormVal(prev => ({
                        ...prev,
                        paymentMode: newMode,
                        bankAccount: targetBank
                      }));
                    }}
                    style={{ width: '100%', marginTop: 4 }}
                  >
                    {(paymentModes && paymentModes.length > 0 ? paymentModes : DEFAULT_PAYMENT_MODES).map(pm => <option key={pm} value={pm}>{pm}</option>)}
                  </select>
                </div>
              </div>

              {/* Target Ledger / Bank Account Routing */}
              <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-light)', borderRadius: '8px', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', margin: 0, display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Landmark size={13} color="#38bdf8" /> Target Ledger / Bank Account *
                  </label>
                  {Number(formVal.amount) > 0 && (
                    <span style={{
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      color: formVal.bankAccount === 'Cash in Hand' ? '#10b981' : getBankPalette(formVal.bankAccount).text
                    }}>
                      Routes to: {formVal.bankAccount === 'Cash in Hand' ? '💵 Cash Balance' : `🏦 ${formVal.bankAccount}`}
                    </span>
                  )}
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '0.5rem' }}>
                  {/* 1. Cash in Hand */}
                  <button
                    type="button"
                    onClick={() => setFormVal(prev => ({
                      ...prev,
                      bankAccount: 'Cash in Hand',
                      paymentMode: prev.paymentMode === 'Cash' ? prev.paymentMode : 'Cash'
                    }))}
                    style={{
                      padding: '0.5rem 0.6rem', borderRadius: '6px', fontSize: '0.74rem', fontWeight: 800,
                      border: formVal.bankAccount === 'Cash in Hand' ? '2px solid #10b981' : '1px solid var(--border-light)',
                      background: formVal.bankAccount === 'Cash in Hand' ? 'rgba(16,185,129,0.15)' : 'rgba(255,255,255,0.02)',
                      color: formVal.bankAccount === 'Cash in Hand' ? '#10b981' : 'var(--text-muted)',
                      cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '6px'
                    }}
                  >
                    <span style={{ fontSize: '1.1rem' }}>💵</span>
                    <div>
                      <div>Cash in Hand</div>
                      <div style={{ fontSize: '0.6rem', fontWeight: 500, opacity: 0.8 }}>Petty Cash</div>
                    </div>
                  </button>

                  {/* Dynamic Company Banks */}
                  {effectiveBanks.map((bName, bIdx) => {
                    const isSelected = formVal.bankAccount === bName;
                    const palette = getBankPalette(bName, bIdx);
                    const bBal = ledgerBalances.banks?.[bName]?.bankClosing;
                    return (
                      <button
                        key={bName}
                        type="button"
                        onClick={() => setFormVal(prev => ({
                          ...prev,
                          bankAccount: bName,
                          paymentMode: prev.paymentMode === 'Cash' ? 'Bank Transfer (NEFT/RTGS)' : prev.paymentMode
                        }))}
                        style={{
                          padding: '0.5rem 0.6rem', borderRadius: '6px', fontSize: '0.74rem', fontWeight: 800,
                          border: isSelected ? `2px solid ${palette.border}` : '1px solid var(--border-light)',
                          background: isSelected ? palette.lightBg : 'rgba(255,255,255,0.02)',
                          color: isSelected ? palette.text : 'var(--text-primary)',
                          cursor: 'pointer', textAlign: 'left', display: 'flex', alignItems: 'center', gap: '6px'
                        }}
                      >
                        <span style={{ fontSize: '1.1rem' }}>🏦</span>
                        <div style={{ minWidth: 0, overflow: 'hidden' }}>
                          <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{bName}</div>
                          {bBal !== undefined && (
                            <div style={{ fontSize: '0.6rem', fontWeight: 600, opacity: 0.85, color: Number(bBal) >= 0 ? '#15803d' : '#b91c1c' }}>
                              ₹{Number(bBal).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}

                  {/* + Add Bank Quick Button */}
                  <button
                    type="button"
                    onClick={() => setShowInlineAddBank(prev => !prev)}
                    style={{
                      padding: '0.5rem 0.6rem',
                      borderRadius: '6px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      border: '1.5px dashed #38bdf8',
                      background: showInlineAddBank ? 'rgba(56,189,248,0.15)' : 'rgba(56,189,248,0.04)',
                      color: '#0284c7',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '5px'
                    }}
                    title="Add new bank account for this company"
                  >
                    <Plus size={14} />
                    <span>+ Add Bank</span>
                  </button>
                </div>

                {/* Inline Quick Add Bank Panel */}
                {showInlineAddBank && (
                  <div style={{ marginTop: '0.4rem', padding: '0.65rem 0.75rem', borderRadius: '8px', background: 'var(--bg-card, #ffffff)', border: '1.5px solid #38bdf8', boxShadow: '0 4px 12px rgba(2,132,199,0.08)' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0369a1', display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <Landmark size={13} /> Add Bank Account for {companyEntity}
                      </span>
                      <button type="button" onClick={() => setShowInlineAddBank(false)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: 0 }}>
                        <X size={14} />
                      </button>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem', alignItems: 'end' }}>
                      <div>
                        <label style={{ fontSize: '0.64rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Bank Name *</label>
                        <input
                          type="text"
                          placeholder="e.g. HDFC Bank, SBI..."
                          value={inlineBankForm.name}
                          onChange={e => setInlineBankForm(prev => ({ ...prev, name: e.target.value }))}
                          style={{ width: '100%', fontSize: '0.75rem', padding: '4px 8px', marginTop: 2 }}
                          autoFocus
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.64rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>A/C Number (Optional)</label>
                        <input
                          type="text"
                          placeholder="e.g. 5020001234..."
                          value={inlineBankForm.accountNo}
                          onChange={e => setInlineBankForm(prev => ({ ...prev, accountNo: e.target.value }))}
                          style={{ width: '100%', fontSize: '0.75rem', padding: '4px 8px', marginTop: 2 }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '0.64rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Opening Bal ₹ (Optional)</label>
                        <input
                          type="number"
                          placeholder="0.00"
                          value={inlineBankForm.opening}
                          onChange={e => setInlineBankForm(prev => ({ ...prev, opening: e.target.value }))}
                          style={{ width: '100%', fontSize: '0.75rem', padding: '4px 8px', marginTop: 2 }}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: '4px' }}>
                        <button
                          type="button"
                          disabled={addingInlineBank || !inlineBankForm.name.trim()}
                          onClick={handleInlineCreateBank}
                          className="btn-primary"
                          style={{ padding: '0.35rem 0.8rem', fontSize: '0.72rem', fontWeight: 800, height: '30px', whiteSpace: 'nowrap' }}
                        >
                          {addingInlineBank ? 'Saving...' : '💾 Save & Select'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Real-Time Live Projected Closing Balance Impact */}
                {Number(formVal.amount) > 0 && (() => {
                  const target = formVal.bankAccount || (formVal.paymentMode === 'Cash' ? 'Cash in Hand' : effectiveBanks[0]);
                  const currentClosing = target === 'Cash in Hand'
                    ? Number(ledgerBalances.cashClosing || 0)
                    : Number(ledgerBalances.banks?.[target]?.bankClosing ?? 0);
                  const delta = (formVal.type === 'IN' || transactionMode === 'PARTY') ? Number(formVal.amount) : -Number(formVal.amount);
                  const projected = currentClosing + delta;
                  return (
                    <div style={{ fontSize: '0.68rem', padding: '5px 8px', borderRadius: '4px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)' }}>
                      <span>
                        Current {target} Closing: ₹{currentClosing.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                      <span style={{ fontWeight: 800, color: 'var(--text-primary)' }}>
                        Projected Closing: ₹{projected.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* Paid To / Received From & Bill No */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    {formVal.type === 'IN' ? 'Received From' : 'Paid To (Vendor / Person)'}
                  </label>
                  <input
                    type="text"
                    placeholder={formVal.type === 'IN' ? 'Admin Advance / Client Name' : 'Hardware Store / Mechanic Name'}
                    value={formVal.paidToOrReceivedFrom}
                    onChange={e => setFormVal(prev => ({ ...prev, paidToOrReceivedFrom: e.target.value }))}
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Bill / Invoice No</label>
                  <input
                    type="text"
                    placeholder="e.g. INV-9901 / Cash Memo #12"
                    value={formVal.billNo}
                    onChange={e => setFormVal(prev => ({ ...prev, billNo: e.target.value }))}
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </div>
              </div>

              {/* Optional GST & ITC Details for Expense Register (C-025) */}
              {transactionMode !== 'CONTRA' && (
                <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem', padding: '0.65rem 0.75rem', borderRadius: '8px', background: 'rgba(99, 102, 241, 0.06)', border: '1px solid rgba(99, 102, 241, 0.2)' }}>
                  <div>
                    <label style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>GST Rate (%)</label>
                    <select
                      value={formVal.gstRate ?? 0}
                      onChange={e => {
                        const rate = Number(e.target.value) || 0;
                        const amt = Number(formVal.amount) || 0;
                        const calcGst = rate > 0 && amt > 0 ? Math.round(((amt * rate) / (100 + rate)) * 100) / 100 : 0;
                        setFormVal(prev => ({
                          ...prev,
                          gstRate: rate,
                          gstAmount: calcGst > 0 ? String(calcGst) : '',
                          itcEligible: rate > 0 && (prev.vendorGstin || '').trim().length >= 15
                        }));
                      }}
                      style={{ width: '100%', marginTop: 4, fontSize: '0.8rem' }}
                    >
                      <option value={0}>0% (No GST)</option>
                      <option value={5}>5% GST</option>
                      <option value={12}>12% GST</option>
                      <option value={18}>18% GST</option>
                      <option value={28}>28% GST</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Vendor GSTIN (ITC)</label>
                    <input
                      type="text"
                      maxLength={15}
                      placeholder="15-char GSTIN"
                      value={formVal.vendorGstin || ''}
                      onChange={e => {
                        const g = e.target.value.toUpperCase();
                        setFormVal(prev => ({
                          ...prev,
                          vendorGstin: g,
                          itcEligible: (Number(prev.gstRate) || 0) > 0 && g.trim().length >= 15
                        }));
                      }}
                      style={{ width: '100%', marginTop: 4, fontSize: '0.8rem', textTransform: 'uppercase' }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                    <label style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>GST ₹ &amp; ITC</label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginTop: 4 }}>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        placeholder="0"
                        disabled={(Number(formVal.gstRate) || 0) === 0}
                        value={formVal.gstAmount ?? ''}
                        onChange={e => setFormVal(prev => ({ ...prev, gstAmount: e.target.value }))}
                        style={{ width: '74px', fontSize: '0.8rem', padding: '0.35rem 0.45rem' }}
                      />
                      <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                        <input
                          type="checkbox"
                          disabled={(Number(formVal.gstRate) || 0) === 0}
                          checked={Boolean(formVal.itcEligible)}
                          onChange={e => setFormVal(prev => ({ ...prev, itcEligible: e.target.checked }))}
                        />
                        ITC
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* Description */}
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Remarks / Description</label>
                <textarea
                  rows={2}
                  placeholder="Additional notes..."
                  value={formVal.description}
                  onChange={e => setFormVal(prev => ({ ...prev, description: e.target.value }))}
                  style={{ width: '100%', marginTop: 4, resize: 'vertical' }}
                />
              </div>

              {/* Photo Proof Upload */}
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>📸 Bill / Receipt Photo Proof</span>
                  {uploading && <span style={{ color: '#38bdf8', fontSize: '0.7rem' }}>Compressing & Uploading...</span>}
                </label>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: 4 }}>
                  {(formVal.receiptUrls || []).map((url, idx) => (
                    <div key={idx} style={{ position: 'relative', width: 60, height: 60, borderRadius: 6, overflow: 'hidden', border: '1px solid var(--border-light)' }}>
                      <img src={getBaseUrl() + url} alt="Proof" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <button
                        type="button"
                        onClick={() => handleRemovePhoto(idx)}
                        style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(0,0,0,0.7)', color: '#f87171', border: 'none', borderRadius: '50%', width: 18, height: 18, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}

                  <label style={{ width: 60, height: 60, borderRadius: 6, border: '1px dashed var(--border-light)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', background: 'rgba(255,255,255,0.03)' }}>
                    <ImageIcon size={18} color="var(--text-muted)" />
                    <span style={{ fontSize: '0.6rem', color: 'var(--text-muted)', marginTop: 2 }}>Upload</span>
                    <input type="file" accept="image/*" multiple onChange={handlePhotoUpload} style={{ display: 'none' }} />
                  </label>
                </div>
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-light)' }}>
                <button type="button" onClick={() => setShowModal(false)} className="glass-button">Cancel</button>
                <button
                  type="submit"
                  disabled={saving || uploading}
                  style={{
                    padding: '0.55rem 1.25rem', fontSize: '0.82rem', fontWeight: 800, borderRadius: '8px', border: 'none',
                    background: (transactionMode === 'PARTY' || transactionMode === 'VENDOR')
                      ? 'linear-gradient(135deg, #2563eb, #1d4ed8)'
                      : formVal.type === 'IN' ? 'linear-gradient(135deg, #10b981, #059669)' : 'linear-gradient(135deg, #ef4444, #dc2626)',
                    color: '#fff', cursor: saving || uploading ? 'not-allowed' : 'pointer', opacity: saving || uploading ? 0.6 : 1
                  }}
                >
                  {saving ? 'Saving...' : editingItem ? 'Update Entry' : transactionMode === 'PARTY' ? 'Receive Payment & Save Cash IN' : transactionMode === 'VENDOR' ? 'Pay Vendor & Save Cash OUT' : formVal.type === 'IN' ? 'Save Cash IN' : 'Save Transaction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VIEW DETAILS MODAL */}
      {showViewModal && (
        <div className="modal-backdrop" onClick={() => setShowViewModal(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem' }}>
          <div className="glass-panel modal-content" onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '550px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem', borderRadius: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-light)' }}>
              <div>
                <span style={{ fontSize: '0.7rem', fontWeight: 900, color: showViewModal.type === 'IN' ? '#34d399' : '#f87171', background: showViewModal.type === 'IN' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)', padding: '2px 8px', borderRadius: '10px' }}>
                  {showViewModal.type === 'IN' ? '🟢 CASH IN (INCOME)' : '🔴 CASH OUT (EXPENSE)'}
                </span>
                <h3 style={{ margin: '4px 0 0 0', fontSize: '1.2rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                  {showViewModal.title}
                </h3>
              </div>
              <button onClick={() => setShowViewModal(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.85rem' }}>
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', background: 'rgba(255,255,255,0.03)', padding: '0.85rem', borderRadius: '8px' }}>
                <div><strong>Voucher No:</strong> {showViewModal.voucherNo}</div>
                <div><strong>Date:</strong> {showViewModal.date}</div>
                <div><strong>Category:</strong> {showViewModal.category}</div>
                <div><strong>Payment Mode:</strong> {showViewModal.paymentMode}</div>
                <div><strong>Target Account:</strong> <span style={{ color: (showViewModal.bankAccount === 'Cash in Hand' || showViewModal.paymentMode === 'Cash') ? '#10b981' : '#0284c7', fontWeight: 700 }}>{showViewModal.bankAccount || (showViewModal.paymentMode === 'Cash' ? 'Cash in Hand' : 'Bank Account')}</span></div>
                <div><strong>{showViewModal.type === 'IN' ? 'Received From:' : 'Paid To:'}</strong> {showViewModal.paidToOrReceivedFrom || 'N/A'}</div>
                <div><strong>Bill/Invoice No:</strong> {showViewModal.billNo || 'N/A'}</div>
              </div>

              <div style={{ background: showViewModal.type === 'IN' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)', padding: '1rem', borderRadius: '8px', border: `1px solid ${showViewModal.type === 'IN' ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-muted)' }}>TRANSACTION AMOUNT:</span>
                <span style={{ fontSize: '1.5rem', fontWeight: 900, color: showViewModal.type === 'IN' ? '#34d399' : '#f87171' }}>
                  ₹{(showViewModal.amount || 0).toLocaleString('en-IN')}
                </span>
              </div>

              {showViewModal.description && (
                <div>
                  <strong>Remarks / Description:</strong>
                  <p style={{ margin: '4px 0 0 0', color: 'var(--text-muted)', whiteSpace: 'pre-wrap' }}>{showViewModal.description}</p>
                </div>
              )}

              {showViewModal.receiptUrls && showViewModal.receiptUrls.length > 0 && (
                <div>
                  <strong>Bill / Receipt Proof:</strong>
                  <div style={{ display: 'flex', gap: '0.75rem', marginTop: 8, flexWrap: 'wrap' }}>
                    {showViewModal.receiptUrls.map((url, idx) => (
                      <SmartThumbnail
                        key={idx}
                        src={getBaseUrl() + url}
                        alt={`Receipt #${idx + 1}`}
                        title={`Receipt #${idx + 1}`}
                        size="lg"
                        aspectRatio="3:4"
                        category="invoice"
                        metadata={{
                          Voucher: showViewModal.voucherNo,
                          BillNo: showViewModal.billNo || 'N/A',
                          Amount: `₹${(showViewModal.amount || 0).toLocaleString('en-IN')}`,
                          Party: showViewModal.paidToOrReceivedFrom || 'N/A'
                        }}
                        onClick={() => setZoomImg(getBaseUrl() + url)}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── SET INITIAL OPENING BALANCE MODAL (BUSINESS UNIT ONBOARDING) ── */}
      {showSettingsModal && (
        <div className="modal-backdrop" onClick={() => setShowSettingsModal(false)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: '1rem' }}>
          <div className="glass-panel modal-content" onClick={e => e.stopPropagation()} style={{ width: '100%', maxWidth: '520px', padding: '1.5rem', borderRadius: '14px', boxShadow: '0 20px 40px rgba(0,0,0,0.4)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', paddingBottom: '0.75rem', borderBottom: '1px solid var(--border-light)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{ width: 34, height: 34, borderRadius: 8, background: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                  <Settings size={18} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: 'var(--text-primary)' }}>
                    Set Initial Opening Balances
                  </h3>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                    Baseline Ledger Onboarding for {companyEntity}
                  </span>
                </div>
              </div>
              <button onClick={() => setShowSettingsModal(false)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSaveLedgerSettings} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Business Unit / Company</label>
                  <input
                    type="text"
                    readOnly
                    value={companyEntity}
                    style={{ width: '100%', marginTop: 4, background: 'rgba(255,255,255,0.05)', color: 'var(--text-muted)', fontWeight: 700 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Effective Opening Date *</label>
                  <input
                    type="date"
                    required
                    value={settingsForm.effectiveDate}
                    onChange={e => setSettingsForm(prev => ({ ...prev, effectiveDate: e.target.value }))}
                    style={{ width: '100%', marginTop: 4 }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 800, color: '#10b981', textTransform: 'uppercase' }}>
                  💵 Cash in Hand Opening Balance (₹) *
                </label>
                <StandardNumericInput
                  mode="currency"
                  decimals={2}
                  prefix="₹"
                  value={settingsForm.initialCashOpening}
                  onChange={e => setSettingsForm(prev => ({ ...prev, initialCashOpening: e.target.value }))}
                  placeholder="0.00"
                  style={{ width: '100%', marginTop: 4, fontWeight: 800 }}
                />
              </div>

              {/* Dynamic Bank Accounts Configuration List */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.85rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: '0.82rem', fontWeight: 900, color: '#0f172a', textTransform: 'uppercase', letterSpacing: '0.03em', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Landmark size={14} color="#0284c7" /> Configured Bank Accounts ({settingsForm.banks?.length || 0})
                    </h4>
                    <span style={{ fontSize: '0.66rem', color: '#64748b' }}>
                      Add or edit bank accounts specific to {companyEntity} with their baseline openings.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsForm(prev => ({
                        ...prev,
                        banks: [
                          ...(prev.banks || []),
                          { id: `bank_${Date.now()}`, name: '', accountNo: '', ifsc: '', opening: 0 }
                        ]
                      }));
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '0.72rem',
                      fontWeight: 800,
                      padding: '0.3rem 0.65rem',
                      borderRadius: '6px',
                      border: '1px solid #0284c7',
                      background: '#0284c7',
                      color: '#ffffff',
                      cursor: 'pointer'
                    }}
                  >
                    <Plus size={13} />
                    <span>+ Add Bank Account</span>
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', maxHeight: '240px', overflowY: 'auto' }}>
                  {(settingsForm.banks || []).map((b, idx) => (
                    <div
                      key={b.id || idx}
                      className="responsive-form-grid"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1.4fr 1.2fr 1fr 34px',
                        gap: '0.5rem',
                        alignItems: 'center',
                        background: '#ffffff',
                        padding: '0.45rem 0.6rem',
                        borderRadius: '6px',
                        border: '1px solid #e2e8f0'
                      }}
                    >
                      <div>
                        <label style={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>
                          Bank Name *
                        </label>
                        <input
                          type="text"
                          required
                          value={b.name}
                          onChange={e => {
                            const val = e.target.value;
                            setSettingsForm(prev => ({
                              ...prev,
                              banks: prev.banks.map((item, i) => i === idx ? { ...item, name: val } : item)
                            }));
                          }}
                          placeholder="e.g. HDFC Bank, SBI..."
                          style={{ width: '100%', fontSize: '0.75rem', padding: '4px 6px', fontWeight: 700 }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '0.62rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>
                          A/C Number (Optional)
                        </label>
                        <input
                          type="text"
                          value={b.accountNo || ''}
                          onChange={e => {
                            const val = e.target.value;
                            setSettingsForm(prev => ({
                              ...prev,
                              banks: prev.banks.map((item, i) => i === idx ? { ...item, accountNo: val } : item)
                            }));
                          }}
                          placeholder="e.g. 502000123456"
                          style={{ width: '100%', fontSize: '0.75rem', padding: '4px 6px' }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '0.62rem', fontWeight: 700, color: '#0284c7', textTransform: 'uppercase', display: 'block', marginBottom: 2 }}>
                          Opening (₹)
                        </label>
                        <StandardNumericInput
                          mode="currency"
                          decimals={2}
                          prefix="₹"
                          value={b.opening}
                          onChange={e => {
                            const val = e.target.value;
                            setSettingsForm(prev => ({
                              ...prev,
                              banks: prev.banks.map((item, i) => i === idx ? { ...item, opening: val } : item)
                            }));
                          }}
                          placeholder="0.00"
                          style={{ width: '100%', fontSize: '0.75rem', padding: '4px 6px', fontWeight: 800 }}
                        />
                      </div>

                      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', paddingTop: 14 }}>
                        <button
                          type="button"
                          onClick={() => {
                            setSettingsForm(prev => ({
                              ...prev,
                              banks: prev.banks.filter((_, i) => i !== idx)
                            }));
                          }}
                          style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px', borderRadius: '4px' }}
                          title="Remove this bank"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}

                  {(!settingsForm.banks || settingsForm.banks.length === 0) && (
                    <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.75rem' }}>
                      No bank accounts added yet. Click <strong>"+ Add Bank Account"</strong> to configure.
                    </div>
                  )}
                </div>

                {/* Combined Total */}
                <div style={{ marginTop: '0.65rem', padding: '0.45rem 0.75rem', borderRadius: '6px', background: '#e0f2fe', border: '1px solid #bae6fd', fontSize: '0.72rem', color: '#0369a1', display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
                  <span>Combined Bank Opening Total:</span>
                  <span style={{ color: '#0f172a', fontWeight: 900 }}>
                    ₹{(settingsForm.banks || []).reduce((sum, b) => sum + (Number(b.opening) || 0), 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Notes / CA Reference</label>
                <textarea
                  rows={2}
                  value={settingsForm.notes}
                  onChange={e => setSettingsForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="e.g. Audited balance sheet baseline verified by CA..."
                  style={{ width: '100%', marginTop: 4, fontSize: '0.8rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="btn-secondary"
                  style={{ padding: '0.45rem 1rem', fontSize: '0.8rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="btn-primary"
                  style={{ padding: '0.45rem 1.2rem', fontSize: '0.8rem', fontWeight: 800 }}
                >
                  {savingSettings ? 'Saving...' : '💾 Save Opening Balances'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ZOOM IMAGE LIGHTBOX */}
      {zoomImg && (
        <div onClick={() => setZoomImg(null)} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.9)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out' }}>
          <img src={zoomImg} alt="Zoomed" style={{ maxWidth: '90vw', maxHeight: '90vh', borderRadius: 8, boxShadow: '0 10px 30px rgba(0,0,0,0.8)' }} />
        </div>
      )}
    </div>
  );
}
