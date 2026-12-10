import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '../services/api';
import EmployeeOnboardingForm from './EmployeeOnboardingForm';
import { triggerPushNotification } from './NotificationToast';
import { triggerEliteConfirm, triggerEliteAlert } from './EliteModalDialog';
import { SkeletonTable } from './common/Skeleton';
import {
  UserPlus,
  Users,
  Search,
  RefreshCw,
  Edit2,
  Trash2,
  Copy,
  CheckCircle2,
  Briefcase,
  X,
  Printer,
  Share2,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

function maskAadhar(val) {
  const digits = String(val || '').replace(/\D/g, '');
  if (!digits) return '—';
  if (digits.length <= 4) return digits;
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

function maskAccount(val) {
  const s = String(val || '').trim();
  if (!s) return '—';
  if (s.length <= 4) return s;
  return `XXXX${s.slice(-4)}`;
}

const STATUS_META = {
  approved: { label: 'Approved', bg: 'var(--success-bg, rgba(16, 185, 129, 0.16))', color: 'var(--success-text, #10b981)', border: 'var(--success-border, rgba(16, 185, 129, 0.35))' },
  submitted: { label: 'Pending Approval', bg: 'var(--info-bg, rgba(56, 189, 248, 0.18))', color: 'var(--info-text, #38bdf8)', border: 'var(--info-border, rgba(56, 189, 248, 0.4))' },
  pending_submission: { label: 'Profile Pending', bg: 'var(--warning-bg, rgba(245, 158, 11, 0.16))', color: 'var(--warning-text, #f59e0b)', border: 'var(--warning-border, rgba(245, 158, 11, 0.35))' },
  rejected: { label: 'Changes Needed', bg: 'var(--danger-bg, rgba(239, 68, 68, 0.16))', color: 'var(--danger-text, #ef4444)', border: 'var(--danger-border, rgba(239, 68, 68, 0.35))' },
};

const PAGE_SIZE = 25;

export default function EmployeeManagementTab() {
  const [employees, setEmployees] = useState([]);
  const [summary, setSummary] = useState({ total: 0, approved: 0, submitted: 0, pendingSubmission: 0, rejected: 0, active: 0 });
  const [positions, setPositions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [positionFilter, setPositionFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [isMobile, setIsMobile] = useState(() => (typeof window !== 'undefined' ? window.innerWidth <= 768 : false));

  // Modals
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState(null);
  const [showPositionsModal, setShowPositionsModal] = useState(false);
  const [newPosForm, setNewPosForm] = useState({ name: '', department: 'General', description: '' });
  const [posSaving, setPosSaving] = useState(false);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [empRes, posRes] = await Promise.all([
        api.getEmployees(),
        api.getPositions(true),
      ]);
      setEmployees(Array.isArray(empRes?.data) ? empRes.data : []);
      if (empRes?.summary) setSummary(empRes.summary);
      setPositions(Array.isArray(posRes?.data) ? posRes.data : []);
    } catch (err) {
      triggerPushNotification('Staff Load Failed', err.message || 'Could not load employees.', 'error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (statusFilter !== 'all' && emp.onboardingStatus !== statusFilter) return false;
      const pId = emp.positionId?._id || emp.positionId?.id || emp.positionId || '';
      if (positionFilter !== 'all' && String(pId) !== String(positionFilter)) return false;
      if (!q) return true;
      return (
        String(emp.employeeCode || '').toLowerCase().includes(q) ||
        String(emp.name || '').toLowerCase().includes(q) ||
        String(emp.contactNumber || '').toLowerCase().includes(q) ||
        String(emp.panNumber || '').toLowerCase().includes(q) ||
        String(emp.positionId?.name || '').toLowerCase().includes(q)
      );
    });
  }, [employees, search, statusFilter, positionFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, positionFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pagedEmployees = useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page]
  );

  const copyOnboardingLink = async (mobile = '') => {
    const origin = window.location.origin;
    const url = mobile
      ? `${origin}/#staff-onboarding?mobile=${encodeURIComponent(mobile)}`
      : `${origin}/#staff-onboarding`;
    try {
      await navigator.clipboard.writeText(url);
      triggerPushNotification('Link Copied', `Self-onboarding link copied: ${url}`, 'success');
    } catch {
      await triggerEliteAlert({ title: 'Self-Onboarding Link', message: url });
    }
  };

  const handleSyncExistingUsers = async () => {
    setSyncing(true);
    try {
      const res = await api.syncExistingUsersToEmployees();
      triggerPushNotification(
        'ERP Users Synced',
        `Imported ${res.createdCount || 0} staff, linked ${res.linkedCount || 0} existing (${res.skippedCount || 0} already linked).`,
        'success'
      );
      await loadAll();
    } catch (err) {
      triggerPushNotification('Sync Failed', err.message || 'Could not sync existing users.', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleQuickApprove = async (emp) => {
    try {
      await api.reviewEmployeeOnboarding(emp.id || emp._id, 'approve', '');
      triggerPushNotification('Approved', `${emp.name} (${emp.employeeCode}) approved.`, 'success');
      await loadAll();
    } catch (err) {
      triggerPushNotification('Error', err.message || 'Failed to approve.', 'error');
    }
  };

  const handleDeleteEmp = async (emp) => {
    const ok = await triggerEliteConfirm({
      title: 'Delete Employee Profile',
      message: `Delete employee profile "${emp.name}" (${emp.employeeCode})? This cannot be undone.`,
      confirmText: 'Delete',
      type: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteEmployee(emp.id || emp._id);
      triggerPushNotification('Deleted', `Removed ${emp.name} (${emp.employeeCode}).`, 'info');
      await loadAll();
    } catch (err) {
      triggerPushNotification('Delete Failed', err.message || 'Could not delete employee.', 'error');
    }
  };

  const handleCreatePosition = async (e) => {
    e.preventDefault();
    if (!newPosForm.name.trim()) return;
    setPosSaving(true);
    try {
      await api.createPosition(newPosForm);
      setNewPosForm({ name: '', department: 'General', description: '' });
      await loadAll();
      triggerPushNotification('Position Added', `Created position "${newPosForm.name}".`, 'success');
    } catch (err) {
      triggerPushNotification('Error', err.message || 'Could not add position.', 'error');
    } finally {
      setPosSaving(false);
    }
  };

  const handleTogglePosition = async (pos) => {
    try {
      await api.updatePosition(pos.id || pos._id, { isActive: !pos.isActive });
      await loadAll();
    } catch (err) {
      triggerPushNotification('Error', err.message || 'Failed to toggle position.', 'error');
    }
  };

  const handleDeletePosition = async (pos) => {
    try {
      const res = await api.deletePosition(pos.id || pos._id);
      if (res?.deactivated) {
        triggerPushNotification('Deactivated', `"${pos.name}" is assigned to staff, so it was marked Inactive.`, 'info');
      }
      await loadAll();
    } catch (err) {
      triggerPushNotification('Error', err.message || 'Failed to remove position.', 'error');
    }
  };

  const handlePrintJoiningForm = (emp) => {
    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) return;
    const companiesHtml = (emp.experience?.companies || []).length > 0
      ? emp.experience.companies.map((c) => `<li>${c.companyName || '—'} — ${c.years || 0} yrs</li>`).join('')
      : '<li>Fresher / None listed</li>';

    win.document.write(`
      <html>
      <head>
        <title>Joining Form — ${emp.employeeCode || ''} ${emp.name || ''}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #0f172a; padding: 24px; line-height: 1.45; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }
          .photo { width: 84px; height: 96px; object-fit: cover; border: 1px solid #cbd5e1; border-radius: 6px; }
          h3 { background: #f1f5f9; padding: 6px 10px; border-left: 4px solid #2563eb; margin: 16px 0 8px 0; font-size: 13px; text-transform: uppercase; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          td { padding: 5px 8px; border: 1px solid #cbd5e1; width: 25%; }
          .lbl { font-weight: bold; color: #475569; background: #f8fafc; }
          .docs img { width: 160px; height: 110px; object-fit: cover; border: 1px solid #cbd5e1; margin-right: 8px; border-radius: 4px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h2 style="margin:0;">Employee Application & Onboarding Record</h2>
            <p style="margin:4px 0 0 0;font-size:13px;">
              Code: <strong>${emp.employeeCode || '—'}</strong> |
              Position: <strong>${emp.positionId?.name || '—'}</strong> |
              Joining Date: <strong>${emp.applicationDate ? new Date(emp.applicationDate).toLocaleDateString() : '—'}</strong>
            </p>
          </div>
          ${emp.imageUrl ? `<img class="photo" src="${emp.imageUrl}" />` : ''}
        </div>
        <h3>Personal Details</h3>
        <table>
          <tr><td class="lbl">Full Name</td><td colspan="3">${emp.name || '—'}</td></tr>
          <tr><td class="lbl">Surname</td><td>${emp.surname || '—'}</td><td class="lbl">First Name</td><td>${emp.firstName || '—'}</td></tr>
          <tr><td class="lbl">Parents Name</td><td>${emp.parentsName || '—'}</td><td class="lbl">D.O.B. / Age</td><td>${emp.dob ? new Date(emp.dob).toLocaleDateString() : '—'} (${emp.age || '—'} yrs)</td></tr>
          <tr><td class="lbl">Primary Mobile</td><td>${emp.contactNumber || '—'}</td><td class="lbl">Home Mobile</td><td>${emp.homeContactNumber || '—'}</td></tr>
          <tr><td class="lbl">Marital Status</td><td>${emp.maritalStatus || '—'}</td><td class="lbl">Family Members</td><td>${emp.familyMembersCount ?? '—'}</td></tr>
          <tr><td class="lbl">Languages</td><td colspan="3">${emp.languagesKnown || '—'}</td></tr>
          <tr><td class="lbl">Permanent Address</td><td colspan="3">${emp.permanentAddress || '—'}</td></tr>
        </table>
        <h3>Reference Details</h3>
        <table>
          <tr><td class="lbl">Reference By</td><td>${emp.referencePerson?.name || '—'}</td><td class="lbl">Mobile / Relation</td><td>${emp.referencePerson?.contactNumber || '—'} (${emp.referencePerson?.relation || '—'})</td></tr>
        </table>
        <h3>Identity & Bank Details</h3>
        <table>
          <tr><td class="lbl">Aadhar No.</td><td>${emp.aadharNumber || '—'}</td><td class="lbl">PAN No.</td><td>${emp.panNumber || '—'}</td></tr>
          <tr><td class="lbl">Account Holder</td><td>${emp.bankDetails?.accountHolderName || '—'}</td><td class="lbl">Bank & Branch</td><td>${emp.bankDetails?.bankName || '—'} / ${emp.bankDetails?.branchName || '—'}</td></tr>
          <tr><td class="lbl">Account No.</td><td>${emp.bankDetails?.accountNumber || '—'}</td><td class="lbl">IFSC / UPI</td><td>${emp.bankDetails?.ifscCode || '—'} / ${emp.bankDetails?.upiId || '—'}</td></tr>
        </table>
        <h3>Work Experience (${emp.experience?.totalYears || 0} Years Total)</h3>
        <ul style="font-size:12px;">${companiesHtml}</ul>
        <h3>Uploaded Documents</h3>
        <div class="docs">
          ${emp.documentImages?.aadharCard ? `<img src="${emp.documentImages.aadharCard}" title="Aadhar" />` : ''}
          ${emp.documentImages?.panCard ? `<img src="${emp.documentImages.panCard}" title="PAN" />` : ''}
          ${emp.documentImages?.chequePhoto ? `<img src="${emp.documentImages.chequePhoto}" title="Cheque" />` : ''}
          ${emp.documentImages?.photo1 ? `<img src="${emp.documentImages.photo1}" title="Photo 1" />` : ''}
          ${emp.documentImages?.photo2 ? `<img src="${emp.documentImages.photo2}" title="Photo 2" />` : ''}
        </div>
        <script>setTimeout(() => window.print(), 400);</script>
      </body>
      </html>
    `);
    win.document.close();
  };

  const controlInputStyle = {
    padding: '0.5rem 0.72rem',
    borderRadius: '8px',
    border: '1px solid var(--border-color, rgba(148, 163, 184, 0.28))',
    background: 'var(--bg-input, rgba(15, 23, 42, 0.7))',
    color: 'var(--text-primary, #f8fafc)',
    fontSize: '0.82rem',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '0.5rem', color: 'var(--text-primary)' }}>
      {/* Summary KPI Cards (Horizontal Scroll) */}
      <div className="glass-scroll-track">
        <div onClick={() => setStatusFilter('all')} className="glass-calc-card" style={{ cursor: 'pointer', borderColor: statusFilter === 'all' ? '#3b82f6' : undefined }}>
          <span className="glass-calc-title">Total Staff</span>
          <span className="glass-calc-value">{summary.total}</span>
          <span className="glass-calc-sub">All directory records</span>
        </div>
        <div onClick={() => setStatusFilter('submitted')} className="glass-calc-card" style={{ cursor: 'pointer', borderColor: statusFilter === 'submitted' ? '#38bdf8' : undefined }}>
          <span className="glass-calc-title" style={{ color: '#38bdf8' }}>Needs Approval</span>
          <span className="glass-calc-value" style={{ color: '#38bdf8' }}>{summary.submitted}</span>
          <span className="glass-calc-sub">Submitted by staff</span>
        </div>
        <div onClick={() => setStatusFilter('approved')} className="glass-calc-card" style={{ cursor: 'pointer', borderColor: statusFilter === 'approved' ? '#10b981' : undefined }}>
          <span className="glass-calc-title" style={{ color: '#10b981' }}>Approved & Complete</span>
          <span className="glass-calc-value" style={{ color: '#10b981' }}>{summary.approved}</span>
          <span className="glass-calc-sub">Verified profiles</span>
        </div>
        <div onClick={() => setStatusFilter('pending_submission')} className="glass-calc-card" style={{ cursor: 'pointer', borderColor: statusFilter === 'pending_submission' ? '#f59e0b' : undefined }}>
          <span className="glass-calc-title" style={{ color: '#f59e0b' }}>Self-Onboarding Pending</span>
          <span className="glass-calc-value" style={{ color: '#f59e0b' }}>{summary.pendingSubmission}</span>
          <span className="glass-calc-sub">Awaiting submission</span>
        </div>
      </div>

      {/* Action Toolbar */}
      <div className="erp-filter-bar glass-card" style={{ justifyContent: 'space-between', marginBottom: 0 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', flex: 1, minWidth: 240, alignItems: 'center' }}>
          <div className="erp-filter-search" style={{ flex: '1 1 210px', maxWidth: 320 }}>
            <Search size={15} aria-hidden="true" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted, #94a3b8)' }} />
            <input
              type="text"
              aria-label="Search employee code, name, mobile, or PAN"
              placeholder="Search code (AIM-001), name, mobile, PAN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="erp-filter-select"
            aria-label="Filter employees by position"
            value={positionFilter}
            onChange={(e) => setPositionFilter(e.target.value)}
            style={controlInputStyle}
          >
            <option value="all">All Positions</option>
            {positions.map((p) => (
              <option key={p.id || p._id} value={p.id || p._id}>{p.name}</option>
            ))}
          </select>

          {(search.trim() || positionFilter !== 'all' || statusFilter !== 'all') && (
            <button
              type="button"
              className="erp-filter-clear-btn"
              onClick={() => {
                setSearch('');
                setPositionFilter('all');
                setStatusFilter('all');
              }}
              title="Clear employee filters"
            >
              <span>Clear</span>
            </button>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={handleSyncExistingUsers}
            disabled={syncing}
            className="btn-secondary"
            title="Auto-import existing ERP User accounts into Employee Onboarding with AIM codes"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', padding: '0.5rem 0.85rem', minHeight: 38 }}
          >
            <RefreshCw size={14} className={syncing ? 'spin-loader' : ''} />
            <span>{syncing ? 'Syncing...' : 'Sync Existing ERP Users'}</span>
          </button>

          <button
            type="button"
            onClick={() => copyOnboardingLink()}
            className="btn-secondary"
            title="Copy self-onboarding login link to share with staff on WhatsApp / Chat"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', padding: '0.5rem 0.85rem', minHeight: 38 }}
          >
            <Share2 size={14} />
            <span>Copy Onboarding Link</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPositionsModal(true)}
            className="btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', padding: '0.5rem 0.85rem', minHeight: 38 }}
          >
            <Briefcase size={14} />
            <span>Positions ({positions.length})</span>
          </button>

          <button
            type="button"
            onClick={() => { setEditingEmp(null); setShowEmpModal(true); }}
            className="btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', padding: '0.5rem 0.95rem', minHeight: 38 }}
          >
            <UserPlus size={15} />
            <span>Add Staff</span>
          </button>
        </div>
      </div>

      {/* Staff List (Skeleton on Load, Cards on Mobile, Table on Desktop) */}
      <div className="glass-card" style={{ padding: isMobile ? '0.65rem' : '0.5rem', overflowX: 'auto' }}>
        {loading && employees.length === 0 ? (
          <SkeletonTable rows={6} cols={6} />
        ) : filtered.length === 0 ? (
          <div style={{ padding: '2.2rem', textAlign: 'center', color: 'var(--text-muted, #94a3b8)' }}>
            No staff profiles match this filter. Click <strong>"Sync Existing ERP Users"</strong> to pull your existing staff or click <strong>"Add Staff"</strong>.
          </div>
        ) : isMobile ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {pagedEmployees.map((emp) => {
              const meta = STATUS_META[emp.onboardingStatus] || STATUS_META.pending_submission;
              const docCount = [
                emp.documents?.aadharCard,
                emp.documents?.panCard,
                emp.documents?.chequePhoto,
                emp.documents?.twoPhotos,
              ].filter(Boolean).length;

              return (
                <div
                  key={emp.id || emp._id}
                  style={{
                    padding: '0.85rem',
                    borderRadius: '12px',
                    background: 'var(--bg-subtle, rgba(30, 41, 59, 0.5))',
                    border: '1px solid var(--border-color, rgba(148, 163, 184, 0.2))',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.55rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <div style={{
                      width: 42,
                      height: 42,
                      borderRadius: '10px',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-color)',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}>
                      {emp.imageUrl ? (
                        <img src={emp.imageUrl} alt={emp.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <Users size={18} color="var(--text-muted)" />
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 800, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{emp.name}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        <strong style={{ color: '#3b82f6' }}>{emp.employeeCode}</strong> • {emp.positionId?.name || 'Position Pending'}
                      </div>
                    </div>
                    <span style={{
                      padding: '0.2rem 0.5rem',
                      borderRadius: '999px',
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      background: meta.bg,
                      color: meta.color,
                      border: `1px solid ${meta.border}`,
                      whiteSpace: 'nowrap',
                    }}>
                      {meta.label}
                    </span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', justifyContent: 'space-between', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                    <span>Mobile: <strong>{emp.contactNumber || 'Missing'}</strong></span>
                    <span>Docs: <strong>{docCount}/4</strong> ({emp.profileCompletion || 0}%)</span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem', paddingTop: '0.2rem' }}>
                    {emp.onboardingStatus === 'submitted' && (
                      <button
                        type="button"
                        onClick={() => handleQuickApprove(emp)}
                        style={{ minHeight: 40, padding: '0 0.8rem', borderRadius: '8px', border: 'none', background: '#10b981', color: '#062e24', fontWeight: 800, fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <CheckCircle2 size={14} /> Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => { setEditingEmp(emp); setShowEmpModal(true); }}
                      style={{ minHeight: 40, flex: 1, padding: '0 0.8rem', borderRadius: '8px', border: '1px solid rgba(59, 130, 246, 0.4)', background: 'rgba(59, 130, 246, 0.14)', color: '#3b82f6', fontWeight: 700, fontSize: '0.78rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.3rem' }}
                    >
                      <Edit2 size={14} /> Open / Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => copyOnboardingLink(emp.contactNumber || '')}
                      aria-label="Copy link"
                      style={{ minHeight: 40, minWidth: 40, borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-input)', color: 'var(--text-primary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Copy size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintJoiningForm(emp)}
                      aria-label="Print"
                      style={{ minHeight: 40, minWidth: 40, borderRadius: '8px', border: '1px solid var(--border-color)', background: 'var(--bg-input)', color: 'var(--text-primary)', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Printer size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEmp(emp)}
                      aria-label="Delete"
                      style={{ minHeight: 40, minWidth: 40, borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.35)', background: 'rgba(239, 68, 68, 0.14)', color: '#ef4444', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color, rgba(148, 163, 184, 0.2))', color: 'var(--text-muted, #94a3b8)', textAlign: 'left', fontSize: '0.73rem', textTransform: 'uppercase' }}>
                <th style={{ padding: '0.65rem' }}>Staff</th>
                <th style={{ padding: '0.65rem' }}>Code & Position</th>
                <th style={{ padding: '0.65rem' }}>Mobile (Login)</th>
                <th style={{ padding: '0.65rem' }}>Identity & Bank</th>
                <th style={{ padding: '0.65rem' }}>Docs</th>
                <th style={{ padding: '0.65rem' }}>Onboarding Status</th>
                <th style={{ padding: '0.65rem', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {pagedEmployees.map((emp) => {
                const meta = STATUS_META[emp.onboardingStatus] || STATUS_META.pending_submission;
                const docCount = [
                  emp.documents?.aadharCard,
                  emp.documents?.panCard,
                  emp.documents?.chequePhoto,
                  emp.documents?.twoPhotos,
                ].filter(Boolean).length;

                return (
                  <tr key={emp.id || emp._id} style={{ borderBottom: '1px solid var(--border-light, rgba(148, 163, 184, 0.12))' }}>
                    <td style={{ padding: '0.65rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <div style={{
                          width: 38,
                          height: 38,
                          borderRadius: '10px',
                          background: 'var(--bg-input)',
                          border: '1px solid var(--border-color)',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}>
                          {emp.imageUrl ? (
                            <img src={emp.imageUrl} alt={emp.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          ) : (
                            <Users size={16} color="var(--text-muted)" />
                          )}
                        </div>
                        <div>
                          <div style={{ fontWeight: 800, color: 'var(--text-primary, #f8fafc)' }}>{emp.name}</div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted, #94a3b8)' }}>
                            {emp.userId ? 'Linked to ERP User' : 'PIN Portal Staff'} • {emp.profileCompletion || 0}% complete
                          </div>
                        </div>
                      </div>
                    </td>

                    <td style={{ padding: '0.65rem' }}>
                      <div style={{ fontWeight: 800, color: '#3b82f6' }}>{emp.employeeCode}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary, #cbd5e1)' }}>
                        {emp.positionId?.name || <span style={{ color: '#f59e0b' }}>Position Pending</span>}
                      </div>
                    </td>

                    <td style={{ padding: '0.65rem' }}>
                      <div style={{ fontWeight: 700, color: emp.contactNumber ? 'var(--text-primary, #e2e8f0)' : '#ef4444' }}>
                        {emp.contactNumber || 'Missing Mobile'}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: emp.isActive !== false ? '#10b981' : '#ef4444' }}>
                        {emp.isActive !== false ? '● Active' : '● Inactive'}
                      </div>
                    </td>

                    <td style={{ padding: '0.65rem', fontSize: '0.75rem', color: 'var(--text-secondary, #cbd5e1)' }}>
                      <div>Aadhar: {maskAadhar(emp.aadharNumber)}</div>
                      <div>PAN: {emp.panNumber || '—'} | A/C: {maskAccount(emp.bankDetails?.accountNumber)}</div>
                    </td>

                    <td style={{ padding: '0.65rem' }}>
                      <span style={{
                        padding: '0.2rem 0.5rem',
                        borderRadius: '999px',
                        fontSize: '0.72rem',
                        fontWeight: 800,
                        background: docCount === 4 ? 'var(--success-bg, rgba(16, 185, 129, 0.16))' : 'var(--bg-subtle, rgba(148, 163, 184, 0.14))',
                        color: docCount === 4 ? 'var(--success-text, #10b981)' : 'var(--text-secondary, #cbd5e1)',
                      }}>
                        {docCount}/4 Docs
                      </span>
                    </td>

                    <td style={{ padding: '0.65rem' }}>
                      <span style={{
                        padding: '0.22rem 0.58rem',
                        borderRadius: '999px',
                        fontSize: '0.73rem',
                        fontWeight: 800,
                        background: meta.bg,
                        color: meta.color,
                        border: `1px solid ${meta.border}`,
                        whiteSpace: 'nowrap',
                      }}>
                        {meta.label}
                      </span>
                    </td>

                    <td style={{ padding: '0.65rem', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem', alignItems: 'center' }}>
                        {emp.onboardingStatus === 'submitted' && (
                          <button
                            type="button"
                            onClick={() => handleQuickApprove(emp)}
                            title="Approve onboarding"
                            style={{
                              padding: '0.36rem 0.6rem',
                              borderRadius: '7px',
                              border: 'none',
                              background: '#10b981',
                              color: '#062e24',
                              fontSize: '0.73rem',
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                          >
                            <CheckCircle2 size={13} /> Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => copyOnboardingLink(emp.contactNumber || '')}
                          title="Copy self-onboarding link for this staff member"
                          style={{
                            padding: '0.38rem 0.52rem',
                            borderRadius: '7px',
                            border: '1px solid var(--border-color)',
                            background: 'var(--bg-input)',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintJoiningForm(emp)}
                          title="Print Joining Form"
                          style={{
                            padding: '0.38rem 0.52rem',
                            borderRadius: '7px',
                            border: '1px solid var(--border-color)',
                            background: 'var(--bg-input)',
                            color: 'var(--text-primary)',
                            cursor: 'pointer',
                          }}
                        >
                          <Printer size={13} />
                        </button>
                        <button
                          type="button"
                          onClick={() => { setEditingEmp(emp); setShowEmpModal(true); }}
                          title="View / Edit Profile"
                          style={{
                            padding: '0.38rem 0.58rem',
                            borderRadius: '7px',
                            border: '1px solid rgba(59, 130, 246, 0.4)',
                            background: 'rgba(59, 130, 246, 0.14)',
                            color: '#3b82f6',
                            cursor: 'pointer',
                            fontWeight: 700,
                            fontSize: '0.74rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                          }}
                        >
                          <Edit2 size={13} /> Open
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteEmp(emp)}
                          title="Delete"
                          style={{
                            padding: '0.38rem 0.52rem',
                            borderRadius: '7px',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            background: 'rgba(239, 68, 68, 0.14)',
                            color: '#ef4444',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {/* Pagination Controls */}
        {filtered.length > PAGE_SIZE && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.65rem 0.75rem',
            borderTop: '1px solid var(--border-light)',
            fontSize: '0.78rem',
            color: 'var(--text-muted)',
          }}>
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
            </span>
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="btn-secondary"
                style={{ padding: '0.32rem 0.65rem', minHeight: 34 }}
              >
                <ChevronLeft size={14} />
              </button>
              <span>Page {page} / {totalPages}</span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="btn-secondary"
                style={{ padding: '0.32rem 0.65rem', minHeight: 34 }}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit / Review Employee Modal */}
      {showEmpModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.74)',
          backdropFilter: 'blur(8px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: isMobile ? '0.4rem' : '1rem',
        }}>
          <div style={{
            background: 'var(--bg-modal, var(--bg-card, #0f172a))',
            color: 'var(--text-primary, #f8fafc)',
            width: '100%',
            maxWidth: '940px',
            maxHeight: isMobile ? '96dvh' : '92vh',
            borderRadius: '16px',
            border: '1px solid var(--border-color, rgba(148, 163, 184, 0.25))',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}>
            <div style={{
              padding: '0.95rem 1.25rem',
              background: 'var(--bg-th, rgba(30, 41, 59, 0.78))',
              borderBottom: '1px solid var(--border-color, rgba(148, 163, 184, 0.2))',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {editingEmp ? `Staff Profile: ${editingEmp.name} (${editingEmp.employeeCode})` : 'Onboard New Staff Member'}
                </h3>
                <p style={{ margin: '2px 0 0 0', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  Enter Application, Reference, Personal, Bank, Documents & Experience details
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setShowEmpModal(false); setEditingEmp(null); }}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: '50%',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-hover)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: isMobile ? '0.75rem' : '1.15rem', overflowY: 'auto', WebkitOverflowScrolling: 'touch' }}>
              <EmployeeOnboardingForm
                mode="admin"
                initialData={editingEmp}
                positions={positions.filter((p) => p.isActive !== false)}
                onPositionsUpdated={loadAll}
                onSaved={async () => {
                  triggerPushNotification('Staff Saved', 'Employee profile saved successfully.', 'success');
                  setShowEmpModal(false);
                  setEditingEmp(null);
                  await loadAll();
                }}
                onReviewed={async (_, decision) => {
                  triggerPushNotification(
                    decision === 'approve' ? 'Profile Approved' : 'Sent Back for Changes',
                    decision === 'approve' ? 'Staff onboarding approved.' : 'Feedback sent to employee.',
                    'success'
                  );
                  setShowEmpModal(false);
                  setEditingEmp(null);
                  await loadAll();
                }}
                onCancel={() => { setShowEmpModal(false); setEditingEmp(null); }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Manage Positions Modal */}
      {showPositionsModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.74)',
          backdropFilter: 'blur(8px)',
          zIndex: 99999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: isMobile ? '0.5rem' : '1rem',
        }}>
          <div style={{
            background: 'var(--bg-modal, var(--bg-card, #0f172a))',
            color: 'var(--text-primary, #f8fafc)',
            width: '100%',
            maxWidth: '580px',
            maxHeight: '85vh',
            borderRadius: '16px',
            border: '1px solid var(--border-color, rgba(148, 163, 184, 0.25))',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}>
            <div style={{
              padding: '0.95rem 1.25rem',
              background: 'var(--bg-th, rgba(30, 41, 59, 0.78))',
              borderBottom: '1px solid var(--border-color)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}>
              <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--text-primary)' }}>Manage Application Positions (Roles)</h3>
              <button
                type="button"
                onClick={() => setShowPositionsModal(false)}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: '50%',
                  border: '1px solid var(--border-color)',
                  background: 'var(--bg-hover)',
                  color: 'var(--text-primary)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <X size={15} />
              </button>
            </div>

            <div style={{ padding: '1rem 1.25rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <form onSubmit={handleCreatePosition} style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                <input
                  type="text"
                  placeholder="Position name (e.g. Emb. Operator)"
                  value={newPosForm.name}
                  onChange={(e) => setNewPosForm((p) => ({ ...p, name: e.target.value }))}
                  style={{ ...controlInputStyle, flex: '1 1 160px' }}
                />
                <input
                  type="text"
                  placeholder="Department (optional)"
                  value={newPosForm.department}
                  onChange={(e) => setNewPosForm((p) => ({ ...p, department: e.target.value }))}
                  style={{ ...controlInputStyle, flex: '1 1 140px' }}
                />
                <button
                  type="submit"
                  disabled={posSaving || !newPosForm.name.trim()}
                  className="btn-primary"
                  style={{ padding: '0.5rem 0.95rem', borderRadius: '8px', fontSize: '0.8rem', minHeight: 38 }}
                >
                  {posSaving ? '...' : '+ Add'}
                </button>
              </form>

              {positions.length === 0 ? (
                <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.84rem' }}>
                  No positions configured yet. Add your first position above.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {positions.map((pos) => (
                    <div
                      key={pos.id || pos._id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '0.55rem 0.75rem',
                        borderRadius: '9px',
                        background: 'var(--bg-subtle, rgba(30, 41, 59, 0.6))',
                        border: '1px solid var(--border-light)',
                      }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: pos.isActive ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                          {pos.name}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{pos.department || 'General'}</div>
                      </div>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          onClick={() => handleTogglePosition(pos)}
                          style={{
                            padding: '0.3rem 0.6rem',
                            borderRadius: '6px',
                            border: 'none',
                            background: pos.isActive ? 'var(--success-bg, rgba(16, 185, 129, 0.2))' : 'var(--danger-bg, rgba(239, 68, 68, 0.2))',
                            color: pos.isActive ? 'var(--success-text, #10b981)' : 'var(--danger-text, #ef4444)',
                            fontSize: '0.73rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {pos.isActive ? 'Active' : 'Inactive'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeletePosition(pos)}
                          style={{
                            padding: '0.3rem 0.55rem',
                            borderRadius: '6px',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            background: 'rgba(239, 68, 68, 0.14)',
                            color: '#ef4444',
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
