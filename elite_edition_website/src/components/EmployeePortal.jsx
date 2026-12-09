import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import EmployeeOnboardingForm from './EmployeeOnboardingForm';
import { triggerPushNotification } from './NotificationToast';
import { SkeletonForm } from './common/Skeleton';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  KeyRound,
  LogOut,
  X,
  UserCheck,
  ShieldAlert,
  RefreshCw
} from 'lucide-react';

const STATUS_BADGES = {
  pending_submission: {
    label: 'Profile Incomplete — Fill & Submit Below',
    bg: 'var(--warning-bg, rgba(245, 158, 11, 0.16))',
    border: 'var(--warning-border, rgba(245, 158, 11, 0.4))',
    color: 'var(--warning-text, #fcd34d)',
    icon: AlertCircle,
  },
  submitted: {
    label: 'Submitted — Waiting for Admin Verification',
    bg: 'var(--info-bg, rgba(56, 189, 248, 0.16))',
    border: 'var(--info-border, rgba(56, 189, 248, 0.4))',
    color: 'var(--info-text, #7dd3fc)',
    icon: Clock,
  },
  approved: {
    label: 'Verified & Approved by Admin',
    bg: 'var(--success-bg, rgba(16, 185, 129, 0.16))',
    border: 'var(--success-border, rgba(16, 185, 129, 0.4))',
    color: 'var(--success-text, #6ee7b7)',
    icon: CheckCircle2,
  },
  rejected: {
    label: 'Changes Requested by Admin',
    bg: 'var(--danger-bg, rgba(239, 68, 68, 0.16))',
    border: 'var(--danger-border, rgba(239, 68, 68, 0.4))',
    color: 'var(--danger-text, #fca5a5)',
    icon: ShieldAlert,
  },
};

