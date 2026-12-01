import React, { useState, useEffect } from 'react';
import ToggleSwitch from './common/ToggleSwitch';
import { api } from '../services/api';
import {
  Building, CreditCard, Save, RefreshCw, FileText, Upload, Image as ImageIcon,
  Trash2, Plus, Sliders, CheckCircle2, Users, User, UserPlus, Shield, Key,
  Lock, Check, X, Search, Edit2, Palette, Package, Tag, Layers, Landmark, Star,
  ShieldCheck
} from 'lucide-react';
import { triggerEliteAlert, triggerEliteConfirm } from './EliteModalDialog';
import { AVAILABLE_SCREENS } from '../config/screensConfig';
import CompanyDesignStudio from './CompanyDesignStudio';
import DocumentDesignStudio from './DesignStudio/DocumentDesignStudio';
import AdminChangeApprovalQueue from './AdminChangeApprovalQueue';
import { lookupPincode, lookupLocation, getStateCode, inferStateFromGstin } from '../utils/postalCodeHelper';

const getCompanyAccentColor = (entity) => {
  return 'var(--primary)';
};

export const getInitialFormForCompany = (companyEntity) => {
  const isEE = companyEntity === 'Elite Edition';
  const isYJ = companyEntity === 'Yamunaji';
  const isEF = companyEntity === 'Elite Fabtex';
  const isSO = companyEntity === 'Sobise';
  const isEW = companyEntity === 'Ethno wear';

  const baseForm = {
    companyName: isYJ ? 'YAMUNAJI CREATION' : (companyEntity || 'Elite Edition').toUpperCase(),
    companyGstin: isEE ? '24BSWPA7682P1ZS' : (isYJ ? '24AAEFY0361N1ZZ' : ''),
    companyAddress: isEE
      ? '1095, SIDDHESWAR SOC, KALAPOOL, PUNAGAM, Surat, Gujarat - 395010'
      : (isYJ ? 'GROUND FLOOR PLOT NO-115/116 Kohinoor 2 Textile Plaza CANAL ROAD NR. AVADH MARKET Punagam Surat' : ''),
    companyPhone: isEE ? '+91 76006 65058' : (isYJ ? '9979112777' : ''),
    companyEmail: isEE ? 'INFO.ELITEEDITION@GMAIL.COM' : '',
    companyLogo: '',
    companyCity: isEE || isYJ ? 'Surat' : '',
    companyPincode: isEE ? '395010' : '',
    companyState: 'Gujarat',
    companyStateCode: '24',
    companyCountry: 'India',
    companyBankName: isEE ? 'KOTAK MAHINDRA BANK' : '',
    companyAccountNo: isEE ? '9909866667' : '',
    companyIfscCode: isEE ? 'KKBK0000883' : '',
    companyBanks: isEE ? [
      {
        bankName: 'KOTAK MAHINDRA BANK',
        accountNo: '9909866667',
        ifscCode: 'KKBK0000883',
        branch: 'Surat',
        accountType: 'Current',
        isDefault: true
      }
    ] : [],
    invoicePrefix: isSO ? 'SO-2627-' : isEF ? 'EF-2627-' : isEE ? 'EE-2627-' : companyEntity === 'Elite Online' ? 'EO-2627-' : companyEntity === 'Elite Stitching' ? 'ES-2627-' : isEW ? 'EW-2627-' : isYJ ? 'YJ-2627-' : 'EDP/26-27/',
    invoiceSuffix: '',
    startingInvoiceNo: /^elite\s*digital\s*print/i.test(companyEntity || '') ? 223 : 1,
    companyTerms: 'Payment due within 30 days from invoice date. Subject to Surat jurisdiction.',
    challanDesign: {
      title: 'DELIVERY CHALLAN',
      prefix: isSO ? 'SO-' : isEF ? 'EF-' : companyEntity === 'Elite Stitching' ? 'ES/SC/' : isEE ? 'EE-' : isEW ? 'EWC-' : isYJ ? 'YJ-' : 'EDP/DC/',
      startingNo: 1,
      paperSize: 'A4',
      orientation: 'portrait',
      copies: ['Original for Consignee', 'Duplicate for Transporter', 'Triplicate for Supplier'],
      showLogo: true,
      showGstin: true,
      showPhoneEmail: true,
      showBankDetails: false,
      showDesignImage: true,
      showHsnCode: true,
      showRateAndAmount: true,
      showRemarks: true,
      signatureLeft: "Receiver's Signature",
      signatureCenter: "Prepared / Checked By",
      signatureRight: "Authorized Signatory",
      termsAndConditions: '1. Goods received in good condition and as per specification.\n2. Dispute if any subject to Surat jurisdiction only.\n3. Goods once dispatched/delivered will not be taken back.',
      footerNote: 'This is a computer generated delivery challan.'
    },
    reportDesign: {
      themeColor: '#0284c7',
      paperSize: 'A4',
      orientation: 'landscape',
      density: 'compact',
      showLogo: true,
      showKpiSummary: true,
      showGeneratedBy: true,
      showTimestamp: true,
      watermarkText: '',
      footerDisclaimer: 'Confidential ERP Report - For Internal Operations Only.'
    },
    categories: ['Rayon', 'Cotton', 'Silk', 'Polyester', 'Georgette', 'Modal', 'Cambric'],
    paperTypes: ['Sublimation 45 GSM', 'Sublimation 70 GSM', 'Plotter Paper 80 GSM'],
    fabrics: ['Rayon 14KG', 'Cotton 60x60', 'Modal Satin', 'Georgette 60GM', 'Chanderi', 'Viscose Twill'],
    widths: ['36"', '44"', '58"', '64"'],
    passes: ['2 Pass (High Speed)', '3 Pass (Standard)', '4 Pass (High Density)', '6 Pass (Super HD)'],
    purchaseTypes: ['Inventory Purchase', 'Expense Purchase', 'Asset Purchase']
  };

  try {
    const cached = localStorage.getItem(`elite_company_settings_${companyEntity}`);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && typeof parsed === 'object') {
        return { ...baseForm, ...parsed };
      }
    }
  } catch (e) { }
  return baseForm;
};

