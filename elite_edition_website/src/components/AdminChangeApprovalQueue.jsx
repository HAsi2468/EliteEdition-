import React, { useState, useEffect, useCallback } from 'react';
import ToggleSwitch from './common/ToggleSwitch';
import { api } from '../services/api';
import { useSocket } from '../contexts/SocketContext';
import { triggerPushNotification } from './NotificationToast';
import {
  ShieldAlert,
  CheckCircle,
  XCircle,
  Clock,
  Search,
  RotateCw,
  Eye,
  Filter,
  Check,
  X,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  User,
  Layers,
  ArrowRight,
  Sliders,
  ShieldCheck,
  FileText
} from 'lucide-react';

export default function AdminChangeApprovalQueue({ onCountChange, companyEntity = 'Elite Digital Print', currentUser }) {
  const socket = useSocket();
  const [requests, setRequests] = useState([]);
  const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('PENDING'); // 'PENDING', 'APPROVED', 'REJECTED', 'ALL'
  const [moduleFilter, setModuleFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState([]);
  const [processingId, setProcessingId] = useState(null);
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Expanded cards for full diff view
  const [expandedIds, setExpandedIds] = useState({});

  // Reject modal state
  const [rejectModalItem, setRejectModalItem] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [bulkRejectModalOpen, setBulkRejectModalOpen] = useState(false);
  const [bulkRejectionReason, setBulkRejectionReason] = useState('');

  // Approval master toggle state
  const [approvalSettings, setApprovalSettingsState] = useState({ enabled: true });
  const [updatingSettings, setUpdatingSettings] = useState(false);

  // Fetch summary stats
  const fetchStats = useCallback(async () => {
    try {
      const res = await api.getChangeApprovalStats({ companyEntity });
      if (res && res.data) {
        setStats(res.data);
        if (typeof onCountChange === 'function') {
          onCountChange(res.data.pending || 0);
        }
      }
    } catch (err) {
      console.warn('Failed to fetch approval stats:', err);
    }
  }, [onCountChange, companyEntity]);

  // Fetch approval requests
  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getChangeApprovals({
        status: statusFilter,
        module: moduleFilter,
        companyEntity,
        search,
        page,
        limit: 30,
      });

      if (res && res.data) {
        setRequests(res.data || []);
        if (res.meta) {
          setPagination({
            total: res.meta.total || 0,
            totalPages: res.meta.totalPages || 1,
          });
        }
      }
    } catch (err) {
      console.error('Failed to fetch change approvals:', err);
      triggerPushNotification('Error', err.message || 'Failed to load approvals', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, moduleFilter, companyEntity, search, page]);

  // Fetch settings
  const fetchSettings = useCallback(async () => {
    try {
      const res = await api.getChangeApprovalSettings({ companyEntity });
      if (res && res.data) {
        setApprovalSettingsState(res.data);
      }
    } catch (e) { }
  }, [companyEntity]);

  useEffect(() => {
    fetchStats();
    fetchRequests();
    fetchSettings();
  }, [fetchStats, fetchRequests, fetchSettings]);

  // Socket listener for real-time live updates
  useEffect(() => {
    if (!socket) return;

    const handleNewRequest = (item) => {
      triggerPushNotification(
        'New Change For Approval',
        `${item.requestedBy?.name || 'A user'} submitted an edit on ${item.module} (${item.targetIdentifier})`,
        'info'
      );
      fetchStats();
      fetchRequests();
    };

    const handleStatusChanged = () => {
      fetchStats();
      fetchRequests();
    };

    socket.on('new-approval-request', handleNewRequest);
    socket.on('approval-status-changed', handleStatusChanged);

    return () => {
      socket.off('new-approval-request', handleNewRequest);
      socket.off('approval-status-changed', handleStatusChanged);
    };
  }, [socket, fetchStats, fetchRequests]);

  // Toggle card expansion
  const toggleExpand = (id) => {
    setExpandedIds(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Select / Deselect single
  const toggleSelect = (id) => {
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  // Select All on current page
  const handleSelectAll = () => {
    const pendingOnPage = requests.filter(r => r.status === 'PENDING').map(r => r._id);
    if (selectedIds.length === pendingOnPage.length && pendingOnPage.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(pendingOnPage);
    }
  };

  // Single Approve
  const handleApprove = async (item) => {
    if (!window.confirm(`Approve and immediately apply changes to ${item.module} (${item.targetIdentifier})?`)) {
      return;
    }

    setProcessingId(item._id);
    try {
      await api.approveChangeRequest(item._id, 'Approved via Admin Panel');
      triggerPushNotification('Approved', `Changes applied to ${item.targetIdentifier}`, 'success');
      // Instantly trigger data refresh across client components
      window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'admin-approval', item } }));
      fetchStats();
      fetchRequests();
    } catch (err) {
      console.error('Approve failed:', err);
      triggerPushNotification('Approve Failed', err.message || 'Error executing changes', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Single Reject
  const handleOpenRejectModal = (item) => {
    setRejectModalItem(item);
    setRejectionReason('');
  };

  const handleConfirmReject = async () => {
    if (!rejectModalItem) return;

    setProcessingId(rejectModalItem._id);
    try {
      await api.rejectChangeRequest(rejectModalItem._id, rejectionReason.trim() || 'Rejected by Admin');
      triggerPushNotification('Rejected', `Change request for ${rejectModalItem.targetIdentifier} was rejected.`, 'info');
      window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'admin-reject', item: rejectModalItem } }));
      setRejectModalItem(null);
      setRejectionReason('');
      fetchStats();
      fetchRequests();
    } catch (err) {
      console.error('Reject failed:', err);
      triggerPushNotification('Reject Failed', err.message || 'Error rejecting request', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  // Bulk Approve
  const handleBulkApprove = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Are you sure you want to approve all ${selectedIds.length} selected change requests?`)) {
      return;
    }

    setBulkProcessing(true);
    try {
      const res = await api.bulkApproveChangeRequests(selectedIds, 'Bulk approved via Admin Panel');
      triggerPushNotification('Bulk Approved', res.message || `Processed ${selectedIds.length} approvals`, 'success');
      window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'admin-bulk-approval' } }));
      setSelectedIds([]);
      fetchStats();
      fetchRequests();
    } catch (err) {
      console.error('Bulk approve failed:', err);
      triggerPushNotification('Bulk Approve Failed', err.message || 'Error in bulk approve', 'error');
    } finally {
      setBulkProcessing(false);
    }
  };

  // Bulk Reject
  const handleConfirmBulkReject = async () => {
    if (selectedIds.length === 0) return;

    setBulkProcessing(true);
    try {
      await api.bulkRejectChangeRequests(selectedIds, bulkRejectionReason.trim() || 'Bulk rejected by Admin');
      triggerPushNotification('Bulk Rejected', `Marked ${selectedIds.length} requests as rejected.`, 'info');
      setBulkRejectModalOpen(false);
      setBulkRejectionReason('');
      setSelectedIds([]);
      fetchStats();
      fetchRequests();
    } catch (err) {
      console.error('Bulk reject failed:', err);
      triggerPushNotification('Bulk Reject Failed', err.message || 'Error in bulk reject', 'error');
    } finally {
      setBulkProcessing(false);
    }
  };

  // Master Toggle: Enable / Disable Approvals (Per-Company Decentralized)
  const handleToggleMasterApproval = async () => {
    const nextState = !approvalSettings.enabled;
    const companyLabel = companyEntity && companyEntity !== 'ALL' ? companyEntity : 'all companies';
    const msg = nextState
      ? `Enable Admin Approval requirement for ${companyLabel}?\n\nAll non-admin edits and deletes in ${companyLabel} will be held in this review queue until approved.`
      : `Disable Admin Approval requirement for ${companyLabel}?\n\nNon-admin staff in ${companyLabel} will be able to edit and delete records directly without waiting for approval.`;

    if (!window.confirm(msg)) return;

    setUpdatingSettings(true);
    try {
      const res = await api.updateChangeApprovalSettings({ enabled: nextState, companyEntity });
      if (res && res.data) {
        setApprovalSettingsState(res.data);
      }
      triggerPushNotification(
        'Policy Updated',
        `Approval requirement for ${companyLabel} is now ${nextState ? 'ACTIVE' : 'DISABLED'}.`,
        'success'
      );
    } catch (err) {
      triggerPushNotification('Failed', err.message || 'Failed to update settings', 'error');
    } finally {
      setUpdatingSettings(false);
    }
  };

  const moduleOptions = [
    'ALL',
    'JobCard',
    'GarmentJobCard',
    'JobPrintLog',
    'BillingInvoice',
    'BillingCustomer',
    'BillingItem',
    'BillingPurchase',
    'Expense',
    'MonthlyCosting',
    'FabricChallan',
    'Fabric',
    'WhiteFabricLog',
    'Inventory',
    'RawMaterial',
    'Product',
    'Design',
    'DesignerTask',
    'Stitching',
    'StitchingConfig',
    'PrintConfig',
    'Complaint',
    'Vendor',
    'Party',
    'Client',
    'CustomerProfile',
    'Lead',
    'Facility',
    'InfrastructureBill',
    'ReturnRecord',
    'StockOut',
    'SaleOrder'
  ];

  const formatValue = (val) => {
    if (val === null || val === undefined) return '<empty>';
    if (typeof val === 'boolean') return val ? 'Yes' : 'No';
    if (typeof val === 'object') {
      try {
        return JSON.stringify(val);
      } catch (e) {
        return String(val);
      }
    }
    return String(val);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem', fontFamily: 'inherit' }}>
      {/* Top Banner & Master Toggle */}
      <div className="glass-panel" style={{
        background: 'rgba(15, 23, 42, 0.78)',
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        padding: '1.2rem 1.5rem',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: '1rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
          <div style={{
            width: '42px',
            height: '42px',
            borderRadius: '10px',
            background: 'rgba(59, 130, 246, 0.18)',
            border: '1px solid rgba(59, 130, 246, 0.38)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#60a5fa'
          }}>
            <ShieldAlert size={22} />
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 900, color: '#f8fafc' }}>
              System Review & Approval Queue
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
              Review, approve, or reject record modifications submitted by staff users across all modules.
            </p>
          </div>
        </div>

        {/* Master Approval Toggle Switch */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.8rem',
          background: 'rgba(30, 41, 59, 0.72)',
          border: '1px solid rgba(59, 130, 246, 0.35)',
          padding: '0.5rem 0.9rem',
          borderRadius: '10px'
        }}>
          <div>
            <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#93c5fd', textTransform: 'uppercase' }}>
              Approval Policy • {companyEntity || 'Enterprise'}
            </div>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: approvalSettings.enabled ? '#6ee7b7' : '#94a3b8' }}>
              {approvalSettings.enabled ? 'ACTIVE (User edits held for review)' : 'DISABLED (User edits apply immediately)'}
            </div>
          </div>
          <ToggleSwitch
            checked={Boolean(approvalSettings.enabled)}
            disabled={updatingSettings}
            onChange={() => handleToggleMasterApproval()}
            accent="blue"
            onLabel={updatingSettings ? '...' : 'ON'}
            offLabel={updatingSettings ? '...' : 'OFF'}
            ariaLabel="Toggle Master Approval Workflow"
          />
        </div>
      </div>

      {/* KPI Stats Cards (Horizontal Scroll Strip) */}
      <div className="glass-scroll-track" style={{ gap: '0.85rem' }}>
        {/* Pending */}
        <button
          type="button"
          className="glass-calc-card"
          onClick={() => { setStatusFilter('PENDING'); setPage(1); }}
          style={{
            flex: '0 0 auto',
            minWidth: '210px',
            textAlign: 'left',
            background: statusFilter === 'PENDING' ? 'var(--primary-subtle, rgba(37, 99, 235, 0.2))' : 'var(--bg-card, rgba(15, 23, 42, 0.72))',
            border: statusFilter === 'PENDING' ? '1.5px solid #2563eb' : '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '1rem 1.25rem',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--primary, #3b82f6)', textTransform: 'uppercase' }}>
              Pending Review
            </span>
            <Clock size={18} color="#3b82f6" aria-hidden="true" />
          </div>
          <div className="glass-calc-value" style={{ fontSize: '1.8rem', fontWeight: 900, color: 'var(--text-primary, #f8fafc)', marginTop: '0.3rem' }}>
            {stats.pending || 0}
          </div>
          <div className="glass-calc-sub" style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)', marginTop: '2px' }}>
            Awaiting Admin authorization
          </div>
        </button>

        {/* Approved */}
        <button
          type="button"
          className="glass-calc-card"
          onClick={() => { setStatusFilter('APPROVED'); setPage(1); }}
          style={{
            flex: '0 0 auto',
            minWidth: '210px',
            textAlign: 'left',
            background: statusFilter === 'APPROVED' ? 'rgba(16, 185, 129, 0.18)' : 'var(--bg-card, rgba(15, 23, 42, 0.72))',
            border: statusFilter === 'APPROVED' ? '1.5px solid #10b981' : '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '1rem 1.25rem',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#10b981', textTransform: 'uppercase' }}>
              Approved & Applied
            </span>
            <CheckCircle size={18} color="#10b981" aria-hidden="true" />
          </div>
          <div className="glass-calc-value" style={{ fontSize: '1.8rem', fontWeight: 900, color: 'var(--text-primary, #f8fafc)', marginTop: '0.3rem' }}>
            {stats.approved || 0}
          </div>
          <div className="glass-calc-sub" style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)', marginTop: '2px' }}>
            Applied into production
          </div>
        </button>

        {/* Rejected */}
        <button
          type="button"
          className="glass-calc-card"
          onClick={() => { setStatusFilter('REJECTED'); setPage(1); }}
          style={{
            flex: '0 0 auto',
            minWidth: '210px',
            textAlign: 'left',
            background: statusFilter === 'REJECTED' ? 'rgba(239, 68, 68, 0.18)' : 'var(--bg-card, rgba(15, 23, 42, 0.72))',
            border: statusFilter === 'REJECTED' ? '1.5px solid #ef4444' : '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '1rem 1.25rem',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: '#ef4444', textTransform: 'uppercase' }}>
              Rejected
            </span>
            <XCircle size={18} color="#ef4444" aria-hidden="true" />
          </div>
          <div className="glass-calc-value" style={{ fontSize: '1.8rem', fontWeight: 900, color: 'var(--text-primary, #f8fafc)', marginTop: '0.3rem' }}>
            {stats.rejected || 0}
          </div>
          <div className="glass-calc-sub" style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)', marginTop: '2px' }}>
            Discarded change requests
          </div>
        </button>

        {/* Total */}
        <button
          type="button"
          className="glass-calc-card"
          onClick={() => { setStatusFilter('ALL'); setPage(1); }}
          style={{
            flex: '0 0 auto',
            minWidth: '210px',
            textAlign: 'left',
            background: statusFilter === 'ALL' ? 'var(--primary-subtle, rgba(59, 130, 246, 0.2))' : 'var(--bg-card, rgba(15, 23, 42, 0.72))',
            border: statusFilter === 'ALL' ? '1.5px solid #2563eb' : '1px solid var(--border-color)',
            borderRadius: '12px',
            padding: '1rem 1.25rem',
            cursor: 'pointer',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-secondary, #cbd5e1)', textTransform: 'uppercase' }}>
              Total Requests
            </span>
            <FileText size={18} color="var(--text-muted, #94a3b8)" aria-hidden="true" />
          </div>
          <div className="glass-calc-value" style={{ fontSize: '1.8rem', fontWeight: 900, color: 'var(--text-primary, #f8fafc)', marginTop: '0.3rem' }}>
            {stats.total || 0}
          </div>
          <div className="glass-calc-sub" style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)', marginTop: '2px' }}>
            All submission history
          </div>
        </button>
      </div>

      {/* Control Bar: Filters, Search & Bulk Actions */}
      <div className="glass-panel" style={{
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid var(--border-color)',
        borderRadius: '12px',
        padding: '0.9rem 1.2rem',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '0.75rem'
      }}>
        {/* Left: Status Filter Pills */}
        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {[
            { key: 'PENDING', label: `Pending (${stats.pending || 0})` },
            { key: 'APPROVED', label: 'Approved' },
            { key: 'REJECTED', label: 'Rejected' },
            { key: 'ALL', label: 'All' },
          ].map(tab => (
            <button
              key={tab.key}
              type="button"
              onClick={() => { setStatusFilter(tab.key); setPage(1); }}
              style={{
                padding: '0.45rem 0.9rem',
                borderRadius: '7px',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer',
                border: statusFilter === tab.key ? '1px solid #3b82f6' : '1px solid var(--border-color)',
                background: statusFilter === 'PENDING' && tab.key === 'PENDING' ? '#2563eb' : statusFilter === tab.key ? '#2563eb' : 'rgba(15, 23, 42, 0.85)',
                color: statusFilter === tab.key ? '#ffffff' : '#cbd5e1',
                transition: 'all 0.15s ease'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Middle: Module Dropdown & Search */}
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap', flex: '1 1 auto' }}>
          {/* Module filter */}
          <select
            className="erp-filter-select"
            aria-label="Filter approval requests by module"
            value={moduleFilter}
            onChange={(e) => { setModuleFilter(e.target.value); setPage(1); }}
            style={{
              fontWeight: 700,
              backgroundColor: 'var(--bg-input, rgba(15, 23, 42, 0.85))',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary, #f8fafc)'
            }}
          >
            {moduleOptions.map(m => (
              <option key={m} value={m}>
                {m === 'ALL' ? 'All Modules' : m}
              </option>
            ))}
          </select>

          {(moduleFilter !== 'ALL' || search.trim()) && (
            <button
              type="button"
              className="erp-filter-clear-btn"
              onClick={() => {
                setModuleFilter('ALL');
                setSearch('');
                setPage(1);
              }}
              title="Reset module and search filters"
            >
              <span>Reset</span>
            </button>
          )}

            {/* Search box */}
            <div style={{ position: 'relative', flex: '1 1 auto', minWidth: '180px' }}>
              <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                placeholder="Search by ID, job #, user name..."
                value={search}
                onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                style={{
                  width: '100%',
                  padding: '0.45rem 0.65rem 0.45rem 2rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  background: 'rgba(15, 23, 42, 0.85)',
                  border: '1px solid var(--border-color)',
                  color: '#f8fafc'
                }}
              />
            </div>

            <button
              type="button"
              onClick={() => { fetchStats(); fetchRequests(); }}
              title="Refresh List"
              style={{
                padding: '0.45rem 0.65rem',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#93c5fd',
                cursor: 'pointer'
              }}
            >
              <RotateCw size={15} />
            </button>
          </div>

          {/* Right: Bulk Operations (Only when in PENDING view) */}
          {statusFilter === 'PENDING' && (
            <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
              <button
                type="button"
                onClick={handleSelectAll}
                style={{
                  padding: '0.4rem 0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  border: '1px solid var(--border-color)',
                  background: 'rgba(15, 23, 42, 0.85)',
                  color: '#93c5fd',
                  cursor: 'pointer'
                }}
              >
                {selectedIds.length > 0 && selectedIds.length === requests.filter(r => r.status === 'PENDING').length
                  ? 'Deselect All'
                  : 'Select All'}
              </button>

              {selectedIds.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={bulkProcessing}
                    onClick={handleBulkApprove}
                    style={{
                      padding: '0.4rem 0.85rem',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      border: '1px solid #1d4ed8',
                      background: '#2563eb',
                      color: '#ffffff',
                      cursor: 'pointer',
                      boxShadow: '0 1px 3px rgba(37,99,235,0.2)'
                    }}
                  >
                    ✓ Approve ({selectedIds.length})
                  </button>
                  <button
                    type="button"
                    disabled={bulkProcessing}
                    onClick={() => { setBulkRejectModalOpen(true); setBulkRejectionReason(''); }}
                    style={{
                      padding: '0.4rem 0.85rem',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      border: '1px solid #bfdbfe',
                      background: '#ffffff',
                      color: '#1e40af',
                      cursor: 'pointer'
                    }}
                  >
                    ✕ Reject ({selectedIds.length})
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* Main Request Cards List */}
        {loading ? (
          <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center', background: 'rgba(15, 23, 42, 0.72)', border: '1px solid var(--border-color)', borderRadius: '12px' }}>
            <RotateCw size={28} color="#60a5fa" style={{ animation: 'spin 1s linear infinite', margin: '0 auto 0.75rem' }} />
            <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#93c5fd' }}>Loading change requests...</div>
          </div>
        ) : requests.length === 0 ? (
          <div className="glass-panel" style={{
            padding: '3rem',
            textAlign: 'center',
            background: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid var(--border-color)',
            borderRadius: '12px'
          }}>
            <ShieldCheck size={42} color="#60a5fa" style={{ margin: '0 auto 0.75rem' }} />
            <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#f8fafc' }}>
              No {statusFilter === 'ALL' ? '' : statusFilter.toLowerCase()} requests found
            </h4>
            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
              {statusFilter === 'PENDING'
                ? 'All clear! There are no pending changes awaiting Admin authorization.'
                : 'Try changing your search term or filters.'}
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {requests.map(item => {
              const isSelected = selectedIds.includes(item._id);
              const isExpanded = !!expandedIds[item._id];
              const diffs = Array.isArray(item.diffSummary) && item.diffSummary.length > 0
                ? item.diffSummary
                : [];

              return (
                <div
                  key={item._id}
                  className="glass-panel"
                  style={{
                    background: isSelected ? 'rgba(37, 99, 235, 0.16)' : 'rgba(15, 23, 42, 0.75)',
                    border: isSelected ? '1.5px solid #3b82f6' : '1px solid var(--border-color)',
                    borderRadius: '12px',
                    padding: '1.1rem 1.3rem',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {/* Header Row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: '1 1 auto', minWidth: '240px' }}>
                      {item.status === 'PENDING' && (
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(item._id)}
                          style={{ width: '18px', height: '18px', cursor: 'pointer', accentColor: '#3b82f6' }}
                        />
                      )}

                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          {/* Module Badge */}
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: '6px',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            background: 'rgba(59, 130, 246, 0.18)',
                            color: '#93c5fd',
                            border: '1px solid rgba(59, 130, 246, 0.35)'
                          }}>
                            {item.module}
                          </span>

                          {/* Company Badge */}
                          {item.companyEntity && (
                            <span style={{
                              padding: '2px 8px',
                              borderRadius: '6px',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                              background: 'rgba(148, 163, 184, 0.16)',
                              color: '#e2e8f0',
                              border: '1px solid rgba(148, 163, 184, 0.28)'
                            }}>
                              {item.companyEntity}
                            </span>
                          )}

                          {/* Action Badge */}
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: '6px',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            background: item.action === 'DELETE' ? 'rgba(239, 68, 68, 0.18)' : item.action === 'CREATE' ? 'rgba(16, 185, 129, 0.18)' : 'rgba(59, 130, 246, 0.18)',
                            color: item.action === 'DELETE' ? '#fca5a5' : item.action === 'CREATE' ? '#6ee7b7' : '#93c5fd',
                            border: item.action === 'DELETE' ? '1px solid rgba(239, 68, 68, 0.38)' : item.action === 'CREATE' ? '1px solid rgba(16, 185, 129, 0.38)' : '1px solid rgba(59, 130, 246, 0.38)'
                          }}>
                            {item.action}
                          </span>

                          {/* Status Badge */}
                          <span style={{
                            padding: '2px 8px',
                            borderRadius: '6px',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            background: item.status === 'APPROVED' ? 'rgba(16, 185, 129, 0.18)' : item.status === 'REJECTED' ? 'rgba(239, 68, 68, 0.18)' : 'rgba(245, 158, 11, 0.18)',
                            color: item.status === 'APPROVED' ? '#6ee7b7' : item.status === 'REJECTED' ? '#fca5a5' : '#fcd34d',
                            border: item.status === 'APPROVED' ? '1px solid rgba(16, 185, 129, 0.38)' : item.status === 'REJECTED' ? '1px solid rgba(239, 68, 68, 0.38)' : '1px solid rgba(245, 158, 11, 0.38)'
                          }}>
                            {item.status}
                          </span>

                          {/* Target Identifier */}
                          <span style={{ fontSize: '0.95rem', fontWeight: 900, color: '#f8fafc' }}>
                            {item.targetIdentifier || 'Document Record'}
                          </span>
                        </div>

                        {/* Submitter & Timestamp */}
                        <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                          <span>
                            Requested by: <strong style={{ color: '#93c5fd' }}>{item.requestedBy?.name || 'Staff User'}</strong> ({item.requestedBy?.role || 'user'})
                          </span>
                          <span>•</span>
                          <span>Dept: <strong style={{ color: '#e2e8f0' }}>{item.requestedBy?.department || 'General'}</strong></span>
                          <span>•</span>
                          <span>Submitted: {new Date(item.createdAt).toLocaleString('en-IN')}</span>
                        </div>
                      </div>
                    </div>

                    {/* Actions (Approve / Reject) */}
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      {item.status === 'PENDING' ? (
                        <>
                          <button
                            type="button"
                            disabled={processingId === item._id}
                            onClick={() => handleApprove(item)}
                            style={{
                              padding: '0.45rem 1rem',
                              borderRadius: '7px',
                              fontSize: '0.78rem',
                              fontWeight: 800,
                              border: '1px solid #1d4ed8',
                              background: '#2563eb',
                              color: '#ffffff',
                              cursor: 'pointer',
                              boxShadow: '0 1px 3px rgba(37,99,235,0.2)'
                            }}
                          >
                            {processingId === item._id ? 'Applying...' : '✓ Approve & Apply'}
                          </button>

                          <button
                            type="button"
                            disabled={processingId === item._id}
                            onClick={() => handleOpenRejectModal(item)}
                            style={{
                              padding: '0.45rem 0.9rem',
                              borderRadius: '7px',
                              fontSize: '0.78rem',
                              fontWeight: 800,
                              border: '1px solid rgba(239, 68, 68, 0.35)',
                              background: 'rgba(239, 68, 68, 0.14)',
                              color: '#fca5a5',
                              cursor: 'pointer'
                            }}
                          >
                            ✕ Reject
                          </button>
                        </>
                      ) : (
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#93c5fd', background: 'rgba(59, 130, 246, 0.16)', padding: '4px 10px', borderRadius: '6px', border: '1px solid rgba(59, 130, 246, 0.35)' }}>
                          {item.status === 'APPROVED' ? (
                            <span>✓ Approved by {item.reviewedBy?.name || 'Admin'} on {item.reviewedAt ? new Date(item.reviewedAt).toLocaleDateString('en-IN') : ''}</span>
                          ) : (
                            <span>✕ Rejected: {item.rejectionReason || 'Rejected by Admin'}</span>
                          )}
                        </div>
                      )}

                      {/* Expand/Collapse Diff Toggle */}
                      <button
                        type="button"
                        onClick={() => toggleExpand(item._id)}
                        style={{
                          padding: '0.45rem 0.6rem',
                          borderRadius: '6px',
                          border: '1px solid var(--border-color)',
                          background: 'rgba(30, 41, 59, 0.8)',
                          color: '#93c5fd',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '2px'
                        }}
                      >
                        <span style={{ fontSize: '0.72rem', fontWeight: 700 }}>
                          {isExpanded ? 'Hide Diff' : 'View Diff'}
                        </span>
                        {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                    </div>
                  </div>

                  {/* Diff Viewer Section */}
                  <div style={{
                    marginTop: '0.85rem',
                    paddingTop: '0.75rem',
                    borderTop: '1px solid var(--border-light)'
                  }}>
                    {item.action === 'DELETE' ? (
                      <div style={{
                        padding: '0.75rem 1rem',
                        borderRadius: '8px',
                        background: item.status === 'APPROVED' ? 'rgba(16, 185, 129, 0.15)' : item.status === 'REJECTED' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                        border: item.status === 'APPROVED' ? '1px solid rgba(16, 185, 129, 0.38)' : item.status === 'REJECTED' ? '1px solid rgba(239, 68, 68, 0.38)' : '1px solid rgba(59, 130, 246, 0.38)',
                        fontSize: '0.8rem',
                        color: item.status === 'APPROVED' ? '#6ee7b7' : item.status === 'REJECTED' ? '#fca5a5' : '#93c5fd',
                        fontWeight: 700
                      }}>
                        {item.status === 'APPROVED' ? (
                          `✅ Record Permanently Deleted: This ${item.module || 'record'} was approved and deleted from the database by ${item.reviewedBy?.name || 'Admin'} on ${item.reviewedAt ? new Date(item.reviewedAt).toLocaleDateString('en-IN') : 'recently'}.`
                        ) : item.status === 'REJECTED' ? (
                          `✕ Deletion Request Rejected: Record was kept in the database.`
                        ) : (
                          '⚠️ User has requested to permanently DELETE this entire record. Approving will delete it from the database.'
                        )}
                      </div>
                    ) : diffs.length > 0 ? (
                      <div>
                        <div style={{
                          fontSize: '0.75rem',
                          fontWeight: 800,
                          color: item.status === 'APPROVED' ? '#6ee7b7' : item.status === 'REJECTED' ? '#fca5a5' : '#93c5fd',
                          marginBottom: '0.45rem',
                          textTransform: 'uppercase'
                        }}>
                          {item.status === 'APPROVED'
                            ? `Applied Modifications (${diffs.length} updated):`
                            : item.status === 'REJECTED'
                              ? `Rejected Modifications (${diffs.length} discarded):`
                              : `Proposed Field Modifications (${diffs.length} changed):`}
                        </div>

                        <div style={{ overflowX: 'auto' }}>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                            <thead>
                              <tr style={{ background: 'rgba(15, 23, 42, 0.72)', borderBottom: '1px solid var(--border-color)' }}>
                                <th style={{ padding: '0.45rem 0.75rem', textAlign: 'left', fontWeight: 800, color: '#93c5fd', width: '25%' }}>Field Name</th>
                                <th style={{ padding: '0.45rem 0.75rem', textAlign: 'left', fontWeight: 800, color: '#94a3b8', width: '37%' }}>Before (Current Value)</th>
                                <th style={{ padding: '0.45rem 0.75rem', textAlign: 'left', fontWeight: 800, color: '#60a5fa', width: '38%' }}>After (Proposed Value)</th>
                              </tr>
                            </thead>
                            <tbody>
                              {diffs.map((d, dIdx) => (
                                <tr key={dIdx} style={{ borderBottom: '1px solid var(--border-light)', background: dIdx % 2 === 0 ? 'transparent' : 'rgba(255,255,255,0.02)' }}>
                                  <td style={{ padding: '0.5rem 0.75rem', fontWeight: 800, color: '#f8fafc' }}>
                                    {d.field}
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem', color: '#cbd5e1', wordBreak: 'break-word', fontFamily: 'monospace', fontSize: '0.76rem' }}>
                                    <span style={{ background: 'rgba(148, 163, 184, 0.14)', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(148, 163, 184, 0.25)' }}>
                                      {formatValue(d.before)}
                                    </span>
                                  </td>
                                  <td style={{ padding: '0.5rem 0.75rem', color: '#93c5fd', fontWeight: 700, wordBreak: 'break-word', fontFamily: 'monospace', fontSize: '0.76rem' }}>
                                    <span style={{ background: 'rgba(59, 130, 246, 0.18)', padding: '2px 6px', borderRadius: '4px', border: '1px solid rgba(59, 130, 246, 0.35)' }}>
                                      {formatValue(d.after)}
                                    </span>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                        Payload update contains {Object.keys(item.requestBody || {}).length} fields. Click &quot;View Diff&quot; to inspect full details.
                      </div>
                    )}

                    {/* Expanded Full JSON Data Viewer */}
                    {isExpanded && (
                      <div style={{ marginTop: '0.75rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                        <div>
                          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8', marginBottom: '3px' }}>
                            Original Document State (Before):
                          </div>
                          <pre style={{
                            background: 'rgba(15, 23, 42, 0.85)',
                            border: '1px solid var(--border-color)',
                            borderRadius: '8px',
                            padding: '0.75rem',
                            fontSize: '0.7rem',
                            maxHeight: '200px',
                            overflow: 'auto',
                            margin: 0,
                            color: '#cbd5e1'
                          }}>
                            {JSON.stringify(item.beforeData, null, 2) || '<No before snapshot>'}
                          </pre>
                        </div>

                        <div>
                          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#93c5fd', marginBottom: '3px' }}>
                            Submitted Payload (Proposed After):
                          </div>
                          <pre style={{
                            background: 'rgba(30, 58, 138, 0.25)',
                            border: '1px solid rgba(59, 130, 246, 0.38)',
                            borderRadius: '8px',
                            padding: '0.75rem',
                            fontSize: '0.7rem',
                            maxHeight: '200px',
                            overflow: 'auto',
                            margin: 0,
                            color: '#bfdbfe'
                          }}>
                            {JSON.stringify(item.requestBody, null, 2)}
                          </pre>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination Footer */}
        {pagination.totalPages > 1 && (
          <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage(p => Math.max(1, p - 1))}
              style={{
                padding: '0.4rem 0.8rem',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#93c5fd',
                cursor: page <= 1 ? 'not-allowed' : 'pointer',
                opacity: page <= 1 ? 0.5 : 1
              }}
            >
              Previous
            </button>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#cbd5e1' }}>
              Page {page} of {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage(p => Math.min(pagination.totalPages, p + 1))}
              style={{
                padding: '0.4rem 0.8rem',
                borderRadius: '6px',
                border: '1px solid var(--border-color)',
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#93c5fd',
                cursor: page >= pagination.totalPages ? 'not-allowed' : 'pointer',
                opacity: page >= pagination.totalPages ? 0.5 : 1
              }}
            >
              Next
            </button>
          </div>
        )}

        {/* Reject Reason Modal (Single Item) */}
        {rejectModalItem && (
          <div style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.78)',
            backdropFilter: 'blur(8px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem'
          }}>
            <div style={{
              background: 'rgba(15, 23, 42, 0.96)',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              padding: '1.5rem',
              width: '100%',
              maxWidth: '480px',
              color: '#f8fafc',
              boxShadow: '0 20px 40px rgba(0,0,0,0.45)'
            }}>
              <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#f8fafc' }}>
                Reject Change Request
              </h4>
              <p style={{ margin: '4px 0 1rem', fontSize: '0.8rem', color: '#94a3b8' }}>
                Provide an explanation for rejecting changes to {rejectModalItem.module} ({rejectModalItem.targetIdentifier}).
              </p>

              <textarea
                rows={4}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Incorrect quantity entered, please verify with challan..."
                style={{
                  width: '100%',
                  padding: '0.65rem',
                  borderRadius: '8px',
                  border: '1.5px solid #bfdbfe',
                  fontSize: '0.85rem',
                  color: '#0f172a',
                  outline: 'none',
                  resize: 'vertical',
                  boxSizing: 'border-box'
                }}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '1.2rem' }}>
                <button
                  type="button"
                  onClick={() => setRejectModalItem(null)}
                  style={{
                    padding: '0.5rem 1rem',
                    borderRadius: '7px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReject}
                  style={{
                    padding: '0.5rem 1.2rem',
                    borderRadius: '7px',
                    border: '1px solid #2563eb',
                    background: '#2563eb',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    boxShadow: '0 1px 3px rgba(37,99,235,0.2)'
                  }}
                >
                  Confirm Rejection
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bulk Reject Modal */}
        {bulkRejectModalOpen && (
          <div style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem'
          }}>
            <div style={{
              background: '#ffffff',
              border: '2px solid #bfdbfe',
              borderRadius: '12px',
              padding: '1.5rem',
              width: '100%',
              maxWidth: '480px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.15)'
            }}>
              <h4 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 900, color: '#0f172a' }}>
                Bulk Reject {selectedIds.length} Requests
              </h4>
              <p style={{ margin: '4px 0 1rem', fontSize: '0.8rem', color: '#64748b' }}>
                Enter a rejection reason for all selected requests.
              </p>

              <textarea
                rows={4}
                value={bulkRejectionReason}
                onChange={(e) => setBulkRejectionReason(e.target.value)}
                placeholder="e.g. Bulk rejected by administrator..."
                style={{
                  width: '100%',
                  padding: '0.65rem',
                  borderRadius: '8px',
                  border: '1.5px solid #bfdbfe',
                  fontSize: '0.85rem',
                  color: '#0f172a',
                  outline: 'none',
                  resize: 'vertical',
                  boxSizing: 'border-box'
                }}
              />

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '1.2rem' }}>
                <button
                  type="button"
                  onClick={() => setBulkRejectModalOpen(false)}
                  style={{
                    padding: '0.5rem 1rem',
                    borderRadius: '7px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#475569',
                    fontWeight: 700,
                    fontSize: '0.8rem',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmBulkReject}
                  style={{
                    padding: '0.5rem 1.2rem',
                    borderRadius: '7px',
                    border: '1px solid #2563eb',
                    background: '#2563eb',
                    color: '#ffffff',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    boxShadow: '0 1px 3px rgba(37,99,235,0.2)'
                  }}
                >
                  Confirm Bulk Reject
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
      );
}
