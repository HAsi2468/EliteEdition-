import React, { useState, useEffect } from 'react';
import { api } from '../services/api';
import {
  Camera,
  CheckCircle2,
  XCircle,
  Plus,
  Trash2,
  Upload,
  User,
  Briefcase,
  Users,
  CreditCard,
  FileCheck,
  Building2,
  Eye,
  AlertCircle,
  RotateCw,
  Check,
  Clock
} from 'lucide-react';

function calcAgeFromDob(dobStr) {
  if (!dobStr) return '';
  const dob = new Date(dobStr);
  if (Number.isNaN(dob.getTime())) return '';
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age;
}

function toDateInputValue(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function buildInitialState(initialData = null, userSeed = null) {
  const src = initialData || userSeed || {};
  const dobVal = toDateInputValue(src.dob);
  const computedAge = dobVal ? calcAgeFromDob(dobVal) : (src.age ?? '');
  const companies = Array.isArray(src.experience?.companies) ? src.experience.companies : [];
  return {
    employeeCode: src.employeeCode || '',
    imageUrl: src.imageUrl || '',
    positionId: src.positionId?._id || src.positionId?.id || src.positionId || '',
    applicationDate: toDateInputValue(src.applicationDate) || new Date().toISOString().slice(0, 10),
    pin: '',
    isActive: src.isActive !== undefined ? Boolean(src.isActive) : true,
    onboardingStatus: src.onboardingStatus || 'pending_submission',
    reviewNote: src.reviewNote || '',

    referencePerson: {
      name: src.referencePerson?.name || '',
      contactNumber: src.referencePerson?.contactNumber || '',
      relation: src.referencePerson?.relation || '',
    },

    surname: src.surname || '',
    firstName: src.firstName || '',
    parentsName: src.parentsName || '',
    dob: dobVal,
    age: computedAge,
    languagesKnown: src.languagesKnown || '',
    permanentAddress: src.permanentAddress || '',
    contactNumber: src.contactNumber || '',
    homeContactNumber: src.homeContactNumber || '',
    maritalStatus: src.maritalStatus || '',
    familyMembersCount: src.familyMembersCount ?? '',

    aadharNumber: src.aadharNumber || '',
    panNumber: (src.panNumber || '').toUpperCase(),
    bankDetails: {
      accountHolderName: src.bankDetails?.accountHolderName || '',
      bankName: src.bankDetails?.bankName || '',
      accountNumber: src.bankDetails?.accountNumber || '',
      ifscCode: (src.bankDetails?.ifscCode || '').toUpperCase(),
      branchName: src.bankDetails?.branchName || '',
      upiId: src.bankDetails?.upiId || '',
    },

    documents: {
      aadharCard: Boolean(src.documents?.aadharCard || src.documentImages?.aadharCard),
      panCard: Boolean(src.documents?.panCard || src.documentImages?.panCard),
      chequePhoto: Boolean(src.documents?.chequePhoto || src.documentImages?.chequePhoto),
      twoPhotos: Boolean(src.documents?.twoPhotos || (src.documentImages?.photo1 && src.documentImages?.photo2)),
    },
    documentImages: {
      aadharCard: src.documentImages?.aadharCard || '',
      panCard: src.documentImages?.panCard || '',
      chequePhoto: src.documentImages?.chequePhoto || '',
      photo1: src.documentImages?.photo1 || '',
      photo2: src.documentImages?.photo2 || '',
    },

    experience: {
      totalYears: src.experience?.totalYears ?? 0,
      companies: companies.map((c) => ({ companyName: c.companyName || '', years: c.years ?? '' })),
    },
  };
}

export default function EmployeeOnboardingForm({
  mode = 'admin', // 'admin' | 'self'
  initialData = null,
  userSeed = null,
  positions = [],
  onPositionsUpdated,
  onSaved,
  onReviewed,
  onCancel,
}) {
  const [form, setForm] = useState(() => buildInitialState(initialData, userSeed));
  const [uploadingKey, setUploadingKey] = useState('');
  const [savingMode, setSavingMode] = useState(''); // 'save' | 'draft' | 'submit' | 'approve' | 'reject'
  const [error, setError] = useState('');
  const [ifscHint, setIfscHint] = useState('');
  const [quickPosName, setQuickPosName] = useState('');
  const [addingPos, setAddingPos] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [previewImg, setPreviewImg] = useState('');

  useEffect(() => {
    setForm(buildInitialState(initialData, userSeed));
  }, [initialData, userSeed]);

  const builtFullName = [form.surname, form.firstName, form.parentsName]
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .join(' ');

  const isUnder18 = form.dob && form.age !== '' && Number(form.age) < 18;
  const isEditing = Boolean(initialData?._id || initialData?.id);

  const handleDobChange = (val) => {
    const computed = calcAgeFromDob(val);
    setForm((prev) => ({ ...prev, dob: val, age: computed }));
  };

  const handleIfscChange = async (raw) => {
    const upper = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 11);
    setForm((prev) => ({
      ...prev,
      bankDetails: { ...prev.bankDetails, ifscCode: upper },
    }));
    setIfscHint('');
    if (/^[A-Z]{4}0[A-Z0-9]{6}$/.test(upper)) {
      const info = await api.lookupIfscDetails(upper);
      if (info && (info.bankName || info.branchName)) {
        setForm((prev) => ({
          ...prev,
          bankDetails: {
            ...prev.bankDetails,
            bankName: prev.bankDetails.bankName || info.bankName,
            branchName: prev.bankDetails.branchName || info.branchName,
          },
        }));
        setIfscHint(`Verified: ${info.bankName}${info.branchName ? ` — ${info.branchName}` : ''}`);
      }
    }
  };

  const handleUploadFile = async (file, targetKey) => {
    if (!file) return;
    setError('');
    setUploadingKey(targetKey);
    try {
      const res = await api.uploadEmployeeAsset(file, form.employeeCode || form.contactNumber || 'staff');
      const url = res?.url || res?.fileUrl;
      if (!url) throw new Error('Upload succeeded but URL was missing.');

      if (targetKey === 'passport') {
        setForm((prev) => ({ ...prev, imageUrl: url }));
      } else {
        setForm((prev) => {
          const nextImgs = { ...prev.documentImages, [targetKey]: url };
          return {
            ...prev,
            documentImages: nextImgs,
            documents: {
              aadharCard: targetKey === 'aadharCard' ? true : prev.documents.aadharCard,
              panCard: targetKey === 'panCard' ? true : prev.documents.panCard,
              chequePhoto: targetKey === 'chequePhoto' ? true : prev.documents.chequePhoto,
              twoPhotos: (nextImgs.photo1 && nextImgs.photo2) ? true : prev.documents.twoPhotos,
            },
          };
        });
      }
    } catch (err) {
      setError(err.message || 'Image upload failed.');
    } finally {
      setUploadingKey('');
    }
  };

  const clearDocumentImage = (targetKey) => {
    setForm((prev) => {
      const nextImgs = { ...prev.documentImages, [targetKey]: '' };
      return {
        ...prev,
        documentImages: nextImgs,
        documents: {
          aadharCard: targetKey === 'aadharCard' ? false : prev.documents.aadharCard,
          panCard: targetKey === 'panCard' ? false : prev.documents.panCard,
          chequePhoto: targetKey === 'chequePhoto' ? false : prev.documents.chequePhoto,
          twoPhotos: (targetKey === 'photo1' || targetKey === 'photo2')
            ? Boolean(nextImgs.photo1 && nextImgs.photo2)
            : prev.documents.twoPhotos,
        },
      };
    });
  };

  const addExperienceRow = () => {
    setForm((prev) => ({
      ...prev,
      experience: {
        ...prev.experience,
        companies: [...prev.experience.companies, { companyName: '', years: '' }],
      },
    }));
  };

  const updateExperienceRow = (idx, field, value) => {
    setForm((prev) => {
      const nextCompanies = prev.experience.companies.map((c, i) =>
        i === idx ? { ...c, [field]: value } : c
      );
      const sumYears = Number(
        nextCompanies.reduce((acc, c) => acc + (parseFloat(c.years) || 0), 0).toFixed(1)
      );
      return {
        ...prev,
        experience: {
          totalYears: sumYears,
          companies: nextCompanies,
        },
      };
    });
  };

  const removeExperienceRow = (idx) => {
    setForm((prev) => {
      const nextCompanies = prev.experience.companies.filter((_, i) => i !== idx);
      const sumYears = Number(
        nextCompanies.reduce((acc, c) => acc + (parseFloat(c.years) || 0), 0).toFixed(1)
      );
      return {
        ...prev,
        experience: {
          totalYears: sumYears,
          companies: nextCompanies,
        },
      };
    });
  };

  const handleQuickAddPosition = async () => {
    const clean = quickPosName.trim();
    if (!clean) return;
    setAddingPos(true);
    setError('');
    try {
      const res = await api.createPosition({ name: clean });
      const created = res?.data;
      setQuickPosName('');
      if (onPositionsUpdated) await onPositionsUpdated();
      if (created?.id || created?._id) {
        setForm((prev) => ({ ...prev, positionId: created.id || created._id }));
      }
    } catch (err) {
      setError(err.message || 'Failed to add position.');
    } finally {
      setAddingPos(false);
    }
  };

  const buildPayload = () => ({
    imageUrl: form.imageUrl,
    positionId: form.positionId || undefined,
    applicationDate: form.applicationDate || undefined,
    ...(form.pin.trim() ? { pin: form.pin.trim() } : {}),
    isActive: form.isActive,
    referencePerson: form.referencePerson,
    surname: form.surname.trim(),
    firstName: form.firstName.trim(),
    parentsName: form.parentsName.trim(),
    name: builtFullName,
    dob: form.dob || null,
    age: form.age === '' ? null : Number(form.age),
    languagesKnown: form.languagesKnown.trim(),
    permanentAddress: form.permanentAddress.trim(),
    contactNumber: form.contactNumber.trim(),
    homeContactNumber: form.homeContactNumber.trim(),
    maritalStatus: form.maritalStatus,
    familyMembersCount: form.familyMembersCount === '' ? null : Number(form.familyMembersCount),
    aadharNumber: form.aadharNumber.trim(),
    panNumber: form.panNumber.trim().toUpperCase(),
    bankDetails: {
      ...form.bankDetails,
      ifscCode: (form.bankDetails.ifscCode || '').trim().toUpperCase(),
    },
    documents: form.documents,
    documentImages: form.documentImages,
    experience: {
      totalYears: Number(form.experience.totalYears) || 0,
      companies: form.experience.companies
        .map((c) => ({ companyName: String(c.companyName || '').trim(), years: Number(c.years) || 0 }))
        .filter((c) => c.companyName || c.years > 0),
    },
  });

  const validateClient = (strictSubmit = false) => {
    if (!form.surname.trim() || !form.firstName.trim()) {
      return 'Surname and First Name are required.';
    }
    if ((mode === 'admin' || strictSubmit) && !form.positionId) {
      return 'Application For (Work / Position) is required.';
    }
    const digits = form.contactNumber.replace(/\D/g, '');
    if ((mode === 'admin' || strictSubmit) && digits.length < 10) {
      return 'Primary Mobile Number (10 digits) is required.';
    }
    if (strictSubmit && !form.dob) {
      return 'Date of Birth (D.O.B.) is required to submit.';
    }
    if (isUnder18) {
      return 'Employee must be at least 18 years old.';
    }
    if (form.panNumber.trim() && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(form.panNumber.trim().toUpperCase())) {
      return 'PAN Card No. format looks invalid (example: ABCDE1234F).';
    }
    if (form.bankDetails.ifscCode.trim() && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.bankDetails.ifscCode.trim().toUpperCase())) {
      return 'IFSC Code format looks invalid (example: HDFC0001234).';
    }
    return '';
  };

  const errorBannerRef = React.useRef(null);

  const focusErrorBanner = () => {
    setTimeout(() => {
      if (errorBannerRef.current) {
        errorBannerRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
        errorBannerRef.current.focus();
      }
    }, 10);
  };

  const handleAction = async (actionType) => {
    const strict = actionType === 'submit';
    const validationErr = validateClient(strict);
    if (validationErr) {
      setError(validationErr);
      focusErrorBanner();
      return;
    }

    setError('');
    setSavingMode(actionType);
    try {
      const payload = buildPayload();
      let res;
      if (mode === 'self') {
        res = actionType === 'submit'
          ? await api.submitMyEmployeeOnboarding(payload)
          : await api.saveMyEmployeeOnboarding(payload);
      } else if (isEditing) {
        res = await api.updateEmployee(initialData.id || initialData._id, payload);
      } else {
        res = await api.createEmployee(payload);
      }
      if (onSaved) await onSaved(res?.data || res, actionType);
    } catch (err) {
      setError(err.message || 'Failed to save employee profile.');
      focusErrorBanner();
    } finally {
      setSavingMode('');
    }
  };

  const handleAdminReview = async (decision) => {
    const id = initialData?.id || initialData?._id;
    if (!id) return;
    if (decision === 'reject' && !rejectReason.trim()) {
      setError('Please enter a short reason before rejecting so the staff member knows what to fix.');
      focusErrorBanner();
      return;
    }
    setError('');
    setSavingMode(decision);
    try {
      const res = await api.reviewEmployeeOnboarding(id, decision, rejectReason.trim());
      if (onReviewed) await onReviewed(res?.data || res, decision);
    } catch (err) {
      setError(err.message || 'Review action failed.');
    } finally {
      setSavingMode('');
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '0.55rem 0.72rem',
    borderRadius: '8px',
    border: '1px solid var(--border-color, rgba(148, 163, 184, 0.28))',
    background: 'var(--bg-input, rgba(15, 23, 42, 0.72))',
    color: 'var(--text-primary, #f8fafc)',
    fontSize: '0.84rem',
    outline: 'none',
    boxSizing: 'border-box',
  };

  const labelStyle = {
    display: 'block',
    fontSize: '0.73rem',
    fontWeight: 700,
    color: 'var(--text-muted, #94a3b8)',
    marginBottom: '0.3rem',
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  };

  const sectionStyle = {
    background: 'var(--bg-card, rgba(30, 41, 59, 0.48))',
    border: '1px solid var(--border-light, rgba(148, 163, 184, 0.2))',
    borderRadius: '12px',
    padding: '1rem',
    marginBottom: '0.9rem',
  };

  const sectionHeaderStyle = {
    display: 'flex',
    alignItems: 'center',
    gap: '0.5rem',
    marginBottom: '0.85rem',
    paddingBottom: '0.55rem',
    borderBottom: '1px solid var(--border-light, rgba(148, 163, 184, 0.16))',
    color: 'var(--text-primary, #e2e8f0)',
    fontSize: '0.88rem',
    fontWeight: 800,
  };

  const docSlots = [
    { key: 'aadharCard', label: 'Aadhar Card', flag: form.documents.aadharCard, url: form.documentImages.aadharCard },
    { key: 'panCard', label: 'PAN Card', flag: form.documents.panCard, url: form.documentImages.panCard },
    { key: 'chequePhoto', label: 'Cheque Photo', flag: form.documents.chequePhoto, url: form.documentImages.chequePhoto },
    { key: 'photo1', label: 'Passport Photo 1', flag: Boolean(form.documentImages.photo1), url: form.documentImages.photo1 },
    { key: 'photo2', label: 'Passport Photo 2', flag: Boolean(form.documentImages.photo2), url: form.documentImages.photo2 },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
      {error && (
        <div
          ref={errorBannerRef}
          role="alert"
          tabIndex={-1}
          style={{
            padding: '0.65rem 0.9rem',
            borderRadius: '10px',
            background: 'var(--danger-bg, rgba(239, 68, 68, 0.16))',
            border: '1px solid var(--danger-border, rgba(239, 68, 68, 0.42))',
            color: 'var(--danger-text, #ef4444)',
            fontSize: '0.82rem',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            marginBottom: '0.5rem',
          }}
        >
          <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Admin Review Banner when viewing a Submitted Onboarding Profile */}
      {mode === 'admin' && isEditing && form.onboardingStatus === 'submitted' && (
        <div style={{
          padding: '0.85rem 1rem',
          borderRadius: '12px',
          background: 'rgba(56, 189, 248, 0.12)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          marginBottom: '0.75rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#bae6fd', fontSize: '0.84rem', fontWeight: 700 }}>
            <Clock size={18} color="#38bdf8" />
            <span>Staff submitted this profile for Admin Verification.</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => handleAdminReview('approve')}
              disabled={Boolean(savingMode)}
              style={{
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border: 'none',
                background: '#10b981',
                color: '#062e24',
                fontWeight: 800,
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <CheckCircle2 size={15} />
              <span>{savingMode === 'approve' ? 'Approving...' : 'Approve Profile'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowRejectBox((v) => !v)}
              disabled={Boolean(savingMode)}
              style={{
                padding: '0.45rem 0.9rem',
                borderRadius: '8px',
                border: '1px solid rgba(239, 68, 68, 0.45)',
                background: 'rgba(239, 68, 68, 0.16)',
                color: '#fca5a5',
                fontWeight: 700,
                fontSize: '0.8rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <XCircle size={15} />
              <span>Request Changes</span>
            </button>
          </div>
          {showRejectBox && (
            <div style={{ width: '100%', display: 'flex', gap: '0.5rem', marginTop: '0.35rem' }}>
              <input
                type="text"
                placeholder="Reason / what needs to be re-uploaded (e.g., PAN photo blurry)..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                style={{ ...inputStyle, flex: 1 }}
              />
              <button
                type="button"
                onClick={() => handleAdminReview('reject')}
                disabled={Boolean(savingMode)}
                style={{
                  padding: '0.5rem 0.9rem',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#ef4444',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                {savingMode === 'reject' ? 'Sending...' : 'Send Back'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* 1. Application & Account Info */}
      <div style={sectionStyle}>
        <div style={sectionHeaderStyle}>
          <Briefcase size={16} color="#60a5fa" />
          <span>1. Application & Account Info</span>
          {form.employeeCode && (
            <span style={{
              marginLeft: 'auto',
              fontSize: '0.74rem',
              padding: '0.18rem 0.55rem',
              borderRadius: '999px',
              background: 'rgba(59, 130, 246, 0.2)',
              color: '#93c5fd',
              border: '1px solid rgba(59, 130, 246, 0.35)',
              fontWeight: 800,
            }}>
              {form.employeeCode}
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.8rem', alignItems: 'start' }}>
          {/* Passport Photo Upload */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', gridColumn: '1 / -1' }}>
            <div style={{
              width: 74,
              height: 74,
              borderRadius: '14px',
              border: '1px dashed rgba(148, 163, 184, 0.4)',
              background: 'rgba(15, 23, 42, 0.8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              flexShrink: 0,
            }}>
              {form.imageUrl ? (
                <img
                  src={form.imageUrl}
                  alt="Passport"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }}
                  onClick={() => setPreviewImg(form.imageUrl)}
                />
              ) : (
                <User size={28} color="#64748b" />
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <span style={labelStyle}>Passport Size Photo</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <label style={{
                  padding: '0.42rem 0.78rem',
                  borderRadius: '8px',
                  background: 'rgba(59, 130, 246, 0.18)',
                  border: '1px solid rgba(59, 130, 246, 0.4)',
                  color: '#93c5fd',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}>
                  {uploadingKey === 'passport' ? <RotateCw size={14} className="spin-loader" /> : <Camera size={14} />}
                  <span>{uploadingKey === 'passport' ? 'Uploading...' : (form.imageUrl ? 'Change Photo' : 'Upload Photo')}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="user"
                    hidden
                    onChange={(e) => handleUploadFile(e.target.files?.[0], 'passport')}
                  />
                </label>
                {form.imageUrl && (
                  <button
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, imageUrl: '' }))}
                    style={{
                      padding: '0.4rem 0.65rem',
                      borderRadius: '8px',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      background: 'rgba(239, 68, 68, 0.12)',
                      color: '#fca5a5',
                      fontSize: '0.75rem',
                      cursor: 'pointer',
                    }}
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          <div>
            <label style={labelStyle}>Employee Code</label>
            <input
              type="text"
              value={form.employeeCode || 'Auto-generated (e.g. AIM-001)'}
              readOnly
              style={{ ...inputStyle, opacity: 0.72, cursor: 'not-allowed' }}
            />
          </div>

          <div>
            <label style={labelStyle}>Application For (Work / Position) *</label>
            <select
              value={form.positionId}
              onChange={(e) => setForm((prev) => ({ ...prev, positionId: e.target.value }))}
              style={inputStyle}
            >
              <option value="">-- Select Position --</option>
              {positions.map((p) => (
                <option key={p.id || p._id} value={p.id || p._id}>
                  {p.name}{p.department ? ` (${p.department})` : ''}
                </option>
              ))}
            </select>
            {mode === 'admin' && (
              <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.35rem' }}>
                <input
                  type="text"
                  placeholder="Quick add new position..."
                  value={quickPosName}
                  onChange={(e) => setQuickPosName(e.target.value)}
                  style={{ ...inputStyle, padding: '0.32rem 0.55rem', fontSize: '0.75rem' }}
                />
                <button
                  type="button"
                  onClick={handleQuickAddPosition}
                  disabled={addingPos || !quickPosName.trim()}
                  style={{
                    padding: '0.32rem 0.6rem',
                    borderRadius: '6px',
                    border: '1px solid rgba(59, 130, 246, 0.4)',
                    background: 'rgba(59, 130, 246, 0.2)',
                    color: '#93c5fd',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {addingPos ? '...' : '+ Add'}
                </button>
              </div>
            )}
          </div>

          <div>
            <label style={labelStyle}>Application / Joining Date</label>
            <input
              type="date"
              value={form.applicationDate}
              disabled={mode === 'self'}
              onChange={(e) => setForm((prev) => ({ ...prev, applicationDate: e.target.value }))}
              style={{ ...inputStyle, ...(mode === 'self' ? { opacity: 0.72 } : {}) }}
            />
          </div>

          {mode === 'admin' && (
            <>
              <div>
                <label style={labelStyle}>
                  Login PIN {isEditing ? '(Leave blank to keep)' : '(Defaults to last 4 of mobile)'}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder={isEditing ? 'Enter new 4–8 digit PIN' : 'Auto last 4 digits if empty'}
                  value={form.pin}
                  onChange={(e) => setForm((prev) => ({ ...prev, pin: e.target.value.replace(/\D/g, '') }))}
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', paddingTop: '1.45rem' }}>
                <input
                  id="emp-active-toggle"
                  type="checkbox"
                  checked={form.isActive}
                  onChange={(e) => setForm((prev) => ({ ...prev, isActive: e.target.checked }))}
                  style={{ width: 17, height: 17 }}
                />
                <label htmlFor="emp-active-toggle" style={{ fontSize: '0.84rem', fontWeight: 700, color: form.isActive ? '#6ee7b7' : '#fca5a5', cursor: 'pointer' }}>
                  {form.isActive ? 'Active Employee' : 'Inactive / Suspended'}
                </label>
              </div>
            </>
          )}
        </div>
      </div>

      {/* 3. Personal Details */}
      <div style={sectionStyle}>
        <div style={sectionHeaderStyle}>
          <User size={16} color="#34d399" />
          <span>2. Personal Details</span>
          {builtFullName && (
            <span style={{ marginLeft: 'auto', fontSize: '0.76rem', color: '#6ee7b7', fontWeight: 700 }}>
              Full Name: {builtFullName}
            </span>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.8rem' }}>
          <div>
            <label style={labelStyle}>Surname *</label>
            <input
              type="text"
              placeholder="e.g. Patel"
              value={form.surname}
              onChange={(e) => setForm((prev) => ({ ...prev, surname: e.target.value }))}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Name (First Name) *</label>
            <input
              type="text"
              placeholder="e.g. Raj"
              value={form.firstName}
              onChange={(e) => setForm((prev) => ({ ...prev, firstName: e.target.value }))}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Parents Name</label>
            <input
              type="text"
              placeholder="e.g. Maheshbhai"
              value={form.parentsName}
              onChange={(e) => setForm((prev) => ({ ...prev, parentsName: e.target.value }))}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Mo. (Primary Mobile — Login) *</label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={13}
              placeholder="10-digit mobile number"
              value={form.contactNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, contactNumber: e.target.value }))}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>(H) Mo. (Home Mobile)</label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={13}
              placeholder="Home / emergency number"
              value={form.homeContactNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, homeContactNumber: e.target.value }))}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>D.O.B. (Min Age 18) *</label>
            <input
              type="date"
              value={form.dob}
              onChange={(e) => handleDobChange(e.target.value)}
              style={{
                ...inputStyle,
                borderColor: isUnder18 ? '#ef4444' : 'rgba(148, 163, 184, 0.25)',
              }}
            />
            {isUnder18 && (
              <span style={{ color: '#fca5a5', fontSize: '0.72rem', fontWeight: 700 }}>
                Must be 18+ years old
              </span>
            )}
          </div>

          <div>
            <label style={labelStyle}>Age (Auto from D.O.B.)</label>
            <input
              type="number"
              min={18}
              value={form.age}
              onChange={(e) => setForm((prev) => ({ ...prev, age: e.target.value }))}
              placeholder="18+"
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Languages Known</label>
            <input
              type="text"
              placeholder="Gujarati, Hindi, English"
              value={form.languagesKnown}
              onChange={(e) => setForm((prev) => ({ ...prev, languagesKnown: e.target.value }))}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={labelStyle}>Marital Status</label>
            <select
              value={form.maritalStatus}
              onChange={(e) => setForm((prev) => ({ ...prev, maritalStatus: e.target.value }))}
              style={inputStyle}
            >
              <option value="">-- Select --</option>
              <option value="yes">Yes (Married)</option>
              <option value="no">No (Single)</option>
            </select>
          </div>

          <div>
            <label style={labelStyle}>No. of Family Members</label>
            <input
              type="number"
              min={0}
              placeholder="e.g. 4"
              value={form.familyMembersCount}
              onChange={(e) => setForm((prev) => ({ ...prev, familyMembersCount: e.target.value }))}
              style={inputStyle}
            />
          </div>

          <div style={{ gridColumn: '1 / -1' }}>
            <label style={labelStyle}>Permanent Address</label>
            <textarea
              rows={2}
              placeholder="Full permanent address..."
              value={form.permanentAddress}
              onChange={(e) => setForm((prev) => ({ ...prev, permanentAddress: e.target.value }))}
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </div>
        </div>
      </div>

      {/* Reference Details */}
      <div style={sectionStyle}>
        <div style={sectionHeaderStyle}>
          <Users size={16} color="#a78bfa" />
          <span>3. Reference Details</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
          <div>
            <label style={labelStyle}>Reference By</label>
            <input
              type="text"
              placeholder="Person who referred"
              value={form.referencePerson.name}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                referencePerson: { ...prev.referencePerson, name: e.target.value },
              }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Reference Mobile No.</label>
            <input
              type="tel"
              inputMode="numeric"
              placeholder="10-digit mobile"
              value={form.referencePerson.contactNumber}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                referencePerson: { ...prev.referencePerson, contactNumber: e.target.value },
              }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Relation / Note</label>
            <input
              type="text"
              placeholder="e.g. Friend, Relative, Staff"
              value={form.referencePerson.relation}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                referencePerson: { ...prev.referencePerson, relation: e.target.value },
              }))}
              style={inputStyle}
            />
          </div>
        </div>
      </div>

      {/* 4. Identity & Bank Details */}
      <div style={sectionStyle}>
        <div style={sectionHeaderStyle}>
          <CreditCard size={16} color="#fbbf24" />
          <span>4. Identity & Bank Details</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
          <div>
            <label style={labelStyle}>Aadhar Card No.</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={14}
              placeholder="12-digit Aadhar No."
              value={form.aadharNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, aadharNumber: e.target.value.replace(/[^\d\s]/g, '') }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>PAN Card No.</label>
            <input
              type="text"
              maxLength={10}
              placeholder="ABCDE1234F"
              value={form.panNumber}
              onChange={(e) => setForm((prev) => ({ ...prev, panNumber: e.target.value.toUpperCase() }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Account Holder Name</label>
            <input
              type="text"
              placeholder="As printed on bank passbook"
              value={form.bankDetails.accountHolderName}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                bankDetails: { ...prev.bankDetails, accountHolderName: e.target.value },
              }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Account Number</label>
            <input
              type="text"
              placeholder="Bank A/C number"
              value={form.bankDetails.accountNumber}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                bankDetails: { ...prev.bankDetails, accountNumber: e.target.value },
              }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>IFSC Code (Auto-fills Bank & Branch)</label>
            <input
              type="text"
              maxLength={11}
              placeholder="e.g. HDFC0001234"
              value={form.bankDetails.ifscCode}
              onChange={(e) => handleIfscChange(e.target.value)}
              style={inputStyle}
            />
            {ifscHint && <span style={{ fontSize: '0.7rem', color: '#6ee7b7' }}>{ifscHint}</span>}
          </div>
          <div>
            <label style={labelStyle}>Bank Name</label>
            <input
              type="text"
              placeholder="e.g. HDFC Bank"
              value={form.bankDetails.bankName}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                bankDetails: { ...prev.bankDetails, bankName: e.target.value },
              }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>Branch Name</label>
            <input
              type="text"
              placeholder="e.g. Ring Road, Surat"
              value={form.bankDetails.branchName}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                bankDetails: { ...prev.bankDetails, branchName: e.target.value },
              }))}
              style={inputStyle}
            />
          </div>
          <div>
            <label style={labelStyle}>UPI ID (Optional)</label>
            <input
              type="text"
              placeholder="name@upi"
              value={form.bankDetails.upiId}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                bankDetails: { ...prev.bankDetails, upiId: e.target.value },
              }))}
              style={inputStyle}
            />
          </div>
        </div>
      </div>

      {/* 5. Documents Copy Uploaded */}
      <div style={sectionStyle}>
        <div style={sectionHeaderStyle}>
          <FileCheck size={16} color="#38bdf8" />
          <span>5. Documents Copy Uploaded</span>
          <span style={{
            marginLeft: 'auto',
            fontSize: '0.73rem',
            color: form.documents.twoPhotos ? '#6ee7b7' : '#94a3b8',
            fontWeight: 700,
          }}>
            2 Photos Status: {form.documents.twoPhotos ? '✓ Verified' : 'Pending (Upload Photo 1 & 2)'}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.75rem' }}>
          {docSlots.map((slot) => (
            <div
              key={slot.key}
              style={{
                padding: '0.7rem',
                borderRadius: '10px',
                background: 'var(--bg-subtle, rgba(15, 23, 42, 0.7))',
                border: `1px solid ${slot.url ? 'rgba(16, 185, 129, 0.48)' : 'var(--border-color, rgba(148, 163, 184, 0.22))'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.35rem' }}>
                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #e2e8f0)' }}>{slot.label}</span>
                {slot.url || slot.flag ? (
                  <span style={{ fontSize: '0.68rem', color: '#10b981', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                    <Check size={12} /> Uploaded
                  </span>
                ) : (
                  <span style={{ fontSize: '0.68rem', color: 'var(--text-muted, #94a3b8)' }}>Pending</span>
                )}
              </div>

              {slot.url ? (
                <div style={{ position: 'relative', height: 92, borderRadius: '8px', overflow: 'hidden', background: '#090f1d' }}>
                  {/\.pdf(\?|$)/i.test(slot.url) ? (
                    <a
                      href={slot.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#93c5fd',
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        textDecoration: 'none',
                      }}
                    >
                      <FileCheck size={22} />
                      <span>Open PDF ↗</span>
                    </a>
                  ) : (
                    <>
                      <img
                        src={slot.url}
                        alt={slot.label}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', cursor: 'pointer' }}
                        onClick={() => setPreviewImg(slot.url)}
                      />
                      <button
                        type="button"
                        onClick={() => setPreviewImg(slot.url)}
                        title="Preview"
                        style={{
                          position: 'absolute',
                          right: 6,
                          bottom: 6,
                          padding: '0.2rem 0.4rem',
                          borderRadius: '6px',
                          border: 'none',
                          background: 'rgba(15, 23, 42, 0.8)',
                          color: '#fff',
                          cursor: 'pointer',
                        }}
                      >
                        <Eye size={13} />
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div style={{
                  height: 92,
                  borderRadius: '8px',
                  border: '1px dashed rgba(148, 163, 184, 0.25)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#64748b',
                  fontSize: '0.74rem',
                }}>
                  No image
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <label style={{
                  flex: 1,
                  textAlign: 'center',
                  padding: '0.38rem 0.5rem',
                  borderRadius: '7px',
                  background: 'rgba(59, 130, 246, 0.16)',
                  border: '1px solid rgba(59, 130, 246, 0.35)',
                  color: '#93c5fd',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.3rem',
                }}>
                  {uploadingKey === slot.key ? <RotateCw size={12} className="spin-loader" /> : <Upload size={12} />}
                  <span>{uploadingKey === slot.key ? 'Uploading...' : (slot.url ? 'Replace' : 'Upload')}</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    capture="environment"
                    hidden
                    onChange={(e) => handleUploadFile(e.target.files?.[0], slot.key)}
                  />
                </label>
                {slot.url && (
                  <button
                    type="button"
                    onClick={() => clearDocumentImage(slot.key)}
                    title="Remove uploaded document"
                    style={{
                      padding: '0.38rem 0.5rem',
                      borderRadius: '7px',
                      border: '1px solid rgba(239, 68, 68, 0.35)',
                      background: 'rgba(239, 68, 68, 0.14)',
                      color: '#fca5a5',
                      cursor: 'pointer',
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 6. Work Experience */}
      <div style={sectionStyle}>
        <div style={sectionHeaderStyle}>
          <Building2 size={16} color="#f472b6" />
          <span>6. Work Experience</span>
          <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>Total (Years):</span>
            <input
              type="number"
              min={0}
              step="0.5"
              value={form.experience.totalYears}
              onChange={(e) => setForm((prev) => ({
                ...prev,
                experience: { ...prev.experience, totalYears: e.target.value },
              }))}
              style={{ ...inputStyle, width: 82, padding: '0.3rem 0.5rem', textAlign: 'center' }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          {form.experience.companies.map((comp, idx) => (
            <div key={idx} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 86px 40px', gap: '0.5rem', alignItems: 'center' }}>
              <input
                type="text"
                placeholder="Previous Company Name"
                value={comp.companyName}
                onChange={(e) => updateExperienceRow(idx, 'companyName', e.target.value)}
                style={inputStyle}
              />
              <input
                type="number"
                min={0}
                step="0.5"
                placeholder="Yrs"
                value={comp.years}
                onChange={(e) => updateExperienceRow(idx, 'years', e.target.value)}
                style={inputStyle}
              />
              <button
                type="button"
                onClick={() => removeExperienceRow(idx)}
                style={{
                  height: 38,
                  borderRadius: '8px',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  background: 'rgba(239, 68, 68, 0.14)',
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
          ))}

          <div>
            <button
              type="button"
              onClick={addExperienceRow}
              style={{
                padding: '0.45rem 0.85rem',
                borderRadius: '8px',
                border: '1px dashed var(--border-color, rgba(148, 163, 184, 0.38))',
                background: 'var(--bg-subtle, rgba(15, 23, 42, 0.55))',
                color: 'var(--text-primary, #cbd5e1)',
                fontSize: '0.78rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <Plus size={14} />
              <span>Add Previous Company</span>
            </button>
          </div>
        </div>
      </div>

      {/* Footer Buttons */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        gap: '0.6rem',
        paddingTop: '0.35rem',
      }}>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="btn-secondary"
            style={{ padding: '0.58rem 1.05rem', borderRadius: '9px' }}
          >
            Cancel
          </button>
        )}

        {mode === 'self' ? (
          <>
            <button
              type="button"
              disabled={Boolean(savingMode)}
              onClick={() => handleAction('draft')}
              className="btn-secondary"
              style={{ padding: '0.58rem 1.05rem', borderRadius: '9px' }}
            >
              {savingMode === 'draft'
                ? 'Saving...'
                : (form.onboardingStatus === 'approved' ? 'Save Updates' : 'Save Draft')}
            </button>
            <button
              type="button"
              disabled={Boolean(savingMode)}
              onClick={() => handleAction('submit')}
              className="btn-primary"
              style={{ padding: '0.58rem 1.25rem', borderRadius: '9px' }}
            >
              {savingMode === 'submit'
                ? 'Submitting...'
                : (form.onboardingStatus === 'approved' ? 'Re-Submit for Admin Review' : 'Submit for Admin Approval')}
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={Boolean(savingMode)}
            onClick={() => handleAction('save')}
            className="btn-primary"
            style={{ padding: '0.58rem 1.35rem', borderRadius: '9px' }}
          >
            {savingMode === 'save' ? 'Saving...' : (isEditing ? 'Save Changes' : 'Create Employee')}
          </button>
        )}
      </div>

      {/* Lightbox Preview */}
      {previewImg && (
        <div
          onClick={() => setPreviewImg('')}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(2, 6, 23, 0.88)',
            zIndex: 100001,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <img
            src={previewImg}
            alt="Document Preview"
            style={{ maxWidth: '92vw', maxHeight: '88vh', borderRadius: '12px', boxShadow: '0 25px 50px rgba(0,0,0,0.6)' }}
          />
        </div>
      )}
    </div>
  );
}