export default function CompanySettingsPanel({ companyEntity = 'Elite Edition', currentUser: propUser }) {
  const accentColor = getCompanyAccentColor(companyEntity);
  const currentUser = propUser || api.getCurrentUser();
  const [loading, setLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState(() => getInitialFormForCompany(companyEntity));

  const [newTagInput, setNewTagInput] = useState({
    categories: '',
    paperTypes: '',
    fabrics: '',
    fabricGsm: '',
    fabricWidth: '',
    fabricType: '',
    widths: '',
    passes: '',
    purchaseTypes: ''
  });

  const [activeTab, setActiveTab] = useState('profile'); // 'profile', 'users', 'tags', 'design'
  const [designStudioMode, setDesignStudioMode] = useState('visual'); // 'visual' | 'classic'
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [userSubmitLoading, setUserSubmitLoading] = useState(false);
  const [userFormData, setUserFormData] = useState({
    name: '',
    email: '',
    password: '',
    role: 'user',
    isMainAdmin: false,
    permissions: []
  });

  const fetchCompanyUsers = async () => {
    setUsersLoading(true);
    try {
      const res = await api.getUsers({ limit: 200 });
      if (res && res.users) {
        const companyStaff = (res.users.rows || []).filter(u =>
          Array.isArray(u.allowedCompanies) && u.allowedCompanies.includes(companyEntity)
        );
        setUsers(companyStaff);
      }
    } catch (err) {
      console.warn('Failed to fetch company users:', err);
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    setForm(getInitialFormForCompany(companyEntity));
    loadSettings();
    fetchCompanyUsers();
  }, [companyEntity]);

  useEffect(() => {
    if (activeTab === 'users' && users.length === 0) {
      fetchCompanyUsers();
    }
  }, [activeTab]);

  const handleCreateStaffUser = () => {
    setEditingUser(null);
    setUserFormData({
      name: '',
      email: '',
      password: '',
      role: 'user',
      isMainAdmin: false,
      permissions: []
    });
    setShowUserModal(true);
  };

  const handleEditStaffUser = (u) => {
    setEditingUser(u);
    setUserFormData({
      name: u.name || '',
      email: u.email || '',
      password: '',
      role: u.role || 'user',
      isMainAdmin: Boolean(u.isMainAdmin || u.isAdmin || u.role === 'admin'),
      permissions: u.permissions || []
    });
    setShowUserModal(true);
  };

  const handleUserSubmit = async (e) => {
    e.preventDefault();
    if (!userFormData.name.trim() || !userFormData.email.trim()) {
      triggerEliteAlert('Validation Error', 'Name and Email are required for staff user.', 'error');
      return;
    }
    if (!editingUser && !userFormData.password) {
      triggerEliteAlert('Validation Error', 'Password is required for new staff account.', 'error');
      return;
    }

    setUserSubmitLoading(true);
    try {
      if (editingUser) {
        const updatePayload = {
          name: userFormData.name.trim(),
          email: userFormData.email.trim(),
          role: userFormData.role,
          isMainAdmin: userFormData.isMainAdmin,
          allowedCompanies: Array.from(new Set([...(editingUser.allowedCompanies || []), companyEntity])),
          permissions: userFormData.permissions
        };
        if (userFormData.password) {
          updatePayload.password = userFormData.password;
        }
        await api.updateUser(editingUser.id || editingUser._id, updatePayload);
        triggerEliteAlert('Staff Account Updated', `Staff user "${userFormData.name}" updated successfully for ${companyEntity}.`, 'success');
      } else {
        await api.createUser({
          name: userFormData.name.trim(),
          email: userFormData.email.trim(),
          password: userFormData.password,
          role: userFormData.role,
          isMainAdmin: userFormData.isMainAdmin,
          allowedCompanies: [companyEntity],
          permissions: userFormData.permissions
        });
        triggerEliteAlert('Staff Account Created', `Staff user "${userFormData.name}" created for ${companyEntity}.`, 'success');
      }
      setShowUserModal(false);
      fetchCompanyUsers();
    } catch (err) {
      triggerEliteAlert('Error', err.message || 'Failed to save staff user.', 'error');
    } finally {
      setUserSubmitLoading(false);
    }
  };

  const handleDeleteStaffUser = async (u) => {
    const isConfirmed = await triggerEliteConfirm(
      'Delete Staff Account',
      `Are you sure you want to delete staff account "${u.name}" (${u.email})?`
    );
    if (!isConfirmed) return;
    try {
      await api.deleteUser(u.id || u._id);
      triggerEliteAlert('Deleted', `Staff user "${u.name}" deleted.`, 'success');
      fetchCompanyUsers();
    } catch (err) {
      triggerEliteAlert('Error', err.message || 'Failed to delete user.', 'error');
    }
  };

  const loadSettings = async () => {
    setIsRefreshing(true);
    try {
      const res = await Promise.race([
        api.getCompanySettings(companyEntity),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000))
      ]);
      if (res && res.data) {
        setForm(f => {
          const loadedBanks = Array.isArray(res.data.companyBanks) && res.data.companyBanks.length > 0
            ? res.data.companyBanks
            : (res.data.companyBankName || f.companyBankName)
              ? [{
                bankName: res.data.companyBankName || f.companyBankName,
                accountNo: res.data.companyAccountNo || f.companyAccountNo || '',
                ifscCode: res.data.companyIfscCode || f.companyIfscCode || '',
                branch: res.data.companyBranch || '',
                accountType: 'Current',
                isDefault: true
              }]
              : [];

          const updated = {
            ...f,
            ...res.data,
            companyBanks: loadedBanks,
            challanDesign: {
              ...f.challanDesign,
              ...(res.data.challanDesign || {})
            },
            reportDesign: {
              ...f.reportDesign,
              ...(res.data.reportDesign || {})
            },
            categories: (Array.isArray(res.data.categories) && res.data.categories.length > 0) ? res.data.categories : f.categories,
            paperTypes: (Array.isArray(res.data.paperTypes) && res.data.paperTypes.length > 0) ? res.data.paperTypes : f.paperTypes,
            fabrics: (Array.isArray(res.data.fabrics) && res.data.fabrics.length > 0) ? res.data.fabrics : f.fabrics,
            widths: (Array.isArray(res.data.widths) && res.data.widths.length > 0) ? res.data.widths : f.widths,
            passes: (Array.isArray(res.data.passes) && res.data.passes.length > 0) ? res.data.passes : f.passes,
            purchaseTypes: Array.isArray(res.data.purchaseTypes)
              ? res.data.purchaseTypes
              : f.purchaseTypes
          };
          try {
            localStorage.setItem(`elite_company_settings_${companyEntity}`, JSON.stringify(updated));
          } catch (e) { }
          return updated;
        });
      }
    } catch (err) {
      console.warn('Background load company settings:', err);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const handleChallanDesignChange = (field, value) => {
    setForm(prev => ({
      ...prev,
      challanDesign: {
        ...(prev.challanDesign || {}),
        [field]: value
      }
    }));
  };

  const handleReportDesignChange = (field, value) => {
    setForm(prev => ({
      ...prev,
      reportDesign: {
        ...(prev.reportDesign || {}),
        [field]: value
      }
    }));
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      triggerEliteAlert('File Too Large', 'Please upload a logo image smaller than 2MB.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (uploadEvent) => {
      setForm(f => ({ ...f, companyLogo: uploadEvent.target.result }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveLogo = () => {
    setForm(f => ({ ...f, companyLogo: '' }));
  };

  const handleAddTag = async (field) => {
    let val = (newTagInput[field] || '').trim();
    if (!val) return;
    if (field === 'fabrics') {
      const specs = [
        newTagInput.fabricType?.trim(),
        newTagInput.fabricGsm?.trim() ? `${newTagInput.fabricGsm.trim()} GSM` : '',
        newTagInput.fabricWidth?.trim() ? `${newTagInput.fabricWidth.trim()}"` : ''
      ].filter(Boolean);
      if (specs.length > 0 && !val.includes('(')) {
        val = `${val} (${specs.join(' · ')})`;
      }
    }
    if (form[field]?.includes(val)) {
      triggerEliteAlert('Duplicate Item', `"${val}" is already present in ${field}.`, 'warning');
      return;
    }
    const updatedList = [...(form[field] || []), val];
    setForm(f => ({ ...f, [field]: updatedList }));
    setNewTagInput(t => ({
      ...t,
      [field]: '',
      ...(field === 'fabrics' ? { fabricGsm: '', fabricWidth: '', fabricType: '' } : {})
    }));

    try {
      await api.updateCompanySettings({
        companyEntity,
        [field]: updatedList
      });
      window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'settings', field } }));
      if (field === 'purchaseTypes') {
        window.dispatchEvent(new CustomEvent('elite-company-settings-updated', { detail: { companyEntity, purchaseTypes: updatedList } }));
      }
    } catch (err) {
      console.warn('Failed to auto-save tag to database:', err);
    }
  };

  const handleRemoveTag = async (field, tagToRemove) => {
    const updatedList = (form[field] || []).filter(t => t !== tagToRemove);
    setForm(f => ({ ...f, [field]: updatedList }));

    try {
      await api.updateCompanySettings({
        companyEntity,
        [field]: updatedList
      });
      window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'settings', field } }));
      if (field === 'purchaseTypes') {
        window.dispatchEvent(new CustomEvent('elite-company-settings-updated', { detail: { companyEntity, purchaseTypes: updatedList } }));
      }
    } catch (err) {
      console.warn('Failed to auto-save removed tag to database:', err);
    }
  };

  const [showAddBankForm, setShowAddBankForm] = useState(false);
  const [newBankInput, setNewBankInput] = useState({
    bankName: '',
    accountNo: '',
    ifscCode: '',
    branch: '',
    accountType: 'Current',
    isDefault: false
  });

  const handleAddCompanyBank = () => {
    if (!newBankInput.bankName.trim()) {
      triggerEliteAlert('Validation Error', 'Bank Name is required.', 'error');
      return;
    }
    if (!newBankInput.accountNo.trim()) {
      triggerEliteAlert('Validation Error', 'Account Number is required.', 'error');
      return;
    }

    const currentBanks = form.companyBanks || [];
    const isFirst = currentBanks.length === 0;
    const shouldBeDefault = newBankInput.isDefault || isFirst;

    const newBank = {
      bankName: newBankInput.bankName.trim(),
      accountNo: newBankInput.accountNo.trim(),
      ifscCode: (newBankInput.ifscCode || '').trim().toUpperCase(),
      branch: (newBankInput.branch || '').trim(),
      accountType: newBankInput.accountType || 'Current',
      isDefault: shouldBeDefault
    };

    const updatedBanks = shouldBeDefault
      ? [...currentBanks.map(b => ({ ...b, isDefault: false })), newBank]
      : [...currentBanks, newBank];

    setForm(f => {
      const def = updatedBanks.find(b => b.isDefault) || updatedBanks[0];
      return {
        ...f,
        companyBanks: updatedBanks,
        companyBankName: def?.bankName || f.companyBankName,
        companyAccountNo: def?.accountNo || f.companyAccountNo,
        companyIfscCode: def?.ifscCode || f.companyIfscCode
      };
    });

    setNewBankInput({
      bankName: '',
      accountNo: '',
      ifscCode: '',
      branch: '',
      accountType: 'Current',
      isDefault: false
    });
    setShowAddBankForm(false);
    triggerEliteAlert('Bank Account Added', `${newBank.bankName} added for ${companyEntity}. Remember to click "Save All Company Settings".`, 'success');
  };

  const handleRemoveCompanyBank = (idx) => {
    const currentBanks = form.companyBanks || [];
    const bankToRemove = currentBanks[idx];
    const updatedBanks = currentBanks.filter((_, i) => i !== idx);

    if (bankToRemove?.isDefault && updatedBanks.length > 0) {
      updatedBanks[0].isDefault = true;
    }

    setForm(f => {
      const def = updatedBanks.find(b => b.isDefault) || updatedBanks[0];
      return {
        ...f,
        companyBanks: updatedBanks,
        companyBankName: def?.bankName || '',
        companyAccountNo: def?.accountNo || '',
        companyIfscCode: def?.ifscCode || ''
      };
    });
  };

  const handleSetDefaultCompanyBank = (idx) => {
    const currentBanks = form.companyBanks || [];
    const updatedBanks = currentBanks.map((b, i) => ({
      ...b,
      isDefault: i === idx
    }));

    const def = updatedBanks[idx];
    setForm(f => ({
      ...f,
      companyBanks: updatedBanks,
      companyBankName: def?.bankName || f.companyBankName,
      companyAccountNo: def?.accountNo || f.companyAccountNo,
      companyIfscCode: def?.ifscCode || f.companyIfscCode
    }));
  };

  const handleUpdateCompanyBank = (idx, field, value) => {
    const currentBanks = [...(form.companyBanks || [])];
    if (!currentBanks[idx]) return;
    currentBanks[idx] = { ...currentBanks[idx], [field]: value };

    setForm(f => {
      const def = currentBanks.find(b => b.isDefault) || currentBanks[0];
      return {
        ...f,
        companyBanks: currentBanks,
        companyBankName: def?.bankName || f.companyBankName,
        companyAccountNo: def?.accountNo || f.companyAccountNo,
        companyIfscCode: def?.ifscCode || f.companyIfscCode
      };
    });
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const banks = form.companyBanks || [];
      const defaultBank = banks.find(b => b.isDefault) || banks[0];
      const payload = {
        ...form,
        companyEntity,
        companyBanks: banks,
        companyBankName: defaultBank ? defaultBank.bankName : form.companyBankName,
        companyAccountNo: defaultBank ? defaultBank.accountNo : form.companyAccountNo,
        companyIfscCode: defaultBank ? defaultBank.ifscCode : form.companyIfscCode
      };
      await api.updateCompanySettings(payload);
      triggerEliteAlert('Settings Saved', `Company Settings for "${companyEntity}" updated successfully!`, 'success');
      window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'settings' } }));
      window.dispatchEvent(new CustomEvent('elite-company-settings-updated', { detail: { companyEntity, purchaseTypes: form.purchaseTypes } }));
    } catch (err) {
      triggerEliteAlert('Save Failed', err.message || 'Failed to update company settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm(f => ({ ...f, [name]: value }));
  };

  const [pincodeLoading, setPincodeLoading] = useState(false);

  const resolvePincode = async (rawPin) => {
    if (!rawPin || rawPin.length < 5) return;
    setPincodeLoading(true);
    try {
      const geo = await lookupPincode(rawPin);
      if (geo) {
        setForm(f => ({
          ...f,
          companyPincode: geo.pincode || rawPin,
          companyCity: geo.city || f.companyCity,
          companyState: geo.state || f.companyState,
          companyStateCode: geo.stateCode || f.companyStateCode,
          companyCountry: geo.country || 'India'
        }));
      }
    } catch (err) {
      console.warn('Pincode lookup error:', err);
    } finally {
      setPincodeLoading(false);
    }
  };

  const handleCompanyPincodeChange = async (e) => {
    const pin = e.target.value.replace(/\D/g, '').slice(0, 6);
    setForm(f => ({ ...f, companyPincode: pin }));
    if (pin.length >= 5) {
      resolvePincode(pin);
    }
  };

  const handleCompanyCityChange = async (e) => {
    const cityVal = e.target.value;
    setForm(f => ({ ...f, companyCity: cityVal }));
    if (cityVal && cityVal.trim().length >= 3) {
      const geo = await lookupLocation(cityVal.trim());
      if (geo) {
        setForm(f => ({
          ...f,
          companyCity: geo.city || cityVal,
          companyState: geo.state || f.companyState,
          companyStateCode: geo.stateCode || f.companyStateCode,
          companyCountry: geo.country || 'India',
          companyPincode: (!f.companyPincode || f.companyPincode.length < 5) ? (geo.pincode || f.companyPincode) : f.companyPincode
        }));
      }
    }
  };

  const handleCompanyStateChange = (e) => {
    const stateVal = e.target.value;
    const code = getStateCode(stateVal);
    setForm(f => ({ ...f, companyState: stateVal, companyStateCode: code, companyCountry: f.companyCountry || 'India' }));
  };

  const handleCompanyGstinChange = (e) => {
    const gVal = e.target.value;
    const inferred = inferStateFromGstin(gVal);
    if (inferred) {
      setForm(f => ({
        ...f,
        companyGstin: gVal,
        companyState: inferred.state || f.companyState,
        companyStateCode: inferred.stateCode || f.companyStateCode
      }));
    } else {
      setForm(f => ({ ...f, companyGstin: gVal }));
    }
  };

  return (
    <div style={{ padding: '1.5rem', maxWidth: '1040px', margin: '0 auto' }}>
      {/* Header Banner */}
      <div
        className="glass-panel"
        style={{
          padding: '1.5rem 1.75rem',
          marginBottom: '1.5rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderLeft: `5px solid ${accentColor}`,
          boxShadow: `0 8px 32px rgba(0,0,0,0.25)`
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <h2 style={{ fontSize: '1.45rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
              🏢 {companyEntity} — Corporate Profile & Settings
            </h2>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 800,
                padding: '3px 10px',
                borderRadius: '999px',
                background: `${accentColor}25`,
                color: accentColor,
                border: `1px solid ${accentColor}50`
              }}
            >
              ISOLATED COMPANY SCOPE
            </span>
          </div>
          <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', marginTop: '0.35rem', marginBottom: 0 }}>
            Manage official letterhead logo, legal address, GSTIN, bank details, invoice numbering prefix, and custom dynamic dropdowns for <strong>{companyEntity}</strong>.
          </p>
        </div>

        <button onClick={loadSettings} disabled={isRefreshing} className="btn-secondary" style={{ padding: '0.55rem 1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <RefreshCw size={14} className={isRefreshing ? 'spin' : ''} /> {isRefreshing ? 'Syncing...' : 'Refresh'}
        </button>
      </div>

      {/* Subtab Navigation Bar */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={() => setActiveTab('profile')}
          className={activeTab === 'profile' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '0.6rem 1.25rem', fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '8px' }}
        >
          <Building size={16} /> 🏢 Corporate Profile & GST
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={activeTab === 'users' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '0.6rem 1.25rem', fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '8px' }}
        >
          <Users size={16} /> 👥 Staff Accounts & Access ({users.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('tags')}
          className={activeTab === 'tags' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '0.6rem 1.25rem', fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '8px' }}
        >
          <Sliders size={16} /> ⚙️ Dynamic Dropdowns & Tags
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('design')}
          className={activeTab === 'design' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '0.6rem 1.25rem', fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '8px' }}
        >
          <Palette size={16} /> 🎨 Document & Invoice Design Studio
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('approvals')}
          className={activeTab === 'approvals' ? 'btn-primary' : 'btn-secondary'}
          style={{ padding: '0.6rem 1.25rem', fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '8px' }}
        >
          <ShieldCheck size={16} /> 🛡️ Company Approvals & Policies
        </button>
      </div>

      {/* TAB 2: STAFF ACCOUNTS & PERMISSIONS FOR THIS COMPANY */}
      {activeTab === 'users' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div className="glass-panel" style={{ padding: '1.25rem 1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={18} color={accentColor} /> {companyEntity} — Staff Accounts & Access Control
                </h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                  Staff accounts authorized to access <strong>{companyEntity}</strong> dashboards, billing, and tools.
                </p>
              </div>

              <button
                type="button"
                onClick={handleCreateStaffUser}
                className="btn-primary"
                style={{ padding: '0.55rem 1.1rem', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', borderRadius: '8px', background: accentColor, borderColor: accentColor }}
              >
                <UserPlus size={16} /> + Add Staff Account
              </button>
            </div>

            {/* Staff Search Filter */}
            <div style={{ position: 'relative', marginTop: '1rem' }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
              <input
                type="text"
                placeholder="Filter staff by name or email..."
                value={userSearch}
                onChange={e => setUserSearch(e.target.value)}
                style={{ width: '100%', paddingLeft: 34, fontSize: '0.85rem', background: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', borderRadius: '6px' }}
              />
            </div>
          </div>

          {/* Staff Accounts Table */}
          <div className="glass-panel" style={{ padding: '1.25rem', overflowX: 'auto' }}>
            {usersLoading ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <RefreshCw className="spin" size={24} color={accentColor} />
                <p style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>Loading staff users list...</p>
              </div>
            ) : users.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <User size={32} color={accentColor} />
                <p style={{ marginTop: '0.5rem', fontWeight: 600 }}>No staff users allocated to {companyEntity} yet.</p>
                <button onClick={handleCreateStaffUser} className="btn-primary" style={{ marginTop: '0.5rem', padding: '0.4rem 1rem', fontSize: '0.82rem' }}>
                  Add First Staff User
                </button>
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-light)', textAlign: 'left', color: 'var(--text-muted)' }}>
                    <th style={{ padding: '0.65rem' }}>Staff Member</th>
                    <th style={{ padding: '0.65rem' }}>Email Address</th>
                    <th style={{ padding: '0.65rem' }}>Role</th>
                    <th style={{ padding: '0.65rem' }}>Screen Permissions</th>
                    <th style={{ padding: '0.65rem', textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users
                    .filter(u => !userSearch || u.name?.toLowerCase().includes(userSearch.toLowerCase()) || u.email?.toLowerCase().includes(userSearch.toLowerCase()))
                    .map(u => (
                      <tr key={u.id || u._id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                        <td style={{ padding: '0.75rem 0.65rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <div style={{ width: 28, height: 28, borderRadius: '50%', background: `${accentColor}30`, color: accentColor, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.75rem', fontWeight: 800 }}>
                              {(u.name || 'U').charAt(0).toUpperCase()}
                            </div>
                            {u.name}
                          </div>
                        </td>
                        <td style={{ padding: '0.75rem 0.65rem', color: 'var(--text-muted)' }}>{u.email}</td>
                        <td style={{ padding: '0.75rem 0.65rem' }}>
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: '999px',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            background: u.isMainAdmin || u.isAdmin ? '#ef444420' : u.role === 'admin' ? '#3b82f620' : '#10b98120',
                            color: u.isMainAdmin || u.isAdmin ? '#f87171' : u.role === 'admin' ? '#60a5fa' : '#34d399',
                            border: `1px solid ${u.isMainAdmin || u.isAdmin ? '#ef444450' : u.role === 'admin' ? '#3b82f650' : '#10b98150'}`
                          }}>
                            {u.isMainAdmin || u.isAdmin ? '👑 MAIN ADMIN' : u.role === 'admin' ? '🛡️ COMPANY ADMIN' : '👤 STANDARD STAFF'}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 0.65rem' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {u.role === 'admin' ? 'FULL ACCESS' : `${u.permissions?.length || 0} screens permitted`}
                          </span>
                        </td>
                        <td style={{ padding: '0.75rem 0.65rem', textAlign: 'center' }}>
                          <div style={{ display: 'flex', gap: '0.4rem', justifyContent: 'center' }}>
                            <button
                              onClick={() => handleEditStaffUser(u)}
                              className="btn-secondary"
                              style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                              title="Edit Staff Access"
                            >
                              <Edit2 size={13} /> Edit
                            </button>
                            <button
                              onClick={() => handleDeleteStaffUser(u)}
                              style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', background: 'rgba(239,68,68,0.15)', color: '#f87171', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '4px', cursor: 'pointer' }}
                              title="Delete Account"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* STAFF USER EDIT / CREATE MODAL */}
      {showUserModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          background: 'rgba(0,0,0,0.75)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '1rem'
        }}>
          <div style={{
            background: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: '16px',
            width: '100%',
            maxWidth: '560px',
            padding: '1.75rem',
            color: '#0f172a',
            boxShadow: '0 20px 40px rgba(0,0,0,0.15)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <UserPlus size={18} color={accentColor} />
                {editingUser ? `Edit Staff User: ${editingUser.name}` : `Create New Staff for ${companyEntity}`}
              </h3>
              <button onClick={() => setShowUserModal(false)} style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleUserSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '0.35rem' }}>Staff Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Ramesh Sharma"
                  value={userFormData.name}
                  onChange={e => setUserFormData(f => ({ ...f, name: e.target.value }))}
                  style={{ width: '100%', padding: '0.55rem 0.85rem', fontSize: '0.88rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #cbd5e1', color: '#0f172a' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '0.35rem' }}>Email Address *</label>
                <input
                  type="email"
                  required
                  placeholder="e.g. ramesh@elite.com"
                  value={userFormData.email}
                  onChange={e => setUserFormData(f => ({ ...f, email: e.target.value }))}
                  style={{ width: '100%', padding: '0.55rem 0.85rem', fontSize: '0.88rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #cbd5e1', color: '#0f172a' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '0.35rem' }}>
                  Password {editingUser ? '(Leave blank to keep existing password)' : '*'}
                </label>
                <input
                  type="password"
                  placeholder={editingUser ? '••••••••' : 'Enter password'}
                  value={userFormData.password}
                  onChange={e => setUserFormData(f => ({ ...f, password: e.target.value }))}
                  style={{ width: '100%', padding: '0.55rem 0.85rem', fontSize: '0.88rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #cbd5e1', color: '#0f172a' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '0.35rem' }}>Staff Role & Authorization</label>
                <select
                  value={userFormData.role}
                  onChange={e => setUserFormData(f => ({ ...f, role: e.target.value, permissions: e.target.value === 'admin' ? AVAILABLE_SCREENS.map(s => s.id) : f.permissions }))}
                  style={{ width: '100%', padding: '0.55rem 0.85rem', fontSize: '0.88rem', borderRadius: '6px', background: '#ffffff', border: '1px solid #cbd5e1', color: '#0f172a', fontWeight: 600 }}
                >
                  <option value="user">👤 Standard User (Selected Permissions Only)</option>
                  <option value="admin">🛡️ Company Admin (Full Access to {companyEntity})</option>
                </select>
              </div>

              {/* Screen Permissions selector for standard users */}
              {userFormData.role !== 'admin' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: '0.35rem' }}>
                    Permitted Screens ({userFormData.permissions.length} selected)
                  </label>
                  <div style={{ maxHeight: '160px', overflowY: 'auto', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', padding: '0.5rem' }}>
                    {AVAILABLE_SCREENS.map(scr => {
                      const isChecked = userFormData.permissions.includes(scr.id);
                      return (
                        <label key={scr.id} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.3rem 0.5rem', cursor: 'pointer', fontSize: '0.78rem', color: isChecked ? '#0284c7' : '#475569', fontWeight: isChecked ? 600 : 400 }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setUserFormData(f => {
                                const exists = f.permissions.includes(scr.id);
                                return {
                                  ...f,
                                  permissions: exists ? f.permissions.filter(p => p !== scr.id) : [...f.permissions, scr.id]
                                };
                              });
                            }}
                          />
                          {scr.label}
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setShowUserModal(false)} className="btn-secondary" style={{ padding: '0.5rem 1rem' }}>
                  Cancel
                </button>
                <button type="submit" disabled={userSubmitLoading} className="btn-primary" style={{ padding: '0.55rem 1.5rem', background: 'linear-gradient(135deg, #0284c7, #2563eb)', borderColor: '#0284c7', color: '#fff', fontWeight: 700, borderRadius: '8px' }}>
                  {userSubmitLoading ? 'Saving...' : editingUser ? 'Update Staff Account' : 'Create Staff Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FORM FOR PROFILE */}
      {activeTab === 'profile' && (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Company Logo & Letterhead Header */}
          <div className="glass-panel" style={{ padding: '1.5rem', borderTop: `3px solid ${accentColor}` }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: accentColor, marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <ImageIcon size={18} /> Company Letterhead Logo (Printed on Invoice PDFs)
            </h3>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1.75rem', flexWrap: 'wrap' }}>
              <div
                style={{
                  width: '200px',
                  height: '85px',
                  borderRadius: '12px',
                  border: `2px dashed ${form.companyLogo ? accentColor : 'var(--border-light)'}`,
                  background: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justify: 'center',
                  overflow: 'hidden',
                  position: 'relative',
                  boxShadow: form.companyLogo ? `0 4px 16px ${accentColor}25` : 'none'
                }}
              >
                {form.companyLogo ? (
                  <img src={form.companyLogo} alt="Company Logo" style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
                ) : (
                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', textAlign: 'center', padding: '0.5rem' }}>
                    No Logo Uploaded (Default will be used)
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <label
                    className="btn-primary"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      cursor: 'pointer',
                      padding: '0.65rem 1.25rem',
                      background: accentColor,
                      borderColor: accentColor
                    }}
                  >
                    <Upload size={16} /> Upload Company Logo Image
                    <input type="file" accept="image/png, image/jpeg, image/webp" onChange={handleLogoUpload} style={{ display: 'none' }} />
                  </label>

                  {form.companyLogo && (
                    <button
                      type="button"
                      onClick={handleRemoveLogo}
                      style={{
                        color: '#ef4444',
                        background: 'rgba(239,68,68,0.1)',
                        border: '1px solid rgba(239,68,68,0.25)',
                        padding: '0.6rem 1rem',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem'
                      }}
                    >
                      <Trash2 size={14} /> Remove Logo
                    </button>
                  )}
                </div>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                  Recommended: Transparent PNG logo (Max 2MB). This exact logo will print at the top left of all Tax Invoice PDFs for <strong>{companyEntity}</strong>.
                </span>
              </div>
            </div>
          </div>

          {/* Company Business Profile */}
          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <Building size={18} color={accentColor} /> Legal Business Profile & GSTIN
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1rem' }}>
              <div>
                <label className="form-label">Company / Firm Legal Name *</label>
                <input
                  type="text"
                  name="companyName"
                  value={form.companyName}
                  onChange={handleChange}
                  className="form-control"
                  style={{ fontWeight: 600 }}
                  required
                />
              </div>

              <div>
                <label className="form-label">GSTIN Number</label>
                <input
                  type="text"
                  name="companyGstin"
                  value={form.companyGstin}
                  onChange={handleCompanyGstinChange}
                  placeholder="24AAAAA0000A1Z5"
                  className="form-control"
                  style={{ textTransform: 'uppercase', letterSpacing: '0.5px' }}
                />
              </div>

              <div>
                <label className="form-label">Phone / Mobile</label>
                <input
                  type="text"
                  name="companyPhone"
                  value={form.companyPhone}
                  onChange={handleChange}
                  placeholder="+91 98765 43210"
                  className="form-control"
                />
              </div>

              <div>
                <label className="form-label">Email Address</label>
                <input
                  type="email"
                  name="companyEmail"
                  value={form.companyEmail}
                  onChange={handleChange}
                  placeholder="billing@company.com"
                  className="form-control"
                />
              </div>
            </div>

            <div style={{ marginTop: '1rem', borderTop: '1px dashed var(--border-light)', paddingTop: '1rem' }}>
              <label className="form-label" style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                Registered Office & Factory Address (Street / Building)
              </label>
              <textarea
                name="companyAddress"
                value={form.companyAddress}
                onChange={handleChange}
                rows={2}
                className="form-control"
                placeholder="e.g. Plot No-B/37, Siddheshwar Soc., Punagam Road"
              />
            </div>

            {/* Geo-Location 4-Column Address Grid with Free Pincode Auto-Fill */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.85rem', marginTop: '0.85rem' }}>
              <div>
                <label className="form-label" style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                  PIN Code {pincodeLoading && <RefreshCw size={12} className="spin" color="#2563eb" />}
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={form.companyPincode || ''}
                  onChange={handleCompanyPincodeChange}
                  onBlur={() => resolvePincode(form.companyPincode)}
                  placeholder="e.g. 395006 or 110024"
                  className="form-control"
                  style={{ fontWeight: 700, letterSpacing: '1px' }}
                />
                <span style={{ fontSize: '0.68rem', color: '#2563eb', display: 'block', marginTop: '2px' }}>
                  ⚡ Auto-fetches City, State & GST
                </span>
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>City / District</label>
                <input
                  type="text"
                  name="companyCity"
                  value={form.companyCity || ''}
                  onChange={handleCompanyCityChange}
                  onBlur={() => handleCompanyCityChange({ target: { value: form.companyCity } })}
                  placeholder="e.g. Surat, Delhi, Mumbai"
                  className="form-control"
                />
                <span style={{ fontSize: '0.68rem', color: '#64748b', display: 'block', marginTop: '2px' }}>
                  ⚡ Auto-sets State & Pincode
                </span>
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>State</label>
                <input
                  type="text"
                  name="companyState"
                  value={form.companyState || ''}
                  onChange={handleCompanyStateChange}
                  placeholder="e.g. Gujarat"
                  className="form-control"
                />
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>State GST Code</label>
                <input
                  type="text"
                  name="companyStateCode"
                  value={form.companyStateCode || ''}
                  onChange={handleChange}
                  placeholder="24"
                  className="form-control"
                  style={{ fontWeight: 700, textAlign: 'center' }}
                />
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>Country</label>
                <input
                  type="text"
                  name="companyCountry"
                  value={form.companyCountry || 'India'}
                  onChange={handleChange}
                  placeholder="India"
                  className="form-control"
                />
              </div>
            </div>
          </div>

          {/* Bank & Payment Details - Dynamic Multi-Bank Per Company */}
          <div className="glass-panel" style={{ padding: '1.5rem', borderTop: '3px solid #10b981' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#059669', margin: '0 0 4px 0', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                  <Landmark size={18} /> Company Bank Accounts (Dynamic Multi-Bank)
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                  Every company can add, manage, and use multiple bank accounts. The <strong>Primary Account</strong> is printed on Tax Invoices & Delivery Challans.
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.78rem', background: '#ecfdf5', color: '#047857', padding: '3px 10px', borderRadius: '12px', fontWeight: 700, border: '1px solid #a7f3d0' }}>
                  {(form.companyBanks || []).length} Bank Account{(form.companyBanks || []).length === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowAddBankForm(prev => !prev)}
                  className={showAddBankForm ? 'btn-secondary' : 'btn-primary'}
                  style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '5px', borderRadius: '7px' }}
                >
                  {showAddBankForm ? <X size={14} /> : <Plus size={14} />}
                  <span>{showAddBankForm ? 'Cancel' : '+ Add Bank Account'}</span>
                </button>
              </div>
            </div>

            {/* Inline Add Bank Form */}
            {showAddBankForm && (
              <div style={{
                background: '#f8fafc',
                border: '1.5px dashed #10b981',
                borderRadius: '10px',
                padding: '1.25rem',
                marginBottom: '1.5rem',
                boxShadow: '0 4px 12px rgba(16, 185, 129, 0.08)'
              }}>
                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#047857', marginBottom: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Plus size={15} /> Add New Bank Account for {companyEntity}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Bank Name *</label>
                    <input
                      type="text"
                      value={newBankInput.bankName}
                      onChange={e => setNewBankInput(p => ({ ...p, bankName: e.target.value }))}
                      placeholder="e.g. HDFC Bank, ICICI Bank, Kotak"
                      className="form-control"
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Account Number *</label>
                    <input
                      type="text"
                      value={newBankInput.accountNo}
                      onChange={e => setNewBankInput(p => ({ ...p, accountNo: e.target.value }))}
                      placeholder="e.g. 50200012345678"
                      className="form-control"
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>IFSC Code</label>
                    <input
                      type="text"
                      value={newBankInput.ifscCode}
                      onChange={e => setNewBankInput(p => ({ ...p, ifscCode: e.target.value.toUpperCase() }))}
                      placeholder="e.g. HDFC0001234"
                      className="form-control"
                      style={{ textTransform: 'uppercase' }}
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Branch Name</label>
                    <input
                      type="text"
                      value={newBankInput.branch}
                      onChange={e => setNewBankInput(p => ({ ...p, branch: e.target.value }))}
                      placeholder="e.g. Ring Road Branch, Surat"
                      className="form-control"
                    />
                  </div>
                  <div>
                    <label className="form-label" style={{ fontSize: '0.78rem' }}>Account Type</label>
                    <select
                      value={newBankInput.accountType}
                      onChange={e => setNewBankInput(p => ({ ...p, accountType: e.target.value }))}
                      className="form-control"
                    >
                      <option value="Current">Current Account</option>
                      <option value="Savings">Savings Account</option>
                      <option value="CC / OD">Cash Credit / OD</option>
                    </select>
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                    <ToggleSwitch
                      checked={Boolean(newBankInput.isDefault || (form.companyBanks || []).length === 0)}
                      onChange={(next) => setNewBankInput(p => ({ ...p, isDefault: next }))}
                      size="sm"
                      accent="emerald"
                      showLabel={false}
                      ariaLabel="Set as default bank"
                    />
                    <span>Set as Primary Bank (Printed on Tax Invoices & Challans)</span>
                  </label>
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => setShowAddBankForm(false)}
                      className="btn-secondary"
                      style={{ padding: '0.45rem 1rem', fontSize: '0.82rem' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAddCompanyBank}
                      className="btn-primary"
                      style={{ padding: '0.45rem 1.25rem', fontSize: '0.82rem', background: '#10b981', borderColor: '#10b981' }}
                    >
                      Save Bank
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* List of Configured Company Bank Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {(!form.companyBanks || form.companyBanks.length === 0) ? (
                <div style={{
                  padding: '2rem 1rem',
                  textAlign: 'center',
                  background: '#f8fafc',
                  borderRadius: '8px',
                  border: '1px dashed #cbd5e1',
                  color: '#64748b',
                  fontSize: '0.86rem'
                }}>
                  <Landmark size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.5, color: '#10b981' }} />
                  <p style={{ margin: 0, fontWeight: 600 }}>No bank accounts configured for {companyEntity} yet.</p>
                  <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
                    Click <strong>"+ Add Bank Account"</strong> to add this company's bank accounts.
                  </p>
                </div>
              ) : (
                form.companyBanks.map((b, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: b.isDefault ? '#f0fdf4' : '#ffffff',
                      border: b.isDefault ? '1.5px solid #10b981' : '1px solid #e2e8f0',
                      borderRadius: '10px',
                      padding: '1rem 1.25rem',
                      boxShadow: b.isDefault ? '0 2px 8px rgba(16, 185, 129, 0.12)' : '0 1px 3px rgba(0,0,0,0.03)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '8px',
                          background: b.isDefault ? '#10b981' : '#e2e8f0',
                          color: b.isDefault ? '#ffffff' : '#475569',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}>
                          <Landmark size={17} />
                        </span>
                        <div>
                          <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>
                            {b.bankName || 'Unnamed Bank'}
                          </span>
                          <span style={{
                            marginLeft: '8px',
                            fontSize: '0.7rem',
                            padding: '2px 8px',
                            borderRadius: '10px',
                            background: '#f1f5f9',
                            color: '#475569',
                            fontWeight: 700
                          }}>
                            {b.accountType || 'Current'}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {b.isDefault ? (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.74rem',
                            fontWeight: 800,
                            padding: '4px 10px',
                            borderRadius: '12px',
                            background: '#10b981',
                            color: '#ffffff',
                            boxShadow: '0 1px 4px rgba(16,185,129,0.3)'
                          }}>
                            <Star size={12} fill="#ffffff" /> Primary (Printed on Invoices)
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetDefaultCompanyBank(idx)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '8px',
                              border: '1px solid #cbd5e1',
                              background: '#ffffff',
                              color: '#475569',
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              cursor: 'pointer'
                            }}
                            title="Make this bank the primary bank printed on Invoices and Challans"
                          >
                            Set as Primary
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleRemoveCompanyBank(idx)}
                          style={{
                            padding: '5px',
                            borderRadius: '6px',
                            border: 'none',
                            background: 'transparent',
                            color: '#ef4444',
                            cursor: 'pointer'
                          }}
                          title="Delete this bank account"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>

                    {/* Bank Details Inputs */}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                      <div>
                        <label className="form-label" style={{ fontSize: '0.74rem', color: '#64748b' }}>Bank Name</label>
                        <input
                          type="text"
                          value={b.bankName || ''}
                          onChange={e => handleUpdateCompanyBank(idx, 'bankName', e.target.value)}
                          className="form-control"
                          style={{ fontSize: '0.84rem' }}
                        />
                      </div>
                      <div>
                        <label className="form-label" style={{ fontSize: '0.74rem', color: '#64748b' }}>Account Number</label>
                        <input
                          type="text"
                          value={b.accountNo || ''}
                          onChange={e => handleUpdateCompanyBank(idx, 'accountNo', e.target.value)}
                          className="form-control"
                          style={{ fontSize: '0.84rem' }}
                        />
                      </div>
                      <div>
                        <label className="form-label" style={{ fontSize: '0.74rem', color: '#64748b' }}>IFSC Code</label>
                        <input
                          type="text"
                          value={b.ifscCode || ''}
                          onChange={e => handleUpdateCompanyBank(idx, 'ifscCode', e.target.value.toUpperCase())}
                          className="form-control"
                          style={{ fontSize: '0.84rem', textTransform: 'uppercase' }}
                        />
                      </div>
                      <div>
                        <label className="form-label" style={{ fontSize: '0.74rem', color: '#64748b' }}>Branch</label>
                        <input
                          type="text"
                          value={b.branch || ''}
                          onChange={e => handleUpdateCompanyBank(idx, 'branch', e.target.value)}
                          placeholder="Branch Name (Optional)"
                          className="form-control"
                          style={{ fontSize: '0.84rem' }}
                        />
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Invoice Numbering & Sequence */}
          <div className="glass-panel" style={{ padding: '1.5rem' }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#f59e0b', marginBottom: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <FileText size={18} /> Invoice Prefix, Starting Sequence & Suffix Settings
            </h3>
            <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginBottom: '1.15rem' }}>
              Configure invoice numbering format: place a Prefix (before / front), Starting Sequence Number (middle), and Suffix (behind / after). Both sides are customizable based on your business requirements.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  1. Prefix (Before / Front)
                </label>
                <input
                  type="text"
                  name="invoicePrefix"
                  value={form.invoicePrefix || ''}
                  onChange={handleChange}
                  placeholder={companyEntity === 'Elite Fabtex' ? 'EF-2627-' : 'EE-2627-'}
                  className="form-control"
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: '3px' }}>
                  Text before number (e.g. <code>{companyEntity === 'Elite Fabtex' ? 'EF-2627-' : 'EE-2627-'}</code> or <code>INV/</code>)
                </span>
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  2. Starting Sequence Number
                </label>
                <input
                  type="number"
                  name="startingInvoiceNo"
                  value={form.startingInvoiceNo}
                  onChange={handleChange}
                  className="form-control"
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: '3px' }}>
                  Next counter (e.g. <code>1</code> or <code>1001</code>)
                </span>
              </div>

              <div>
                <label className="form-label" style={{ fontWeight: 700 }}>
                  3. Suffix (Behind / After)
                </label>
                <input
                  type="text"
                  name="invoiceSuffix"
                  value={form.invoiceSuffix || ''}
                  onChange={handleChange}
                  placeholder="e.g. /26-27 or -GST (Optional)"
                  className="form-control"
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block', marginTop: '3px' }}>
                  Optional text behind number (e.g. <code>/26-27</code>)
                </span>
              </div>
            </div>

            {/* Live Invoice Preview Box */}
            <div style={{
              marginTop: '1.15rem',
              padding: '0.85rem 1.15rem',
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.08), rgba(217, 119, 6, 0.04))',
              borderRadius: '10px',
              border: '1.5px solid rgba(245, 158, 11, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem'
            }}>
              <div>
                <span style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', color: '#b45309', letterSpacing: '0.5px', display: 'block' }}>
                  Live Invoice Number Preview
                </span>
                <div style={{ fontSize: '1.2rem', fontWeight: 900, color: '#92400e', marginTop: '3px', fontFamily: 'monospace' }}>
                  {form.invoicePrefix || ''}
                  <span style={{ color: '#2563eb', textDecoration: 'underline' }}>
                    {(form.invoicePrefix || '').endsWith('-') ? String(form.startingInvoiceNo || 1).padStart(4, '0') : (form.startingInvoiceNo || 1)}
                  </span>
                  {form.invoiceSuffix || ''}
                </div>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#78350f', background: '#fef3c7', padding: '0.35rem 0.65rem', borderRadius: '6px', fontWeight: 700, border: '1px solid #fde68a' }}>
                Format: [Prefix] + [Sequence] + [Suffix]
              </div>
            </div>

            <div style={{ marginTop: '1rem' }}>
              <label className="form-label">Terms & Conditions (Printed on Invoice Footer)</label>
              <textarea
                name="companyTerms"
                value={form.companyTerms}
                onChange={handleChange}
                rows={3}
                className="form-control"
              />
            </div>
          </div>



          {/* Save Action */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '0.5rem' }}>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary"
              style={{
                padding: '0.85rem 3rem',
                fontSize: '1rem',
                fontWeight: 800,
                background: `linear-gradient(135deg, ${accentColor} 0%, #4c1d95 100%)`,
                borderColor: accentColor,
                boxShadow: `0 4px 18px ${accentColor}40`,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.6rem'
              }}
            >
              {saving ? <RefreshCw className="spin" size={18} /> : <CheckCircle2 size={18} />} Save All Company Settings
            </button>
          </div>
        </form>
      )}

      {/* TAB 3: DYNAMIC DROPDOWNS & TAGS */}
      {activeTab === 'tags' && (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Purchase Types Dynamic Manager */}
          <div className="glass-panel" style={{ padding: '1.5rem', borderTop: `3px solid #2563eb` }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#1d4ed8', margin: '0 0 4px 0', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                  <Package size={18} /> Type of Purchase (Dynamic Per Company)
                </h3>
                <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: 0 }}>
                  Configure the purchase types available in Purchase Register & Billing for <strong>{companyEntity}</strong>. If a company doesn't need a type, simply remove it. Add any custom types needed.
                </p>
              </div>
              <span style={{ fontSize: '0.78rem', background: '#dbeafe', color: '#1e40af', padding: '3px 10px', borderRadius: '12px', fontWeight: 700 }}>
                {(form.purchaseTypes || []).length} Active Types
              </span>
            </div>

            {/* List of active purchase types */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '1.25rem', minHeight: '40px', padding: '10px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              {(form.purchaseTypes || []).length === 0 ? (
                <span style={{ fontSize: '0.82rem', color: '#94a3b8', fontStyle: 'italic', padding: '4px' }}>
                  No purchase types configured. Add a type below.
                </span>
              ) : (
                (form.purchaseTypes || []).map((pt, idx) => {
                  const isInv = /inventory/i.test(pt);
                  const isExp = /expense/i.test(pt);
                  const isAst = /asset/i.test(pt);
                  const icon = isAst ? '🏛️' : isExp ? '💼' : isInv ? '📦' : /fabric|gray|yarn|textile/i.test(pt) ? '🧵' : '🏷️';
                  const bg = isAst ? '#f5f3ff' : isExp ? '#fef3c7' : isInv ? '#eff6ff' : '#ffffff';
                  const color = isAst ? '#7c3aed' : isExp ? '#b45309' : isInv ? '#1d4ed8' : '#334155';
                  const border = isAst ? '#ddd6fe' : isExp ? '#fde68a' : isInv ? '#bfdbfe' : '#cbd5e1';

                  return (
                    <span
                      key={idx}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '6px 14px',
                        borderRadius: '20px',
                        background: bg,
                        color: color,
                        border: `1px solid ${border}`,
                        fontWeight: 700,
                        fontSize: '0.84rem',
                        boxShadow: '0 1px 3px rgba(0,0,0,0.04)'
                      }}
                    >
                      <span>{icon} {pt}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveTag('purchaseTypes', pt)}
                        title={`Remove ${pt} for this company`}
                        style={{
                          background: 'none',
                          border: 'none',
                          color: '#ef4444',
                          cursor: 'pointer',
                          padding: '1px 3px',
                          display: 'inline-flex',
                          alignItems: 'center',
                          borderRadius: '4px'
                        }}
                      >
                        <X size={14} />
                      </button>
                    </span>
                  );
                })
              )}
            </div>

            {/* Input to add new type */}
            <div style={{ display: 'flex', gap: '0.75rem', maxWidth: '540px' }}>
              <input
                type="text"
                value={newTagInput.purchaseTypes || ''}
                onChange={e => setNewTagInput(t => ({ ...t, purchaseTypes: e.target.value }))}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag('purchaseTypes');
                  }
                }}
                placeholder="Add purchase type (e.g. Raw Material, Gray Fabric, Job Work...)"
                className="form-control"
              />
              <button
                type="button"
                onClick={() => handleAddTag('purchaseTypes')}
                className="btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', whiteSpace: 'nowrap', padding: '0.6rem 1.25rem', background: '#2563eb', borderColor: '#2563eb' }}
              >
                <Plus size={16} /> Add Type
              </button>
            </div>
          </div>

          {/* Fabrics & Qualities Dynamic Manager */}
          <div className="glass-panel" style={{ padding: '1.5rem', borderTop: `3px solid #10b981` }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#059669', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <Layers size={18} /> Fabric Qualities
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Dynamic fabric qualities dropdown options for <strong>{companyEntity}</strong>.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '1.25rem', minHeight: '40px', padding: '10px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              {(form.fabrics || []).length === 0 ? (
                <span style={{ fontSize: '0.82rem', color: '#94a3b8', fontStyle: 'italic', padding: '4px' }}>No fabrics configured.</span>
              ) : (
                (form.fabrics || []).map((fab, idx) => (
                  <span
                    key={idx}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '5px 12px',
                      borderRadius: '20px',
                      background: '#f0fdf4',
                      color: '#166534',
                      border: '1px solid #bbf7d0',
                      fontWeight: 600,
                      fontSize: '0.82rem'
                    }}
                  >
                    <span>{fab}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag('fabrics', fab)}
                      style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '1px 3px' }}
                    >
                      <X size={14} />
                    </button>
                  </span>
                ))
              )}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', maxWidth: '820px', alignItems: 'center' }}>
              <input
                type="text"
                value={newTagInput.fabrics || ''}
                onChange={e => setNewTagInput(t => ({ ...t, fabrics: e.target.value }))}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag('fabrics');
                  }
                }}
                placeholder="Fabric quality (e.g. Pure Viscose, Cotton Cambric...)"
                className="form-control"
                style={{ flex: '1 1 220px' }}
              />
              <select
                value={newTagInput.fabricType || ''}
                onChange={e => setNewTagInput(t => ({ ...t, fabricType: e.target.value }))}
                className="form-control"
                style={{ width: '130px' }}
                title="Fabric Type"
              >
                <option value="">Type (Opt)</option>
                <option value="Woven">Woven</option>
                <option value="Knitted">Knitted</option>
                <option value="Blend">Blend</option>
                <option value="Silk/Satin">Silk / Satin</option>
                <option value="Non-Woven">Non-Woven</option>
              </select>
              <input
                type="number"
                min="0"
                value={newTagInput.fabricGsm || ''}
                onChange={e => setNewTagInput(t => ({ ...t, fabricGsm: e.target.value }))}
                placeholder="GSM"
                className="form-control"
                style={{ width: '85px' }}
                title="Fabric GSM"
              />
              <input
                type="text"
                value={newTagInput.fabricWidth || ''}
                onChange={e => setNewTagInput(t => ({ ...t, fabricWidth: e.target.value }))}
                placeholder='Width (")'
                className="form-control"
                style={{ width: '95px' }}
                title="Fabric Width / Panna in inches"
              />
              <button
                type="button"
                onClick={() => handleAddTag('fabrics')}
                className="btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', whiteSpace: 'nowrap', padding: '0.6rem 1.25rem', background: '#10b981', borderColor: '#10b981' }}
              >
                <Plus size={16} /> Add Fabric
              </button>
            </div>
          </div>

          {/* Product Categories */}
          <div className="glass-panel" style={{ padding: '1.5rem', borderTop: `3px solid #8b5cf6` }}>
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#7c3aed', marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
              <Tag size={18} /> Product & Item Categories
            </h3>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginBottom: '1rem' }}>
              Item categories used across Invoicing, Purchases and Product Catalog for <strong>{companyEntity}</strong>.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', marginBottom: '1.25rem', minHeight: '40px', padding: '10px', background: '#f8fafc', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              {(form.categories || []).length === 0 ? (
                <span style={{ fontSize: '0.82rem', color: '#94a3b8', fontStyle: 'italic', padding: '4px' }}>No categories configured.</span>
              ) : (
                (form.categories || []).map((cat, idx) => (
                  <span
                    key={idx}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '5px 12px',
                      borderRadius: '20px',
                      background: '#f5f3ff',
                      color: '#6d28d9',
                      border: '1px solid #ddd6fe',
                      fontWeight: 600,
                      fontSize: '0.82rem'
                    }}
                  >
                    <span>{cat}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag('categories', cat)}
                      style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '1px 3px' }}
                    >
                      <X size={14} />
                    </button>
                  </span>
                ))
              )}
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', maxWidth: '540px' }}>
              <input
                type="text"
                value={newTagInput.categories || ''}
                onChange={e => setNewTagInput(t => ({ ...t, categories: e.target.value }))}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag('categories');
                  }
                }}
                placeholder="Add category (e.g. Sarees, Kurtis, Digital Print, Gray Fabric...)"
                className="form-control"
              />
              <button
                type="button"
                onClick={() => handleAddTag('categories')}
                className="btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', whiteSpace: 'nowrap', padding: '0.6rem 1.25rem', background: '#8b5cf6', borderColor: '#8b5cf6' }}
              >
                <Plus size={16} /> Add Category
              </button>
            </div>
          </div>

          {/* Save Action */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '0.5rem' }}>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary"
              style={{
                padding: '0.85rem 3rem',
                fontSize: '1rem',
                fontWeight: 800,
                background: `linear-gradient(135deg, ${accentColor} 0%, #4c1d95 100%)`,
                borderColor: accentColor,
                boxShadow: `0 4px 18px ${accentColor}40`,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.6rem'
              }}
            >
              {saving ? <RefreshCw className="spin" size={18} /> : <CheckCircle2 size={18} />} Save All Company Settings
            </button>
          </div>
        </form>
      )}

      {/* TAB 4: VISUAL DOCUMENT & INVOICE DESIGN STUDIO */}
      {activeTab === 'design' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Sub-mode selector pills */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f1f5f9', padding: '0.4rem 0.6rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setDesignStudioMode('visual')}
                style={{
                  padding: '0.45rem 1rem',
                  borderRadius: '7px',
                  border: 'none',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  backgroundColor: designStudioMode === 'visual' ? '#0284c7' : 'transparent',
                  color: designStudioMode === 'visual' ? '#ffffff' : '#64748b',
                  boxShadow: designStudioMode === 'visual' ? '0 2px 8px rgba(2, 132, 199, 0.25)' : 'none'
                }}
              >
                🎨 Visual A4 Canvas Studio (Invoices, Challans, Job Cards)
              </button>
              <button
                type="button"
                onClick={() => setDesignStudioMode('classic')}
                style={{
                  padding: '0.45rem 1rem',
                  borderRadius: '7px',
                  border: 'none',
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  cursor: 'pointer',
                  backgroundColor: designStudioMode === 'classic' ? '#0284c7' : 'transparent',
                  color: designStudioMode === 'classic' ? '#ffffff' : '#64748b',
                  boxShadow: designStudioMode === 'classic' ? '0 2px 8px rgba(2, 132, 199, 0.25)' : 'none'
                }}
              >
                ⚙️ Classic Challan Form Settings
              </button>
            </div>
            <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>
              Live Print Rendering Powered by Puppeteer
            </span>
          </div>

          {/* Render Active Studio */}
          {designStudioMode === 'visual' ? (
            <DocumentDesignStudio companyEntity={companyEntity} />
          ) : (
            <CompanyDesignStudio
              companyEntity={companyEntity}
              accentColor={accentColor}
              companyForm={form}
              challanDesign={form.challanDesign || {}}
              reportDesign={form.reportDesign || {}}
              onChangeChallan={handleChallanDesignChange}
              onChangeReport={handleReportDesignChange}
              onSave={handleSubmit}
              saving={saving}
            />
          )}
        </div>
      )}

      {/* TAB 5: COMPANY APPROVALS & POLICIES */}
      {activeTab === 'approvals' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <AdminChangeApprovalQueue companyEntity={companyEntity} currentUser={currentUser} />
        </div>
      )}
    </div>
  );
}
