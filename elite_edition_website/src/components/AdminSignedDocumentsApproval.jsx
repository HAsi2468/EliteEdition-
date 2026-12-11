import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { useSocket } from '../contexts/SocketContext';
import { triggerPushNotification } from './NotificationToast';
import SignedDocumentPreviewModal from './SignedDocumentPreviewModal';
import SignedDocumentUploadModal from './SignedDocumentUploadModal';
import {
  FileCheck,
  CheckCircle,
  XCircle,
  Clock,
  Search,
  RotateCw,
  ExternalLink,
  Eye,
  Filter,
  Image as ImageIcon,
  AlertCircle,
  UploadCloud
} from 'lucide-react';

export default function AdminSignedDocumentsApproval() {
  const socket = useSocket();
  const [documents, setDocuments] = useState([]);
  const [stats, setStats] = useState({ pending: 0, approved: 0, rejected: 0, total: 0 });
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('PENDING'); // 'PENDING', 'APPROVED', 'REJECTED', 'ALL'
  const [typeFilter, setTypeFilter] = useState('all'); // 'all', 'challan', 'invoice'
  const [search, setSearch] = useState('');
  const [selectedDoc, setSelectedDoc] = useState(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [uploadTargetDoc, setUploadTargetDoc] = useState(null);
  const [rejectPromptDoc, setRejectPromptDoc] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [processingId, setProcessingId] = useState(null);
  const [selectedDocIds, setSelectedDocIds] = useState([]);
  const [bulkProcessing, setBulkProcessing] = useState(false);
  const [bulkRejectPrompt, setBulkRejectPrompt] = useState(false);
  const [bulkRejectionReason, setBulkRejectionReason] = useState('');
  const [brokenImages, setBrokenImages] = useState({});

  const toggleSelectDoc = (id) => {
    setSelectedDocIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedDocIds.length === documents.length) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(documents.map(d => d._id));
    }
  };

  const handleBulkApprove = async () => {
    if (selectedDocIds.length === 0) return;
    const selectedItems = documents
      .filter(d => selectedDocIds.includes(d._id))
      .map(d => ({ docType: d.docType, id: d._id }));

    if (!window.confirm(`Are you sure you want to APPROVE all ${selectedItems.length} selected signed documents?`)) {
      return;
    }

    setBulkProcessing(true);
    try {
      await api.bulkUpdateSignedDocumentApprovals({
        items: selectedItems,
        action: 'APPROVED'
      });
      triggerPushNotification('Bulk Approved', `Successfully approved ${selectedItems.length} documents.`, 'success');
      setSelectedDocIds([]);
      fetchDocuments();
    } catch (err) {
      console.error('Bulk approve failed:', err);
      triggerPushNotification('Failed', err.message || 'Failed to bulk approve', 'error');
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleConfirmBulkReject = async () => {
    if (selectedDocIds.length === 0) return;
    if (!bulkRejectionReason.trim()) {
      alert('Please enter a rejection reason.');
      return;
    }

    const selectedItems = documents
      .filter(d => selectedDocIds.includes(d._id))
      .map(d => ({ docType: d.docType, id: d._id }));

    setBulkProcessing(true);
    try {
      await api.bulkUpdateSignedDocumentApprovals({
        items: selectedItems,
        action: 'REJECTED',
        rejectionReason: bulkRejectionReason.trim()
      });
      triggerPushNotification('Bulk Rejected', `Marked ${selectedItems.length} documents as rejected.`, 'info');
      setSelectedDocIds([]);
      setBulkRejectPrompt(false);
      setBulkRejectionReason('');
      fetchDocuments();
    } catch (err) {
      console.error('Bulk reject failed:', err);
      triggerPushNotification('Failed', err.message || 'Failed to bulk reject', 'error');
    } finally {
      setBulkProcessing(false);
    }
  };

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSignedDocumentApprovals({
        status: statusFilter,
        docType: typeFilter,
        search
      });
      if (res) {
        setDocuments(res.data || []);
        setBrokenImages({});
        if (res.stats) setStats(res.stats);
      }
    } catch (err) {
      console.error('Failed to load signed documents:', err);
      triggerPushNotification('Error', 'Failed to fetch signed documents approval queue', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, search]);

  useEffect(() => {
    fetchDocuments();
    const interval = setInterval(fetchDocuments, 30000);
    return () => clearInterval(interval);
  }, [fetchDocuments]);

  // Real-time automatic updates via Socket.IO - no manual refresh needed!
  useEffect(() => {
    if (!socket) return;
    const handleSocketUpdate = () => {
      fetchDocuments();
    };
    socket.on('signed-document-updated', handleSocketUpdate);
    return () => {
      socket.off('signed-document-updated', handleSocketUpdate);
    };
  }, [socket, fetchDocuments]);

  const handleApprove = async (doc) => {
    setProcessingId(doc._id);
    try {
      await api.updateSignedDocumentApproval(doc.docType, doc._id, { action: 'APPROVED' });
      triggerPushNotification('Approved', `${doc.docNumber} has been approved.`, 'success');
      fetchDocuments();
    } catch (err) {
      console.error('Approval failed:', err);
      triggerPushNotification('Failed', err.message || 'Failed to approve', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectPromptDoc) return;
    if (!rejectionReason.trim()) {
      alert('Please enter a rejection reason.');
      return;
    }
    setProcessingId(rejectPromptDoc._id);
    try {
      await api.updateSignedDocumentApproval(rejectPromptDoc.docType, rejectPromptDoc._id, {
        action: 'REJECTED',
        rejectionReason: rejectionReason.trim()
      });
      triggerPushNotification('Rejected', `${rejectPromptDoc.docNumber} marked as rejected.`, 'info');
      setRejectPromptDoc(null);
      setRejectionReason('');
      fetchDocuments();
    } catch (err) {
      console.error('Rejection failed:', err);
      triggerPushNotification('Failed', err.message || 'Failed to reject', 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const openPreview = (doc) => {
    setSelectedDoc(doc);
    setPreviewModalOpen(true);
  };

  return (
    <div style={{ width: '100%', animation: 'fadeIn 0.2s ease-in' }}>
      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1.25rem',
          paddingBottom: '1rem',
          borderBottom: '1px solid #e2e8f0'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid #bfdbfe'
              }}
            >
              <FileCheck size={22} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: '#f8fafc' }}>
                Signed Documents Approval Queue
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#94a3b8' }}>
                Review and approve Signed Copies (Challans & Invoices) and Purchase Soft Copies (Photo / PDF).
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1.5rem'
        }}
      >
        {/* Status Filter Tabs */}
        <div
          style={{
            display: 'flex',
            background: 'rgba(15, 23, 42, 0.72)',
            padding: '4px',
            borderRadius: '12px',
            border: '1px solid var(--border-color)',
            gap: '4px'
          }}
        >
          {[
            { key: 'PENDING', label: 'Pending Review', count: stats.pending, color: '#fcd34d' },
            { key: 'APPROVED', label: 'Approved', count: stats.approved, color: '#6ee7b7' },
            { key: 'REJECTED', label: 'Rejected', count: stats.rejected, color: '#fca5a5' },
            { key: 'ALL', label: 'All', count: stats.total, color: '#cbd5e1' }
          ].map(tab => {
            const active = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                style={{
                  background: active ? 'rgba(59, 130, 246, 0.22)' : 'transparent',
                  border: active ? '1px solid rgba(59, 130, 246, 0.45)' : '1px solid transparent',
                  color: active ? '#93c5fd' : '#94a3b8',
                  padding: '6px 14px',
                  borderRadius: '8px',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  transition: 'all 0.15s'
                }}
              >
                <span>{tab.label}</span>
                <span
                  style={{
                    fontSize: '0.7rem',
                    padding: '1px 6px',
                    borderRadius: '10px',
                    background: active ? 'rgba(15, 23, 42, 0.65)' : 'rgba(148, 163, 184, 0.16)',
                    color: active ? tab.color : '#94a3b8',
                    fontWeight: 800
                  }}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right Filter Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {/* DocType select */}
          <select
            className="erp-filter-select"
            aria-label="Filter signed documents by type"
            value={typeFilter}
            onChange={e => setTypeFilter(e.target.value)}
            style={{
              backgroundColor: 'var(--bg-input, rgba(15, 23, 42, 0.85))',
              borderColor: 'var(--border-color)',
              color: 'var(--text-primary, #f8fafc)',
            }}
          >
            <option value="all">All Documents</option>
            <option value="challan">Challans Only</option>
            <option value="invoice">Invoices Only</option>
            <option value="purchase">Purchases (Soft Copy)</option>
          </select>

          {(typeFilter !== 'all' || search.trim()) && (
            <button
              type="button"
              className="erp-filter-clear-btn"
              onClick={() => {
                setTypeFilter('all');
                setSearch('');
              }}
              title="Clear document filters"
            >
              <span>Clear</span>
            </button>
          )}

          {/* Search Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              background: 'rgba(15, 23, 42, 0.85)',
              border: '1px solid var(--border-color)',
              borderRadius: '8px',
              padding: '0.35rem 0.75rem'
            }}
          >
            <Search size={15} color="#94a3b8" />
            <input
              type="text"
              placeholder="Search challan #, invoice #, purchase #, party..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#f8fafc',
                fontSize: '0.82rem',
                outline: 'none',
                width: '210px'
              }}
            />
          </div>
        </div>
      </div>

      {/* Selection / Bulk Actions Toolbar */}
      {documents.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.65rem 1rem',
            background: selectedDocIds.length > 0 ? 'rgba(37, 99, 235, 0.16)' : 'rgba(15, 23, 42, 0.65)',
            border: `1px solid ${selectedDocIds.length > 0 ? 'rgba(59, 130, 246, 0.45)' : 'var(--border-light)'}`,
            borderRadius: '10px',
            marginBottom: '1rem',
            transition: 'all 0.15s ease'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', cursor: 'pointer', fontSize: '0.82rem', fontWeight: 700, color: '#e2e8f0' }}>
              <input
                type="checkbox"
                checked={documents.length > 0 && selectedDocIds.length === documents.length}
                onChange={handleSelectAll}
                style={{ width: '16px', height: '16px', cursor: 'pointer', accentColor: '#2563eb' }}
              />
              <span>Select All ({documents.length})</span>
            </label>

            {selectedDocIds.length > 0 && (
              <span style={{ fontSize: '0.75rem', fontWeight: 800, padding: '2px 8px', borderRadius: '12px', background: '#2563eb', color: '#ffffff' }}>
                {selectedDocIds.length} Selected
              </span>
            )}
          </div>

          {selectedDocIds.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={handleBulkApprove}
                disabled={bulkProcessing}
                style={{
                  background: '#16a34a',
                  color: '#ffffff',
                  border: 'none',
                  padding: '0.45rem 0.9rem',
                  borderRadius: '6px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  boxShadow: '0 2px 4px rgba(22, 163, 74, 0.2)'
                }}
              >
                <CheckCircle size={14} />
                <span>{bulkProcessing ? 'Approving...' : `Approve Selected (${selectedDocIds.length})`}</span>
              </button>

              <button
                type="button"
                onClick={() => setBulkRejectPrompt(true)}
                disabled={bulkProcessing}
                style={{
                  background: '#ffffff',
                  color: '#dc2626',
                  border: '1px solid #fca5a5',
                  padding: '0.45rem 0.9rem',
                  borderRadius: '6px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <XCircle size={14} />
                <span>Reject Selected ({selectedDocIds.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedDocIds([])}
                style={{
                  background: 'transparent',
                  color: '#64748b',
                  border: 'none',
                  padding: '0.45rem 0.6rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {/* Documents Grid / Table */}
      {loading && documents.length === 0 ? (
        <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
          <RotateCw size={28} className="animate-spin" style={{ margin: '0 auto 0.75rem', display: 'block', color: '#2563eb' }} />
          Loading signed document queue...
        </div>
      ) : documents.length === 0 ? (
        <div
          style={{
            padding: '3.5rem 1.5rem',
            textAlign: 'center',
            background: '#f8fafc',
            border: '1px dashed #cbd5e1',
            borderRadius: '16px',
            color: '#64748b'
          }}
        >
          <CheckCircle size={38} color="#059669" style={{ marginBottom: '0.75rem', opacity: 0.9 }} />
          <h4 style={{ margin: '0 0 0.25rem', fontSize: '1.05rem', color: '#0f172a' }}>
            No documents in this queue
          </h4>
          <p style={{ margin: 0, fontSize: '0.82rem' }}>
            {statusFilter === 'PENDING'
              ? 'All signed documents have been verified and processed!'
              : 'No documents match the selected filters.'}
          </p>
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
            gap: '1rem'
          }}
        >
          {documents.map(doc => {
            const signed = doc.signedCopy || {};
            const images = signed.images || [];
            const isPending = signed.status === 'PENDING';
            const isApproved = signed.status === 'APPROVED';
            const isRejected = signed.status === 'REJECTED';
            const isChecked = selectedDocIds.includes(doc._id);

            return (
              <div
                key={doc._id}
                style={{
                  background: isChecked ? '#f0f7ff' : '#ffffff',
                  border: isChecked
                    ? '2px solid #2563eb'
                    : isPending
                    ? '1.5px solid #f59e0b'
                    : isApproved
                    ? '1.5px solid #10b981'
                    : '1.5px solid #ef4444',
                  borderRadius: '14px',
                  padding: '1.1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.85rem',
                  position: 'relative',
                  boxShadow: isChecked ? '0 6px 20px rgba(37,99,235,0.18)' : '0 4px 15px rgba(0, 0, 0, 0.06)',
                  transition: 'all 0.15s ease'
                }}
              >
                {/* Card Top: Checkbox, Type, Number, Status */}
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem' }}>
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelectDoc(doc._id)}
                      style={{
                        cursor: 'pointer',
                        width: '18px',
                        height: '18px',
                        accentColor: '#2563eb',
                        marginTop: '2px',
                        flexShrink: 0
                      }}
                      title="Select for batch action"
                    />
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '2px' }}>
                        <span
                          style={{
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            padding: '2px 7px',
                            borderRadius: '4px',
                            background: doc.docType === 'challan' ? '#f3e8ff' : doc.docType === 'purchase' ? '#ccfbf1' : '#e0f2fe',
                            color: doc.docType === 'challan' ? '#7e22ce' : doc.docType === 'purchase' ? '#0f766e' : '#0369a1',
                            border: `1px solid ${doc.docType === 'challan' ? '#d8b4fe' : doc.docType === 'purchase' ? '#5eead4' : '#bae6fd'}`
                          }}
                        >
                          {doc.docType === 'purchase' ? 'Soft Copy (Purchase)' : doc.docType}
                        </span>
                        <span style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                          {doc.docNumber}
                        </span>
                      </div>
                      <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#334155' }}>
                        {doc.partyName}
                      </div>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <span
                    style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '8px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      background: isApproved
                        ? '#ecfdf5'
                        : isRejected
                        ? '#fef2f2'
                        : '#fffbeb',
                      color: isApproved ? '#059669' : isRejected ? '#dc2626' : '#d97706',
                      border: `1px solid ${
                        isApproved
                          ? '#a7f3d0'
                          : isRejected
                          ? '#fca5a5'
                          : '#fde68a'
                      }`
                    }}
                  >
                    {isApproved && <CheckCircle size={12} />}
                    {isRejected && <XCircle size={12} />}
                    {isPending && <Clock size={12} />}
                    {isApproved ? 'Approved' : isRejected ? 'Rejected' : 'Pending'}
                  </span>
                </div>

                {/* Thumbnails (1 or 2 images) - Complete top to bottom, left to right page visibility */}
                <div
                  style={{
                    display: 'flex',
                    gap: '0.5rem',
                    background: '#0f172a',
                    border: '1px solid #334155',
                    padding: '8px',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    minHeight: '220px',
                    height: '240px',
                    position: 'relative',
                    overflow: 'hidden'
                  }}
                  onClick={() => openPreview(doc)}
                  title="Click to zoom & inspect full resolution (top to bottom)"
                >
                  {images.length > 0 ? (
                    images.map((imgUrl, idx) => (
                      <div
                        key={idx}
                        style={{
                          flex: 1,
                          height: '100%',
                          borderRadius: '6px',
                          overflow: 'hidden',
                          position: 'relative',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: '#020617'
                        }}
                      >
                        {/\.pdf(\?|$)/i.test(imgUrl || '') || String(imgUrl || '').startsWith('data:application/pdf') ? (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '6px', color: '#38bdf8', padding: '0.75rem' }}>
                            <FileCheck size={34} color="#38bdf8" />
                            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: '#e2e8f0', letterSpacing: '0.04em' }}>PDF DOCUMENT</span>
                            <span style={{ fontSize: '0.65rem', color: '#94a3b8' }}>Click to preview</span>
                          </div>
                        ) : brokenImages[imgUrl] ? (
                          <div
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: '6px',
                              padding: '0.75rem',
                              textAlign: 'center',
                              color: '#fca5a5',
                              width: '100%',
                              height: '100%'
                            }}
                          >
                            <AlertCircle size={24} color="#f59e0b" />
                            <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#fde68a' }}>
                              Image missing in storage
                            </span>
                            <span style={{ fontSize: '0.67rem', color: '#94a3b8', lineHeight: 1.3 }}>
                              File not found in R2 (404). Re-upload signed copy.
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setUploadTargetDoc(doc);
                              }}
                              style={{
                                marginTop: '4px',
                                background: '#2563eb',
                                color: '#fff',
                                border: 'none',
                                borderRadius: '6px',
                                padding: '0.32rem 0.7rem',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}
                            >
                              <UploadCloud size={12} /> Re-upload Copy
                            </button>
                          </div>
                        ) : (
                          <img
                            src={imgUrl}
                            alt={`Document copy ${idx + 1}`}
                            onError={() => setBrokenImages(prev => (prev[imgUrl] ? prev : { ...prev, [imgUrl]: true }))}
                            style={{
                              maxWidth: '100%',
                              maxHeight: '100%',
                              width: 'auto',
                              height: 'auto',
                              objectFit: 'contain',
                              borderRadius: '4px',
                              boxShadow: '0 4px 12px rgba(0,0,0,0.5)'
                            }}
                          />
                        )}
                        <span
                          style={{
                            position: 'absolute',
                            bottom: '5px',
                            right: '5px',
                            background: 'rgba(15, 23, 42, 0.85)',
                            color: '#fff',
                            fontSize: '0.65rem',
                            padding: '2px 7px',
                            borderRadius: '4px',
                            fontWeight: 700,
                            border: '1px solid rgba(255,255,255,0.2)'
                          }}
                        >
                          Page {idx + 1} • Full Page
                        </span>
                      </div>
                    ))
                  ) : (
                    <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '0.78rem' }}>
                      No image
                    </div>
                  )}
                </div>

                {/* Metadata details */}
                <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div>
                    👤 Uploaded by: <strong style={{ color: '#0f172a' }}>{signed.uploadedByName || 'Staff'}</strong>
                    {signed.uploadedAt && (
                      <span> • {new Date(signed.uploadedAt).toLocaleDateString('en-IN')}</span>
                    )}
                  </div>
                  {doc.amountOrMtr && (
                    <div>
                      📦 Total: <strong style={{ color: '#2563eb' }}>{doc.amountOrMtr}</strong>
                    </div>
                  )}
                  {isRejected && signed.rejectionReason && (
                    <div style={{ color: '#dc2626', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '3px' }}>
                      <AlertCircle size={12} /> Reason: {signed.rejectionReason}
                    </div>
                  )}
                  {isApproved && signed.approvedByName && (
                    <div style={{ color: '#059669', marginTop: '2px', fontWeight: 600 }}>
                      ✓ Verified by {signed.approvedByName}
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    borderTop: '1px solid #f1f5f9',
                    paddingTop: '0.75rem',
                    marginTop: 'auto'
                  }}
                >
                  <button
                    type="button"
                    onClick={() => openPreview(doc)}
                    style={{
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      color: '#1d4ed8',
                      padding: '0.45rem 0.75rem',
                      borderRadius: '6px',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Eye size={13} /> Inspect
                  </button>

                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    {isRejected ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setUploadTargetDoc(doc)}
                          style={{
                            background: '#eff6ff',
                            border: '1px solid #3b82f6',
                            color: '#1d4ed8',
                            padding: '0.45rem 0.85rem',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            boxShadow: '0 1px 3px rgba(37, 99, 235, 0.15)'
                          }}
                          title="Re-upload replacement signed document copy"
                        >
                          <UploadCloud size={13} /> Re-upload
                        </button>
                        <button
                          type="button"
                          disabled={processingId === doc._id}
                          onClick={() => handleApprove(doc)}
                          style={{
                            background: 'linear-gradient(135deg, #10b981, #059669)',
                            border: 'none',
                            color: '#fff',
                            padding: '0.45rem 0.9rem',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: processingId === doc._id ? 'not-allowed' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)'
                          }}
                        >
                          <CheckCircle size={13} /> Approve
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={processingId === doc._id}
                          onClick={() => {
                            setRejectPromptDoc(doc);
                            setRejectionReason('');
                          }}
                          style={{
                            background: '#fef2f2',
                            border: '1px solid #fca5a5',
                            color: '#dc2626',
                            padding: '0.45rem 0.75rem',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: processingId === doc._id ? 'not-allowed' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px'
                          }}
                        >
                          <XCircle size={13} /> Reject
                        </button>
                        <button
                          type="button"
                          disabled={processingId === doc._id}
                          onClick={() => handleApprove(doc)}
                          style={{
                            background: 'linear-gradient(135deg, #10b981, #059669)',
                            border: 'none',
                            color: '#fff',
                            padding: '0.45rem 0.9rem',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            cursor: processingId === doc._id ? 'not-allowed' : 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            boxShadow: '0 2px 8px rgba(16, 185, 129, 0.3)'
                          }}
                        >
                          <CheckCircle size={13} /> Approve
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

      {/* Reject Reason Modal */}
      {rejectPromptDoc && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100000,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
          onClick={() => setRejectPromptDoc(null)}
        >
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.96)',
              border: '1px solid rgba(239, 68, 68, 0.5)',
              borderRadius: '14px',
              padding: '1.25rem',
              width: '100%',
              maxWidth: '420px',
              color: '#f8fafc',
              boxShadow: '0 20px 40px -10px rgba(0,0,0,0.45)'
            }}
            onClick={e => e.stopPropagation()}
          >
            <h4 style={{ margin: '0 0 0.5rem', fontSize: '1.05rem', color: '#f87171', fontWeight: 800 }}>
              Reject Signed {rejectPromptDoc.docNumber}
            </h4>
            <p style={{ margin: '0 0 1rem', fontSize: '0.8rem', color: '#94a3b8' }}>
              Please specify the reason (e.g. Signature blurry, wrong page, stamp missing). The user will be notified to re-upload.
            </p>
            <input
              type="text"
              placeholder="Enter rejection reason..."
              value={rejectionReason}
              onChange={e => setRejectionReason(e.target.value)}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                background: 'rgba(30, 41, 59, 0.85)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                padding: '0.6rem 0.85rem',
                color: '#f8fafc',
                fontSize: '0.82rem',
                outline: 'none',
                marginBottom: '1rem'
              }}
              autoFocus
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setRejectPromptDoc(null)}
                style={{
                  background: 'rgba(30, 41, 59, 0.85)',
                  border: '1px solid var(--border-color)',
                  color: '#cbd5e1',
                  padding: '0.5rem 0.9rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmReject}
                disabled={!rejectionReason.trim()}
                style={{
                  background: '#dc2626',
                  border: 'none',
                  color: '#fff',
                  padding: '0.5rem 1.1rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: !rejectionReason.trim() ? 'not-allowed' : 'pointer'
                }}
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Reject Reason Modal */}
      {bulkRejectPrompt && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 100000,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(6px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem'
          }}
        >
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.96)',
              borderRadius: '16px',
              maxWidth: 480,
              width: '100%',
              padding: '1.5rem',
              color: '#f8fafc',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.45)',
              border: '1px solid var(--border-color)'
            }}
          >
            <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.15rem', fontWeight: 800, color: '#f87171' }}>
              Bulk Reject {selectedDocIds.length} Signed Documents
            </h3>
            <p style={{ margin: '0 0 1rem', fontSize: '0.82rem', color: '#94a3b8' }}>
              Please specify the rejection reason for all {selectedDocIds.length} selected documents:
            </p>
            <textarea
              rows={3}
              value={bulkRejectionReason}
              onChange={e => setBulkRejectionReason(e.target.value)}
              placeholder="e.g. Signature not clearly visible / stamp missing..."
              style={{
                width: '100%',
                padding: '0.65rem',
                borderRadius: '8px',
                background: 'rgba(30, 41, 59, 0.85)',
                color: '#f8fafc',
                border: '1px solid var(--border-color)',
                fontSize: '0.82rem',
                outline: 'none',
                resize: 'vertical',
                boxSizing: 'border-box'
              }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '1.25rem' }}>
              <button
                type="button"
                onClick={() => {
                  setBulkRejectPrompt(false);
                  setBulkRejectionReason('');
                }}
                style={{
                  background: 'rgba(30, 41, 59, 0.85)',
                  border: '1px solid var(--border-color)',
                  color: '#cbd5e1',
                  padding: '0.5rem 1rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  fontWeight: 600
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkReject}
                disabled={bulkProcessing || !bulkRejectionReason.trim()}
                style={{
                  background: '#dc2626',
                  border: 'none',
                  color: '#fff',
                  padding: '0.5rem 1.1rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: !bulkRejectionReason.trim() ? 'not-allowed' : 'pointer'
                }}
              >
                {bulkProcessing ? 'Rejecting...' : `Confirm Reject (${selectedDocIds.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Preview Modal */}
      {previewModalOpen && selectedDoc && (
        <SignedDocumentPreviewModal
          isOpen={previewModalOpen}
          onClose={() => setPreviewModalOpen(false)}
          documentData={selectedDoc}
          isAdmin={true}
          onStatusUpdated={() => fetchDocuments()}
          onReupload={(docData) => {
            setPreviewModalOpen(false);
            setUploadTargetDoc(docData);
          }}
        />
      )}

      {/* Upload / Re-upload Modal */}
      {uploadTargetDoc && (
        <SignedDocumentUploadModal
          isOpen={!!uploadTargetDoc}
          onClose={() => setUploadTargetDoc(null)}
          docType={uploadTargetDoc.docType}
          docId={uploadTargetDoc._id}
          docNumber={uploadTargetDoc.docNumber}
          partyName={uploadTargetDoc.partyName}
          existingSignedCopy={uploadTargetDoc.signedCopy}
          onSuccess={() => {
            setUploadTargetDoc(null);
            fetchDocuments();
          }}
        />
      )}
    </div>
  );
}
