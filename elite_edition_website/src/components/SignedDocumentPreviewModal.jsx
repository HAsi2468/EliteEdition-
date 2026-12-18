import React, { useState, useRef } from 'react';
import {
  X,
  CheckCircle,
  XCircle,
  Clock,
  ExternalLink,
  Download,
  User,
  Calendar,
  ShieldCheck,
  AlertCircle,
  UploadCloud,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Maximize2,
  FileText,
  RotateCcw
} from 'lucide-react';
import { api } from '../services/api';
import { triggerPushNotification } from './NotificationToast';

export default function SignedDocumentPreviewModal({
  isOpen,
  onClose,
  documentData, // { _id, docType, docNumber, partyName, date, signedCopy }
  isAdmin = false,
  onStatusUpdated,
  onReupload
}) {
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [processing, setProcessing] = useState(false);
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [viewMode, setViewMode] = useState('fit'); // 'fit' = whole page on 1 screen | 'width' = full width reading from top | 'custom'
  const [zoomLevel, setZoomLevel] = useState(1); // 1 = fit page
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [brokenImages, setBrokenImages] = useState({});
  const scrollContainerRef = useRef(null);

  if (!isOpen || !documentData) return null;

  const { _id, docType, docNumber, partyName, signedCopy } = documentData;
  const images = signedCopy?.images || [];
  const status = signedCopy?.status || 'NONE';

  const handleApprove = async () => {
    if (!isAdmin) return;
    setProcessing(true);
    try {
      await api.updateSignedDocumentApproval(docType, _id, { action: 'APPROVED' });
      triggerPushNotification('Document Approved', `${docNumber} signed copy approved.`, 'success');
      if (onStatusUpdated) onStatusUpdated(_id, 'APPROVED');
      onClose();
    } catch (err) {
      console.error('Approval failed:', err);
      triggerPushNotification('Approval Failed', err.message || 'Failed to approve document.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!isAdmin) return;
    if (!rejectionReason.trim()) {
      alert('Please enter a reason for rejecting this document.');
      return;
    }
    setProcessing(true);
    try {
      await api.updateSignedDocumentApproval(docType, _id, {
        action: 'REJECTED',
        rejectionReason: rejectionReason.trim()
      });
      triggerPushNotification('Document Rejected', `${docNumber} signed copy marked as rejected.`, 'info');
      if (onStatusUpdated) onStatusUpdated(_id, 'REJECTED', rejectionReason.trim());
      onClose();
    } catch (err) {
      console.error('Rejection failed:', err);
      triggerPushNotification('Action Failed', err.message || 'Failed to reject document.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
        animation: 'fadeIn 0.2s ease-out'
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '1050px',
          maxHeight: '95vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          color: '#0f172a',
          overflow: 'hidden',
          position: 'relative'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.1rem 1.5rem',
            background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <span
                style={{
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: '6px',
                  background: 'rgba(255, 255, 255, 0.25)',
                  color: '#ffffff'
                }}
              >
                {docType === 'challan' ? 'Challan' : docType === 'purchase' ? 'Purchase • Soft Copy' : 'Invoice'}
              </span>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
                {docNumber}
              </h3>
              {/* Status Pill */}
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background:
                    status === 'APPROVED'
                      ? 'rgba(16, 185, 129, 0.95)'
                      : status === 'REJECTED'
                      ? 'rgba(239, 68, 68, 0.95)'
                      : 'rgba(245, 158, 11, 0.95)',
                  color: '#ffffff',
                  boxShadow: '0 2px 4px rgba(0,0,0,0.1)'
                }}
              >
                {status === 'APPROVED' && <CheckCircle size={13} />}
                {status === 'REJECTED' && <XCircle size={13} />}
                {status === 'PENDING' && <Clock size={13} />}
                {status === 'APPROVED' ? 'Approved' : status === 'REJECTED' ? 'Rejected' : 'Pending Approval'}
              </span>
            </div>
            {partyName && (
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: 'rgba(255, 255, 255, 0.9)' }}>
                Party: <strong>{partyName}</strong>
              </p>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {images[activeImageIdx] && (
              <a
                href={images[activeImageIdx]}
                target="_blank"
                rel="noreferrer"
                title="Open full resolution in new tab"
                style={{
                  background: 'rgba(255, 255, 255, 0.2)',
                  border: '1px solid rgba(255, 255, 255, 0.3)',
                  color: '#ffffff',
                  borderRadius: '8px',
                  padding: '6px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '0.78rem',
                  textDecoration: 'none',
                  fontWeight: 700
                }}
              >
                <ExternalLink size={14} /> Full View
              </a>
            )}
            <button
              onClick={onClose}
              type="button"
              style={{
                background: 'rgba(255, 255, 255, 0.15)',
                border: 'none',
                color: '#ffffff',
                cursor: 'pointer',
                padding: '6px',
                borderRadius: '50%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Inspection Tools & Multi-Image Switcher */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
            padding: '0.6rem 1.5rem',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0'
          }}
        >
          {/* Multi-Image Switcher if 2 images uploaded */}
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            {images.length > 1 ? (
              images.map((imgUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => {
                    setActiveImageIdx(idx);
                    setViewMode('fit');
                    setZoomLevel(1);
                    setRotation(0);
                    if (scrollContainerRef.current) {
                      scrollContainerRef.current.scrollTop = 0;
                      scrollContainerRef.current.scrollLeft = 0;
                    }
                  }}
                  style={{
                    padding: '5px 12px',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    border: activeImageIdx === idx ? '1px solid #2563eb' : '1px solid #e2e8f0',
                    background: activeImageIdx === idx ? '#eff6ff' : '#ffffff',
                    color: activeImageIdx === idx ? '#1d4ed8' : '#64748b',
                    transition: 'all 0.15s'
                  }}
                >
                  📄 Page {idx + 1} {idx === 0 ? '(Front)' : '(Back)'}
                </button>
              ))
            ) : (
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                📄 Single Page Document
              </span>
            )}
          </div>

          {/* Interactive Inspection Toolbar: Fit Mode, Zoom & Rotate */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                setViewMode('fit');
                setZoomLevel(1);
                setRotation(0);
                if (scrollContainerRef.current) {
                  scrollContainerRef.current.scrollTop = 0;
                  scrollContainerRef.current.scrollLeft = 0;
                }
              }}
              title="Fit entire page from top to bottom (See bill number & signature on 1 screen)"
              style={{
                background: viewMode === 'fit' && zoomLevel === 1 && rotation === 0 ? '#eff6ff' : '#ffffff',
                border: viewMode === 'fit' && zoomLevel === 1 && rotation === 0 ? '1px solid #93c5fd' : '1px solid #cbd5e1',
                color: viewMode === 'fit' && zoomLevel === 1 && rotation === 0 ? '#1d4ed8' : '#334155',
                borderRadius: '6px',
                padding: '4px 10px',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <Maximize2 size={13} /> Fit Page
            </button>

            <button
              type="button"
              onClick={() => {
                setViewMode('width');
                setZoomLevel(1);
                if (scrollContainerRef.current) {
                  scrollContainerRef.current.scrollTop = 0;
                  scrollContainerRef.current.scrollLeft = 0;
                }
              }}
              title="Expand width to read bill details & numbers easily from top to bottom"
              style={{
                background: viewMode === 'width' && zoomLevel === 1 ? '#eff6ff' : '#ffffff',
                border: viewMode === 'width' && zoomLevel === 1 ? '1px solid #93c5fd' : '1px solid #cbd5e1',
                color: viewMode === 'width' && zoomLevel === 1 ? '#1d4ed8' : '#334155',
                borderRadius: '6px',
                padding: '4px 10px',
                fontSize: '0.75rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <FileText size={13} /> Fit Width (Read Top-to-Bottom)
            </button>

            <button
              type="button"
              onClick={() => {
                setZoomLevel(z => Math.max(0.5, Number((z - 0.25).toFixed(2))));
                if (viewMode === 'fit') setViewMode('custom');
              }}
              title="Zoom out"
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                padding: '4px 8px',
                fontSize: '0.75rem',
                color: '#334155',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px'
              }}
            >
              <ZoomOut size={13} />
            </button>

            <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', minWidth: '38px', textAlign: 'center' }}>
              {Math.round(zoomLevel * 100)}%
            </span>

            <button
              type="button"
              onClick={() => {
                setZoomLevel(z => Math.min(3, Number((z + 0.25).toFixed(2))));
                if (viewMode === 'fit') setViewMode('custom');
              }}
              title="Zoom in"
              style={{
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '6px',
                padding: '4px 8px',
                fontSize: '0.75rem',
                color: '#334155',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px'
              }}
            >
              <ZoomIn size={13} />
            </button>

            <button
              type="button"
              onClick={() => setRotation(r => (r + 90) % 360)}
              title="Rotate 90 degrees clockwise"
              style={{
                background: rotation > 0 ? '#eff6ff' : '#ffffff',
                border: rotation > 0 ? '1px solid #93c5fd' : '1px solid #cbd5e1',
                color: rotation > 0 ? '#1d4ed8' : '#334155',
                borderRadius: '6px',
                padding: '4px 10px',
                fontSize: '0.75rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px'
              }}
            >
              <RotateCw size={13} /> Rotate {rotation ? `(${rotation}°)` : ''}
            </button>

            {(zoomLevel !== 1 || rotation !== 0 || viewMode !== 'fit') && (
              <button
                type="button"
                onClick={() => {
                  setViewMode('fit');
                  setZoomLevel(1);
                  setRotation(0);
                  if (scrollContainerRef.current) {
                    scrollContainerRef.current.scrollTop = 0;
                    scrollContainerRef.current.scrollLeft = 0;
                  }
                }}
                title="Reset view to default fit"
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  borderRadius: '6px',
                  padding: '4px 8px',
                  fontSize: '0.75rem',
                  color: '#475569',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '3px'
                }}
              >
                <RotateCcw size={12} /> Reset
              </button>
            )}
          </div>
        </div>


        {/* Image Display Area - High Contrast, Full Page top to bottom & left to right */}
        <div
          ref={scrollContainerRef}
          style={{
            flex: 1,
            height: '66vh',
            minHeight: '460px',
            maxHeight: '68vh',
            overflow: 'auto',
            background: '#090d16',
            display: 'flex',
            justifyContent: 'center',
            alignItems: (viewMode === 'fit' && zoomLevel === 1) ? 'center' : 'flex-start',
            padding: '1.25rem',
            position: 'relative'
          }}
        >
          {images[activeImageIdx] ? (
            /\.pdf(\?|$)/i.test(images[activeImageIdx]) || String(images[activeImageIdx]).startsWith('data:application/pdf') ? (
              <div style={{ width: '100%', height: '66vh', minHeight: '460px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <iframe
                  src={images[activeImageIdx]}
                  title={`Document PDF ${activeImageIdx + 1}`}
                  style={{
                    flex: 1,
                    width: '100%',
                    border: 'none',
                    borderRadius: '8px',
                    background: '#ffffff',
                    boxShadow: '0 10px 35px rgba(0,0,0,0.5)'
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                  <a
                    href={images[activeImageIdx]}
                    target="_blank"
                    rel="noreferrer"
                    style={{ fontSize: '0.74rem', fontWeight: 700, color: '#93c5fd', textDecoration: 'none', padding: '2px 8px' }}
                  >
                    ↗ Open PDF in New Tab
                  </a>
                </div>
              </div>
            ) : brokenImages[images[activeImageIdx]] ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.65rem',
                padding: '2rem',
                textAlign: 'center',
                color: '#cbd5e1',
                maxWidth: '380px'
              }}
            >
              <AlertCircle size={38} color="#f59e0b" />
              <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#fde68a' }}>
                Image missing in storage (404)
              </div>
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', lineHeight: 1.45 }}>
                This document image could not be loaded from Cloudflare R2 storage. Please re-upload the signed copy to restore it.
              </div>
              {onReupload && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onReupload(documentData);
                  }}
                  style={{
                    marginTop: '0.35rem',
                    background: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.55rem 1.1rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <UploadCloud size={15} /> Re-upload Signed Copy
                </button>
              )}
            </div>
            ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'flex-start',
                width: viewMode === 'width' && zoomLevel === 1 ? '100%' : 'auto',
                maxWidth: viewMode === 'width' && zoomLevel === 1 ? '900px' : 'none',
                transform: rotation ? `rotate(${rotation}deg)` : undefined,
                transformOrigin: 'top center',
                transition: 'transform 0.2s ease'
              }}
            >
              <img
                src={images[activeImageIdx]}
                alt={`Signed Copy ${activeImageIdx + 1}`}
                onError={() => {
                  const failedUrl = images[activeImageIdx];
                  if (failedUrl) {
                    setBrokenImages(prev => (prev[failedUrl] ? prev : { ...prev, [failedUrl]: true }));
                  }
                }}
                style={{
                  maxHeight: (viewMode === 'fit' && zoomLevel === 1) ? 'calc(66vh - 2.5rem)' : 'none',
                  maxWidth: (viewMode === 'fit' && zoomLevel === 1) ? '100%' : 'none',
                  width:
                    viewMode === 'fit' && zoomLevel === 1
                      ? 'auto'
                      : viewMode === 'width' && zoomLevel === 1
                      ? '100%'
                      : `${Math.round(zoomLevel * 100)}%`,
                  height: 'auto',
                  objectFit: 'contain',
                  borderRadius: '6px',
                  boxShadow: '0 10px 35px rgba(0,0,0,0.7)',
                  background: '#ffffff',
                  display: 'block'
                }}
              />
            </div>
            )
          ) : (
            <div style={{ color: '#94a3b8', fontSize: '0.85rem' }}>
              No image available
            </div>
          )}
        </div>

        {/* Audit & Verification Metadata */}
        <div
          style={{
            padding: '0.9rem 1.5rem',
            background: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            fontSize: '0.78rem',
            color: '#64748b',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.2rem', flexWrap: 'wrap' }}>
            <span>
              👤 Uploaded by: <strong style={{ color: '#0f172a' }}>{signedCopy?.uploadedByName || 'Staff'}</strong>
            </span>
            {signedCopy?.uploadedAt && (
              <span>
                📅 Date: <strong style={{ color: '#0f172a' }}>{new Date(signedCopy.uploadedAt).toLocaleString('en-IN')}</strong>
              </span>
            )}
            {status === 'APPROVED' && signedCopy?.approvedByName && (
              <span style={{ color: '#059669', fontWeight: 700 }}>
                <ShieldCheck size={14} style={{ display: 'inline', verticalAlign: 'text-bottom' }} /> Approved by: <strong>{signedCopy.approvedByName}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Rejection Note Display if rejected */}
        {status === 'REJECTED' && (
          <div
            style={{
              padding: '0.85rem 1.5rem',
              background: '#fef2f2',
              borderTop: '1px solid #fca5a5',
              color: '#991b1b',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <AlertCircle size={20} style={{ flexShrink: 0, color: '#dc2626' }} />
              <div>
                <div style={{ fontWeight: 800, color: '#991b1b' }}>
                  Document Rejected: <span style={{ fontWeight: 600 }}>{signedCopy?.rejectionReason || 'Rejected by Admin'}</span>
                </div>
                <div style={{ fontSize: '0.75rem', color: '#b91c1c', marginTop: '2px' }}>
                  The previous signed copy was rejected. You can re-upload a clear replacement copy now.
                </div>
              </div>
            </div>

            {onReupload && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReupload(documentData);
                }}
                style={{
                  background: '#dc2626',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.5rem 1.1rem',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 6px rgba(220, 38, 38, 0.25)',
                  transition: 'all 0.15s'
                }}
              >
                <UploadCloud size={14} /> Re-upload Signed Copy
              </button>
            )}
          </div>
        )}

        {/* Admin Action Bar */}
        {isAdmin ? (
          <div
            style={{
              padding: '1rem 1.5rem',
              borderTop: '1px solid #e2e8f0',
              background: '#ffffff',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem'
            }}
          >
            {showRejectInput ? (
              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <input
                  type="text"
                  placeholder="Reason for rejecting (e.g. Signature blurry, wrong document, missing stamp)..."
                  value={rejectionReason}
                  onChange={e => setRejectionReason(e.target.value)}
                  style={{
                    flex: 1,
                    background: '#ffffff',
                    border: '1px solid #ef4444',
                    borderRadius: '8px',
                    padding: '0.55rem 0.85rem',
                    color: '#0f172a',
                    fontSize: '0.82rem',
                    outline: 'none'
                  }}
                  autoFocus
                />
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={processing || !rejectionReason.trim()}
                  style={{
                    background: '#dc2626',
                    border: 'none',
                    color: '#fff',
                    padding: '0.55rem 1rem',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: processing || !rejectionReason.trim() ? 'not-allowed' : 'pointer'
                  }}
                >
                  Confirm Reject
                </button>
                <button
                  type="button"
                  onClick={() => setShowRejectInput(false)}
                  style={{
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    color: '#475569',
                    padding: '0.55rem 0.85rem',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                    fontWeight: 600
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  👑 <strong>Admin Controls:</strong> Verify signatures, dates, and stamps.
                </div>
                <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                  {status === 'REJECTED' && onReupload && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onReupload(documentData);
                      }}
                      style={{
                        background: '#eff6ff',
                        border: '1px solid #93c5fd',
                        color: '#1d4ed8',
                        padding: '0.55rem 1rem',
                        borderRadius: '8px',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}
                    >
                      <UploadCloud size={14} /> Re-upload Copy
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowRejectInput(true)}
                    disabled={processing}
                    style={{
                      background: '#fef2f2',
                      border: '1px solid #fca5a5',
                      color: '#dc2626',
                      padding: '0.55rem 1.1rem',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      transition: 'all 0.15s'
                    }}
                  >
                    <XCircle size={15} /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={handleApprove}
                    disabled={processing}
                    style={{
                      background: 'linear-gradient(135deg, #10b981, #059669)',
                      border: 'none',
                      color: '#ffffff',
                      padding: '0.55rem 1.3rem',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)',
                      transition: 'all 0.15s'
                    }}
                  >
                    <CheckCircle size={15} /> Approve Signed Copy
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              padding: '0.85rem 1.5rem',
              borderTop: '1px solid #e2e8f0',
              background: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '0.75rem'
            }}
          >
            {status === 'REJECTED' && onReupload && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onReupload(documentData);
                }}
                style={{
                  background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '8px',
                  padding: '0.55rem 1.25rem',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  boxShadow: '0 2px 6px rgba(37, 99, 235, 0.3)'
                }}
              >
                <UploadCloud size={15} /> Re-upload Signed Copy
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                background: '#f1f5f9',
                border: '1px solid #cbd5e1',
                color: '#475569',
                padding: '0.55rem 1rem',
                borderRadius: '8px',
                fontSize: '0.82rem',
                cursor: 'pointer',
                fontWeight: 600
              }}
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