export default function EmployeePortal({
  currentUser,
  onLogout,
  embedded = false,
  onClose,
  onStatusUpdated,
}) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [employee, setEmployee] = useState(null);
  const [userSeed, setUserSeed] = useState(null);
  const [positions, setPositions] = useState([]);
  const [showPinBox, setShowPinBox] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [pinMessage, setPinMessage] = useState('');
  const [pinError, setPinError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [meRes, posRes] = await Promise.all([
        api.getMyEmployeeOnboarding(),
        api.getPositions(false),
      ]);
      setEmployee(meRes?.employee || null);
      setUserSeed(meRes?.userSeed || null);
      setPositions(Array.isArray(posRes?.data) ? posRes.data : []);
      if (meRes?.employee && onStatusUpdated) {
        onStatusUpdated(meRes.employee);
      }
    } catch (err) {
      setLoadError(err.message || 'Failed to load your onboarding profile.');
      triggerPushNotification('Onboarding Error', err.message || 'Failed to load profile.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onStatusUpdated]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaved = async (savedEmp, actionType) => {
    setEmployee(savedEmp);
    setUserSeed(null);
    if (onStatusUpdated) onStatusUpdated(savedEmp);
    triggerPushNotification(
      actionType === 'submit' ? 'Profile Submitted' : 'Updates Saved',
      actionType === 'submit'
        ? 'Your details have been submitted to Admin for approval.'
        : 'Your profile details have been saved.',
      'success'
    );
  };

  const handleChangePin = async (e) => {
    e.preventDefault();
    setPinError('');
    setPinMessage('');
    if (!/^\d{4,8}$/.test(newPin.trim())) {
      setPinError('New PIN must be 4 to 8 digits.');
      return;
    }
    setPinLoading(true);
    try {
      await api.changeMyEmployeePin(currentPin.trim(), newPin.trim());
      setPinMessage('PIN updated successfully!');
      setCurrentPin('');
      setNewPin('');
      await loadData();
    } catch (err) {
      setPinError(err.message || 'Failed to change PIN.');
    } finally {
      setPinLoading(false);
    }
  };

  const statusKey = employee?.onboardingStatus || 'pending_submission';
  const badge = STATUS_BADGES[statusKey] || STATUS_BADGES.pending_submission;
  const BadgeIcon = badge.icon;
  const mustChangePin = Boolean(employee?.mustChangePin ?? currentUser?.mustChangePin);

  return (
    <div style={{
      minHeight: embedded ? 'auto' : '100vh',
      background: embedded ? 'transparent' : 'var(--bg-main, #090f1d)',
      color: 'var(--text-primary, #f8fafc)',
      padding: embedded ? '0.15rem' : '1rem',
    }}>
      <div style={{ maxWidth: '940px', margin: '0 auto' }}>
        {/* Header Bar */}
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '0.85rem 1rem',
          borderRadius: '14px',
          background: 'var(--bg-card, rgba(15, 23, 42, 0.85))',
          border: '1px solid var(--border-color, rgba(148, 163, 184, 0.22))',
          marginBottom: '0.9rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: 42,
              height: 42,
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}>
              <UserCheck size={20} color="#fff" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: 'var(--text-primary, #f8fafc)' }}>
                  Employee Self-Onboarding & Profile
                </h2>
                {(employee?.employeeCode || currentUser?.employeeCode) && (
                  <span style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    padding: '0.15rem 0.55rem',
                    borderRadius: '999px',
                    background: 'var(--primary-subtle, rgba(59, 130, 246, 0.2))',
                    color: '#3b82f6',
                    border: '1px solid rgba(59, 130, 246, 0.35)',
                  }}>
                    {employee?.employeeCode || currentUser?.employeeCode}
                  </span>
                )}
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: 'var(--text-muted, #94a3b8)' }}>
                {employee?.name || currentUser?.name || 'Fill or update your personal, bank, reference, experience & document details'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {employee && (
              <button
                type="button"
                onClick={() => setShowPinBox((v) => !v)}
                style={{
                  minHeight: 38,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border-color, rgba(148, 163, 184, 0.28))',
                  background: 'var(--bg-subtle, rgba(30, 41, 59, 0.8))',
                  color: 'var(--text-primary, #e2e8f0)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <KeyRound size={14} />
                <span>{showPinBox ? 'Hide PIN' : 'Change PIN'}</span>
              </button>
            )}

            {embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  minHeight: 38,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '9px',
                  border: '1px solid var(--border-color, rgba(148, 163, 184, 0.28))',
                  background: 'var(--bg-subtle, rgba(30, 41, 59, 0.8))',
                  color: 'var(--text-primary, #e2e8f0)',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <X size={14} />
                <span>Close</span>
              </button>
            )}

            {!embedded && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                style={{
                  minHeight: 38,
                  padding: '0.45rem 0.85rem',
                  borderRadius: '9px',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  background: 'rgba(239, 68, 68, 0.14)',
                  color: '#ef4444',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Status Banner */}
        <div style={{
          padding: '0.78rem 1rem',
          borderRadius: '12px',
          background: badge.bg,
          border: `1px solid ${badge.border}`,
          color: badge.color,
          marginBottom: '0.9rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.25rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 800, fontSize: '0.86rem', flexWrap: 'wrap' }}>
            <BadgeIcon size={17} />
            <span>{badge.label}</span>
            {employee && (
              <span style={{ marginLeft: 'auto', fontSize: '0.78rem', opacity: 0.9 }}>
                Completion: {employee.profileCompletion || 0}%
              </span>
            )}
          </div>
          {statusKey === 'rejected' && employee?.reviewNote && (
            <div style={{ fontSize: '0.8rem', paddingLeft: '1.65rem' }}>
              Admin Note: {employee.reviewNote}
            </div>
          )}
        </div>

        {/* First-time Default PIN Warning / Change PIN Box */}
        {(mustChangePin || showPinBox) && employee && (
          <form
            onSubmit={handleChangePin}
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '12px',
              background: 'var(--bg-card, rgba(30, 41, 59, 0.72))',
              border: `1px solid ${mustChangePin ? 'rgba(245, 158, 11, 0.45)' : 'var(--border-color, rgba(148, 163, 184, 0.24))'}`,
              marginBottom: '0.9rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', fontWeight: 700, color: mustChangePin ? '#f59e0b' : 'var(--text-primary, #e2e8f0)' }}>
              <KeyRound size={16} />
              <span>
                {mustChangePin
                  ? 'Security Tip: Please replace your temporary default PIN with your own 4–8 digit PIN.'
                  : 'Update Your Login PIN'}
              </span>
            </div>

            {pinError && <div style={{ fontSize: '0.78rem', color: '#ef4444' }}>{pinError}</div>}
            {pinMessage && <div style={{ fontSize: '0.78rem', color: '#10b981' }}>{pinMessage}</div>}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'center' }}>
              {!mustChangePin && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="Current PIN"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                  style={{
                    padding: '0.5rem 0.7rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color, rgba(148, 163, 184, 0.28))',
                    background: 'var(--bg-input, #0f172a)',
                    color: 'var(--text-primary, #fff)',
                    flex: '1 1 130px',
                    maxWidth: 190,
                  }}
                />
              )}
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="New 4–8 digit PIN"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                style={{
                  padding: '0.5rem 0.7rem',
                  borderRadius: '8px',
                  border: '1px solid var(--border-color, rgba(148, 163, 184, 0.28))',
                  background: 'var(--bg-input, #0f172a)',
                  color: 'var(--text-primary, #fff)',
                  flex: '1 1 150px',
                  maxWidth: 210,
                }}
              />
              <button
                type="submit"
                disabled={pinLoading}
                className="btn-primary"
                style={{ padding: '0.5rem 0.95rem', borderRadius: '8px', fontSize: '0.8rem', minHeight: 38 }}
              >
                {pinLoading ? 'Updating...' : 'Save New PIN'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <SkeletonForm fields={6} />
        ) : loadError ? (
          <div style={{
            padding: '2rem',
            borderRadius: '12px',
            background: 'var(--bg-card, rgba(15, 23, 42, 0.7))',
            border: '1px solid var(--border-color, rgba(148, 163, 184, 0.2))',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.75rem',
          }}>
            <AlertCircle size={28} color="#ef4444" />
            <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{loadError}</div>
            <button
              type="button"
              onClick={loadData}
              className="btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.5rem 1rem', borderRadius: '8px' }}
            >
              <RefreshCw size={15} />
              <span>Retry Loading Profile</span>
            </button>
          </div>
        ) : (
          <EmployeeOnboardingForm
            mode="self"
            initialData={employee}
            userSeed={userSeed}
            positions={positions}
            onSaved={handleSaved}
          />
        )}
      </div>
    </div>
  );
}
