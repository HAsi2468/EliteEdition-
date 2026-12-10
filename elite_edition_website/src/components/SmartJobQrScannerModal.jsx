import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  QrCode,
  X,
  Printer,
  Flame,
  Truck,
  CheckCircle2,
  Clock,
  ArrowRight,
  Search,
  RefreshCw,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import CameraBarcodeScanner from './CameraBarcodeScanner';
import { api } from '../services/api';
import { useHardwareBarcodeSniffer } from '../hooks/useHardwareBarcodeSniffer';
import {
  extractJobCardIdentifierFromScan,
  findJobCardByScan,
  resolveJobCardStageInfo,
} from '../utils/jobCardQrHelper';
import { dispatchErpDeepLink } from '../utils/erpDeepLink';

export default function SmartJobQrScannerModal({
  isOpen,
  onClose,
  onNavigateTab,
  initialCode = '',
}) {
  const [manualInput, setManualInput] = useState(initialCode || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [matchedCard, setMatchedCard] = useState(null);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const inputRef = useRef(null);

  const stageInfo = useMemo(() => resolveJobCardStageInfo(matchedCard), [matchedCard]);

  const lookupJobCard = async (rawValue) => {
    const clean = extractJobCardIdentifierFromScan(rawValue);
    if (!clean) {
      setError('Could not read a Job Card number from that scan.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      let card = null;
      if (/^[a-f\d]{24}$/i.test(clean)) {
        try {
          const singleRes = await api.getJobCard(clean);
          if (singleRes && (singleRes._id || singleRes.data?._id)) {
            card = singleRes.data || singleRes;
          }
        } catch {
          // Fall back to search
        }
      }

      if (!card) {
        const res = await api.getJobCards({
          search: clean,
          limit: 25,
          department: 'digital_print',
          skipStats: 'true',
        });
        const list = res?.data || (Array.isArray(res) ? res : []);
        card = findJobCardByScan(list, clean) || list[0] || null;
      }

      if (!card) {
        setMatchedCard(null);
        setError(`No Job Card found matching "${clean}".`);
      } else {
        setMatchedCard(card);
        setCameraEnabled(false);
      }
    } catch (err) {
      setError(err?.message || 'Failed to look up Job Card.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (initialCode) {
      setManualInput(initialCode);
      setCameraEnabled(false);
      lookupJobCard(initialCode);
    } else {
      setMatchedCard(null);
      setManualInput('');
      setCameraEnabled(true);
      setTimeout(() => {
        if (inputRef.current) inputRef.current.focus();
      }, 150);
    }
  }, [isOpen, initialCode]);

  // USB / Bluetooth hardware QR gun support while modal is open
  useHardwareBarcodeSniffer((scanData) => {
    const code = typeof scanData === 'string' ? scanData : scanData?.barcode || scanData?.raw || '';
    if (!code) return;
    setManualInput(code);
    lookupJobCard(code);
  }, isOpen);

  if (!isOpen) return null;

  const routeToStage = (targetTab, moduleKey, action = 'qr_stage_route') => {
    if (!matchedCard) return;
    dispatchErpDeepLink({
      tab: targetTab,
      department: 'digital_print',
      companyEntity: 'Elite Digital Prints',
      moduleKey,
      action,
      recordRef: matchedCard.jobNo,
      jobNo: matchedCard.jobNo,
      docNumber: matchedCard.jobNo,
      card: matchedCard,
      doc: matchedCard,
      autoFocus: true,
    });
    if (typeof onNavigateTab === 'function') {
      onNavigateTab(targetTab, 'digital_print');
    }
    if (typeof onClose === 'function') {
      onClose();
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualInput.trim()) return;
    lookupJobCard(manualInput.trim());
  };

  const resetForNextScan = () => {
    setMatchedCard(null);
    setManualInput('');
    setError('');
    setCameraEnabled(true);
    setTimeout(() => {
      if (inputRef.current) inputRef.current.focus();
    }, 100);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Smart Job Card QR Scanner"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '0.75rem',
      }}
    >
      <div
        className="glass-panel"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '540px',
          maxHeight: '92vh',
          overflowY: 'auto',
          borderRadius: '16px',
          padding: '1.15rem 1.25rem',
          background: 'var(--bg-card, #0f172a)',
          border: '1px solid var(--border-color, rgba(56, 189, 248, 0.35))',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
          color: 'var(--text-primary, #f8fafc)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #2563eb, #0284c7)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <QrCode size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Smart Job Card QR Router
              </h3>
              <p style={{ margin: 0, fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Scan QR slip or enter Job # — auto-detects Printing, Fusing, or Challan stage
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close QR Scanner"
            onClick={onClose}
            style={{
              background: 'rgba(148, 163, 184, 0.14)',
              border: '1px solid var(--border-color, rgba(148, 163, 184, 0.25))',
              borderRadius: '8px',
              width: 34,
              height: 34,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-primary)',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Manual / USB Scanner Input */}
        <form onSubmit={handleManualSubmit} style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted, #94a3b8)',
                pointerEvents: 'none',
              }}
            />
            <input
              ref={inputRef}
              type="text"
              aria-label="Scan QR or enter Job Card Number"
              value={manualInput}
              onChange={(e) => setManualInput(e.target.value)}
              placeholder="Scan QR URL or type Job No. (e.g. 1042)..."
              style={{
                width: '100%',
                height: '40px',
                padding: '0 0.75rem 0 2.1rem',
                borderRadius: '8px',
                border: '1.5px solid rgba(56, 189, 248, 0.45)',
                background: 'var(--bg-input, rgba(15, 23, 42, 0.85))',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                fontWeight: 700,
                boxSizing: 'border-box',
              }}
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="btn-primary"
            style={{ height: '40px', padding: '0 0.95rem', fontSize: '0.82rem', fontWeight: 800, whiteSpace: 'nowrap' }}
          >
            {loading ? 'Checking...' : 'Check Stage'}
          </button>
        </form>

        {/* Camera QR Scanner Toggle Area */}
        {!matchedCard && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {cameraEnabled ? (
              <div style={{ borderRadius: '12px', overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                <CameraBarcodeScanner
                  compact
                  onScan={(code) => {
                    setManualInput(code);
                    lookupJobCard(code);
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setCameraEnabled(true)}
                className="btn-secondary"
                style={{ width: '100%', padding: '0.6rem', fontWeight: 700, fontSize: '0.82rem' }}
              >
                Enable Camera QR Scanner
              </button>
            )}
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.7rem 0.85rem',
              borderRadius: '10px',
              background: 'rgba(239, 68, 68, 0.14)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              color: '#ef4444',
              fontSize: '0.82rem',
              fontWeight: 700,
            }}
          >
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Live Detected Job Card & Stage Router */}
        {matchedCard && stageInfo && (
          <div
            style={{
              borderRadius: '12px',
              padding: '1rem',
              border: `1.5px solid ${stageInfo.nextBadgeColor}66`,
              background: 'rgba(56, 189, 248, 0.06)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem', flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: '1.05rem', fontWeight: 900, color: '#38bdf8' }}>
                  #{matchedCard.jobNo}
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                  {matchedCard.party || '—'} · {matchedCard.designName || matchedCard.designNo || '—'}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                  {matchedCard.fabric || 'Fabric'} ({matchedCard.panna || '58"'}) · Target: <strong>{stageInfo.targetMtr.toFixed(1)} m</strong>
                </div>
              </div>
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  background: `${stageInfo.nextBadgeColor}22`,
                  color: stageInfo.nextBadgeColor,
                  border: `1px solid ${stageInfo.nextBadgeColor}55`,
                }}
              >
                {stageInfo.stageLabel}
              </span>
            </div>

            {/* 3-Step Live Production Stage Bar */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
              {stageInfo.pipeline.map((step) => {
                const isDone = step.state === 'done';
                const isActive = step.state === 'active';
                const borderCol = isDone ? '#10b981' : isActive ? '#f59e0b' : 'rgba(148, 163, 184, 0.3)';
                const bgCol = isDone ? 'rgba(16, 185, 129, 0.12)' : isActive ? 'rgba(245, 158, 11, 0.12)' : 'rgba(148, 163, 184, 0.08)';
                const txtCol = isDone ? '#10b981' : isActive ? '#f59e0b' : 'var(--text-muted)';
                return (
                  <div
                    key={step.id}
                    style={{
                      padding: '0.55rem 0.5rem',
                      borderRadius: '8px',
                      border: `1px solid ${borderCol}`,
                      background: bgCol,
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', fontSize: '0.72rem', fontWeight: 800, color: txtCol }}>
                      {isDone ? <CheckCircle2 size={13} /> : <Clock size={13} />}
                      <span>{step.label}</span>
                    </div>
                    <div style={{ fontSize: '0.71rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '3px' }}>
                      {step.detail}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Primary Smart Action Button */}
            <button
              type="button"
              onClick={() =>
                routeToStage(
                  stageInfo.nextTab,
                  stageInfo.nextModuleKey,
                  stageInfo.stageKey === 'challan' ? 'open_challan' : 'qr_stage_route'
                )
              }
              style={{
                width: '100%',
                minHeight: '44px',
                borderRadius: '10px',
                border: 'none',
                background: `linear-gradient(135deg, ${stageInfo.nextBadgeColor}, #2563eb)`,
                color: '#ffffff',
                fontSize: '0.9rem',
                fontWeight: 800,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                boxShadow: '0 6px 18px rgba(37, 99, 235, 0.28)',
              }}
            >
              <span>{stageInfo.nextActionLabel}</span>
              <ArrowRight size={17} />
            </button>

            {/* Manual Stage Override Buttons */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
              <button
                type="button"
                onClick={() => routeToStage('jobcards_printing_log', 'printing_log')}
                className="btn-secondary"
                style={{ flex: '1 1 110px', minHeight: '36px', fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
              >
                <Printer size={13} /> Print Log
              </button>
              <button
                type="button"
                onClick={() => routeToStage('jobcards_fusing_log', 'fusing_log')}
                className="btn-secondary"
                style={{ flex: '1 1 110px', minHeight: '36px', fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
              >
                <Flame size={13} /> Fusing Log
              </button>
              <button
                type="button"
                onClick={() => routeToStage('jobcards_fabric', 'fabric', 'open_challan')}
                className="btn-secondary"
                style={{ flex: '1 1 110px', minHeight: '36px', fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}
              >
                <Truck size={13} /> Challan
              </button>
              <a
                href={`/verify/jobcard/${encodeURIComponent(matchedCard.jobNo || matchedCard._id)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                style={{ flex: '0 1 auto', minHeight: '36px', padding: '0 0.65rem', fontSize: '0.75rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px', textDecoration: 'none' }}
              >
                <ExternalLink size={13} /> Slip
              </a>
            </div>

            <button
              type="button"
              onClick={resetForNextScan}
              style={{
                background: 'transparent',
                border: '1px dashed var(--border-color, rgba(148, 163, 184, 0.4))',
                borderRadius: '8px',
                padding: '0.45rem',
                color: 'var(--text-muted)',
                fontSize: '0.76rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
              }}
            >
              <RefreshCw size={13} /> Scan Another Job Card
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
